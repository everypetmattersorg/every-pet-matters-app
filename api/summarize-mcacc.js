// Summaries for MCACC (Maricopa County) priority dogs. Runs after /api/sync-mcacc.
import { parseDetail, MCACC_GLOSSARY } from './_lib/mcacc-notes.js';
import { runSummaries } from './_lib/run-summaries.js';

export const config = { maxDuration: 300 };

const DETAIL_PREFIX = 'https://apps.pets.maricopa.gov/priority/Details/';

async function loadDetail(pet) {
  if (!pet.external_url?.startsWith(DETAIL_PREFIX)) throw new Error('unexpected shelter link');
  const res = await fetch(pet.external_url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EveryPetMatters/1.0)' },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`shelter page ${res.status}`);
  return parseDetail(await res.text());
}

export default function handler(req, res) {
  return runSummaries(req, res, { name: 'MCACC Priority', glossary: MCACC_GLOSSARY, loadDetail });
}
