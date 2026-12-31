// Does a new lost or found report match someone's saved alert?
export function milesBetween(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const has = (n) => n !== null && n !== undefined && n !== '';

export function matchesAlert(pet, alert) {
  const wants = alert.status_filter || 'both';
  // Reports only say lost or found, so every "found" kind of alert matches a found pet
  if (wants === 'lost' && pet.status !== 'lost') return false;
  if (wants.startsWith('found') && pet.status !== 'found') return false;
  if (alert.pet_type && alert.pet_type !== 'any' && alert.pet_type !== pet.species) return false;
  if (alert.breed && pet.breed && !pet.breed.toLowerCase().includes(alert.breed.toLowerCase())) return false;
  if ([alert.latitude, alert.longitude, pet.latitude, pet.longitude].every(has)) {
    return milesBetween(+alert.latitude, +alert.longitude, +pet.latitude, +pet.longitude) <= Number(alert.radius_miles || 25);
  }
  return true;
}
