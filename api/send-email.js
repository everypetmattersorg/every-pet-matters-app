import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end('Method not allowed');

  // user_email: when set, also write an in-app notification
  // notify_type, notify_message, action_url: optional extras for the notification
  const { to, subject, body, html, user_email, notify_type, notify_message, action_url } = req.body;
  if (!to || !subject) return res.status(400).json({ error: 'to and subject are required' });

  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: Array.isArray(to) ? to : [to],
      subject,
      text: body,
      html: html || body?.replace(/\n/g, '<br>'),
    });
    if (error) throw error;

    // Mirror to in-app notifications when a user_email is supplied
    const recipients = Array.isArray(user_email ? user_email : to)
      ? (user_email ? (Array.isArray(user_email) ? user_email : [user_email]) : (Array.isArray(to) ? to : [to]))
      : [user_email || to];

    for (const email of recipients) {
      if (!email || email.includes('info@shelter')) continue; // skip placeholder addresses
      supabase.from('notifications').insert({
        user_email: email,
        type: notify_type || 'email',
        title: subject,
        message: notify_message || body || null,
        action_url: action_url || null,
        is_read: false,
      }).then(() => {}).catch(() => {});
    }

    return res.status(200).json({ success: true, id: data?.id });
  } catch (err) {
    console.error('send-email error:', err);
    return res.status(500).json({ error: err.message });
  }
}
