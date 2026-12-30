// Shows the shelter's own animal ID after a pet's name, e.g. "supra - A5178045".
// County shelters only: other sources store internal keys in source_id.
const SOURCES = ['MCACC Priority', 'PACC Rescue Portal'];

export default function AnimalId({ pet }) {
  if (!SOURCES.includes(pet.source) || !pet.source_id) return null;
  return <span style={{ textTransform: 'none' }}> - {pet.source_id}</span>;
}
