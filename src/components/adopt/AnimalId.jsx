// Shows the shelter's own animal ID after a pet's name, e.g. "supra - A5178045".
// MCACC only: other sources store internal keys in source_id.
export default function AnimalId({ pet }) {
  if (pet.source !== 'MCACC Priority' || !pet.source_id) return null;
  return <span style={{ textTransform: 'none' }}> - {pet.source_id}</span>;
}
