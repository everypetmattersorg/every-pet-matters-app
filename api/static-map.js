export default async function handler(req, res) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return res.status(500).json({ error: 'GOOGLE_MAPS_API_KEY not configured' });

  const { lat, lng, zoom = 15, width = 600, height = 320, name } = req.query;
  if (!lat || !lng) return res.status(400).json({ error: 'lat and lng required' });

  const marker = `color:red|${lat},${lng}`;
  const label = name ? encodeURIComponent(name.substring(0, 1).toUpperCase()) : '';
  const markerParam = `color:red|label:${label}|${lat},${lng}`;

  const url = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${zoom}&size=${width}x${height}&markers=${markerParam}&key=${key}`;

  const upstream = await fetch(url);
  if (!upstream.ok) {
    return res.status(upstream.status).json({ error: 'Maps API error' });
  }

  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  const buffer = await upstream.arrayBuffer();
  res.send(Buffer.from(buffer));
}
