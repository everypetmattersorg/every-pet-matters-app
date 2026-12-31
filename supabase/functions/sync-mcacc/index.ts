import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS_HEADERS, runSync } from './sync.ts';

// The scheduled job (cron secret or a server key) or a signed-in admin
async function isAllowed(auth: string): Promise<boolean> {
  const token = auth.replace(/^Bearer /, '');
  if (!token) return false;
  const cronSecret = Deno.env.get('CRON_SECRET');
  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if ((cronSecret && token === cronSecret) || token === serviceKey) return true;
  // Another valid server key: only those can read this table
  const probe = await fetch(`${url}/rest/v1/api_usage?select=key&limit=1`, { headers: { apikey: token, Authorization: `Bearer ${token}` } });
  await probe.body?.cancel();
  if (probe.ok) return true;
  const db = createClient(url, serviceKey);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return false;
  const { data: profile } = await db.from('profiles').select('role').eq('id', data.user.id).single();
  return profile?.role === 'admin';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'POST only' }), { status: 405, headers: CORS_HEADERS });
  if (!(await isAllowed(req.headers.get('authorization') ?? ''))) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: CORS_HEADERS });
  }
  return runSync();
});
