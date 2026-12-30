import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';
import { getCaller, visitorKey, underLimit, HOUR, isEmail, escapeHtml, oneLine } from './_lib/guard.js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const resend = new Resend(process.env.RESEND_API_KEY);
const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';
const SITE_URL = process.env.SITE_URL || 'https://everypetmatters.org';

// Notifications only go to addresses that belong to a rescue or a listed pet
async function isRescueAddress(email) {
  const checks = await Promise.all([
    supabase.from('rescues').select('id').eq('email', email).limit(1),
    supabase.from('rescues').select('id').eq('application_notification_email', email).limit(1),
    supabase.from('adoptable_pets').select('id').eq('rescue_email', email).limit(1),
  ]);
  return checks.some(({ data }) => data?.length > 0);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const { type, application, rescue_email } = req.body || {};
  const rescue_name = oneLine(req.body?.rescue_name, 100);
  if (!type || !application || !rescue_email) {
    return res.status(400).json({ error: 'type, application, and rescue_email are required' });
  }

  if (!isEmail(rescue_email) || !(await isRescueAddress(rescue_email))) return res.status(400).json({ error: 'rescue_email is not a known rescue' });

  const caller = await getCaller(req);
  if (!(await underLimit(`application:${caller ? caller.id : visitorKey(req)}`, 10, HOUR, { allowOnError: !!caller }))) {
    return res.status(429).json({ error: 'Too many applications. Please try again later.' });
  }

  const isAdopt = type === 'adopt';
  const dashboardUrl = `${SITE_URL}/RescueDashboard`;
  const petName = oneLine(application.pet_name, 100) || 'a pet';
  const applicantName = oneLine(application.applicant_name, 100) || 'Someone';
  const applicantEmail = oneLine(application.applicant_email);
  const applicantPhone = oneLine(application.applicant_phone, 50);

  const subject = isAdopt
    ? `New Adoption Application — ${petName} from ${applicantName}`
    : `New Foster Application${petName ? ' for ' + petName : ''} from ${applicantName}`;

  const lines = [
    `<p>Hi${rescue_name ? ' ' + escapeHtml(rescue_name) : ''},</p>`,
    `<p>You have a new <strong>${isAdopt ? 'adoption' : 'foster'} application</strong> submitted through Every Pet Matters.</p>`,
    `<table style="border-collapse:collapse;width:100%;max-width:500px;font-size:14px;">
      <tr><td style="padding:6px 12px 6px 0;color:#64748b;white-space:nowrap">Applicant</td><td style="padding:6px 0"><strong>${escapeHtml(applicantName)}</strong></td></tr>
      ${applicantEmail ? `<tr><td style="padding:6px 12px 6px 0;color:#64748b">Email</td><td style="padding:6px 0">${escapeHtml(applicantEmail)}</td></tr>` : ''}
      ${applicantPhone ? `<tr><td style="padding:6px 12px 6px 0;color:#64748b">Phone</td><td style="padding:6px 0">${escapeHtml(applicantPhone)}</td></tr>` : ''}
      ${isAdopt ? `<tr><td style="padding:6px 12px 6px 0;color:#64748b">Pet</td><td style="padding:6px 0">${escapeHtml(petName)}</td></tr>` : ''}
    </table>`,
    `<p><a href="${dashboardUrl}" style="display:inline-block;padding:10px 20px;background:#7c3aed;color:white;text-decoration:none;border-radius:6px;font-weight:600;">View Application in Dashboard</a></p>`,
    `<p style="color:#94a3b8;font-size:12px;">You're receiving this because you have application notifications enabled. You can turn this off in your rescue profile settings.</p>`,
  ];

  const html = `<!doctype html><html><body style="font-family:sans-serif;color:#1e293b;padding:24px;max-width:600px;">${lines.join('\n')}</body></html>`;
  const text = `New ${isAdopt ? 'adoption' : 'foster'} application from ${applicantName}${applicantEmail ? ' (' + applicantEmail + ')' : ''}. View it at ${dashboardUrl}`;

  try {
    const { error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: Array.isArray(rescue_email) ? rescue_email : [rescue_email],
      subject,
      html,
      text,
    });
    if (error) throw error;

    // Mirror to in-app notifications for each rescue recipient
    const recipients = Array.isArray(rescue_email) ? rescue_email : [rescue_email];
    for (const email of recipients) {
      const { error: bellError } = await supabase.from('notifications').insert({
        user_email: email,
        type: isAdopt ? 'adoption_application' : 'foster_application',
        title: subject,
        message: `${applicantName}${applicantEmail ? ' (' + applicantEmail + ')' : ''} submitted an application${isAdopt ? ' for ' + petName : ''}.`,
        action_url: dashboardUrl,
        is_read: false,
      });
    if (bellError) console.error('notification failed:', bellError.message);
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('application-submitted email error:', err);
    return res.status(500).json({ error: err.message });
  }
}
