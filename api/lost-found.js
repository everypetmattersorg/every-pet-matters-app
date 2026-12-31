// Lost & found. The reporter's contact details stay private: messages go through here.
// POST { action: 'contact', pet_id, name, email, message }
// POST { action: 'alerts', pet_id }   after a report: tells people whose saved alerts match, once
import { db, getCaller, visitorKey, underLimit, HOUR, isEmail, oneLine } from './_lib/guard.js';
import { sendNotice, ringBell, SITE_URL } from './_lib/mail.js';
import { matchesAlert } from './_lib/alert-match.js';

const MAX_ALERTS = 200;
const isId = (s) => /^[0-9a-f-]{36}$/i.test(String(s || ''));

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { action, pet_id } = req.body || {};
  if (!isId(pet_id)) return res.status(400).json({ error: 'pet_id is required' });
  const caller = await getCaller(req);
  const url = `${SITE_URL}/PetDetails?id=${pet_id}`;

  if (action === 'contact') {
    const name = oneLine(req.body.name, 100);
    const email = String(req.body.email || caller?.email || '').trim();
    const message = String(req.body.message || '').trim().slice(0, 5000);
    if (!name || !isEmail(email) || !message) return res.status(400).json({ error: 'Please add your name, a valid email and a message.' });
    if (!(await underLimit(`lostfound:${caller ? caller.id : visitorKey(req)}`, 5, HOUR))) return res.status(429).json({ error: 'Too many messages. Please try again later.' });
    const { data: pet } = await db().from('lost_found_pets').select('id, name, species, status, reporter_email, created_by, allow_email_contact').eq('id', pet_id).maybeSingle();
    if (!pet || pet.status === 'reunited') return res.status(404).json({ error: 'This listing is no longer active.' });
    if (!pet.allow_email_contact) return res.status(403).json({ error: 'The person who reported this pet is not taking messages.' });
    // Their account email: a cloaked address has no mailbox behind it
    const { data: owner } = await db().from('profiles').select('email').eq('id', pet.created_by).maybeSingle();
    const to = owner?.email || pet.reporter_email;
    const what = `${pet.status} ${pet.name || pet.species}`;
    const sent = await sendNotice({
      to, replyTo: email, subject: `Message about your ${what} report`,
      lines: [`${name} wrote to you about the ${what} you reported:`, message, 'Your email address has not been shared. If you reply, they will see it. Be careful with anyone who asks for money before returning a pet.'],
      button: { label: 'View your listing', url },
    });
    if (!sent) return res.status(502).json({ error: 'Your message could not be sent. Please try again.' });
    await ringBell({ to, type: 'system', title: `Message about your ${what} report`, message: `${name} (${email}): ${message}`, action_url: `/PetDetails?id=${pet_id}`, entity: 'pet', entity_id: pet_id });
    return res.status(200).json({ success: true });
  }

  if (action === 'alerts') {
    if (!caller) return res.status(401).json({ error: 'Please sign in' });
    // Marking it first means the alerts for one report can never go out twice
    const { data: pet } = await db().from('lost_found_pets').update({ alerts_sent_at: new Date().toISOString() })
      .eq('id', pet_id).eq('created_by', caller.id).is('alerts_sent_at', null).select('*').maybeSingle();
    if (!pet) return res.status(200).json({ notified: 0 });
    if (!(await underLimit(`petalerts:${caller.id}`, 5, HOUR))) return res.status(429).json({ error: 'Too many reports' });
    const { data: alerts, error } = await db().from('alerts').select('*').eq('is_active', true).limit(5000);
    if (error) return res.status(500).json({ error: 'Could not check alerts' });
    const matches = [...new Map((alerts || []).filter((a) => a.created_by !== caller.id && matchesAlert(pet, a)).map((a) => [a.email.toLowerCase(), a])).values()].slice(0, MAX_ALERTS);
    const kind = `${pet.status} ${pet.species}`;
    for (const alert of matches) {
      const subject = `Pet alert: ${kind}${pet.name ? ` (${pet.name})` : ''}${pet.last_seen_location ? ` near ${pet.last_seen_location}` : ''}`;
      await sendNotice({ to: alert.email, subject, lines: [`A new report matches your alert "${alert.name}".`, `${kind}${pet.breed ? `, ${pet.breed}` : ''}${pet.color ? `, ${pet.color}` : ''}`, pet.description], button: { label: 'See the listing', url } });
      await ringBell({ to: alert.email, type: 'pet_alert', title: subject, message: `A ${kind} matching "${alert.name}" was reported.`, action_url: `/PetDetails?id=${pet_id}`, entity: 'pet', entity_id: pet_id });
    }
    return res.status(200).json({ notified: matches.length });
  }
  return res.status(400).json({ error: 'Unknown action' });
}
