// Triggers the Supabase Edge Function that does the actual scraping.
// Vercel cron fires this; it returns immediately while the edge function runs independently.
export default async function handler(req, res) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers['authorization'];
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  const edgeFnUrl = `${process.env.VITE_SUPABASE_URL}/functions/v1/sync-mcacc`;
  const secret = process.env.CRON_SECRET || '';

  // Fire-and-forget: don't await the body, just initiate the request.
  // The edge function runs independently on Deno Deploy.
  fetch(edgeFnUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${secret}`,
    },
  }).catch(err => console.error('sync-mcacc trigger error:', err));

  return res.status(200).json({ triggered: true, at: new Date().toISOString() });
}
