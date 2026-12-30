import { supabase } from '@/api/supabaseClient';

// fetch() for our own /api routes: sends the signed-in user's token when there is one
export async function apiFetch(path, options = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  const headers = { ...options.headers };
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  return fetch(path, { ...options, headers });
}
