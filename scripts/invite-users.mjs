/**
 * Base44 → Supabase user migration
 * Creates accounts + sends branded password-setup emails via Resend.
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';

const SUPABASE_URL         = process.env.SUPABASE_URL         || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const RESEND_API_KEY       = process.env.RESEND_API_KEY       || '';
const FROM_EMAIL           = 'erin@everypetmatters.org';
const APP_URL              = 'https://everypetmatters.org';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Parse the CSV (Full Name, Email)
function parseCSV(path) {
  const lines = readFileSync(path, 'utf8').trim().split('\n').slice(1); // skip header
  return lines.map(line => {
    const match = line.match(/^"([^"]+)","([^"]+)"$/);
    if (!match) return null;
    return { name: match[1].trim(), email: match[2].trim().toLowerCase() };
  }).filter(Boolean);
}

async function sendInviteEmail(email, name, resetLink) {
  const displayName = name.includes('@') ? 'there' : name.split(' ')[0];

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `Erin at Every Pet Matters <${FROM_EMAIL}>`,
      to: [email],
      subject: "You're invited to the new Every Pet Matters ✨",
      html: `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#FAF5F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#FAF5F0;padding:40px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

        <!-- Header -->
        <tr>
          <td style="background:#2c5443;padding:32px;text-align:center;">
            <img src="https://media.base44.com/images/public/69a0f10efc1058c9e80d1210/e47a94797_every_pet_logos__1_.png"
                 alt="Every Pet Matters" width="64" style="border-radius:12px;margin-bottom:12px;display:block;margin-left:auto;margin-right:auto;">
            <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;">every pet matters</h1>
          </td>
        </tr>

        <!-- Yellow accent bar -->
        <tr><td style="background:#eab308;height:4px;font-size:0;">&nbsp;</td></tr>

        <!-- Body -->
        <tr>
          <td style="padding:36px 32px;">
            <p style="margin:0 0 16px;font-size:16px;color:#374151;">Hi ${displayName},</p>
            <p style="margin:0 0 16px;font-size:16px;color:#374151;line-height:1.6;">
              We've upgraded the every pet matters platform (previously known as pet partner) to give you a faster, more reliable experience —
              and your account has already been moved over.
            </p>
            <p style="margin:0 0 24px;font-size:16px;color:#374151;line-height:1.6;">
              Just click the button below to set your new password and you'll be back in seconds.
              All your data is already there waiting for you.
            </p>

            <!-- CTA Button -->
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td align="center" style="padding:8px 0 32px;">
                  <a href="${resetLink}"
                     style="display:inline-block;background:#eab308;color:#1c1917;font-size:16px;font-weight:700;
                            text-decoration:none;padding:14px 32px;border-radius:10px;">
                    Set my password →
                  </a>
                </td>
              </tr>
            </table>

            <p style="margin:0 0 8px;font-size:14px;color:#6b7280;line-height:1.6;">
              You can also sign in with Google if you prefer — no password needed.
            </p>
            <p style="margin:0 0 24px;font-size:14px;color:#6b7280;line-height:1.6;">
              This link expires in 24 hours. If it expires, just go to
              <a href="${APP_URL}/Login" style="color:#b1511d;">${APP_URL}/Login</a>
              and click "forgot password."
            </p>

            <hr style="border:none;border-top:1px solid #e5e7eb;margin:0 0 24px;">

            <p style="margin:0;font-size:14px;color:#9ca3af;">
              Questions? Reply to this email or reach us at
              <a href="mailto:${FROM_EMAIL}" style="color:#b1511d;">${FROM_EMAIL}</a>
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#FAF5F0;padding:20px 32px;text-align:center;">
            <p style="margin:0;font-size:12px;color:#9ca3af;">
              © 2026 Every Pet Matters · <a href="${APP_URL}" style="color:#9ca3af;">${APP_URL}</a>
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${res.status} ${err}`);
  }
  return await res.json();
}

async function main() {
  const users = parseCSV('/Users/erinmaxson/Downloads/users-2026-06-10.csv');
  console.log(`\n🐾  Every Pet Matters — user invite migration`);
  console.log(`   ${users.length} users to process\n`);

  const results = { created: [], already_existed: [], failed: [] };

  for (const { name, email } of users) {
    process.stdout.write(`${email} ... `);

    try {
      // 1. Create the user (email_confirm: true skips the confirmation step)
      const { data: created, error: createError } = await supabase.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { full_name: name },
      });

      const alreadyExists = createError?.message?.includes('already been registered') ||
                            createError?.message?.includes('already exists');

      if (createError && !alreadyExists) {
        throw new Error(createError.message);
      }

      // 2. Generate a password-reset link (works whether account is new or existing)
      const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
        type: 'recovery',
        email,
        options: { redirectTo: APP_URL },
      });

      if (linkError) throw new Error(linkError.message);

      const resetLink = linkData.properties?.action_link;
      if (!resetLink) throw new Error('No action_link returned');

      // 3. Send the branded email via Resend
      await sendInviteEmail(email, name, resetLink);

      if (alreadyExists) {
        console.log('already existed — invite sent');
        results.already_existed.push(email);
      } else {
        console.log('✓ created + invited');
        results.created.push(email);
      }
    } catch (err) {
      console.log(`✗ ERROR: ${err.message}`);
      results.failed.push({ email, error: err.message });
    }

    await sleep(500); // be gentle on rate limits
  }

  console.log('\n──────────────────────────────────────────');
  console.log(`Accounts created:       ${results.created.length}`);
  console.log(`Already existed:        ${results.already_existed.length}`);
  console.log(`Failed:                 ${results.failed.length}`);
  if (results.failed.length) {
    console.log('\nFailed:');
    results.failed.forEach(f => console.log(`  • ${f.email}: ${f.error}`));
  }
  console.log('\n✅  Done! Check your Resend dashboard to confirm deliveries.');
}

main().catch(e => { console.error(e); process.exit(1); });
