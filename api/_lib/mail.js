// One plain look for the site's notification emails. All values are escaped here.
import { Resend } from 'resend';
import { db, escapeHtml, oneLine } from './guard.js';

const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';
export const SITE_URL = process.env.SITE_URL || 'https://everypetmatters.org';

// Never throws: a problem with a notice must not undo what was already saved. Returns whether it was sent.
export async function sendNotice({ to, replyTo, subject, lines, button }) {
  const paragraphs = lines.filter(Boolean).map((l) => `<p style="white-space:pre-wrap;margin:0 0 14px;">${escapeHtml(l)}</p>`).join('');
  const link = button ? `<p><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:10px 20px;background:#0F3D1F;color:white;text-decoration:none;border-radius:6px;font-weight:600;">${escapeHtml(button.label)}</a></p>` : '';
  try {
    const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: FROM_EMAIL, to: [to], ...(replyTo ? { replyTo } : {}), subject: oneLine(subject),
      html: `<!doctype html><html><body style="font-family:sans-serif;color:#1e293b;padding:24px;max-width:600px;">${paragraphs}${link}<p style="color:#94a3b8;font-size:12px;">sent by Every Pet Matters</p></body></html>`,
      text: [...lines.filter(Boolean), button ? `${button.label}: ${button.url}` : ''].join('\n\n'),
    });
    if (error) throw new Error(error.message || 'send failed');
    return true;
  } catch (err) {
    console.error('notice email:', err.message);
    return false;
  }
}

export async function ringBell({ to, type, title, message, action_url, entity, entity_id }) {
  const { error } = await db().from('notifications').insert({
    user_email: to.toLowerCase(), type, title: oneLine(title), message: String(message).slice(0, 2000), action_url,
    related_entity_type: entity || null, related_entity_id: entity_id || null, is_read: false,
  });
  if (error) console.error('notice bell:', error.message);
}
