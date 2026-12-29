// Serves an OG-tag HTML page for a pet, used as the share URL for social media.
// Real users click the link, see the OG preview, and are taken to the full app.
export default async function handler(req, res) {
  const { id } = req.query;
  if (!id) return res.redirect('/PetDashboard');

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;

  let pet = null;
  if (supabaseUrl && supabaseKey) {
    try {
      const r = await fetch(
        `${supabaseUrl}/rest/v1/pets?id=eq.${encodeURIComponent(id)}&select=name,photo_url,breed,pet_type,source,rescue_name,description&limit=1`,
        { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` } }
      );
      const rows = await r.json();
      pet = rows?.[0] || null;
    } catch {}
  }

  // Deep link back into the SPA
  const spaUrl = `/PetDetails?id=${encodeURIComponent(id)}`;
  const canonicalUrl = `https://everypetmatters.org${spaUrl}`;

  const title = pet
    ? `${pet.name} is looking for a home — Every Pet Matters`
    : 'Every Pet Matters — Rescue & Transfer Search';

  const desc = pet
    ? (pet.description?.slice(0, 200) || `${pet.name} is a ${[pet.breed, pet.pet_type].filter(Boolean).join(' ')} available through ${pet.rescue_name || pet.source || 'a rescue'}.`)
    : 'Find adoptable pets from rescues and shelters across the network.';

  let siteOgImage = 'https://everypetmatters.org/images/e47a94797_every_pet_logos__1_.png';
  try {
    const sr = await fetch(
      `${supabaseUrl}/rest/v1/site_settings?id=eq.global&select=og_image_url&limit=1`,
      { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` } }
    );
    const srows = await sr.json();
    if (srows?.[0]?.og_image_url) siteOgImage = srows[0].og_image_url;
  } catch {}
  const image = pet?.photo_url || siteOgImage;

  const e = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // For all visitors: serve a lightweight page with OG tags + instant JS redirect to the SPA
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${e(title)}</title>
  <meta name="description" content="${e(desc)}"/>
  <meta property="og:type" content="website"/>
  <meta property="og:url" content="${e(canonicalUrl)}"/>
  <meta property="og:title" content="${e(title)}"/>
  <meta property="og:description" content="${e(desc)}"/>
  <meta property="og:image" content="${e(image)}"/>
  <meta property="og:image:width" content="1200"/>
  <meta property="og:image:height" content="630"/>
  <meta property="og:site_name" content="Every Pet Matters"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:title" content="${e(title)}"/>
  <meta name="twitter:description" content="${e(desc)}"/>
  <meta name="twitter:image" content="${e(image)}"/>
  <link rel="canonical" href="${e(canonicalUrl)}"/>
  <script>window.location.replace(${JSON.stringify(spaUrl)});</script>
</head>
<body>
  <p>Loading <a href="${e(spaUrl)}">${e(pet?.name || 'pet profile')}</a>…</p>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.status(200).send(html);
}
