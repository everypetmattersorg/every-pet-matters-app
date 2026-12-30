import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PRIORITY_API_URL = 'https://apps.pets.maricopa.gov/priority/Home/AnimalGrid';
const PRIORITY_SUBMISSION = JSON.stringify({
  TypeChoice: 'DOG',
  SizeChoice: 'Any Size',
  BreedChoice: 'Any Breed',
  AgeChoice: 'Any Age',
  GenderChoice: 'Any Gender',
  ReasonChoice: 'Any Reason',
  AnimalName: 'Any Animal',
  AnimalId: 'Any ID',
  KennelNumber: 'Any Kennel',
  ShelterChoice: 'Any Shelter',
});
const DETAIL_BASE = 'https://apps.pets.maricopa.gov/priority/Details/';
const SOURCE = 'MCACC Priority';
const MAX_PAGES = 10;

// The list gives a kennel such as "East Shelter, Wing B - 182", not an address.
// Addresses: https://www.maricopa.gov/220/Locations-Hours
const SHELTERS = [
  { match: /^east shelter/i, city: 'Mesa', address: '1920 S Lewis, Mesa, AZ 85210' },
  { match: /^west shelter/i, city: 'Phoenix', address: '2500 S 27th Ave, Phoenix, AZ 85009' },
];

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

// --- HTML parsing helpers ---

function extractText(html: string, selector: string): string {
  // Extract text between tags matching a class or pattern
  const match = html.match(new RegExp(`class="${selector}"[^>]*>([^<]*)<`));
  return match ? match[1].trim() : '';
}

// The shelter page HTML-encodes characters inside attributes (e.g. "+" becomes "&#x2B;")
function decodeNumericEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

// Convert the shelter's MM/DD/YY (or MM/DD/YYYY) dates to YYYY-MM-DD
function toIsoDate(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

// The shelter lists fixed dogs as "Neutered" / "Spayed" instead of "Male" / "Female"
function toGender(sex: string): string {
  const s = sex.trim().toLowerCase();
  if (s === 'male' || s === 'neutered') return 'male';
  if (s === 'female' || s === 'spayed') return 'female';
  return 'unknown';
}

function parseListPage(html: string): Array<{ id: string; name: string; href: string; priorityType: string; age: string; sex: string; location: string; deadline: string; placementStatus: string; base64Image: string | null }> {
  const pets: Array<{ id: string; name: string; href: string; priorityType: string; age: string; sex: string; location: string; deadline: string; placementStatus: string; base64Image: string | null }> = [];

  // Extract all base64 images up front (indexed by order) — avoids huge strings inside per-card regex
  const allImages: string[] = [];
  const imgRegex = /src="(data:image\/[^;]+;base64,[^"]+)"/g;
  let imgM;
  while ((imgM = imgRegex.exec(html)) !== null) allImages.push(imgM[1]);

  // Strip base64 src values so per-card regex doesn't choke on 200KB strings
  const stripped = html.replace(/src="data:image\/[^"]+"/g, 'src="__IMG__"');

  const cardRegex = /<li[^>]*class="[^"]*dogCard[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
  let cardMatch;
  let cardIndex = 0;
  while ((cardMatch = cardRegex.exec(stripped)) !== null) {
    const card = cardMatch[1];

    const hrefMatch = card.match(/href="([^"]+)"/);
    const href = hrefMatch ? hrefMatch[1] : '';
    if (!href) continue;

    const spanTexts: string[] = [];
    const spanRegex = /<span[^>]*>([\s\S]*?)<\/span>/g;
    let spanMatch;
    while ((spanMatch = spanRegex.exec(card)) !== null) {
      const text = spanMatch[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      if (text && !spanTexts.includes(text)) spanTexts.push(text);
    }

    const animalId = spanTexts[0] || '';
    const name = spanTexts[1] || '';
    const priorityType = spanTexts[2] || '';
    const age = spanTexts[3] || '';
    const sex = spanTexts[4] || '';
    const location = spanTexts[5] || '';
    const deadline = spanTexts[6] || '';

    // Overlay on the photo: "Adopted", "Transferred", "Foster Pending"... Empty when still available
    const statusMatch = card.match(/<p[^>]*class="[^"]*centeredText[^"]*"[^>]*>([^<]*)<\/p>/);
    const placementStatus = statusMatch ? statusMatch[1].trim() : '';

    if (animalId && name) {
      pets.push({ id: animalId, name, href, priorityType, age, sex, location, deadline, placementStatus, base64Image: allImages[cardIndex] || null });
      cardIndex++;
    }
  }

  return pets;
}

function parseDetailPage(html: string): {
  breed: string; level: string; weight: string; intake_date: string;
  deadline_date: string; memo: string; eval_comments: string; base64Image: string | null;
} {
  const getField = (label: string): string => {
    const re = new RegExp(`>\\s*${label}\\s*<span[^>]*>([^<]+)<`, 'i');
    const m = html.match(re);
    return m ? m[1].trim() : '';
  };

  const breed = getField('Breed');
  const level = getField('Level');
  const weight = getField('Weight');
  const intake_date = getField('Intake Date');
  const deadline_date = getField('Deadline Date');

  // Extract memo section
  let memo = '';
  const memoMatch = html.match(/Memo[\s\S]*?<\/[^>]+>\s*([\s\S]*?)(?:Intake|Evaluation Comments)/i);
  if (memoMatch) {
    memo = memoMatch[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 2000);
  }

  // Extract evaluation comments
  let eval_comments = '';
  const evalMatch = html.match(/Evaluation Comments[^<]*<[^>]+>([\s\S]*?)(?:<\/section|<\/div>\s*<\/div>\s*<\/main)/i);
  if (evalMatch) {
    eval_comments = evalMatch[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 3000);
  }

  // Extract base64 image
  let base64Image: string | null = null;
  const imgMatch = html.match(/src="(data:image\/[^;]+;base64,[^"]+)"/);
  if (imgMatch) {
    base64Image = imgMatch[1];
  }

  return { breed, level, weight, intake_date, deadline_date, memo, eval_comments, base64Image };
}

async function uploadImage(animalId: string, base64Data: string): Promise<string | null> {
  try {
    const semicolon = base64Data.indexOf(';');
    const comma = base64Data.indexOf(',');
    if (semicolon < 0 || comma < 0) return null;
    const contentType = base64Data.substring(5, semicolon);
    const ext = contentType.split('/')[1] || 'jpg';
    const path = `mcacc/${animalId}.${ext}`;

    // Skip re-upload if already in storage
    const { data: existing } = await supabase.storage.from('uploads').list('mcacc', { search: `${animalId}.${ext}` });
    if (existing && existing.length > 0) {
      return supabase.storage.from('uploads').getPublicUrl(path).data.publicUrl;
    }

    const b64 = decodeNumericEntities(base64Data.substring(comma + 1)).replace(/\s/g, '');
    // Decode base64 to bytes
    const binaryStr = atob(b64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

    const { error } = await supabase.storage.from('uploads').upload(path, bytes, { contentType, upsert: true });
    if (error) { console.error('image upload error:', animalId, error.message); return null; }

    return supabase.storage.from('uploads').getPublicUrl(path).data.publicUrl;
  } catch (err) {
    console.error('uploadImage failed:', animalId, String(err));
    return null;
  }
}

async function fetchWithRetry(url: string, retries = 2): Promise<string> {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EveryPetMatters/1.0)' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      if (i === retries) throw err;
      await new Promise(r => setTimeout(r, 1000 * (i + 1)));
    }
  }
  return '';
}

async function processDog(pet: ReturnType<typeof parseListPage>[0]): Promise<{ upserted: boolean; id: string; error?: string }> {
  try {
    const detailUrl = pet.href.startsWith('http') ? pet.href : DETAIL_BASE + pet.href.split('/').pop();
    const detailHtml = await fetchWithRetry(detailUrl);
    const detail = parseDetailPage(detailHtml);
    const deadline = detail.deadline_date || pet.deadline;
    const shelter = SHELTERS.find(s => s.match.test(pet.location));

    // Upload image — prefer list-page thumbnail (already fetched), fall back to detail page
    let photo_url: string | null = null;
    const imageSource = pet.base64Image || detail.base64Image;
    if (imageSource) {
      photo_url = await uploadImage(pet.id, imageSource);
    }

    // Build notes summary
    const notes = [
      deadline ? `⚠️ Deadline: ${deadline}` : '',
      pet.priorityType ? `Priority: ${pet.priorityType}` : '',
      detail.level ? `Level: ${detail.level}` : '',
      detail.memo ? `\nMemo:\n${detail.memo}` : '',
      detail.eval_comments ? `\nEvaluation Notes:\n${detail.eval_comments.substring(0, 1000)}` : '',
    ].filter(Boolean).join('\n');

    const record: Record<string, unknown> = {
      name: pet.name,
      pet_type: 'dog',
      breed: detail.breed || null,
      gender: toGender(pet.sex),
      weight_lbs: detail.weight ? parseFloat(detail.weight) : null,
      rescue_name: 'MCACC Priority Placement',
      rescue_email: 'animals@maricopa.gov',
      rescue_phone: '602-506-7387',
      rescue_website: 'https://www.maricopa.gov/1950/Animal-Care-Control',
      rescue_city: shelter?.city ?? null,
      rescue_address: shelter?.address ?? null,
      kennel: pet.location || null,
      rescue_state: 'AZ',
      is_urgent: true,
      urgency_reason: `${pet.priorityType || 'Priority Placement'}${deadline ? ` — Deadline: ${deadline}` : ''}`,
      e_list_date: toIsoDate(deadline),
      status: 'available',
      source: SOURCE,
      source_id: pet.id,
      external_url: detailUrl,
      updated_date: new Date().toISOString(),
    };
    if (photo_url) record.photo_url = photo_url;

    const { error } = await supabase
      .from('adoptable_pets')
      .upsert(record, { onConflict: 'source,source_id', ignoreDuplicates: false });

    if (error) return { upserted: false, id: pet.id, error: error.message };

    // Raw notes are only a stand-in until /api/summarize-mcacc writes the summary
    await supabase
      .from('adoptable_pets')
      .update({ description: notes })
      .eq('source', SOURCE)
      .eq('source_id', pet.id)
      .is('notes_hash', null);
    return { upserted: true, id: pet.id };
  } catch (err) {
    return { upserted: false, id: pet.id, error: String(err) };
  }
}

// Remove stale MCACC pets that are no longer on the priority list
async function removeStale(currentIds: string[]): Promise<number> {
  if (currentIds.length === 0) return 0;
  const { data, error } = await supabase
    .from('adoptable_pets')
    .select('id, source_id')
    .eq('source', SOURCE);
  if (error || !data) return 0;

  const staleIds = data
    .filter(p => !currentIds.includes(p.source_id))
    .map(p => p.id);

  if (staleIds.length === 0) return 0;

  await supabase.from('adoptable_pets').delete().in('id', staleIds);
  return staleIds.length;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers: CORS_HEADERS });
  }

  // Allow either cron secret OR a valid Supabase JWT (admin dashboard trigger)
  const auth = req.headers.get('authorization') ?? '';
  const cronSecret = Deno.env.get('CRON_SECRET');
  const isCron = cronSecret && auth === `Bearer ${cronSecret}`;
  const isSupabaseJwt = auth.startsWith('Bearer ey'); // JWTs start with eyJ
  if (!isCron && !isSupabaseJwt) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: CORS_HEADERS });
  }

  try {
    console.log('sync-mcacc: fetching priority list...');
    // Read every page of the list; a page with no dogs marks the end
    const listed: ReturnType<typeof parseListPage> = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const params = new URLSearchParams({
        submissionObj: PRIORITY_SUBMISSION,
        pageNumber: String(page),
        env: 'https://apps.pets.maricopa.gov/priority/',
      });
      const pagePets = parseListPage(await fetchWithRetry(`${PRIORITY_API_URL}?${params}`));
      if (pagePets.length === 0) break;
      listed.push(...pagePets);
    }

    // Only keep dogs still available. Dropped dogs are removed below by removeStale,
    // and come back on a later sync if the shelter clears the label.
    const pets = listed.filter(p => !p.placementStatus);
    console.log(`sync-mcacc: found ${listed.length} dogs, ${pets.length} available`);

    // Safety guard: if scrape returns 0, treat as a fetch failure — don't wipe existing records
    if (pets.length === 0) {
      return new Response(JSON.stringify({ upserted: 0, removed: 0, errors: [], total: 0, warning: 'Scrape returned 0 dogs — no changes made' }), {
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    // Process one at a time — image uploads are large and parallel runs risk timeout
    const results = [];
    for (const pet of pets) {
      results.push(await processDog(pet));
    }

    const removed = await removeStale(pets.map(p => p.id));
    const upserted = results.filter(r => r.upserted).length;
    const errors = results.filter(r => r.error);

    console.log(`sync-mcacc: upserted=${upserted} removed=${removed} errors=${errors.length}`);
    return new Response(JSON.stringify({ upserted, removed, errors, total: pets.length }), {
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  } catch (err) {
    console.error('sync-mcacc fatal:', err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: CORS_HEADERS });
  }
});
