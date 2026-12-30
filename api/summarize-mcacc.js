// Writes plain-language summaries of the shelter's notes for MCACC priority dogs.
// Runs after /api/sync-mcacc. Only calls the model when a dog's shelter page has changed.
// ?dry_run=1 returns the summaries without saving anything.
import { createClient } from '@supabase/supabase-js';
import { parseDetail, notesHash, buildPrompt, buildCheckPrompt, parseSummary, summaryToText } from './_lib/mcacc-notes.js';

export const config = { maxDuration: 300 };

const SOURCE = 'MCACC Priority';
const DETAIL_PREFIX = 'https://apps.pets.maricopa.gov/priority/Details/';
const MODEL = process.env.MCACC_SUMMARY_MODEL || 'claude-haiku-5-5';
const CONCURRENCY = 10;

async function isAllowed(req, db, dryRun) {
  // Preview deployments never save, so they can be tried without a login
  if (dryRun && process.env.VERCEL_ENV === 'preview') return true;
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return false;
  if (process.env.CRON_SECRET && token === process.env.CRON_SECRET) return true;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return false;
  const { data: profile } = await db.from('profiles').select('role').eq('id', data.user.id).single();
  return profile?.role === 'admin';
}

async function askModel(prompt) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 16000, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(150000),
  });
  if (!res.ok) throw new Error(`model ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  if (data.stop_reason === 'max_tokens') throw new Error('model reply was cut off');
  return { text: (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''), usage: data.usage };
}

async function summarizeDog(db, pet, dryRun) {
  if (!pet.external_url?.startsWith(DETAIL_PREFIX)) throw new Error('unexpected shelter link');
  const res = await fetch(pet.external_url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EveryPetMatters/1.0)' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`shelter page ${res.status}`);
  const detail = parseDetail(await res.text());
  if (!detail.notes) throw new Error('no notes found on shelter page');

  const hash = notesHash(detail);
  if (!dryRun && pet.notes_hash === hash) return { name: pet.name, unchanged: true };

  const draft = await askModel(buildPrompt(pet.name, detail));
  const first = parseSummary(draft.text, detail);
  const checked = await askModel(buildCheckPrompt(pet.name, detail, JSON.parse(draft.text.match(/\{[\s\S]*\}/)[0])));
  const { summary, flags, dropped } = parseSummary(checked.text, detail);
  const usage = [draft.usage, checked.usage];
  // If either read says no foster, keep the warning
  if (first.flags.foster_status === 'not_allowed') flags.foster_status = 'not_allowed';
  // Same for bites
  if (first.flags.bite_flag) flags.bite_flag = true;
  if (dropped.length) console.warn('summarize-mcacc: unsupported flags dropped', pet.source_id, dropped.join(','));

  const { facts } = detail;
  const update = {
    description: summaryToText(summary),
    notes_summary: summary,
    notes_hash: hash,
    breed: facts.breed,
    weight_lbs: facts.weight_lbs,
    age_years: facts.age_years,
    age_months: facts.age_months,
    shelter_level: facts.level,
    bite_history: facts.bite_history,
    ...flags,
  };
  if (dryRun) return { name: pet.name, source_id: pet.source_id, update, dropped, draft: first.summary, notes_length: detail.notes.length, usage };

  const { error } = await db.from('adoptable_pets').update(update).eq('id', pet.id);
  if (error) throw new Error(error.message);
  return { name: pet.name, updated: true };
}

export default async function handler(req, res) {
  const dryRun = req.query.dry_run === '1' || process.env.VERCEL_ENV === 'preview';
  const db = createClient(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!(await isAllowed(req, db, dryRun))) return res.status(401).json({ error: 'Unauthorized' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });

  let query = db.from('adoptable_pets').select('*').eq('source', SOURCE).order('source_id');
  const ids = String(req.query.ids || '').split(',').filter((s) => /^A\d+$/.test(s)).slice(0, 5);
  if (ids.length) query = query.in('source_id', ids);
  else if (dryRun) query = query.limit(3);
  const { data: pets, error } = await query;
  if (error) return res.status(500).json({ error: error.message });

  const queue = [...pets];
  const results = [];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let pet = queue.shift(); pet; pet = queue.shift()) {
      try {
        results.push(await summarizeDog(db, pet, dryRun));
      } catch (err) {
        console.error('summarize-mcacc:', pet.source_id, err.message);
        results.push({ name: pet.name, error: err.message });
      }
    }
  }));

  return res.status(200).json({
    updated: results.filter((r) => r.updated).length,
    unchanged: results.filter((r) => r.unchanged).length,
    errors: results.filter((r) => r.error),
    ...(dryRun ? { model: MODEL, preview: results } : {}),
  });
}
