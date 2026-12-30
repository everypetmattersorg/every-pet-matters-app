// Public contact form. Always goes to our own inbox, whatever the caller sends.
import { Resend } from 'resend';
import { db, visitorKey, underLimit, HOUR, isEmail, escapeHtml, oneLine } from './_lib/guard.js';

const INBOX = ['bark@everypetmatters.org', 'erin@everypetmatters.org'];
const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';
const SITE_URL = process.env.SITE_URL || 'https://everypetmatters.org';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end('Method not allowed');

  const name = oneLine(req.body?.name);
  const subject = oneLine(req.body?.subject);
  const email = String(req.body?.email || '').trim();
  const message = String(req.body?.message || '').trim().slice(0, 10000);
  if (!name || !subject || !message || !isEmail(email)) return res.status(400).json({ error: 'name, a valid email, subject and message are required' });
  if (!(await underLimit(`contact:${visitorKey(req)}`, 5, HOUR))) return res.status(429).json({ error: 'Too many messages. Please try again later.' });

  const row = (label, value) => `<tr>
    <td style="padding: 8px 0; color: #0F3D1F; font-weight: 700; font-size: 13px; width: 90px; vertical-align: top;">${label}</td>
    <td style="padding: 8px 0; color: #44403c; font-size: 14px;">${escapeHtml(value)}</td>
  </tr>`;
  const html = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; background: #FAF5F0;">
    <div style="background: #0F3D1F; padding: 28px 32px; text-align: center;">
      <img src="${SITE_URL}/images/e47a94797_every_pet_logos__1_.png" alt="every pet matters" width="48" height="48" style="display: block; margin: 0 auto 12px;" />
      <h1 style="color: #DEC0AA; font-size: 20px; margin: 0; font-weight: 700;">new contact form submission</h1>
    </div>
    <div style="background: #ffffff; padding: 32px; border: 1px solid #DEC0AA; border-top: none;">
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">${row('name', name)}${row('email', email)}${row('subject', subject)}</table>
      <div style="background: #FAF5F0; border-radius: 12px; padding: 18px; border: 1px solid #DEC0AA;">
        <p style="margin: 0; color: #44403c; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(message)}</p>
      </div>
    </div>
    <div style="text-align: center; padding: 16px; color: #a8a29e; font-size: 12px;">sent from the contact form on everypetmatters.org</div>
  </div>`;

  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: FROM_EMAIL,
      to: INBOX,
      replyTo: email,
      subject: `[contact form] ${subject}`,
      text: `from: ${name} (${email})\n\n${message}`,
      html,
    });
    if (error) throw error;

    const { error: bellError } = await db().from('notifications').insert(INBOX.map((user_email) => ({
      user_email, type: 'system', title: `[contact form] ${subject}`, message: `from: ${name} (${email})\n\n${message}`, is_read: false,
    })));
    if (bellError) console.error('contact notification failed:', bellError.message);

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('contact error:', err);
    return res.status(500).json({ error: 'Could not send the message' });
  }
}
