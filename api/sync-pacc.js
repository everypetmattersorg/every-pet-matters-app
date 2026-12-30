// Lists every animal on Pima Animal Care Center's rescue portal, with photos.
// Summaries of the notes are written afterwards by /api/summarize-pacc.
import { db as getDb, isAdminOrCron } from './_lib/guard.js';
import { PACC_SOURCE, listAnimals, paccGet, urgency } from './_lib/pacc.js';

export const config = { maxDuration: 300 };

// Saves the photo to our storage when it is new or has changed; returns its address
async function savePhoto(db, id, savedSizes) {
  const res = await paccGet(`Animal/${id}/pic`);
  const type = res.headers.get('content-type') || '';
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!/^image\/(jpeg|png|webp)/.test(type) || bytes.length < 500) return null;
  const file = `${id}.jpg`;
  const bucket = db.storage.from('uploads');
  if (savedSizes.get(file) !== bytes.length) {
    const { error } = await bucket.upload(`pacc/${file}`, bytes, { contentType: type.split(';')[0], upsert: true });
    if (error) throw new Error(`photo: ${error.message}`);
  }
  // The size in the address makes browsers fetch a replaced photo
  return `${bucket.getPublicUrl(`pacc/${file}`).data.publicUrl}?v=${bytes.length}`;
}

export default async function handler(req, res) {
  const preview = process.env.VERCEL_ENV === 'preview';
  if (!preview && !(await isAdminOrCron(req))) return res.status(401).json({ error: 'Unauthorized' });

  let animals;
  try {
    animals = await listAnimals();
  } catch (err) {
    console.error('sync-pacc:', err.message);
    return res.status(502).json({ error: err.message });
  }
  if (preview || req.query.dry_run === '1') return res.status(200).json({ total: animals.length, sample: animals.slice(0, 3) });
  // An empty list is far more likely to be a problem than an empty shelter
  if (!animals.length) return res.status(200).json({ upserted: 0, removed: 0, errors: [], total: 0, warning: 'The portal listed no animals, so nothing was changed' });

  const db = getDb();
  const { data: saved } = await db.storage.from('uploads').list('pacc', { limit: 1000 });
  const savedSizes = new Map((saved || []).map((f) => [f.name, f.metadata?.size]));

  // Bite tags come from the summaries, so carry over what was found last time
  const { data: tagged, error: tagError } = await db.from('adoptable_pets').select('source_id').eq('source', PACC_SOURCE).eq('bite_flag', true);
  if (tagError) return res.status(500).json({ error: tagError.message });
  const bitten = new Set(tagged.map((r) => r.source_id));

  const errors = [];
  let upserted = 0;
  const queue = [...animals];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let pet = queue.shift(); pet; pet = queue.shift()) {
      const record = { ...pet, ...urgency(pet.shelter_level, bitten.has(pet.source_id)), updated_date: new Date().toISOString() };
      try {
        const photo = await savePhoto(db, pet.source_id, savedSizes);
        if (photo) record.photo_url = photo;
      } catch (err) {
        console.error('sync-pacc photo:', pet.source_id, err.message);
        errors.push({ id: pet.source_id, error: err.message });
      }
      const { error } = await db.from('adoptable_pets').upsert(record, { onConflict: 'source,source_id' });
      if (error) errors.push({ id: pet.source_id, error: error.message });
      else upserted++;
    }
  }));

  // Take down animals that are no longer on the portal
  const current = new Set(animals.map((a) => a.source_id));
  const { data: rows, error: listError } = await db.from('adoptable_pets').select('id, source_id').eq('source', PACC_SOURCE);
  const gone = listError ? [] : rows.filter((r) => !current.has(r.source_id)).map((r) => r.id);
  if (gone.length) {
    const { error } = await db.from('adoptable_pets').delete().in('id', gone);
    if (error) errors.push({ error: error.message });
  }
  console.log(`sync-pacc: upserted=${upserted} removed=${gone.length} errors=${errors.length}`);
  return res.status(200).json({ upserted, removed: gone.length, errors, total: animals.length });
}
