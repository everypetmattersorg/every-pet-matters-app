// Daily job: emails people who set a reminder for an event happening tomorrow (Arizona time)
import { db, isAdminOrCron } from './_lib/guard.js';
import { sendNotice, ringBell, SITE_URL } from './_lib/mail.js';

export default async function handler(req, res) {
  if (!(await isAdminOrCron(req))) return res.status(401).json({ error: 'Unauthorized' });
  const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Phoenix' }).format(new Date(Date.now() + 86400000));
  const { data: events, error } = await db().from('rescue_events').select('id, title, event_time, location').eq('event_date', tomorrow);
  if (error) return res.status(500).json({ error: error.message });
  let sent = 0;
  for (const event of events || []) {
    const { data: reminders } = await db().from('event_reminders').select('id, user_email').eq('event_id', event.id).is('sent_at', null);
    for (const r of reminders || []) {
      const ok = await sendNotice({ to: r.user_email, subject: `Tomorrow: ${event.title}`, lines: [`A reminder that "${event.title}" is tomorrow.`, event.event_time && `Time: ${event.event_time}`, event.location && `Where: ${event.location}`], button: { label: 'See events', url: `${SITE_URL}/Events` } });
      if (!ok) continue;
      await db().from('event_reminders').update({ sent_at: new Date().toISOString() }).eq('id', r.id);
      await ringBell({ to: r.user_email, type: 'event', title: `Tomorrow: ${event.title}`, message: event.location || event.title, action_url: '/Events', entity: 'event', entity_id: event.id });
      sent += 1;
    }
  }
  return res.status(200).json({ date: tomorrow, events: events?.length || 0, sent });
}
