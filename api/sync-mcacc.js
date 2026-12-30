// Vercel cron fires this to run the Supabase Edge Function that does the actual scraping.
export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers['authorization'];
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;

  // Wait for the sync: work left running after the response is not guaranteed to finish
  try {
    const syncRes = await fetch(`${supabaseUrl}/functions/v1/sync-mcacc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });
    const text = await syncRes.text();
    if (!syncRes.ok) throw new Error(`edge function ${syncRes.status}: ${text.slice(0, 200)}`);
    return res.status(200).json(JSON.parse(text));
  } catch (err) {
    console.error('sync-mcacc error:', err.message);
    return res.status(502).json({ error: err.message });
  }
}
