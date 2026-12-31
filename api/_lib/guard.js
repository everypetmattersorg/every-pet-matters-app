// Shared protection for public API routes: who is calling, and how often.
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

let client;
export function db() {
  client ||= createClient(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  return client;
}

// The signed-in Supabase user, or null
export async function getCaller(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token || token === 'undefined') return null;
  const { data, error } = await db().auth.getUser(token);
  return error ? null : data.user;
}

// Vercel's scheduled jobs, or a signed-in admin
export async function isAdminOrCron(req) {
  if (process.env.CRON_SECRET && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`) return true;
  const user = await getCaller(req);
  if (!user) return false;
  const { data } = await db().from('profiles').select('role').eq('id', user.id).single();
  return data?.role === 'admin';
}

// May this request sync this shelter? Scheduled jobs, admins, or the shelter's own account
export function ownsConnection(user, conn) {
  if (!user || !conn) return false;
  if (conn.user_profile_id) return conn.user_profile_id === user.id;
  return !!user.email && conn.contact_email?.toLowerCase() === user.email.toLowerCase();
}
export async function canSync(req, conn) {
  return (await isAdminOrCron(req)) || ownsConnection(await getCaller(req), conn);
}

// Visitors are counted by IP address, stored only as a hash
export function visitorKey(req) {
  const ip = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  return 'ip:' + createHash('sha256').update(ip).digest('hex').slice(0, 24);
}

// True while the caller is under `max` calls in the current window.
// If counting fails, visitors are refused and signed-in users are let through.
export async function underLimit(key, max, windowSeconds, { allowOnError = false } = {}) {
  const { data, error } = await db().rpc('hit_rate_limit', { p_key: key, p_window_seconds: windowSeconds });
  if (error) {
    console.error('rate limit check failed:', error.message);
    return allowOnError;
  }
  return data <= max;
}

export const HOUR = 3600;
export const DAY = 86400;

export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(s);

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Subjects must stay on one line
export const oneLine = (s, max = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
