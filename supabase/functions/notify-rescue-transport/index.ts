import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const fmtDate = (d: string) => {
  if (!d) return 'TBD';
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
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
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { run_id, is_update } = await req.json();
    if (!run_id) return new Response(JSON.stringify({ error: 'run_id required' }), { status: 400, headers: corsHeaders });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const resendKey = Deno.env.get('RESEND_API_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    // Fetch run details
    const { data: rawRun } = await supabase
      .from('transport_runs')
      .select('*')
      .eq('id', run_id)
      .single();
    if (!(await canManage(supabase, req, rawRun))) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeaders });
    const run = esc(rawRun);

    // Fetch animals with a rescue_name set
    const { data: animals } = await supabase
      .from('transport_animals')
      .select('*')
      .eq('run_id', run_id)
      .not('rescue_name', 'is', null)
      .neq('rescue_name', '');

    if (!animals || animals.length === 0) {
      return new Response(JSON.stringify({ ok: true, sent: 0 }), { headers: corsHeaders });
    }

    // Group animals by rescue_name
    const byRescue: Record<string, typeof animals> = {};
    for (const a of animals) {
      const key = a.rescue_name;
      if (!byRescue[key]) byRescue[key] = [];
      byRescue[key].push(a);
    }

    // Look up rescue emails
    const rescueNames = Object.keys(byRescue);
    const { data: rescues } = await supabase
      .from('rescues')
      .select('name, email')
      .in('name', rescueNames);

    const rescueEmailMap: Record<string, string> = {};
    for (const r of (rescues || [])) {
      rescueEmailMap[r.name] = r.email;
    }

    const dateStr = fmtDate(run.transport_date);
    const from = run.pickup_location || run.shelter_source || 'TBD';
    const to = run.dropoff_location || run.receiving_org_name || 'TBD';
    const action = is_update ? 'updated' : 'scheduled';
    let sent = 0;

    for (const [rawName, rawAnimals] of Object.entries(byRescue)) {
      const rescueName = esc(rawName);
      const rescueAnimals = esc(rawAnimals) as typeof rawAnimals;
      const email = rescueEmailMap[rawName];
      if (!email) continue;

      const animalRows = rescueAnimals.map(a => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #f0ebe6;font-weight:600;color:#0F3D1F;">${a.pet_name}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #f0ebe6;color:#57534e;text-transform:capitalize;">${a.pet_species || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #f0ebe6;color:#57534e;text-transform:capitalize;">${a.pet_size || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #f0ebe6;color:#57534e;">${a.crate_number ? 'Crate ' + a.crate_number : '—'}</td>
        </tr>`).join('');

      const html = `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;background:#FAF5F0;">
  <div style="background:#0F3D1F;padding:24px 28px;">
    <h1 style="color:#DEC0AA;font-size:20px;margin:0;">🐾 Transport Run ${action}: ${run.run_name}</h1>
  </div>
  <div style="background:#fff;padding:28px;border:1px solid #DEC0AA;border-top:none;font-size:15px;line-height:1.6;color:#292524;">
    <p style="margin:0 0 16px;">Hi ${rescueName},</p>
    <p style="margin:0 0 16px;">A transport run has been ${action} that includes animals from your rescue. Here are the details:</p>

    <table style="width:100%;border-collapse:collapse;border:1px solid #DEC0AA;border-radius:8px;overflow:hidden;margin-bottom:20px;">
      <tr style="background:#f5f0eb;">
        <td style="padding:8px 12px;font-weight:600;">Date</td>
        <td style="padding:8px 12px;">${dateStr}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;font-weight:600;">From</td>
        <td style="padding:8px 12px;">${from}</td>
      </tr>
      <tr style="background:#f5f0eb;">
        <td style="padding:8px 12px;font-weight:600;">To</td>
        <td style="padding:8px 12px;">${to}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;font-weight:600;">Coordinator</td>
        <td style="padding:8px 12px;">${run.coordinator_name || 'See signup page'}</td>
      </tr>
    </table>

    <p style="margin:0 0 10px;font-weight:600;color:#0F3D1F;">Your Animals on This Run</p>
    <table style="width:100%;border-collapse:collapse;border:1px solid #DEC0AA;border-radius:8px;overflow:hidden;margin-bottom:20px;">
      <thead>
        <tr style="background:#f5f0eb;">
          <th style="padding:8px 12px;text-align:left;font-weight:600;">Name</th>
          <th style="padding:8px 12px;text-align:left;font-weight:600;">Species</th>
          <th style="padding:8px 12px;text-align:left;font-weight:600;">Size</th>
          <th style="padding:8px 12px;text-align:left;font-weight:600;">Crate</th>
        </tr>
      </thead>
      <tbody>${animalRows}</tbody>
    </table>

    ${run.notes ? `<div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:12px 16px;margin-bottom:20px;"><strong>Coordinator Notes:</strong> ${run.notes}</div>` : ''}

    <p style="margin:0 0 16px;">You can log in to your Every Pet Matters shelter portal to confirm pickup and dropoff for each animal and upload any required paperwork (health certificates, transfer agreements, etc.).</p>

    <p style="margin:22px 0 0;">
      <a href="https://everypetmatters.org/ShelterPortal#transfers" style="display:inline-block;background:#b1511d;color:#fff;font-weight:700;padding:14px 24px;border-radius:999px;text-decoration:none;">View in Shelter Portal</a>
    </p>
  </div>
  <div style="text-align:center;padding:14px;color:#a8a29e;font-size:12px;">sent by Every Pet Matters</div>
</div>`;

      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'transport@everypetmatters.org',
          to: [email],
          subject: oneLine(`Transport run ${action}: ${rawRun.run_name} — ${dateStr}`),
          html,
          text: `Transport run ${action}: ${rawRun.run_name}\nDate: ${dateStr}\nFrom: ${rawRun.pickup_location || rawRun.shelter_source || 'TBD'} → To: ${rawRun.dropoff_location || rawRun.receiving_org_name || 'TBD'}\n\nYour animals:\n${rawAnimals.map(a => `• ${a.pet_name} (${a.pet_species || 'unknown'})`).join('\n')}\n\nLog in to confirm pickup/dropoff and upload paperwork: https://everypetmatters.org/ShelterPortal#transfers`,
        }),
      });
      sent++;
    }

    return new Response(JSON.stringify({ ok: true, sent }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: 'Could not send the notice' }), { status: 500, headers: corsHeaders });
  }
});
