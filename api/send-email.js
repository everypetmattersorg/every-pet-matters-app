// Sends a plain-text email from the site on behalf of a signed-in user.
// Visitors who are not signed in use /api/contact, which only reaches our own inbox.
import { Resend } from 'resend';
import { db, getCaller, underLimit, DAY, isEmail, escapeHtml, oneLine } from './_lib/guard.js';

const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';
const DAILY_LIMIT = 50;
const ADMIN_DAILY_LIMIT = 1000;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end('Method not allowed');

  const caller = await getCaller(req);
  if (!caller) return res.status(401).json({ error: 'Please sign in to send email' });

  // Callers use either `body` or `message` for the text. HTML is not accepted.
  const { to, subject, body, message } = req.body || {};
  const text = String(body || message || '').slice(0, 10000);
  const recipients = Array.isArray(to) ? to : [to];
  if (!recipients.length || recipients.length > 5 || !recipients.every(isEmail)) return res.status(400).json({ error: 'A valid "to" address is required' });
  if (!subject || !text) return res.status(400).json({ error: 'subject and message are required' });

  const { data: profile } = await db().from('profiles').select('role').eq('id', caller.id).single();
  const limit = profile?.role === 'admin' ? ADMIN_DAILY_LIMIT : DAILY_LIMIT;
  if (!(await underLimit(`email:${caller.id}`, limit, DAY, { allowOnError: true }))) return res.status(429).json({ error: 'Daily email limit reached' });

  try {
    const { data, error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: FROM_EMAIL,
      to: recipients,
      subject: oneLine(subject),
      text,
      html: escapeHtml(text).replace(/\n/g, '<br>'),
    });
    if (error) throw error;
    return res.status(200).json({ success: true, id: data?.id });
  } catch (err) {
    console.error('send-email error:', err);
    return res.status(500).json({ error: err.message });
  }
}
