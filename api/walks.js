// Dog-walk volunteer booking API (one function to stay under the Vercel Hobby limit).
//
// GET  ?program=slug                 public page data (no contact info)
// GET  ?token=uuid                   one booking, for the volunteer's check-in / cancel page
// GET  ?program=slug&admin=1         staff data (Authorization: Bearer <supabase access token>)
// GET  ?cron=1                       daily job: tomorrow's reminders + today's "which dogs?" follow-ups
// POST {action:'book'|'checkin'|'cancel', ...}
// POST {action:'admin_*', program, ...}  staff actions (Authorization header required)
//
// Env: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, FROM_EMAIL,
//      TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER (texts are skipped if unset),
//      PUBLIC_SITE_URL (optional, for links in messages), CRON_SECRET (optional).

import { Resend } from 'resend';
import { visitorKey, underLimit, HOUR } from './_lib/guard.js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';

// ─── Supabase REST (service role) ────────────────────────────────────────────
async function sb(method, path, body, prefer) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`Supabase ${method} ${path.split('?')[0]} ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}
const q = encodeURIComponent;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ─── Time helpers (all walk dates/times are local to the program's timezone) ─
function localNow(tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map(p => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekday = (dateStr) => new Date(`${dateStr}T12:00:00Z`).getUTCDay();
const toMinutes = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
function fmtTime(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${ap}` : `${h12} ${ap}`;
}
function fmtDate(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}
const monthStart = (dateStr) => `${dateStr.slice(0, 7)}-01`;
const placeName = (p) => p.place_name || p.name;
const sessionHours = (s) => Math.round(((toMinutes(s.end) - toMinutes(s.start)) / 60) * 100) / 100;

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

// ─── Messaging ───────────────────────────────────────────────────────────────
async function sendText(to, body) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: tok, TWILIO_FROM_NUMBER: from } = process.env;
  if (!sid || !tok || !from || !to) return { skipped: true };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${tok}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  if (!res.ok) console.error('twilio error', res.status, (await res.text()).slice(0, 300));
  return { ok: res.ok };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function sendEmail(to, subject, lines, button) {
  if (!process.env.RESEND_API_KEY || !to || (Array.isArray(to) && !to.length)) return { skipped: true };
  const html = `
  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;background:#FAF5F0;">
    <div style="background:#0F3D1F;padding:24px 28px;"><h1 style="color:#DEC0AA;font-size:20px;margin:0;">${esc(subject)}</h1></div>
    <div style="background:#fff;padding:28px;border:1px solid #DEC0AA;border-top:none;font-size:16px;line-height:1.6;color:#292524;">
      ${lines.map(l => `<p style="margin:0 0 14px;">${esc(l)}</p>`).join('')}
      ${button ? `<p style="margin:22px 0 0;"><a href="${esc(button.url)}" style="display:inline-block;background:#b1511d;color:#fff;font-weight:700;padding:14px 24px;border-radius:999px;text-decoration:none;">${esc(button.label)}</a></p>` : ''}
    </div>
    <div style="text-align:center;padding:14px;color:#a8a29e;font-size:12px;">sent by Every Pet Matters</div>
  </div>`;
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: FROM_EMAIL, to: Array.isArray(to) ? to : [to], subject, html, text: [...lines, button ? `${button.label}: ${button.url}` : ''].join('\n\n'),
    });
    if (error) console.error('resend error', error);
    return { ok: !error };
  } catch (e) {
    console.error('resend error', e);
    return { ok: false };
  }
}

function siteUrl(req) {
  if (process.env.PUBLIC_SITE_URL) return process.env.PUBLIC_SITE_URL.replace(/\/$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}
const bookingLink = (req, token) => `${siteUrl(req)}/WalkCheckIn?t=${token}`;

// ─── Data loaders ────────────────────────────────────────────────────────────
async function getProgram(slug) {
  const rows = await sb('GET', `walk_programs?slug=eq.${q(slug || 'snowflake-aco')}&select=*`);
  if (!rows?.length) throw new HttpError(404, 'Walk program not found');
  return rows[0];
}
const sessionsFor = (program, dateStr) => program.schedule?.[String(weekday(dateStr))] || [];

function publicProgram(p) {
  return {
    id: p.id, slug: p.slug, name: p.name, place_name: placeName(p), memo: p.memo, address: p.address, timezone: p.timezone,
    schedule: p.schedule, booking_window_days: p.booking_window_days,
    waiver_text: p.waiver_text, waiver_version: p.waiver_version,
  };
}

async function publicData(program) {
  const tz = program.timezone;
  const now = localNow(tz);
  const end = addDays(now.date, program.booking_window_days);
  const weekAgo = addDays(now.date, -6);
  const mStart = monthStart(now.date);
  const from = weekAgo < mStart ? weekAgo : mStart;

  const [dogs, bookings] = await Promise.all([
    sb('GET', `walk_dogs?program_id=eq.${program.id}&active=eq.true&select=id,name,photo_url,notes,breed,sex,age_text,size&order=sort_order.asc,name.asc`),
    sb('GET', `walk_bookings?program_id=eq.${program.id}&walk_date=gte.${from}&walk_date=lte.${end}&status=neq.cancelled&select=walk_date,session_key,status,dog_ids,requested_dog_ids,hours,start_time,end_time`),
  ]);

  const dogName = Object.fromEntries(dogs.map(d => [d.id, d.name]));
  const lastWalked = {};
  for (const b of bookings) for (const id of b.dog_ids || []) {
    if (!lastWalked[id] || b.walk_date > lastWalked[id]) lastWalked[id] = b.walk_date;
  }

  const sessions = [];
  for (let i = 0; i <= program.booking_window_days; i++) {
    const date = addDays(now.date, i);
    for (const s of sessionsFor(program, date)) {
      if (i === 0 && toMinutes(s.end) <= now.minutes) continue; // already over
      const here = bookings.filter(b => b.walk_date === date && b.session_key === s.key);
      const picks = {};
      for (const b of here) for (const id of b.requested_dog_ids || []) if (dogName[id]) picks[id] = (picks[id] || 0) + 1;
      sessions.push({
        date, key: s.key, label: s.label, start: s.start, end: s.end, capacity: s.capacity ?? null,
        booked: here.length,
        picks,
      });
    }
  }

  const recent = bookings
    .filter(b => b.walk_date >= weekAgo && b.walk_date <= now.date && (b.dog_ids?.length))
    .sort((a, b) => (a.walk_date < b.walk_date ? 1 : -1))
    .map(b => ({ date: b.walk_date, dogs: b.dog_ids.map(id => dogName[id]).filter(Boolean) }))
    .filter(r => r.dogs.length);

  const monthDone = bookings.filter(b => b.walk_date >= mStart && b.walk_date <= now.date && b.hours != null);
  return {
    program: publicProgram(program),
    today: now.date,
    dogs: dogs.map(d => ({ ...d, last_walked: lastWalked[d.id] || null, walked_today: lastWalked[d.id] === now.date })),
    sessions,
    recent,
    month: {
      hours: Math.round(monthDone.reduce((t, b) => t + Number(b.hours || 0), 0) * 10) / 10,
      walks: monthDone.length,
      dogs_walked: monthDone.reduce((t, b) => t + (b.dog_ids?.length || 0), 0),
    },
  };
}

async function bookingByToken(token) {
  if (!/^[0-9a-f-]{36}$/i.test(String(token || ''))) throw new HttpError(404, 'Link not found');
  const rows = await sb('GET', `walk_bookings?token=eq.${q(token)}&select=*,walk_volunteers(id,name,email,phone,sms_opt_in),walk_programs(*)`);
  if (!rows?.length) throw new HttpError(404, 'Link not found');
  return rows[0];
}

async function volunteerMonthHours(volunteerId, dateStr) {
  const rows = await sb('GET', `walk_bookings?volunteer_id=eq.${volunteerId}&walk_date=gte.${monthStart(dateStr)}&walk_date=lte.${dateStr}&status=neq.cancelled&hours=not.is.null&select=hours`);
  return Math.round(rows.reduce((t, r) => t + Number(r.hours || 0), 0) * 10) / 10;
}

// ─── Public actions ──────────────────────────────────────────────────────────
async function book(req, body) {
  const program = await getProgram(body.program);
  const name = String(body.name || '').trim().slice(0, 120);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
  const wantsText = !!body.sms_opt_in;
  const phone = body.phone ? normalizePhone(body.phone) : null;

  if (name.length < 2) throw new HttpError(400, 'Please type your name.');
  if (!isEmail(email)) throw new HttpError(400, 'Please check your email address.');
  if (body.phone && !phone) throw new HttpError(400, 'Please type a 10-digit phone number, like 928-555-1234.');
  if (wantsText && !phone) throw new HttpError(400, 'Please add your phone number to get text reminders.');
  if (!body.waiver_agree) throw new HttpError(400, 'Please read and agree to the waiver.');
  const signature = String(body.waiver_signature || '').trim();
  if (signature.length < 2) throw new HttpError(400, 'Please type your full name to sign the waiver.');

  const tz = program.timezone;
  const now = localNow(tz);
  const date = String(body.walk_date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < now.date || date > addDays(now.date, program.booking_window_days)) {
    throw new HttpError(400, 'Please pick a day from the calendar.');
  }
  const session = sessionsFor(program, date).find(s => s.key === body.session_key);
  if (!session) throw new HttpError(400, 'That time is not open for walks. Please pick another.');
  if (date === now.date && toMinutes(session.end) <= now.minutes) throw new HttpError(400, 'That time has already passed today.');

  if (session.capacity) {
    const taken = await sb('GET', `walk_bookings?program_id=eq.${program.id}&walk_date=eq.${date}&session_key=eq.${q(session.key)}&status=neq.cancelled&select=id`);
    if (taken.length >= session.capacity) throw new HttpError(409, 'Sorry, that time just filled up. Please pick another time.');
  }

  const activeDogs = await sb('GET', `walk_dogs?program_id=eq.${program.id}&active=eq.true&select=id,name`);
  const dogById = Object.fromEntries(activeDogs.map(d => [d.id, d.name]));
  const requested = [...new Set(Array.isArray(body.requested_dog_ids) ? body.requested_dog_ids : [])].filter(id => dogById[id]).slice(0, 10);
  const requestedNames = requested.map(id => dogById[id]);

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || null;
  const volunteerFields = {
    name, email, sms_opt_in: wantsText && !!phone,
    ...(phone ? { phone } : {}),
    waiver_accepted_at: new Date().toISOString(), waiver_version: program.waiver_version,
    waiver_signature: signature.slice(0, 120), waiver_ip: ip,
  };
  const existing = await sb('GET', `walk_volunteers?program_id=eq.${program.id}&email=eq.${q(email)}&select=id`);
  let volunteerId;
  if (existing.length) {
    volunteerId = existing[0].id;
    await sb('PATCH', `walk_volunteers?id=eq.${volunteerId}`, volunteerFields, 'return=minimal');
  } else {
    const [v] = await sb('POST', 'walk_volunteers', { program_id: program.id, ...volunteerFields }, 'return=representation');
    volunteerId = v.id;
  }

  let booking;
  try {
    [booking] = await sb('POST', 'walk_bookings', {
      program_id: program.id, volunteer_id: volunteerId, walk_date: date,
      session_key: session.key, start_time: session.start, end_time: session.end,
      requested_dog_ids: requested,
    }, 'return=representation');
  } catch (e) {
    if (e.status === 409) throw new HttpError(409, 'You are already signed up for that time.');
    throw e;
  }

  const when = `${fmtDate(date)}, ${fmtTime(session.start)}–${fmtTime(session.end)}`;
  const link = bookingLink(req, booking.token);
  const first = name.split(/\s+/)[0];
  await Promise.all([
    sendEmail(email, `You're signed up to walk dogs — ${fmtDate(date)}`, [
      `Hi ${first}, thank you for signing up to walk dogs at ${placeName(program)}!`,
      `When: ${when}`,
      ...(requestedNames.length ? [`Dogs you'd like to walk: ${requestedNames.join(', ')}. Staff will do their best, but a dog may be adopted or unavailable that day.`] : []),
      ...(program.address ? [`Where: ${program.address}`] : []),
      ...(program.memo ? [program.memo] : []),
      `Can't make it? Use the button below to cancel. After your walk, use the same link to tell us which dogs you walked.`,
    ], { label: 'My walk', url: link }),
    volunteerFields.sms_opt_in
      ? sendText(phone, `Every Pet Matters: You're signed up to walk dogs ${when}. Cancel or check in: ${link} Reply STOP to stop texts.`)
      : null,
    sendEmail(program.notify_emails, `New dog walker: ${name} — ${fmtDate(date)} ${session.label}`, [
      `${name} signed up for ${when}.`,
      `Email: ${email}${phone ? ` · Phone: ${phone}` : ''}`,
      ...(requestedNames.length ? [`Would like to walk: ${requestedNames.join(', ')}`] : []),
      `Waiver signed as "${signature}".`,
    ]),
  ]);

  return { ok: true, token: booking.token, when, dogs: requestedNames };
}

async function checkin(body) {
  const b = await bookingByToken(body.token);
  if (b.status === 'cancelled') throw new HttpError(400, 'This walk was cancelled.');
  const now = localNow(b.walk_programs.timezone);
  if (b.walk_date > now.date) throw new HttpError(400, 'You can tell us which dogs you walked after your walk day.');

  const dogs = await sb('GET', `walk_dogs?program_id=eq.${b.program_id}&select=id`);
  const valid = new Set(dogs.map(d => d.id));
  const dogIds = (Array.isArray(body.dog_ids) ? body.dog_ids : []).filter(id => valid.has(id));
  const other = String(body.dogs_other || '').trim().slice(0, 300) || null;
  if (!dogIds.length && !other) throw new HttpError(400, 'Please tap the dogs you walked.');
  let hours = Number(body.hours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 8) throw new HttpError(400, 'Please pick about how long you walked.');
  hours = Math.round(hours * 4) / 4;

  await sb('PATCH', `walk_bookings?id=eq.${b.id}`, {
    dog_ids: dogIds, dogs_other: other, hours, status: 'completed', checked_in_at: new Date().toISOString(),
  }, 'return=minimal');
  return { ok: true, month_hours: await volunteerMonthHours(b.volunteer_id, now.date) };
}

async function cancel(body) {
  const b = await bookingByToken(body.token);
  if (b.status !== 'booked') throw new HttpError(400, 'This walk can no longer be cancelled.');
  await sb('PATCH', `walk_bookings?id=eq.${b.id}`, { status: 'cancelled' }, 'return=minimal');
  const p = b.walk_programs;
  await sendEmail(p.notify_emails, `Walk cancelled: ${b.walk_volunteers?.name} — ${fmtDate(b.walk_date)}`, [
    `${b.walk_volunteers?.name} cancelled their walk on ${fmtDate(b.walk_date)} at ${fmtTime(b.start_time.slice(0, 5))}.`,
  ]);
  return { ok: true };
}

async function bookingView(token) {
  const b = await bookingByToken(token);
  const p = b.walk_programs;
  const now = localNow(p.timezone);
  const keepIds = [...(b.dog_ids || []), ...(b.requested_dog_ids || [])];
  const dogs = await sb('GET', `walk_dogs?program_id=eq.${b.program_id}&or=(active.eq.true,id.in.(${keepIds.join(',') || '00000000-0000-0000-0000-000000000000'}))&select=id,name,photo_url&order=sort_order.asc,name.asc`);
  const session = sessionsFor(p, b.walk_date).find(s => s.key === b.session_key);
  return {
    program: { slug: p.slug, name: p.name, address: p.address, memo: p.memo },
    booking: {
      walk_date: b.walk_date, session_key: b.session_key, label: session?.label || '',
      start: b.start_time.slice(0, 5), end: b.end_time.slice(0, 5), status: b.status,
      dog_ids: b.dog_ids, requested_dog_ids: b.requested_dog_ids || [], dogs_other: b.dogs_other, hours: b.hours,
      default_hours: sessionHours({ start: b.start_time, end: b.end_time }),
      can_check_in: b.walk_date <= now.date && b.status !== 'cancelled',
      can_cancel: b.status === 'booked' && (b.walk_date > now.date || (b.walk_date === now.date && toMinutes(b.start_time) > now.minutes)),
    },
    volunteer: { first_name: String(b.walk_volunteers?.name || '').split(/\s+/)[0] },
    dogs,
    month_hours: await volunteerMonthHours(b.volunteer_id, now.date),
  };
}

// ─── Daily cron: reminders for tomorrow + follow-ups for today ───────────────
async function runCron(req) {
  const programs = await sb('GET', 'walk_programs?select=*');
  const out = [];
  for (const p of programs) {
    const now = localNow(p.timezone);
    const tomorrow = addDays(now.date, 1);
    const sel = 'select=*,walk_volunteers(name,email,phone,sms_opt_in)';
    const [toRemind, toFollow] = await Promise.all([
      sb('GET', `walk_bookings?program_id=eq.${p.id}&walk_date=eq.${tomorrow}&status=eq.booked&reminder_sent_at=is.null&${sel}`),
      sb('GET', `walk_bookings?program_id=eq.${p.id}&walk_date=gte.${addDays(now.date, -2)}&walk_date=lte.${now.date}&status=eq.booked&followup_sent_at=is.null&${sel}`),
    ]);
    const place = placeName(p);

    for (const b of toRemind) {
      const v = b.walk_volunteers || {};
      const first = String(v.name || '').split(/\s+/)[0];
      const when = `tomorrow (${fmtDate(b.walk_date)}) ${fmtTime(b.start_time.slice(0, 5))}–${fmtTime(b.end_time.slice(0, 5))}`;
      const link = bookingLink(req, b.token);
      await Promise.all([
        v.sms_opt_in ? sendText(v.phone, `Hi ${first}! Reminder: dog walking at ${place} ${when}. Can't make it? ${link}`) : null,
        sendEmail(v.email, `Reminder: dog walking tomorrow`, [`Hi ${first}! Just a reminder you're walking dogs at ${place} ${when}.`, ...(p.memo ? [p.memo] : []), `Can't make it? Please cancel so someone else can take the spot.`], { label: 'My walk', url: link }),
      ]);
      await sb('PATCH', `walk_bookings?id=eq.${b.id}`, { reminder_sent_at: new Date().toISOString() }, 'return=minimal');
    }

    for (const b of toFollow) {
      if (b.walk_date === now.date && toMinutes(b.end_time) > now.minutes) continue; // session not over yet
      const v = b.walk_volunteers || {};
      const first = String(v.name || '').split(/\s+/)[0];
      const link = bookingLink(req, b.token);
      await Promise.all([
        v.sms_opt_in ? sendText(v.phone, `Thank you for walking dogs at ${place}, ${first}! Which dogs did you walk? Tap here: ${link}`) : null,
        sendEmail(v.email, `Which dogs did you walk?`, [`Thank you for walking dogs at ${place}, ${first}!`, `Please tap the button and pick the dogs you walked. It takes 10 seconds and helps us make sure every dog gets out.`], { label: 'Pick the dogs I walked', url: link }),
      ]);
      await sb('PATCH', `walk_bookings?id=eq.${b.id}`, { followup_sent_at: new Date().toISOString() }, 'return=minimal');
    }
    let shelterluv = null;
    if (await shelterLuvKey(p)) {
      try { shelterluv = await syncShelterLuv(p); } catch (e) { shelterluv = { error: e.message }; }
    }
    out.push({ program: p.slug, reminders: toRemind.length, followups: toFollow.length, shelterluv });
  }
  return { ok: true, programs: out };
}

// ─── Staff (admin) ───────────────────────────────────────────────────────────
async function requireAdmin(req, program) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Please log in.');
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new HttpError(401, 'Please log in again.');
  const user = await r.json();
  const [profile] = await sb('GET', `profiles?id=eq.${user.id}&select=role`);
  const email = String(user.email || '').toLowerCase();
  const allowed = profile?.role === 'admin' || (program.admin_emails || []).map(e => e.toLowerCase()).includes(email);
  if (!allowed) throw new HttpError(403, 'Your account is not set up as staff for this program.');
  return user;
}

async function adminData(program, query) {
  const now = localNow(program.timezone);
  const month = /^\d{4}-\d{2}$/.test(query.month || '') ? query.month : now.date.slice(0, 7);
  const from = `${month}-01`;
  const to = addDays(addDays(from, 32).slice(0, 7) + '-01', -1);
  const upcomingTo = addDays(now.date, program.booking_window_days);
  const [dogs, volunteers, bookings, secrets] = await Promise.all([
    sb('GET', `walk_dogs?program_id=eq.${program.id}&select=*&order=active.desc,sort_order.asc,name.asc`),
    sb('GET', `walk_volunteers?program_id=eq.${program.id}&select=id,name,email,phone,sms_opt_in,waiver_accepted_at,waiver_version,waiver_signature,created_date&order=name.asc`),
    sb('GET', `walk_bookings?program_id=eq.${program.id}&or=(and(walk_date.gte.${from},walk_date.lte.${to}),and(walk_date.gte.${now.date},walk_date.lte.${upcomingTo}))&select=id,volunteer_id,walk_date,session_key,start_time,end_time,status,dog_ids,requested_dog_ids,dogs_other,hours,checked_in_at&order=walk_date.asc,start_time.asc`),
    sb('GET', `walk_program_secrets?program_id=eq.${program.id}&select=shelterluv_api_key`),
  ]);
  const hoursBy = {};
  for (const b of bookings) {
    if (b.walk_date < from || b.walk_date > to || b.status === 'cancelled') continue;
    const h = (hoursBy[b.volunteer_id] ||= { walks: 0, hours: 0, dogs: 0 });
    h.walks += 1; h.hours += Number(b.hours || 0); h.dogs += b.dog_ids?.length || 0;
  }
  return {
    program, today: now.date, month, dogs, volunteers: volunteers.map(v => ({ ...v, month: hoursBy[v.id] || { walks: 0, hours: 0, dogs: 0 } })),
    bookings,
    shelterluv: {
      connected: !!(secrets[0]?.shelterluv_api_key || program.shelter_connection_id),
      own_key: !!secrets[0]?.shelterluv_api_key,
      key_hint: secrets[0]?.shelterluv_api_key ? `…${secrets[0].shelterluv_api_key.slice(-4)}` : null,
      synced_at: program.shelterluv_synced_at, dog_count: program.shelterluv_dog_count, error: program.shelterluv_error,
    },
  };
}

// ─── ShelterLuv ──────────────────────────────────────────────────────────────
// Dogs in these statuses start hidden; staff can show them on the Dogs tab.
// Stray hold dogs CAN be walked, so they are shown. (Walk dogs live only in
// walk_dogs; the Adopt page and transfer search read the pets table, which is
// filled separately from the shelter connection's adoptable statuses.)
const HOLD_STATUS = /quarantine|bite|isolation|medical|(?<!stray\s)hold/i;

async function shelterLuvKey(program) {
  const [secret] = await sb('GET', `walk_program_secrets?program_id=eq.${program.id}&select=shelterluv_api_key`);
  if (secret?.shelterluv_api_key) return secret.shelterluv_api_key;
  if (program.shelter_connection_id) {
    const [conn] = await sb('GET', `shelter_connections?id=eq.${program.shelter_connection_id}&select=api_key`);
    if (conn?.api_key) return conn.api_key;
  }
  return null;
}

async function fetchShelterLuv(apiKey, offset, limit) {
  const r = await fetch(`https://www.shelterluv.com/api/v1/animals?status_type=in%20custody&offset=${offset}&limit=${limit}`, { headers: { 'X-Api-Key': apiKey } });
  if (r.status === 401 || r.status === 403) throw new HttpError(400, 'ShelterLuv did not accept that API key. Please check it and try again.');
  if (!r.ok) throw new HttpError(502, `ShelterLuv is not answering right now (error ${r.status}). Please try again later.`);
  return r.json();
}

function ageText(months) {
  const m = Number(months);
  if (!Number.isFinite(m) || m <= 0) return null;
  if (m < 12) return `${m} mo`;
  const y = Math.floor(m / 12);
  return `${y} yr${y === 1 ? '' : 's'}`;
}

async function syncShelterLuv(program) {
  const apiKey = await shelterLuvKey(program);
  if (!apiKey) throw new HttpError(400, 'Add your ShelterLuv API key first.');
  try {
    const animals = [];
    for (let offset = 0; offset < 3000; offset += 100) {
      const d = await fetchShelterLuv(apiKey, offset, 100);
      animals.push(...(d.animals || []));
      if (!d.has_more || !(d.animals || []).length) break;
    }
    const dogs = animals.filter(a => String(a.Type || '').toLowerCase() === 'dog');
    const existing = await sb('GET', `walk_dogs?program_id=eq.${program.id}&shelterluv_id=not.is.null&select=shelterluv_id,shelterluv_status`);
    const prev = Object.fromEntries(existing.map(d => [d.shelterluv_id, d.shelterluv_status]));

    const base = (a) => ({
      program_id: program.id,
      shelterluv_id: String(a['Internal-ID'] || a.ID),
      name: String(a.Name || 'Unnamed').trim(),
      photo_url: a.CoverPhoto || (Array.isArray(a.Photos) ? a.Photos[0] : null) || null,
      breed: [a.Breed, a.SecondaryBreed].filter(Boolean).join(' / ') || null,
      sex: a.Sex || null,
      age_text: ageText(a.Age),
      size: a.Size || null,
      shelterluv_status: String(a.Status || '').trim() || null,
    });
    // New dogs (and dogs back in custody) get active set; staff's show/hide choice is kept for the rest.
    const withActive = [];
    const keepActive = [];
    for (const a of dogs) {
      const row = base(a);
      if (!(row.shelterluv_id in prev) || prev[row.shelterluv_id] === 'Not in custody') {
        withActive.push({ ...row, active: !HOLD_STATUS.test(row.shelterluv_status || '') });
      } else {
        keepActive.push(row);
      }
    }
    const upsert = (rows) => rows.length && sb('POST', 'walk_dogs?on_conflict=program_id,shelterluv_id', rows, 'resolution=merge-duplicates,return=minimal');
    await upsert(withActive);
    await upsert(keepActive);

    const ids = dogs.map(a => `"${String(a['Internal-ID'] || a.ID).replace(/"/g, '')}"`).join(',');
    await sb('PATCH', `walk_dogs?program_id=eq.${program.id}&shelterluv_id=not.is.null${ids ? `&shelterluv_id=not.in.(${ids})` : ''}`,
      { active: false, shelterluv_status: 'Not in custody' }, 'return=minimal');
    await sb('PATCH', `walk_programs?id=eq.${program.id}`,
      { shelterluv_synced_at: new Date().toISOString(), shelterluv_dog_count: dogs.length, shelterluv_error: null }, 'return=minimal');
    return { ok: true, dogs: dogs.length, new_dogs: withActive.filter(r => !(r.shelterluv_id in prev)).length };
  } catch (e) {
    await sb('PATCH', `walk_programs?id=eq.${program.id}`, { shelterluv_error: String(e.message).slice(0, 300) }, 'return=minimal').catch(() => {});
    throw e;
  }
}

// Validate the hours editor's output. Existing session keys are kept so booked
// walks still line up; new sessions get a key from their start time.
function cleanSchedule(input, previous) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Walk hours are invalid.');
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const out = {};
  for (const [day, sessions] of Object.entries(input)) {
    if (!/^[0-6]$/.test(day)) throw new HttpError(400, 'Walk hours are invalid.');
    if (!Array.isArray(sessions) || !sessions.length) continue;
    const prevKeys = new Set((previous?.[day] || []).map(s => s.key));
    const used = new Set();
    out[day] = sessions.map(s => {
      const label = String(s.label || '').trim().slice(0, 40);
      const start = String(s.start || '').slice(0, 5);
      const end = String(s.end || '').slice(0, 5);
      if (!label || !hhmm.test(start) || !hhmm.test(end)) throw new HttpError(400, 'Every walk time needs a name, a start, and an end.');
      if (end <= start) throw new HttpError(400, `"${label}" ends before it starts.`);
      const cap = s.capacity === null || s.capacity === '' || s.capacity === undefined ? null : Math.round(Number(s.capacity));
      if (cap !== null && !(cap >= 1 && cap <= 50)) throw new HttpError(400, 'Walkers max must be 1–50, or empty for no limit.');
      let key = prevKeys.has(s.key) && !used.has(s.key) ? s.key : `s${start.replace(':', '')}`;
      while (used.has(key)) key += 'x';
      used.add(key);
      return { key, label, start, end, capacity: cap };
    }).sort((a, b) => (a.start < b.start ? -1 : 1));
  }
  return out;
}

async function adminAction(req, body) {
  const program = await getProgram(body.program);
  await requireAdmin(req, program);
  switch (body.action) {
    case 'admin_update_program': {
      const allowed = ['name', 'place_name', 'memo', 'address', 'waiver_text', 'notify_emails', 'admin_emails', 'schedule', 'booking_window_days'];
      const patch = Object.fromEntries(Object.entries(body.patch || {}).filter(([k]) => allowed.includes(k)));
      if (patch.waiver_text && patch.waiver_text !== program.waiver_text) patch.waiver_version = program.waiver_version + 1;
      if ('schedule' in patch) patch.schedule = cleanSchedule(patch.schedule, program.schedule);
      if ('booking_window_days' in patch) {
        const n = Math.round(Number(patch.booking_window_days));
        if (!(n >= 1 && n <= 90)) throw new HttpError(400, 'Sign-up window must be 1–90 days.');
        patch.booking_window_days = n;
      }
      if ('name' in patch) { patch.name = String(patch.name || '').trim().slice(0, 120); if (!patch.name) throw new HttpError(400, 'Page title is required.'); }
      if ('place_name' in patch) patch.place_name = String(patch.place_name || '').trim().slice(0, 120) || null;
      if ('memo' in patch) patch.memo = String(patch.memo || '').trim().slice(0, 2000) || null;
      for (const k of ['notify_emails', 'admin_emails']) if (k in patch) patch[k] = (patch[k] || []).map(e => String(e).trim().toLowerCase()).filter(isEmail);
      patch.updated_date = new Date().toISOString();
      await sb('PATCH', `walk_programs?id=eq.${program.id}`, patch, 'return=minimal');
      return { ok: true };
    }
    case 'admin_save_dog': {
      const d = body.dog || {};
      const row = { name: String(d.name || '').trim(), notes: d.notes || null, photo_url: d.photo_url || null, active: d.active !== false };
      if (!row.name) throw new HttpError(400, 'Dog name is required.');
      if (d.id) await sb('PATCH', `walk_dogs?id=eq.${q(d.id)}&program_id=eq.${program.id}`, row, 'return=minimal');
      else await sb('POST', 'walk_dogs', { program_id: program.id, ...row }, 'return=minimal');
      return { ok: true };
    }
    case 'admin_set_booking_status': {
      if (!['booked', 'cancelled', 'completed', 'no_show'].includes(body.status)) throw new HttpError(400, 'Bad status');
      await sb('PATCH', `walk_bookings?id=eq.${q(body.booking_id)}&program_id=eq.${program.id}`, { status: body.status }, 'return=minimal');
      if (body.status === 'cancelled') {
        const rows = await sb('GET', `walk_bookings?id=eq.${q(body.booking_id)}&select=walk_date,start_time,token,walk_volunteers(name,email)`);
        const booking = rows?.[0];
        const vol = booking?.walk_volunteers;
        if (vol?.email) {
          const dateStr = fmtDate(booking.walk_date);
          const timeStr = booking.start_time ? fmtTime(booking.start_time.slice(0, 5)) : null;
          const when = timeStr ? `${dateStr} at ${timeStr}` : dateStr;
          await sendEmail(vol.email, `Your dog walk on ${dateStr} has been cancelled`, [
            `Hi ${vol.name?.split(' ')[0] || vol.name || 'there'},`,
            `Your upcoming dog walk on ${when} at ${program.shelter_name || program.name} has been cancelled by the coordinator.`,
            `If you have questions or would like to reschedule, please contact us at friendsofsnowflakeas@gmail.com.`,
            `Thank you for supporting your local shelter and rescue!`,
          ]);
        }
      }
      return { ok: true };
    }
    case 'admin_sync_shelterluv':
      return syncShelterLuv(program);
    case 'admin_set_shelterluv_key': {
      const key = String(body.api_key || '').trim();
      if (key.length < 10 || /\s/.test(key)) throw new HttpError(400, 'That does not look like a ShelterLuv API key.');
      await fetchShelterLuv(key, 0, 1); // throws a friendly error if the key is wrong
      await sb('POST', 'walk_program_secrets?on_conflict=program_id',
        { program_id: program.id, shelterluv_api_key: key, updated_date: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
      return syncShelterLuv(program);
    }
    case 'admin_remove_shelterluv_key':
      await sb('DELETE', `walk_program_secrets?program_id=eq.${program.id}`, undefined, 'return=minimal');
      await sb('PATCH', `walk_programs?id=eq.${program.id}`, { shelterluv_error: null }, 'return=minimal');
      return { ok: true };
    default:
      throw new HttpError(400, 'Unknown action');
  }
}

// ─── Handler ─────────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!SUPABASE_URL || !SUPABASE_KEY) throw new HttpError(500, 'Server is missing SUPABASE_SERVICE_ROLE_KEY');
    const query = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);

    if (req.method === 'GET') {
      if (query.cron || /vercel-cron/i.test(String(req.headers['user-agent'] || ''))) {
        if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) throw new HttpError(401, 'Unauthorized');
        return res.status(200).json(await runCron(req));
      }
      if (query.token) return res.status(200).json(await bookingView(query.token));
      const program = await getProgram(query.program);
      if (query.admin) {
        await requireAdmin(req, program);
        return res.status(200).json(await adminData(program, query));
      }
      return res.status(200).json(await publicData(program));
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      // Each booking sends an email and maybe a text
      if (body.action === 'book' && !(await underLimit(`walk:${visitorKey(req)}`, 20, HOUR, { allowOnError: true }))) throw new HttpError(429, 'Too many sign-ups from this connection. Please try again later.');
      if (body.action === 'book') return res.status(200).json(await book(req, body));
      if (body.action === 'checkin') return res.status(200).json(await checkin(body));
      if (body.action === 'cancel') return res.status(200).json(await cancel(body));
      if (String(body.action || '').startsWith('admin_')) return res.status(200).json(await adminAction(req, body));
      throw new HttpError(400, 'Unknown action');
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error('walks api error:', err);
    return res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? 'Something went wrong. Please try again.' : err.message });
  }
}
