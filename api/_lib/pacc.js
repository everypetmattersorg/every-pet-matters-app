// Pima Animal Care Center (PACC) rescue portal: a public JSON feed.
export const PACC_SOURCE = 'PACC Rescue Portal';
const BASE = 'https://paccrescueportal.pima.gov';

// Play-style terms come from shelter playgroup programs; PINK and the numbers are internal marks
export const PACC_GLOSSARY = `PG = playgroup with other dogs. soc = social, sel = selective, tol = tolerant, K2S = keeps to self, PO = people oriented, init/eng in play = starts or joins play, resp corr = responds to correction from other dogs, assert = assertive, steerable = easy to redirect. GD, RR and PP are playgroup styles (gentle, rowdy, push and pull). co-house = sharing a kennel with another dog. OS = owner surrender, IP = interested person, Pt = the patient. "SNA" sections are points the shelter reviews with adopters: treat the reasons given there as real behavior history, and the generic training advice as advice, not as something this animal did. "PINK", badge numbers and "Helpers" are internal: leave them out.`;

export async function paccGet(path) {
  const res = await fetch(`${BASE}/api/${path}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EveryPetMatters/1.0; +https://everypetmatters.org)' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Pima portal ${res.status} for ${path.split('?')[0]}`);
  return res;
}
const getJson = async (path) => (await paccGet(path)).json();

export const cleanName = (s) => String(s || '').replace(/\*+\s*$/, '').trim() || 'UNKNOWN';
const day = (s) => String(s || '').slice(0, 10);

export function parseAge(s) {
  const years = String(s || '').match(/(\d+)\s*Y/i);
  const months = String(s || '').match(/(\d+)\s*M/i);
  if (!years && !months) return { age_years: null, age_months: null };
  return { age_years: years ? Number(years[1]) : 0, age_months: months ? Number(months[1]) : 0 };
}

// Portal codes and the names it shows for them
const DESIGNATIONS = {
  BEHAVIOR: 'behavior support', MEDICAL: 'medical support', 'STR BEH': 'specialty placement',
  'STR MED': 'rescue-only placement', 'EASY PLACE': 'rescue spotlight',
};
const SPECIES = { DOG: 'dog', CAT: 'cat', BIRD: 'bird', RABBIT: 'rabbit' };

// Pima lists no deadlines, so the Urgent page shows its medical support animals and any with a bite history
export function urgency(shelterLevel, biteFlag) {
  const reasons = [shelterLevel === 'medical support' && 'Medical support', biteFlag && 'Bite history'].filter(Boolean);
  return { is_urgent: reasons.length > 0, urgency_reason: reasons.join(', ') || null };
}

export const currentStay = (animalId, kennels) => kennels
  .filter((k) => k.animalId === animalId)
  .sort((a, b) => String(b.intakeDate).localeCompare(String(a.intakeDate)))[0];

export function toRecord(animal, stay) {
  const code = String(stay?.extra3 || '').trim().toUpperCase();
  return {
    name: cleanName(animal.animalName),
    pet_type: SPECIES[animal.animalType] || 'other',
    breed: String(animal.animalBreed || '').replace(/\\/g, '/') || null,
    color: String(animal.animalColor || '').replace(/\\/g, '/') || null,
    gender: { M: 'male', N: 'male', F: 'female', S: 'female' }[animal.sex] || 'unknown',
    ...parseAge(animal.ageNow),
    shelter_level: DESIGNATIONS[code] || code.toLowerCase() || null,
    rescue_name: 'Pima Animal Care Center',
    rescue_email: 'PACC.Rescue@pima.gov',
    rescue_website: `${BASE}/`,
    rescue_city: 'Tucson',
    rescue_state: 'AZ',
    status: 'available',
    source: PACC_SOURCE,
    source_id: animal.animalId,
    external_url: `${BASE}/animal/${animal.animalId}`,
  };
}

// Animals still in the shelter's care. An outcome on the current stay means they have left.
export async function listAnimals() {
  const [animals, kennels] = await Promise.all([getJson('Animal'), getJson('AnimalKennels')]);
  if (!Array.isArray(animals) || !Array.isArray(kennels)) throw new Error('Pima portal returned an unexpected format');
  return animals
    .filter((a) => /^A\d+$/.test(a.animalId))
    .map((a) => ({ animal: a, stay: currentStay(a.animalId, kennels) }))
    .filter(({ stay }) => !stay?.outcomeDate)
    .map(({ animal, stay }) => toRecord(animal, stay));
}

export function buildDetail(pet, memos, treatments, bites) {
  const byNewest = (field) => (a, b) => String(b[field]).localeCompare(String(a[field]));
  const biteLines = [...bites].sort(byNewest('biteDate')).map((b) => {
    const what = [b.biteLocation, String(b.biteSeverity || '').replace(/^\d+/, ''), b.biteCircumstance].filter(Boolean).join(', ').toLowerCase();
    return [`${day(b.biteDate)}: ${what}`, b.treatDesc].filter(Boolean).join('. ');
  });
  const section = (title, rows) => `${title}\n${rows.length ? rows.join('\n\n') : 'None recorded'}`;
  return {
    facts: {
      species: pet.pet_type === 'other' ? 'pet' : pet.pet_type,
      sex: pet.gender,
      bite_history: biteLines.length ? biteLines.join('\n').slice(0, 1500) : 'No recorded bites',
    },
    notes: [
      section('Bite record', biteLines),
      section('Memos, newest first', [...memos].sort(byNewest('memoDate')).map((m) => `[${day(m.memoDate)} ${m.memoType}] ${m.memoText}`)),
      section('Medical treatments, newest first', [...treatments].sort(byNewest('treatmentDate')).map((t) => `[${day(t.treatmentDate)} ${t.visitType} ${t.conditionType}] ${t.treatmentDesc}`)),
    ].join('\n\n'),
  };
}

export async function loadPaccDetail(pet) {
  if (!/^A\d+$/.test(pet.source_id)) throw new Error('unexpected animal ID');
  const [memos, treatments, bites] = await Promise.all(
    ['AnimalMemos', 'AnimalTreatments', 'AnimalBites'].map((p) => getJson(`${p}?animalId=${pet.source_id}`))
  );
  return buildDetail(pet, memos, treatments, bites);
}
