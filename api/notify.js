// Puts a notification in another user's bell. Signed-in users only.
import { db, getCaller, underLimit, DAY, isEmail, oneLine } from './_lib/guard.js';

const TYPES = ['volunteer_approved', 'volunteer_declined', 'volunteer_opportunity', 'pet_alert', 'adoption_finalized', 'resource_approved'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end('Method not allowed');
  const caller = await getCaller(req);
  if (!caller) return res.status(401).json({ error: 'Please sign in' });

  const { user_email, type, title, message, action_url, related_entity_type, related_entity_id } = req.body || {};
  if (!isEmail(user_email) || !TYPES.includes(type) || !title || !message) return res.status(400).json({ error: 'user_email, a known type, title and message are required' });
  // Only links within this site
  if (action_url && !/^\/(?![/\\])/.test(action_url)) return res.status(400).json({ error: 'action_url must be a page on this site' });
  if (!(await underLimit(`notify:${caller.id}`, 100, DAY, { allowOnError: true }))) return res.status(429).json({ error: 'Daily notification limit reached' });

  const { error } = await db().from('notifications').insert({
    user_email: user_email.toLowerCase(),
    type,
    title: oneLine(title),
    message: String(message).slice(0, 2000),
    action_url: action_url || null,
    related_entity_type: related_entity_type ? oneLine(related_entity_type, 50) : null,
    related_entity_id: related_entity_id ? oneLine(related_entity_id, 100) : null,
    created_by: caller.id,
    is_read: false,
  });
  if (error) {
    console.error('notify error:', error.message);
    return res.status(500).json({ error: 'Could not save the notification' });
  }
  return res.status(200).json({ success: true });
}
