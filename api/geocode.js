export default async function handler(req, res) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return res.status(500).json({ error: 'GOOGLE_MAPS_API_KEY not configured' });

  const { city, state } = req.query;
  if (!city && !state) return res.status(400).json({ error: 'city or state required' });

  const address = [city, state, 'USA'].filter(Boolean).join(', ');
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${key}`;
  const upstream = await fetch(url);
  if (!upstream.ok) return res.status(upstream.status).json({ error: 'Geocoding API error' });

  const data = await upstream.json();
  if (data.status !== 'OK' || !data.results?.length) {
    return res.status(200).json({ lat: null, lng: null });
  }

  const { lat, lng } = data.results[0].geometry.location;
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.status(200).json({ lat, lng });
}
