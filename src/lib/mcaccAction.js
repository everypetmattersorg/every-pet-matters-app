// Dogs on the MCACC priority list are placed through The Crazy Dog People, not our in-app form.
// Dogs the shelter says cannot go to foster link to their shelter page instead.
// Returns null for every other pet.
export function mcaccAction(pet) {
  if (pet.source !== 'MCACC Priority') return null;
  return pet.foster_status === 'not_allowed'
    ? { label: 'needs rescue partner', href: pet.external_url }
    : { label: 'apply to foster', href: 'https://dogfoster.org/' };
}
