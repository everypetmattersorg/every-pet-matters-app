// Saves an adoption or foster application, then tells the rescue by email and bell.
// Works for visitors who are not signed in, so everything is checked here.
import { Resend } from 'resend';
import { db, getCaller, visitorKey, underLimit, HOUR, isEmail, escapeHtml, oneLine } from './_lib/guard.js';
import { cleanApplication } from './_lib/application.js';

const FROM_EMAIL = process.env.FROM_EMAIL || 'noreply@everypetmatters.org';
const SITE_URL = process.env.SITE_URL || 'https://everypetmatters.org';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();

  const { type, application, rescue_email } = req.body || {};
  if (!['adopt', 'foster'].includes(type) || !application || !isEmail(rescue_email)) return res.status(400).json({ error: 'type, application and rescue_email are required' });
  const isAdopt = type === 'adopt';

  const caller = await getCaller(req);
  // Signed-in foster applicants use their account's email
  const { row, error: invalid } = cleanApplication(type, { ...application, applicant_email: application.applicant_email || caller?.email });
  if (invalid) return res.status(400).json({ error: invalid });

  if (!(await underLimit(`application:${caller ? caller.id : visitorKey(req)}`, 10, HOUR, { allowOnError: !!caller }))) {
    return res.status(429).json({ error: 'Too many applications. Please try again later.' });
  }

  const { data: rescue, error: rescueError } = await db().from('rescues')
    .select('name, email, application_notification_email, accept_adopt_applications, accept_foster_applications')
    .eq('email', rescue_email).maybeSingle();
  if (rescueError) {
    console.error('application rescue lookup:', rescueError.message);
    return res.status(500).json({ error: 'Your application could not be sent. Please try again.' });
  }
  if (!rescue || rescue[isAdopt ? 'accept_adopt_applications' : 'accept_foster_applications'] === false) {
    return res.status(400).json({ error: 'This organization is not taking applications here.' });
  }

  const table = isAdopt ? 'adoption_applications' : 'foster_applications';
  const { data: saved, error } = await db().from(table).insert({
    ...row,
    rescue_email: rescue.email,
    ...(isAdopt ? {} : { rescue_name: rescue.name, messages: [] }),
    status: 'pending',
    created_by: caller?.id || null,
  }).select('id').single();
  if (error) {
    console.error('application save:', error.message);
    return res.status(500).json({ error: 'Your application could not be sent. Please try again.' });
  }

  // It is saved: a problem with the notices must not make the applicant send it again
  const petName = oneLine(row.pet_name, 100);
  const name = oneLine(row.applicant_name, 100);
  const subject = isAdopt ? `New Adoption Application — ${petName} from ${name}` : `New Foster Application${petName ? ' for ' + petName : ''} from ${name}`;
  const dashboardUrl = `${SITE_URL}/RescueDashboard`;
  const line = (label, value) => value ? `<tr><td style="padding:6px 12px 6px 0;color:#64748b;white-space:nowrap">${label}</td><td style="padding:6px 0">${escapeHtml(value)}</td></tr>` : '';
  const html = `<!doctype html><html><body style="font-family:sans-serif;color:#1e293b;padding:24px;max-width:600px;">
    <p>Hi ${escapeHtml(rescue.name)},</p>
    <p>You have a new <strong>${isAdopt ? 'adoption' : 'foster'} application</strong> submitted through Every Pet Matters.</p>
    <table style="border-collapse:collapse;width:100%;max-width:500px;font-size:14px;">${line('Applicant', name)}${line('Email', row.applicant_email)}${line('Phone', row.applicant_phone)}${line('Pet', petName)}</table>
    <p><a href="${dashboardUrl}" style="display:inline-block;padding:10px 20px;background:#0F3D1F;color:white;text-decoration:none;border-radius:6px;font-weight:600;">View Application in Dashboard</a></p>
  </body></html>`;
  try {
    const { error: mailError } = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: FROM_EMAIL,
      to: [isEmail(rescue.application_notification_email) ? rescue.application_notification_email : rescue.email],
      replyTo: row.applicant_email,
      subject: oneLine(subject),
      html,
      text: `New ${isAdopt ? 'adoption' : 'foster'} application from ${name} (${row.applicant_email})${petName ? ' for ' + petName : ''}. View it at ${dashboardUrl}`,
    });
    if (mailError) console.error('application email:', mailError.message || mailError);
  } catch (err) {
    console.error('application email:', err.message);
  }
  const { error: bellError } = await db().from('notifications').insert({
    user_email: rescue.email.toLowerCase(), type: isAdopt ? 'adoption_application' : 'foster_application', title: oneLine(subject),
    message: `${name} (${row.applicant_email}) submitted an application${petName ? ' for ' + petName : ''}.`, action_url: '/RescueDashboard',
    related_entity_type: table, related_entity_id: saved.id, is_read: false,
  });
  if (bellError) console.error('application bell:', bellError.message);

  return res.status(200).json({ success: true });
}
