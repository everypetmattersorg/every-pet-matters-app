export default async function handler(req, res) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return res.status(500).json({ error: 'GOOGLE_MAPS_API_KEY not configured' });

  const { lat, lng, zoom = 15, width = 600, height = 320, name } = req.query;

  // Extract raw query string to support repeated `markers` params
  const rawQs = (req.url || '').split('?')[1] || '';
  const parts = rawQs.split('&');
  const markerParts = parts.filter(p => p.startsWith('markers='));
  const hasMultipleMarkers = markerParts.length > 0;

  const params = new URLSearchParams();
  params.set('size', `${width}x${height}`);
  params.set('zoom', String(zoom));
  params.set('key', key);

  if (lat && lng) {
    params.set('center', `${lat},${lng}`);
  } else {
    params.set('center', 'United States');
  }

  if (hasMultipleMarkers) {
    // Append each markers param individually (URLSearchParams.append handles repeats)
    for (const p of markerParts) {
      const val = decodeURIComponent(p.slice('markers='.length));
      params.append('markers', val);
    }
  } else if (lat && lng) {
    const label = name ? name.substring(0, 1).toUpperCase() : '';
    params.append('markers', `color:red|label:${label}|${lat},${lng}`);
  }

  const url = `https://maps.googleapis.com/maps/api/staticmap?${params}`;

  const upstream = await fetch(url);
  if (!upstream.ok) {
    return res.status(upstream.status).json({ error: 'Maps API error' });
  }

  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  const buffer = await upstream.arrayBuffer();
  res.send(Buffer.from(buffer));
}
