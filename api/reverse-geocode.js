export default async function handler(req, res) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return res.status(500).json({ error: 'GOOGLE_MAPS_API_KEY not configured' });

  const { lat, lng } = req.query;
  if (![lat, lng].every((n) => /^-?\d{1,3}(\.\d+)?$/.test(String(n)))) return res.status(400).json({ error: 'lat and lng required' });

  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&result_type=locality|administrative_area_level_1&key=${key}`;
  const upstream = await fetch(url);
  if (!upstream.ok) return res.status(upstream.status).json({ error: 'Geocoding API error' });

  const data = await upstream.json();
  if (data.status !== 'OK' || !data.results?.length) {
    return res.status(200).json({ city: null, state: null });
  }

  let city = null, state = null;
  for (const component of data.results[0].address_components || []) {
    if (component.types.includes('locality')) city = component.long_name;
    if (component.types.includes('administrative_area_level_1')) state = component.short_name;
  }

  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.status(200).json({ city, state, lat: parseFloat(lat), lng: parseFloat(lng) });
}
