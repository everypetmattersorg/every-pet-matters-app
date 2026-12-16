import { useEffect, useMemo, useState } from 'react';
import { Download, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import { BRAND, walksApi, fmtTime, fmtDate } from '@/components/walks/walksApi';

const TABS = [
  { key: 'schedule', label: 'Who is coming' },
  { key: 'hours', label: 'Volunteer hours' },
  { key: 'dogs', label: 'Dogs' },
  { key: 'settings', label: 'Note & waiver' },
];
const STATUS_LABEL = { booked: 'Booked', completed: 'Walked', cancelled: 'Cancelled', no_show: 'No-show' };

function csvDownload(filename, rows) {
  const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
}

export default function WalkAdmin() {
  const slug = new URLSearchParams(window.location.search).get('program') || 'snowflake-aco';
  const { isAuthenticated, navigateToLogin } = useAuth();
  const [tab, setTab] = useState('schedule');
  const [month, setMonth] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = (m = month) => walksApi.admin(slug, m).then(d => { setData(d); setMonth(d.month); setError(''); }).catch(e => setError(e.message));
  useEffect(() => { if (isAuthenticated) load(); }, [isAuthenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (action, payload, msg) => {
    setBusy(true);
    try {
      const r = await walksApi.adminAction(slug, action, payload);
      toast.success(typeof msg === 'function' ? msg(r) : msg);
      await load();
    } catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  const vName = useMemo(() => Object.fromEntries((data?.volunteers || []).map(v => [v.id, v])), [data]);
  const dogName = useMemo(() => Object.fromEntries((data?.dogs || []).map(d => [d.id, d.name])), [data]);

  if (!isAuthenticated) {
    return <div className="max-w-xl mx-auto p-10 text-center"><p className="text-lg mb-4">Staff need to log in to manage dog walking.</p><button onClick={() => navigateToLogin()} className="px-6 py-3 rounded-full font-bold text-white" style={{ background: BRAND.orange }}>Log in</button></div>;
  }
  if (error && !data) return <div className="max-w-xl mx-auto p-10 text-center text-lg">{error}</div>;
  if (!data) return <div className="p-10 text-center">Loading…</div>;

  const { program, today } = data;
  const upcoming = data.bookings.filter(b => b.walk_date >= today && b.status !== 'cancelled');
  const monthBookings = data.bookings.filter(b => b.walk_date.startsWith(month));

  return (
    <div className="walk-page max-w-5xl mx-auto px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide" style={{ color: BRAND.orangeSoft }}>Dog walking · staff</p>
          <h1 className="text-3xl font-black" style={{ color: BRAND.green }}>{program.name}</h1>
        </div>
        <a href={`/walk/${program.slug}`} target="_blank" rel="noreferrer" className="px-4 py-2 rounded-full font-bold text-white" style={{ background: BRAND.green }}>Open public page</a>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} className="px-4 py-2 rounded-full font-bold border-2"
            style={{ borderColor: BRAND.green, background: tab === t.key ? BRAND.green : '#fff', color: tab === t.key ? '#fff' : BRAND.green }}>{t.label}</button>
        ))}
      </div>

      {tab === 'schedule' && (
        <div className="bg-white rounded-2xl border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left"><tr>{['Date', 'Time', 'Volunteer', 'Contact', 'Dogs walked', 'Hours', 'Status'].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
            <tbody>
              {[...data.bookings].filter(b => b.walk_date >= today || b.walk_date.startsWith(month)).sort((a, b) => (a.walk_date + a.start_time > b.walk_date + b.start_time ? -1 : 1)).map(b => {
                const v = vName[b.volunteer_id] || {};
                return (
                  <tr key={b.id} className="border-t align-top">
                    <td className="p-3 whitespace-nowrap font-semibold">{fmtDate(b.walk_date, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                    <td className="p-3 whitespace-nowrap">{fmtTime(b.start_time.slice(0, 5))}–{fmtTime(b.end_time.slice(0, 5))}</td>
                    <td className="p-3">{v.name}</td>
                    <td className="p-3 text-stone-600">{v.phone && <div>{v.phone}{v.sms_opt_in ? ' (texts ok)' : ''}</div>}<div>{v.email}</div></td>
                    <td className="p-3">{[...(b.dog_ids || []).map(id => dogName[id]), b.dogs_other].filter(Boolean).join(', ') || <span className="text-stone-400">—</span>}</td>
                    <td className="p-3">{b.hours ?? '—'}</td>
                    <td className="p-3">
                      <select value={b.status} disabled={busy} onChange={e => act('admin_set_booking_status', { booking_id: b.id, status: e.target.value }, 'Updated')} className="border rounded-lg px-2 py-1">
                        {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {upcoming.length === 0 && <p className="p-4 text-stone-500">No upcoming walks booked.</p>}
        </div>
      )}

      {tab === 'hours' && (
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <input type="month" value={month} onChange={e => { setMonth(e.target.value); load(e.target.value); }} className="border rounded-lg px-3 py-2" />
            <span className="font-bold" style={{ color: BRAND.green }}>
              Total: {data.volunteers.reduce((t, v) => t + v.month.hours, 0).toFixed(1)} hrs · {monthBookings.filter(b => b.status !== 'cancelled').length} walks
            </span>
            <button
              onClick={() => csvDownload(`dog-walk-hours-${month}.csv`, [
                ['Name', 'Email', 'Phone', 'Walks', 'Hours', 'Dog walks', 'Waiver signed'],
                ...data.volunteers.filter(v => v.month.walks).map(v => [v.name, v.email, v.phone, v.month.walks, v.month.hours, v.month.dogs, v.waiver_accepted_at?.slice(0, 10)]),
              ])}
              className="ml-auto inline-flex items-center gap-2 px-4 py-2 rounded-full font-bold border-2" style={{ borderColor: BRAND.green, color: BRAND.green }}
            ><Download className="w-4 h-4" /> Download CSV</button>
          </div>
          <div className="bg-white rounded-2xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-left"><tr>{['Volunteer', 'Walks', 'Hours', 'Dog walks', 'Waiver signed'].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
              <tbody>
                {[...data.volunteers].sort((a, b) => b.month.hours - a.month.hours).map(v => (
                  <tr key={v.id} className="border-t">
                    <td className="p-3"><div className="font-semibold">{v.name}</div><div className="text-stone-500">{v.email}</div></td>
                    <td className="p-3">{v.month.walks}</td>
                    <td className="p-3 font-bold">{v.month.hours}</td>
                    <td className="p-3">{v.month.dogs}</td>
                    <td className="p-3 text-stone-600">{v.waiver_accepted_at ? `${new Date(v.waiver_accepted_at).toLocaleDateString()} as "${v.waiver_signature}" (v${v.waiver_version})` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.volunteers.length === 0 && <p className="p-4 text-stone-500">No volunteers yet.</p>}
          </div>
        </div>
      )}

      {tab === 'dogs' && <DogsTab data={data} busy={busy} act={act} />}
      {tab === 'settings' && <SettingsTab program={program} busy={busy} act={act} />}
    </div>
  );
}

function DogsTab({ data, busy, act }) {
  const blank = { name: '', notes: '', photo_url: '' };
  const [draft, setDraft] = useState(blank);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {data.program.shelter_connection_id && (
          <button disabled={busy} onClick={() => act('admin_sync_shelterluv', {}, r => `Pulled ${r.dogs} dogs from ShelterLuv`)} className="inline-flex items-center gap-2 px-4 py-2 rounded-full font-bold text-white" style={{ background: BRAND.green }}>
            <RefreshCw className="w-4 h-4" /> Pull dogs from ShelterLuv
          </button>
        )}
      </div>
      <form onSubmit={e => { e.preventDefault(); act('admin_save_dog', { dog: draft }, 'Dog added').then(() => setDraft(blank)); }} className="bg-white rounded-2xl border p-4 grid sm:grid-cols-4 gap-3 items-end">
        <label className="text-sm font-semibold">Name<input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <label className="text-sm font-semibold">Notes for walkers<input value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} placeholder="e.g. pulls, no other dogs" className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <label className="text-sm font-semibold">Photo URL<input value={draft.photo_url} onChange={e => setDraft({ ...draft, photo_url: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <button disabled={busy} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full font-bold text-white" style={{ background: BRAND.orange }}><Plus className="w-4 h-4" /> Add dog</button>
      </form>
      <div className="bg-white rounded-2xl border divide-y">
        {data.dogs.map(d => (
          <div key={d.id} className={`flex items-center gap-3 p-3 ${d.active ? '' : 'opacity-50'}`}>
            <div className="w-12 h-12 rounded-lg bg-stone-100 overflow-hidden shrink-0">{d.photo_url && <img src={d.photo_url} alt="" className="w-full h-full object-cover" />}</div>
            <div className="flex-1 min-w-0">
              <div className="font-bold">{d.name} {d.shelterluv_id && <span className="text-xs text-stone-400 font-normal">ShelterLuv</span>}</div>
              <input defaultValue={d.notes || ''} placeholder="Notes for walkers" onBlur={e => e.target.value !== (d.notes || '') && act('admin_save_dog', { dog: { ...d, notes: e.target.value } }, 'Saved')} className="w-full text-sm border rounded px-2 py-1 mt-1" />
            </div>
            <button disabled={busy} onClick={() => act('admin_save_dog', { dog: { ...d, active: !d.active } }, d.active ? `${d.name} hidden` : `${d.name} shown`)} className="px-3 py-1 rounded-full text-sm font-bold border" style={{ color: BRAND.green }}>
              {d.active ? 'Hide (adopted/gone)' : 'Show again'}
            </button>
          </div>
        ))}
        {data.dogs.length === 0 && <p className="p-4 text-stone-500">No dogs yet. Add them above{data.program.shelter_connection_id ? ' or pull them from ShelterLuv' : ''}.</p>}
      </div>
    </div>
  );
}

function SettingsTab({ program, busy, act }) {
  const [f, setF] = useState({
    memo: program.memo || '', address: program.address || '', waiver_text: program.waiver_text || '',
    notify_emails: (program.notify_emails || []).join(', '), admin_emails: (program.admin_emails || []).join(', '),
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const split = (s) => s.split(/[\s,;]+/).filter(Boolean);
  return (
    <form
      onSubmit={e => { e.preventDefault(); act('admin_update_program', { patch: { ...f, notify_emails: split(f.notify_emails), admin_emails: split(f.admin_emails) } }, 'Saved'); }}
      className="bg-white rounded-2xl border p-5 space-y-4"
    >
      <label className="block font-semibold">Note at the top of the page<textarea rows={3} value={f.memo} onChange={set('memo')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
      <label className="block font-semibold">Address<input value={f.address} onChange={set('address')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
      <label className="block font-semibold">Email staff when someone signs up (comma separated)<input value={f.notify_emails} onChange={set('notify_emails')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
      <label className="block font-semibold">Staff who can use this page (their login emails)<input value={f.admin_emails} onChange={set('admin_emails')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
      <label className="block font-semibold">Waiver text <span className="font-normal text-stone-500">(changing it makes the next sign-up record the new version, v{program.waiver_version + 1})</span>
        <textarea rows={12} value={f.waiver_text} onChange={set('waiver_text')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal font-mono text-sm" />
      </label>
      <button disabled={busy} className="px-6 py-3 rounded-full font-bold text-white" style={{ background: BRAND.orange }}>Save</button>
    </form>
  );
}
