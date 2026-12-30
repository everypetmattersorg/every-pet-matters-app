import { supabase } from '@/api/supabaseClient';

/**
 * Insert an in-app notification row. Fire-and-forget — never throws.
 *
 * @param {object} opts
 * @param {string}  opts.user_email          Recipient's email
 * @param {string}  opts.type                e.g. 'adoption_application', 'foster_application', 'pet_alert', 'volunteer_invite', 'transfer', 'adoption_finalized', 'partnership_request', 'message'
 * @param {string}  opts.title               Short headline shown in the bell
 * @param {string}  opts.message             Body text
 * @param {string} [opts.action_url]         Optional deep link
 * @param {string} [opts.related_entity_type] e.g. 'pet', 'application'
 * @param {string} [opts.related_entity_id]
 */
export async function notifyUser({ user_email, type, title, message, action_url, related_entity_type, related_entity_id }) {
  if (!user_email || !title) return;
  try {
    await supabase.from('notifications').insert({
      user_email,
      type,
      title,
      message,
      action_url: action_url || null,
      related_entity_type: related_entity_type || null,
      related_entity_id: related_entity_id || null,
      is_read: false,
    });
  } catch (err) {
    console.warn('notifyUser failed silently:', err);
  }
}
