import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Values below go into HTML emails
// deno-lint-ignore no-explicit-any
const esc = (v: any): any =>
  typeof v === 'string' ? v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
    : Array.isArray(v) ? v.map(esc)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, esc(x)]))
    : v;
const oneLine = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

// The signed-in user, and whether they may act on this run
// deno-lint-ignore no-explicit-any
async function canManage(supabase: any, req: Request, run: any): Promise<boolean> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!token || !run) return false;
  const { data, error } = await supabase.auth.getUser(token);
  const user = data?.user;
  if (error || !user) return false;
  if (run.created_by === user.id || run.created_by?.toLowerCase() === user.email?.toLowerCase()) return true;
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
  return profile?.role === 'admin';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // The email is written from the saved sign-up, never from what the caller sends
    const { signup_id } = await req.json();
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: signup } = signup_id
      ? await supabase.from('transport_volunteer_signups').select('*, transport_runs(*), transport_legs(*)').eq('id', signup_id).single()
      : { data: null };
    if (!(await canManage(supabase, req, signup?.transport_runs))) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const { volunteer_email, status } = signup;
    const { transport_date } = signup.transport_runs;
    const volunteer_name = esc(signup.volunteer_name);
    const run_name = esc(signup.transport_runs.run_name || 'Transport Run');
    const leg = esc(signup.transport_legs);
    if (!volunteer_email || !['confirmed', 'declined'].includes(status)) {
      return new Response(JSON.stringify({ error: 'Nothing to send' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const resendKey = Deno.env.get('RESEND_API_KEY');
    if (!resendKey) throw new Error('RESEND_API_KEY not set');

    const fmtTime = (t: string) => {
      if (!t) return '';
      const [h, m] = t.split(':').map(Number);
      const ampm = h >= 12 ? 'PM' : 'AM';
      const hour = h % 12 || 12;
      return `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
    };

    const dateStr = transport_date
      ? new Date(transport_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
      : '';

    // Build leg section — pickup and dropoff separately, plus ETA reminder for drivers
    let legHtml = '';
    if (leg) {
      const pickupName = leg.pickup_name || leg.pickup_address || '';
      const pickupAddr = leg.pickup_name && leg.pickup_address ? leg.pickup_address : '';
      const dropoffName = leg.dropoff_name || leg.dropoff_address || '';
      const dropoffAddr = leg.dropoff_name && leg.dropoff_address ? leg.dropoff_address : '';
      const pickupTime = leg.pickup_time ? fmtTime(leg.pickup_time) : '';
      const dropoffTime = leg.dropoff_time ? fmtTime(leg.dropoff_time) : '';

      legHtml = `
        <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#f7f9f7;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;vertical-align:top;width:50%;">
              <p style="margin:0 0 2px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;font-weight:600;">Pickup</p>
              ${pickupName ? `<p style="margin:0;font-size:14px;font-weight:600;color:#1a202c;">${pickupName}</p>` : ''}
              ${pickupAddr ? `<p style="margin:2px 0 0;font-size:12px;color:#4a5568;">${pickupAddr}</p>` : ''}
              ${pickupTime ? `<p style="margin:4px 0 0;font-size:13px;color:#2B5242;font-weight:600;">${pickupTime}</p>` : ''}
            </td>
            <td style="padding:12px 16px;border-bottom:1px solid #e2e8f0;vertical-align:top;width:50%;">
              <p style="margin:0 0 2px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;font-weight:600;">Your dropoff</p>
              ${dropoffName ? `<p style="margin:0;font-size:14px;font-weight:600;color:#1a202c;">${dropoffName}</p>` : ''}
              ${dropoffAddr ? `<p style="margin:2px 0 0;font-size:12px;color:#4a5568;">${dropoffAddr}</p>` : ''}
              ${dropoffTime ? `<p style="margin:4px 0 0;font-size:13px;color:#2B5242;font-weight:600;">${dropoffTime}</p>` : ''}
            </td>
          </tr>
        </table>
        <div style="background:#fffbeb;border-left:3px solid #d97706;border-radius:0 6px 6px 0;padding:10px 14px;margin:12px 0 0;">
          <p style="margin:0;font-size:13px;color:#92400e;">📱 <strong>Heads up:</strong> Please send your transport group a text with your ETA around the halfway point of your drive. It helps everyone coordinate handoffs smoothly!</p>
        </div>
      `;
    }

    const isConfirmed = status === 'confirmed';
    const subject = isConfirmed
      ? `You're confirmed for the ${signup.transport_runs.run_name || ''} transport run!`
      : `Update on your transport signup for ${signup.transport_runs.run_name || ''}`;

    const html = `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1a202c;">
        <div style="background:#2B5242;padding:24px 32px;border-radius:12px 12px 0 0;">
          <h1 style="color:#fff;margin:0;font-size:20px;">🐾 Every Pet Matters</h1>
        </div>
        <div style="background:#fff;padding:32px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px;">
          <p style="margin:0 0 16px;">Hi ${volunteer_name},</p>
          ${isConfirmed
            ? `<p style="margin:0 0 16px;">Great news — you've been <strong style="color:#2B5242;">confirmed</strong> as a volunteer for the <strong>${run_name}</strong> transport run!</p>`
            : `<p style="margin:0 0 16px;">We wanted to let you know that your signup for the <strong>${run_name}</strong> transport run has been <strong style="color:#c0392b;">declined</strong> at this time. Thank you for offering to help!</p>`
          }
          ${dateStr ? `<p style="margin:0 0 4px;color:#4a5568;"><strong>Date:</strong> ${dateStr}</p>` : ''}
          ${isConfirmed ? legHtml : ''}
          ${isConfirmed ? `<p style="margin:20px 0 0;color:#4a5568;font-size:14px;">The transport coordinator will be in touch with any additional details. Thank you for helping animals get where they need to go!</p>` : ''}
          <div style="margin-top:32px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#a0aec0;">
            Every Pet Matters · <a href="https://everypetmatters.org" style="color:#a0aec0;">everypetmatters.org</a>
          </div>
        </div>
      </div>
    `;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Every Pet Matters <transport@everypetmatters.org>',
        to: [volunteer_email],
        subject: oneLine(subject),
        html,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Resend error: ${err}`);
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: 'Could not send the email' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
