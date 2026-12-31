import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';
import { getCaller, isAdminOrCron, underLimit, DAY, isEmail, escapeHtml, oneLine } from './_lib/guard.js';

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';
const SITE_URL = process.env.SITE_URL || 'https://everypetmatters.org';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const caller = await getCaller(req);
  if (!caller) return res.status(401).json({ error: 'Please sign in to invite volunteers' });

  const { invite_email, rescue_email, role, invited_by } = req.body || {};
  const rescue_name = oneLine(req.body?.rescue_name, 100);
  if (!invite_email || !rescue_email) {
    return res.status(400).json({ error: 'invite_email and rescue_email are required' });
  }

  // Invitations go out only in the name of the signed-in organization
  if (rescue_email.toLowerCase() !== caller.email?.toLowerCase() && !(await isAdminOrCron(req))) return res.status(403).json({ error: 'You can only invite volunteers for your own organization' });
  if (!isEmail(invite_email)) return res.status(400).json({ error: 'invite_email is not a valid address' });
  if (!(await underLimit(`email:${caller.id}`, 50, DAY, { allowOnError: true }))) return res.status(429).json({ error: 'Daily email limit reached' });

  const token = randomBytes(24).toString('hex');
  const acceptUrl = `${SITE_URL}/VolunteerSignup?token=${token}`;

  // Store the pending invite
  const { error: dbErr } = await supabase.from('volunteer_applications').insert({
    rescue_email,
    volunteer_email: invite_email,
    volunteer_name: '',
    source: 'invite',
    status: 'invited',
    role: role || null,
    invite_token: token,
    invited_by: invited_by || rescue_email,
  });
  if (dbErr) return res.status(500).json({ error: dbErr.message });

  const html = `<!doctype html><html><body style="font-family:sans-serif;color:#1e293b;padding:24px;max-width:600px;">
    <p>Hi there,</p>
    <p>You've been invited to join the volunteer team at <strong>${escapeHtml(rescue_name || rescue_email)}</strong> through Every Pet Matters.</p>
    <p><a href="${acceptUrl}" style="display:inline-block;padding:10px 20px;background:#7c3aed;color:white;text-decoration:none;border-radius:6px;font-weight:600;">Accept Invitation</a></p>
    <p style="color:#94a3b8;font-size:12px;">This link expires in 7 days. If you didn't expect this, you can ignore it.</p>
  </body></html>`;

  const subject = `You're invited to volunteer with ${rescue_name || 'a rescue'} on Every Pet Matters`;
  try {
    const { error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: [invite_email],
      subject,
      html,
      text: `You've been invited to volunteer with ${rescue_name || rescue_email}. Accept at: ${acceptUrl}`,
    });
    if (error) throw error;

    // In-app notification for the invitee
    const { error: bellError } = await supabase.from('notifications').insert({
      user_email: invite_email,
      type: 'volunteer_invite',
      title: subject,
      message: `${rescue_name || rescue_email} invited you to join their volunteer team.`,
      action_url: acceptUrl,
      is_read: false,
    });
    if (bellError) console.error('notification failed:', bellError.message);

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('volunteer-invite error:', err);
    return res.status(500).json({ error: err.message });
  }
}
