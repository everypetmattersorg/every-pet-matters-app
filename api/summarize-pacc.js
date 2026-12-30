// Summaries for Pima Animal Care Center animals. Runs after /api/sync-pacc.
import { PACC_SOURCE, PACC_GLOSSARY, listAnimals, loadPaccDetail } from './_lib/pacc.js';
import { runSummaries } from './_lib/run-summaries.js';

export const config = { maxDuration: 300 };

const findPets = async (ids) => (await listAnimals()).filter((p) => ids.includes(p.source_id));

export default function handler(req, res) {
  return runSummaries(req, res, { name: PACC_SOURCE, glossary: PACC_GLOSSARY, loadDetail: loadPaccDetail, findPets });
}
