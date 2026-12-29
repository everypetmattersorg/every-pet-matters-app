import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { volunteer_name, volunteer_email, run_name, transport_date, leg, status } = await req.json();

    if (!volunteer_email) {
      return new Response(JSON.stringify({ error: 'No email address' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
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

    let legDetail = '';
    if (leg) {
      const from = leg.pickup_name || leg.pickup_address || '';
      const to = leg.dropoff_name || leg.dropoff_address || '';
      const time = leg.pickup_time ? ` at ${fmtTime(leg.pickup_time)}` : '';
      if (from || to) legDetail = `<p style="margin:12px 0;color:#4a5568;"><strong>Your leg:</strong> ${from}${from && to ? ' → ' : ''}${to}${time}</p>`;
    }

    const isConfirmed = status === 'confirmed';
    const subject = isConfirmed
      ? `You're confirmed for the ${run_name} transport run!`
      : `Update on your transport signup for ${run_name}`;

    const html = `
      <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1a202c;">
        <div style="background:#2B5242;padding:24px 32px;border-radius:12px 12px 0 0;">
          <h1 style="color:#fff;margin:0;font-size:20px;">Every Pet Matters</h1>
        </div>
        <div style="background:#fff;padding:32px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px;">
          <p style="margin:0 0 16px;">Hi ${volunteer_name},</p>
          ${isConfirmed
            ? `<p style="margin:0 0 16px;">Great news — you've been <strong style="color:#2B5242;">confirmed</strong> as a volunteer for the <strong>${run_name}</strong> transport run!</p>`
            : `<p style="margin:0 0 16px;">We wanted to let you know that your signup for the <strong>${run_name}</strong> transport run has been <strong style="color:#c0392b;">declined</strong> at this time. Thank you for offering to help!</p>`
          }
          ${dateStr ? `<p style="margin:0 0 8px;color:#4a5568;"><strong>Date:</strong> ${dateStr}</p>` : ''}
          ${legDetail}
          ${isConfirmed ? `<p style="margin:16px 0 0;color:#4a5568;">The transport coordinator will be in touch with any additional details. Thank you for helping animals get where they need to go! 🐾</p>` : ''}
          <div style="margin-top:32px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#a0aec0;">
            Every Pet Matters · everypetmatters.org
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
        subject,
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
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
