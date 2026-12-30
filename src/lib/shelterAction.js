// County shelters whose animals are placed through an outside form, not our in-app application.
// Returns null for every other pet.
export function shelterAction(pet) {
  if (pet.source === 'MCACC Priority') {
    // Dogs the shelter says cannot go to foster link to their shelter page instead
    return pet.foster_status === 'not_allowed'
      ? { label: 'needs rescue partner', href: pet.external_url }
      : { label: 'apply to foster', href: 'https://dogfoster.org/' };
  }
  if (pet.source === 'PACC Rescue Portal') {
    return {
      label: 'interested in adopting or rescuing?',
      shortLabel: 'adopt or rescue',
      href: `https://pima-animal-care-center.app.transform.civicplus.com/forms/38289?animalid=${encodeURIComponent(pet.source_id)}`,
    };
  }
  return null;
}
