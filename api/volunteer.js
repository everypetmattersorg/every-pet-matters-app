// Volunteer sign-ups. Works for visitors who are not signed in, so everything is checked here.
// GET  ?token=...                        the invitation behind a link
// POST { action: 'accept', token, ... }  answer an invitation
// POST { action: 'apply', opportunity_id | rescue_email, ... }
import { db, getCaller, visitorKey, underLimit, HOUR, isEmail, oneLine } from './_lib/guard.js';
import { sendNotice, ringBell, SITE_URL } from './_lib/mail.js';

const INVITE_DAYS = 7;
const text = (v, max = 5000) => String(v ?? '').trim().slice(0, max) || null;

async function findInvite(token) {
  if (!/^[0-9a-f]{48}$/.test(String(token || ''))) return null;
  const { data } = await db().from('volunteer_applications').select('id, rescue_email, volunteer_email, role, created_date')
    .eq('invite_token', token).eq('status', 'invited').maybeSingle();
  return data && Date.now() - Date.parse(data.created_date) < INVITE_DAYS * 86400000 ? data : null;
}
async function findRescue(email) {
  const { data } = await db().from('rescues').select('name, email, logo_url').eq('email', email).maybeSingle();
  return data;
}

export default async function handler(req, res) {
  const caller = await getCaller(req);

  if (req.method === 'GET') {
    if (!(await underLimit(`invite:${visitorKey(req)}`, 60, HOUR))) return res.status(429).json({ error: 'Too many tries. Please try again later.' });
    const invite = await findInvite(req.query?.token);
    if (!invite) return res.status(404).json({ error: 'This invitation has expired or was already used.' });
    const rescue = await findRescue(invite.rescue_email);
    return res.status(200).json({ role: invite.role, rescue: { name: rescue?.name || null, logo_url: rescue?.logo_url || null } });
  }
  if (req.method !== 'POST') return res.status(405).end();

  const body = req.body || {};
  const name = oneLine(body.name, 100);
  if (!name) return res.status(400).json({ error: 'Please add your name.' });
  if (!(await underLimit(`volunteer:${caller ? caller.id : visitorKey(req)}`, 10, HOUR, { allowOnError: !!caller }))) {
    return res.status(429).json({ error: 'Too many sign-ups. Please try again later.' });
  }
  const answers = { volunteer_name: name, volunteer_phone: oneLine(body.phone, 50) || null, cover_letter: text(body.message), availability: text(body.availability, 500) };

  let email, rescueEmail, rescueName, title = null, saved;
  if (body.action === 'accept') {
    const invite = await findInvite(body.token);
    if (!invite) return res.status(404).json({ error: 'This invitation has expired or was already used.' });
    email = invite.volunteer_email;
    rescueEmail = invite.rescue_email;
    rescueName = (await findRescue(rescueEmail))?.name;
    // The status check makes a link work only once, even if it is pressed twice
    saved = await db().from('volunteer_applications').update({ ...answers, status: 'pending', invite_token: null, responded_at: new Date().toISOString(), created_by: caller?.id || null })
      .eq('id', invite.id).eq('status', 'invited').select('id').maybeSingle();
  } else if (body.action === 'apply') {
    email = String(body.email || caller?.email || '').trim();
    if (!isEmail(email)) return res.status(400).json({ error: 'Please add a valid email address.' });
    if (body.opportunity_id) {
      const { data: opp } = await db().from('volunteer_opportunities').select('id, title, rescue_email, rescue_name').eq('id', String(body.opportunity_id)).eq('status', 'open').maybeSingle();
      if (!opp) return res.status(404).json({ error: 'This opportunity is no longer open.' });
      ({ title, rescue_email: rescueEmail, rescue_name: rescueName } = opp);
    } else {
      const rescue = isEmail(body.rescue_email) ? await findRescue(body.rescue_email) : null;
      if (!rescue) return res.status(400).json({ error: 'We could not find that organization.' });
      rescueEmail = rescue.email;
      rescueName = rescue.name;
    }
    saved = await db().from('volunteer_applications').insert({
      ...answers, volunteer_email: email, rescue_email: rescueEmail, opportunity_id: body.opportunity_id ? String(body.opportunity_id) : null, opportunity_title: title,
      status: 'pending', source: 'self', created_by: caller?.id || null,
    }).select('id').single();
  } else {
    return res.status(400).json({ error: 'Unknown action' });
  }
  if (saved.error || !saved.data) {
    console.error('volunteer save:', saved.error?.message || 'no row');
    return res.status(500).json({ error: 'Your sign-up could not be sent. Please try again.' });
  }

  const subject = `New volunteer: ${name}${title ? ` for ${title}` : ''}`;
  await sendNotice({
    to: rescueEmail, replyTo: email, subject,
    lines: [`Hi ${rescueName || 'there'},`, `${name} wants to volunteer${title ? ` for "${title}"` : ' with you'}.`, `Email: ${email}`, answers.volunteer_phone && `Phone: ${answers.volunteer_phone}`, answers.availability && `Availability: ${answers.availability}`, answers.cover_letter],
    button: { label: 'Review in your portal', url: `${SITE_URL}/ShelterPortal#volunteers` },
  });
  await ringBell({ to: rescueEmail, type: 'application', title: subject, message: `${name} (${email}) wants to volunteer.`, action_url: '/ShelterPortal#volunteers', entity: 'volunteer_applications', entity_id: saved.data.id });
  return res.status(200).json({ success: true });
}
