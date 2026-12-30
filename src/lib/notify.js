import { apiFetch } from '@/lib/apiFetch';

/**
 * Send an in-app notification. Fire-and-forget — never throws.
 *
 * @param {object} opts
 * @param {string}  opts.user_email          Recipient's email
 * @param {string}  opts.type                One of the types allowed in api/notify.js
 * @param {string}  opts.title               Short headline shown in the bell
 * @param {string}  opts.message             Body text
 * @param {string} [opts.action_url]         Optional deep link
 * @param {string} [opts.related_entity_type] e.g. 'pet', 'application'
 * @param {string} [opts.related_entity_id]
 */
export async function notifyUser({ user_email, type, title, message, action_url, related_entity_type, related_entity_id }) {
  if (!user_email || !title) return;
  try {
    const res = await apiFetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_email, type, title, message, action_url, related_entity_type, related_entity_id }),
    });
    if (!res.ok) console.warn('notifyUser failed:', res.status);
  } catch (err) {
    console.warn('notifyUser failed silently:', err);
  }
}
