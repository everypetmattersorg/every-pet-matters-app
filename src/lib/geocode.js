import { loadGoogleMaps } from './googleMaps';

const cache = {};

export async function geocodeCityState(city, state) {
  if (!city && !state) return null;
  const query = [city, state].filter(Boolean).join(', ');
  if (cache[query]) return cache[query];

  try {
    await loadGoogleMaps();
    const geocoder = new window.google.maps.Geocoder();
    const result = await geocoder.geocode({ address: query + ', USA' });
    const loc = result?.results?.[0]?.geometry?.location;
    if (loc) {
      const coords = { lat: loc.lat(), lng: loc.lng() };
      cache[query] = coords;
      return coords;
    }
  } catch {
    // silently fail — map just won't show this marker
  }
  return null;
}

// Geocode an array of unique city/state pairs, returns a map of "city, state" -> {lat, lng}
export async function geocodeAll(pairs) {
  const unique = [...new Map(pairs.map(p => {
    const key = [p.city, p.state].filter(Boolean).join(', ').toLowerCase();
    return [key, p];
  })).values()];

  const results = await Promise.all(
    unique.map(async ({ city, state }) => {
      const key = [city, state].filter(Boolean).join(', ').toLowerCase();
      const coords = await geocodeCityState(city, state);
      return [key, coords];
    })
  );
  return Object.fromEntries(results.filter(([, v]) => v));
}
