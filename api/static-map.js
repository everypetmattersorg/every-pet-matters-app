export default async function handler(req, res) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return res.status(500).json({ error: 'GOOGLE_MAPS_API_KEY not configured' });

  const { lat, lng, zoom = 15, width = 600, height = 320, name } = req.query;

  // Extract raw query string to support repeated `markers` params without
  // re-encoding the pipe/colon delimiters that Static Maps API requires.
  const rawQs = (req.url || '').split('?')[1] || '';
  const parts = rawQs.split('&');
  const rawMarkerParts = parts.filter(p => p.startsWith('markers='));

  // Build the base params (safe to encode)
  const center = (lat && lng) ? `${lat},${lng}` : 'United States';
  let url = `https://maps.googleapis.com/maps/api/staticmap?center=${encodeURIComponent(center)}&zoom=${zoom}&size=${width}x${height}&key=${key}`;

  if (rawMarkerParts.length > 0) {
    // Append marker params raw — the values are already correctly encoded by the client
    // but must NOT have their | and : characters double-encoded
    for (const p of rawMarkerParts) {
      const val = p.slice('markers='.length); // already percent-encoded from browser
      url += `&markers=${val}`;
    }
  } else if (lat && lng) {
    const label = name ? encodeURIComponent(name.substring(0, 1).toUpperCase()) : '';
    url += `&markers=color:red|label:${label}|${lat},${lng}`;
  }

  const upstream = await fetch(url);
  if (!upstream.ok) {
    console.error('Static Maps API error', upstream.status, url);
    return res.status(upstream.status).json({ error: 'Maps API error' });
  }

  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  const buffer = await upstream.arrayBuffer();
  res.send(Buffer.from(buffer));
}
