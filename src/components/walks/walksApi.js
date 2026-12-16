import { supabase } from '@/api/supabaseClient';

export const BRAND = {
  green: '#0F3D1F',
  greenSoft: '#2B5242',
  orange: '#b1511d',
  orangeSoft: '#D3713C',
  cream: '#FAF5F0',
  tan: '#DEC0AA',
};

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function call(method, params, body, withAuth) {
  const headers = { 'Content-Type': 'application/json' };
  if (withAuth) {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  }
  const qs = params ? `?${new URLSearchParams(params)}` : '';
  const res = await fetch(`/api/walks${qs}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong. Please try again.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const walksApi = {
  program: (slug) => call('GET', { program: slug }),
  booking: (token) => call('GET', { token }),
  book: (payload) => call('POST', null, { action: 'book', ...payload }),
  checkin: (payload) => call('POST', null, { action: 'checkin', ...payload }),
  cancel: (token) => call('POST', null, { action: 'cancel', token }),
  admin: (slug, month) => call('GET', { program: slug, admin: '1', ...(month ? { month } : {}) }, null, true),
  adminAction: (slug, action, payload) => call('POST', null, { action, program: slug, ...payload }, true),
};

export function fmtTime(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${ap}` : `${h12}${ap}`;
}

export function parseDate(dateStr) {
  return new Date(`${dateStr}T12:00:00`);
}

export function fmtDate(dateStr, opts = { weekday: 'long', month: 'long', day: 'numeric' }) {
  return parseDate(dateStr).toLocaleDateString('en-US', opts);
}

// "Mon–Wed 9–11:30am & 1–3:30pm · Thu 9–11am"
export function hoursSummary(schedule) {
  const groups = [];
  for (let d = 0; d < 7; d++) {
    const sessions = schedule?.[String(d)] || [];
    if (!sessions.length) continue;
    const text = sessions.map(s => `${fmtTime(s.start)}–${fmtTime(s.end)}`).join(' & ');
    const last = groups[groups.length - 1];
    if (last && last.text === text && last.to === d - 1) last.to = d;
    else groups.push({ from: d, to: d, text });
  }
  return groups.map(g => {
    const short = (d) => DAY_NAMES[d].slice(0, 3);
    const days = g.from === g.to ? short(g.from) : `${short(g.from)}–${short(g.to)}`;
    return { days, text: g.text };
  });
}
