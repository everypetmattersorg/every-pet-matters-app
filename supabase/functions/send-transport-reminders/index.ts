import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const jsonHeaders = { 'Content-Type': 'application/json' };

const fmtTime = (t: string) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
};

const fmtDate = (d: string) =>
  new Date(d + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });

// Values below go into HTML emails
// deno-lint-ignore no-explicit-any
const esc = (v: any): any =>
  typeof v === 'string' ? v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
    : Array.isArray(v) ? v.map(esc)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, esc(x)]))
    : v;
const oneLine = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

type EmailData = {
  volunteer_name: string;
  run_name: string;
  dateStr: string;
  leg: Record<string, string> | null;
  animals: Array<Record<string, string>>;
  group: Array<{ name: string; role: string; phone: string; email: string; vehicle: string; is_coordinator?: boolean; is_me?: boolean }>;
  notes: string;
};

function buildVolunteerEmail(raw: EmailData) {
  const { volunteer_name, run_name, dateStr, leg, animals, group, notes } = esc(raw) as EmailData;
  const pickupName = leg?.pickup_name || leg?.pickup_address || '';
  const pickupAddr = leg?.pickup_name && leg?.pickup_address ? leg.pickup_address : '';
  const dropoffName = leg?.dropoff_name || leg?.dropoff_address || '';
  const dropoffAddr = leg?.dropoff_name && leg?.dropoff_address ? leg.dropoff_address : '';
  const pickupTime = leg?.pickup_time ? fmtTime(leg.pickup_time) : '';
  const dropoffTime = leg?.dropoff_time ? fmtTime(leg.dropoff_time) : '';

  const legHtml = leg ? `
    <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#f7f9f7;border-radius:8px;overflow:hidden;">
      <tr>
        <td style="padding:12px 16px;vertical-align:top;width:50%;border-right:1px solid #e2e8f0;">
          <p style="margin:0 0 2px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;font-weight:600;">Your pickup</p>
          ${pickupName ? `<p style="margin:0;font-size:14px;font-weight:600;color:#1a202c;">${pickupName}</p>` : ''}
          ${pickupAddr ? `<p style="margin:2px 0 0;font-size:12px;color:#4a5568;">${pickupAddr}</p>` : ''}
          ${pickupTime ? `<p style="margin:4px 0 0;font-size:13px;color:#2B5242;font-weight:600;">${pickupTime}</p>` : ''}
        </td>
        <td style="padding:12px 16px;vertical-align:top;width:50%;">
          <p style="margin:0 0 2px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;font-weight:600;">Your dropoff</p>
          ${dropoffName ? `<p style="margin:0;font-size:14px;font-weight:600;color:#1a202c;">${dropoffName}</p>` : ''}
          ${dropoffAddr ? `<p style="margin:2px 0 0;font-size:12px;color:#4a5568;">${dropoffAddr}</p>` : ''}
          ${dropoffTime ? `<p style="margin:4px 0 0;font-size:13px;color:#2B5242;font-weight:600;">${dropoffTime}</p>` : ''}
        </td>
      </tr>
    </table>
    <div style="background:#fffbeb;border-left:3px solid #d97706;border-radius:0 6px 6px 0;padding:10px 14px;margin:0 0 16px;">
      <p style="margin:0;font-size:13px;color:#92400e;">📱 <strong>Heads up:</strong> Please send your transport group a text with your ETA around the halfway point of your drive. It helps everyone coordinate handoffs!</p>
    </div>
  ` : '';

  const animalsHtml = animals.length ? `
    <div style="background:#f7f9f7;border-radius:8px;padding:12px 16px;margin:0 0 16px;">
      <p style="margin:0 0 10px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;font-weight:600;">Animals on this run</p>
      ${animals.map(a => {
        const icon = (a.pet_species || '').toLowerCase().includes('cat') ? '🐈' : '🐶';
        const details = [a.pet_size, a.crate_number ? `Crate ${a.crate_number}` : '', a.foster_name ? `Foster: ${a.foster_name}` : ''].filter(Boolean).join(' · ');
        return `<div style="display:flex;align-items:center;gap:8px;padding:4px 0;">
          <span style="font-size:16px;">${icon}</span>
          <div>
            <span style="font-size:13px;font-weight:600;color:#1a202c;">${a.pet_name}</span>
            ${details ? `<span style="font-size:12px;color:#6b7280;margin-left:6px;">${details}</span>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>
  ` : '';

  const groupHtml = group.length ? `
    <div style="background:#f7f9f7;border-radius:8px;padding:12px 16px;margin:0 0 16px;">
      <p style="margin:0 0 10px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#6b7280;font-weight:600;">Your transport group</p>
      ${group.map((p, i) => `
        ${i > 0 ? '<hr style="border:none;border-top:1px solid #e2e8f0;margin:8px 0;">' : ''}
        <div style="padding:2px 0;">
          <p style="margin:0;font-size:13px;font-weight:600;color:#1a202c;">${p.name}${p.is_me ? ' <span style="font-size:11px;font-weight:400;color:#6b7280;">(you)</span>' : ''}${p.is_coordinator ? ' <span style="font-size:11px;font-weight:400;color:#6b7280;">(coordinator)</span>' : ''}</p>
          <p style="margin:1px 0 0;font-size:12px;color:#4a5568;">${[p.role, p.phone, p.email, p.vehicle ? '🚗 ' + p.vehicle : ''].filter(Boolean).join(' · ')}</p>
        </div>
      `).join('')}
    </div>
  ` : '';

  const notesHtml = notes ? `
    <div style="border-left:3px solid #2B5242;border-radius:0 6px 6px 0;padding:10px 14px;background:#f0f8f4;margin:0 0 16px;">
      <p style="margin:0;font-size:13px;color:#1a4d2e;"><strong>Coordinator notes:</strong> ${notes}</p>
    </div>
  ` : '';

  return `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1a202c;">
      <div style="background:#2B5242;padding:24px 32px;border-radius:12px 12px 0 0;">
        <h1 style="color:#fff;margin:0;font-size:20px;">🐾 Every Pet Matters</h1>
      </div>
      <div style="background:#fff;padding:32px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px;">
        <p style="margin:0 0 8px;">Hi ${volunteer_name},</p>
        <p style="margin:0 0 16px;color:#4a5568;">This is a reminder that you're confirmed for a transport run <strong style="color:#1a202c;">tomorrow, ${dateStr}</strong>.</p>
        <p style="margin:0 0 4px;"><strong>Run:</strong> ${run_name}</p>
        ${legHtml}
        ${animalsHtml}
        ${groupHtml}
        ${notesHtml}
        <p style="margin:0;color:#4a5568;font-size:14px;">Thank you for helping these animals get where they need to go! 🐾</p>
        <div style="margin-top:32px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;color:#a0aec0;">
          Every Pet Matters · <a href="https://everypetmatters.org" style="color:#a0aec0;">everypetmatters.org</a>
        </div>
      </div>
    </div>
  `;
}

serve(async (req) => {
  try {
    const resendKey = Deno.env.get('RESEND_API_KEY');
    if (!resendKey) throw new Error('RESEND_API_KEY not set');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Only the daily scheduled job knows this secret
    const { data: allowed } = await supabase.rpc('check_job_secret', { p_name: 'transport_reminders', p_secret: req.headers.get('x-job-secret') ?? '' });
    if (allowed !== true) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: jsonHeaders });
    }

    // Find all runs with transport_date = tomorrow
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];

    const { data: runs, error: runsErr } = await supabase
      .from('transport_runs')
      .select('*')
      .eq('transport_date', tomorrowStr);

    if (runsErr) throw runsErr;
    if (!runs || runs.length === 0) {
      return new Response(JSON.stringify({ ok: true, message: 'No runs tomorrow' }), { headers: jsonHeaders });
    }

    const dateStr = fmtDate(tomorrowStr);
    let sent = 0;
    const errors: string[] = [];

    const send = async (to: string, subject: string, html: string) => {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'Every Pet Matters <transport@everypetmatters.org>', to: [to], subject: oneLine(subject), html }),
      });
      if (res.ok) sent++;
      else errors.push(await res.text());
    };

    for (const run of runs) {
      // Get confirmed signups, legs, and animals for this run
      const [signupsRes, legsRes, animalsRes] = await Promise.all([
        supabase.from('transport_volunteer_signups').select('*').eq('run_id', run.id).eq('status', 'confirmed'),
        supabase.from('transport_legs').select('*').eq('run_id', run.id).order('leg_order', { ascending: true }),
        supabase.from('transport_animals').select('*').eq('run_id', run.id),
      ]);

      const signups = signupsRes.data || [];
      const legs = legsRes.data || [];
      const animals = animalsRes.data || [];

      if (signups.length === 0) continue;

      // Build transport group list (all confirmed volunteers)
      const groupBase = signups.map(s => ({
        name: s.volunteer_name,
        role: s.need_type,
        phone: s.volunteer_phone || '',
        email: s.volunteer_email || '',
        vehicle: [s.vehicle_color, s.vehicle_make, s.vehicle_model].filter(Boolean).join(' '),
        leg_id: s.leg_id,
      }));

      // Add coordinator to group
      const coordinatorEntry = {
        name: run.coordinator_name || 'Coordinator',
        role: 'coordinator',
        phone: run.coordinator_phone || '',
        email: run.coordinator_email || '',
        vehicle: '',
        leg_id: null,
        is_coordinator: true,
      };

      // Send email to each confirmed volunteer
      for (const signup of signups) {
        if (!signup.volunteer_email) continue;
        const myLeg = signup.leg_id ? legs.find(l => l.id === signup.leg_id) || null : null;
        const group = [
          ...groupBase.map(g => ({ ...g, is_me: g.email === signup.volunteer_email })),
          coordinatorEntry,
        ];
        await send(signup.volunteer_email, `Reminder: Transport tomorrow — ${run.run_name}`, buildVolunteerEmail({
          volunteer_name: signup.volunteer_name,
          run_name: run.run_name,
          dateStr,
          leg: myLeg,
          animals,
          group,
          notes: run.notes || '',
        }));
      }

      // Send coordinator summary email
      if (run.coordinator_email) {
        await send(run.coordinator_email, `Tomorrow's transport run — ${run.run_name} (coordinator summary)`, buildVolunteerEmail({
          volunteer_name: run.coordinator_name || 'Coordinator',
          run_name: run.run_name,
          dateStr,
          leg: null,
          animals,
          group: [...groupBase.map(g => ({ ...g, is_me: false })), { ...coordinatorEntry, is_me: true }],
          notes: run.notes || '',
        }));
      }
    }

    if (errors.length) console.error('reminder errors:', errors);
    return new Response(JSON.stringify({ ok: true, sent, errors: errors.length }), { headers: jsonHeaders });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: 'Could not send reminders' }), { status: 500, headers: jsonHeaders });
  }
});
