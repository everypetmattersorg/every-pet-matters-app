// Summaries for Pima Animal Care Center animals. Runs after /api/sync-pacc.
import { PACC_SOURCE, PACC_GLOSSARY, listAnimals, loadPaccDetail, urgency } from './_lib/pacc.js';
import { runSummaries } from './_lib/run-summaries.js';

export const config = { maxDuration: 300 };

const findPets = async (ids) => (await listAnimals()).filter((p) => ids.includes(p.source_id));

const extraColumns = (pet, flags) => urgency(pet.shelter_level, flags.bite_flag);

export default function handler(req, res) {
  return runSummaries(req, res, { name: PACC_SOURCE, glossary: PACC_GLOSSARY, loadDetail: loadPaccDetail, findPets, extraColumns });
}
