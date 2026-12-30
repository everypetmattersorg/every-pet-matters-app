// Shared runner behind /api/summarize-mcacc and /api/summarize-pacc.
// Only calls the model when an animal's shelter notes have changed.
// ?dry_run=1 returns the summaries without saving anything.
import { db as getDb, isAdminOrCron } from './guard.js';
import { notesHash, buildPrompt, buildCheckPrompt, parseSummary, summaryToText } from './summary.js';

const MODEL = process.env.MCACC_SUMMARY_MODEL || 'claude-haiku-5-5';
const CONCURRENCY = 12;
// Stop starting new animals here so the function finishes inside its 300 second limit
const START_BUDGET_MS = 150000;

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

// Only the facts this shelter's page provides; the rest stay as the sync set them
function factColumns(facts) {
  const columns = {
    breed: facts.breed, weight_lbs: facts.weight_lbs, age_years: facts.age_years, age_months: facts.age_months,
    shelter_level: facts.level, bite_history: facts.bite_history,
  };
  return Object.fromEntries(Object.entries(columns).filter(([, v]) => v !== undefined));
}

async function summarizeOne(db, source, pet, dryRun) {
  const detail = await source.loadDetail(pet);
  if (!detail.notes) throw new Error('no notes found for this animal');

  const hash = notesHash(detail);
  if (!dryRun && pet.notes_hash === hash) return { name: pet.name, unchanged: true };

  const draft = await askModel(buildPrompt(pet.name, detail, source.glossary));
  const first = parseSummary(draft.text, detail);
  const checked = await askModel(buildCheckPrompt(pet.name, detail, JSON.parse(draft.text.match(/\{[\s\S]*\}/)[0]), source.glossary, first.incidents));
  const { summary, flags, dropped, incidents } = parseSummary(checked.text, detail);
  const usage = [draft.usage, checked.usage];
  // If either read says no foster, keep the warning
  if (first.flags.foster_status === 'not_allowed') flags.foster_status = 'not_allowed';
  // A bite tag can cost an animal a home: without an official record, both reads must find the bite
  if (!first.flags.bite_flag) flags.bite_flag = false;
  if (dropped.length) console.warn('summarize: unsupported flags dropped', pet.source_id, dropped.join(','));

  const { facts } = detail;
  const update = {
    description: summaryToText(summary),
    notes_summary: summary,
    notes_hash: hash,
    ...factColumns(facts),
    ...flags,
    ...source.extraColumns?.(pet, flags),
  };
  if (dryRun) return { name: pet.name, source_id: pet.source_id, update, dropped, incidents, draft: first.summary, notes_length: detail.notes.length, usage };

  const { error } = await db.from('adoptable_pets').update(update).eq('id', pet.id);
  if (error) throw new Error(error.message);
  return { name: pet.name, updated: true };
}

// source = { name, glossary, loadDetail(pet), findPets?(ids), extraColumns?(pet, flags) }
export async function runSummaries(req, res, source) {
  const started = Date.now();
  // Preview deployments never save, so they can be tried without a login
  const preview = process.env.VERCEL_ENV === 'preview';
  const dryRun = req.query.dry_run === '1' || preview;
  const db = getDb();
  if (!preview && !(await isAdminOrCron(req))) return res.status(401).json({ error: 'Unauthorized' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'ANTHROPIC_API_KEY not configured' });

  const ids = String(req.query.ids || '').split(',').filter((s) => /^A\d+$/.test(s)).slice(0, 5);
  let pets;
  if (dryRun && ids.length && source.findPets) {
    pets = await source.findPets(ids);
  } else {
    let query = db.from('adoptable_pets').select('*').eq('source', source.name).order('notes_hash', { nullsFirst: true });
    if (ids.length) query = query.in('source_id', ids);
    else if (dryRun) query = query.limit(3);
    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });
    pets = data;
  }

  const queue = [...pets];
  const results = [];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length && Date.now() - started < START_BUDGET_MS) {
      const pet = queue.shift();
      try {
        results.push(await summarizeOne(db, source, pet, dryRun));
      } catch (err) {
        console.error('summarize:', source.name, pet.source_id, err.message);
        results.push({ name: pet.name, error: err.message });
      }
    }
  }));

  return res.status(200).json({
    updated: results.filter((r) => r.updated).length,
    unchanged: results.filter((r) => r.unchanged).length,
    remaining: queue.length,
    errors: results.filter((r) => r.error),
    ...(dryRun ? { model: MODEL, preview: results } : {}),
  });
}
