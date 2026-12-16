import { useEffect, useMemo, useState } from 'react';
import { Download, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { BRAND, DAY_NAMES, walksApi, fmtTime, fmtDate, hoursSummary } from '@/components/walks/walksApi';

const TABS = [
  { key: 'schedule', label: 'Who is coming' },
  { key: 'hours', label: 'Volunteer hours' },
  { key: 'dogs', label: 'Dogs' },
  { key: 'settings', label: 'Note, hours & waiver' },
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
  const { search } = useLocation();
  const slug = new URLSearchParams(search).get('program') || 'snowflake-aco';
  const { isAuthenticated, navigateToLogin } = useAuth();
  const [tab, setTab] = useState('schedule');
  const [month, setMonth] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = (m = month) => walksApi.admin(slug, m).then(d => { setData(d); setMonth(d.month); setError(''); }).catch(e => setError(e.message));
  useEffect(() => { if (isAuthenticated) { setData(null); load(''); } }, [isAuthenticated, slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (action, payload, msg) => {
    setBusy(true);
    try {
      const r = await walksApi.adminAction(slug, action, payload);
      toast.success(typeof msg === 'function' ? msg(r) : msg);
      await load();
      return true;
    } catch (e) { toast.error(e.message); return false; }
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
            <thead className="bg-stone-50 text-left"><tr>{['Date', 'Time', 'Volunteer', 'Contact', 'Dogs', 'Hours', 'Status'].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead>
            <tbody>
              {[...data.bookings].filter(b => b.walk_date >= today || b.walk_date.startsWith(month)).sort((a, b) => (a.walk_date + a.start_time > b.walk_date + b.start_time ? -1 : 1)).map(b => {
                const v = vName[b.volunteer_id] || {};
                return (
                  <tr key={b.id} className="border-t align-top">
                    <td className="p-3 whitespace-nowrap font-semibold">{fmtDate(b.walk_date, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                    <td className="p-3 whitespace-nowrap">{fmtTime(b.start_time.slice(0, 5))}–{fmtTime(b.end_time.slice(0, 5))}</td>
                    <td className="p-3">{v.name}</td>
                    <td className="p-3 text-stone-600">{v.phone && <div>{v.phone}{v.sms_opt_in ? ' (texts ok)' : ''}</div>}<div>{v.email}</div></td>
                    <td className="p-3">
                      {(b.requested_dog_ids || []).length > 0 && <div className="text-stone-500">Wants: {b.requested_dog_ids.map(id => dogName[id]).filter(Boolean).join(', ')}</div>}
                      {(b.dog_ids?.length || b.dogs_other)
                        ? <div>Walked: {[...(b.dog_ids || []).map(id => dogName[id]), b.dogs_other].filter(Boolean).join(', ')}</div>
                        : !(b.requested_dog_ids || []).length && <span className="text-stone-400">—</span>}
                    </td>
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

function ShelterLuvBox({ data, busy, act }) {
  const sl = data.shelterluv || {};
  const [key, setKey] = useState('');
  const [editing, setEditing] = useState(false);
  const showForm = !sl.connected || editing;
  const synced = sl.synced_at ? new Date(sl.synced_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;
  return (
    <div className="bg-white rounded-2xl border p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-bold text-lg" style={{ color: BRAND.green }}>ShelterLuv</div>
          {sl.connected ? (
            <div className="text-sm text-stone-600">
              Connected{sl.key_hint ? ` (key ending ${sl.key_hint.slice(1)})` : ' through the shelter connection'}.
              {synced ? ` Last pulled ${synced}, ${sl.dog_count ?? 0} dogs.` : ' Not pulled yet.'} Dogs refresh every afternoon on their own.
            </div>
          ) : (
            <div className="text-sm text-stone-600">Paste your ShelterLuv API key to fill in the dogs automatically. Find it in ShelterLuv under Settings → Integrations → API Key.</div>
          )}
          {sl.error && <div className="text-sm font-semibold mt-1" style={{ color: '#b91c1c' }}>Last pull failed: {sl.error}</div>}
        </div>
        {sl.connected && (
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} onClick={() => act('admin_sync_shelterluv', {}, r => `Pulled ${r.dogs} dogs from ShelterLuv${r.new_dogs ? ` (${r.new_dogs} new)` : ''}`)} className="inline-flex items-center gap-2 px-4 py-2 rounded-full font-bold text-white" style={{ background: BRAND.green }}>
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} /> Pull dogs now
            </button>
            {sl.own_key && !editing && <button disabled={busy} onClick={() => setEditing(true)} className="px-4 py-2 rounded-full font-bold border" style={{ color: BRAND.green }}>Change key</button>}
            {sl.own_key && <button disabled={busy} onClick={() => window.confirm('Disconnect ShelterLuv? Dogs already listed stay until you hide them.') && act('admin_remove_shelterluv_key', {}, 'ShelterLuv disconnected')} className="px-4 py-2 rounded-full font-bold border text-red-700">Disconnect</button>}
          </div>
        )}
      </div>
      {showForm && (
        <form
          onSubmit={async e => {
            e.preventDefault();
            const ok = await act('admin_set_shelterluv_key', { api_key: key }, r => `Connected! Pulled ${r.dogs} dogs from ShelterLuv`);
            if (ok) { setKey(''); setEditing(false); }
          }}
          className="flex flex-wrap gap-2 items-end"
        >
          <label className="text-sm font-semibold flex-1 min-w-[240px]">ShelterLuv API key
            <input type="password" autoComplete="off" required value={key} onChange={e => setKey(e.target.value)} placeholder="Paste key here" className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" />
          </label>
          <button disabled={busy || !key.trim()} className="px-4 py-2 rounded-full font-bold text-white disabled:opacity-50" style={{ background: BRAND.orange }}>{busy ? 'Checking…' : 'Connect'}</button>
          {editing && <button type="button" onClick={() => { setEditing(false); setKey(''); }} className="px-4 py-2 rounded-full font-bold border">Cancel</button>}
        </form>
      )}
      <p className="text-xs text-stone-500">The key is stored privately on the server. Volunteers never see it. Dogs on hold or in quarantine in ShelterLuv start hidden; use "Show again" if one can be walked.</p>
    </div>
  );
}

function DogsTab({ data, busy, act }) {
  const blank = { name: '', notes: '', photo_url: '' };
  const [draft, setDraft] = useState(blank);
  return (
    <div className="space-y-4">
      <ShelterLuvBox data={data} busy={busy} act={act} />
      <form onSubmit={async e => { e.preventDefault(); if (await act('admin_save_dog', { dog: draft }, 'Dog added')) setDraft(blank); }} className="bg-white rounded-2xl border p-4 grid sm:grid-cols-4 gap-3 items-end">
        <label className="text-sm font-semibold">Name<input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <label className="text-sm font-semibold">Notes for walkers<input value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} placeholder="e.g. pulls, no other dogs" className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <label className="text-sm font-semibold">Photo URL<input value={draft.photo_url} onChange={e => setDraft({ ...draft, photo_url: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <button disabled={busy} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full font-bold text-white" style={{ background: BRAND.orange }}><Plus className="w-4 h-4" /> Add dog by hand</button>
      </form>
      <div className="bg-white rounded-2xl border divide-y">
        {data.dogs.map(d => (
          <div key={d.id} className={`flex items-center gap-3 p-3 ${d.active ? '' : 'opacity-50'}`}>
            <div className="w-12 h-12 rounded-lg bg-stone-100 overflow-hidden shrink-0">{d.photo_url && <img src={d.photo_url} alt="" className="w-full h-full object-cover" />}</div>
            <div className="flex-1 min-w-0">
              <div className="font-bold">
                {d.name}{' '}
                <span className="text-xs text-stone-500 font-normal">{[d.sex, d.age_text, d.breed].filter(Boolean).join(' · ')}</span>
                {d.shelterluv_id && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-normal">ShelterLuv{d.shelterluv_status ? `: ${d.shelterluv_status}` : ''}</span>}
              </div>
              <input defaultValue={d.notes || ''} placeholder="Notes for walkers" onBlur={e => e.target.value !== (d.notes || '') && act('admin_save_dog', { dog: { ...d, notes: e.target.value } }, 'Saved')} className="w-full text-sm border rounded px-2 py-1 mt-1" />
            </div>
            <button disabled={busy} onClick={() => act('admin_save_dog', { dog: { ...d, active: !d.active } }, d.active ? `${d.name} hidden` : `${d.name} shown`)} className="px-3 py-1 rounded-full text-sm font-bold border" style={{ color: BRAND.green }}>
              {d.active ? 'Hide' : 'Show again'}
            </button>
          </div>
        ))}
        {data.dogs.length === 0 && <p className="p-4 text-stone-500">No dogs yet. Connect ShelterLuv above, or add dogs by hand.</p>}
      </div>
    </div>
  );
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const newSession = () => ({ key: '', label: 'Morning', start: '09:00', end: '11:00', capacity: 4 });

function HoursEditor({ schedule, onChange }) {
  const update = (day, idx, patch) => {
    const list = [...(schedule[day] || [])];
    list[idx] = { ...list[idx], ...patch };
    onChange({ ...schedule, [day]: list });
  };
  const remove = (day, idx) => {
    const list = (schedule[day] || []).filter((_, i) => i !== idx);
    const next = { ...schedule, [day]: list };
    if (!list.length) delete next[day];
    onChange(next);
  };
  const add = (day) => onChange({ ...schedule, [day]: [...(schedule[day] || []), newSession()] });

  return (
    <div className="divide-y border rounded-xl">
      {DAY_ORDER.map(d => {
        const sessions = schedule[String(d)] || [];
        return (
          <div key={d} className="p-3 flex flex-col sm:flex-row gap-3">
            <div className="sm:w-28 font-bold pt-2" style={{ color: BRAND.green }}>{DAY_NAMES[d]}</div>
            <div className="flex-1 space-y-2">
              {sessions.length === 0 && <div className="text-stone-400 pt-2">Closed for walks</div>}
              {sessions.map((s, i) => (
                <div key={i} className="flex flex-wrap items-end gap-2">
                  <label className="text-xs font-semibold text-stone-500">Name
                    <input value={s.label} onChange={e => update(String(d), i, { label: e.target.value })} className="block w-32 border rounded-lg px-2 py-1.5 text-sm text-stone-900 font-normal" />
                  </label>
                  <label className="text-xs font-semibold text-stone-500">From
                    <input type="time" step="900" value={s.start} onChange={e => update(String(d), i, { start: e.target.value })} className="block border rounded-lg px-2 py-1.5 text-sm text-stone-900 font-normal" />
                  </label>
                  <label className="text-xs font-semibold text-stone-500">To
                    <input type="time" step="900" value={s.end} onChange={e => update(String(d), i, { end: e.target.value })} className="block border rounded-lg px-2 py-1.5 text-sm text-stone-900 font-normal" />
                  </label>
                  <label className="text-xs font-semibold text-stone-500">Walkers max
                    <input type="number" min="1" max="50" value={s.capacity ?? ''} placeholder="No limit" onChange={e => update(String(d), i, { capacity: e.target.value ? Number(e.target.value) : null })} className="block w-24 border rounded-lg px-2 py-1.5 text-sm text-stone-900 font-normal" />
                  </label>
                  <button type="button" onClick={() => remove(String(d), i)} className="p-2 rounded-lg text-red-700 hover:bg-red-50" aria-label="Remove this time"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
              <button type="button" onClick={() => add(String(d))} className="inline-flex items-center gap-1 text-sm font-bold" style={{ color: BRAND.orange }}>
                <Plus className="w-4 h-4" /> Add a time
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SettingsTab({ program, busy, act }) {
  const [f, setF] = useState({
    name: program.name || '', place_name: program.place_name || '',
    memo: program.memo || '', address: program.address || '', waiver_text: program.waiver_text || '',
    notify_emails: (program.notify_emails || []).join(', '), admin_emails: (program.admin_emails || []).join(', '),
    booking_window_days: program.booking_window_days ?? 14,
  });
  const [schedule, setSchedule] = useState(() => JSON.parse(JSON.stringify(program.schedule || {})));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const split = (s) => s.split(/[\s,;]+/).filter(Boolean);
  const summary = hoursSummary(schedule);
  const box = 'bg-white rounded-2xl border p-5 space-y-3';
  const h = 'text-xl font-black';

  const save = (e) => {
    e.preventDefault();
    for (const sessions of Object.values(schedule)) for (const s of sessions) {
      if (!s.label?.trim() || !s.start || !s.end) return toast.error('Every walk time needs a name, a start, and an end.');
      if (s.end <= s.start) return toast.error(`"${s.label}" ends before it starts.`);
    }
    act('admin_update_program', {
      patch: {
        ...f,
        booking_window_days: Number(f.booking_window_days),
        notify_emails: split(f.notify_emails), admin_emails: split(f.admin_emails), schedule,
      },
    }, 'Saved. The public page is updated.');
  };

  return (
    <form onSubmit={save} className="space-y-5">
      <section className={box}>
        <h2 className={h} style={{ color: BRAND.green }}>Page title</h2>
        <input required value={f.name} onChange={set('name')} className="w-full border rounded-lg px-3 py-2 text-lg font-bold" />
        <label className="block text-sm font-semibold">Place name used in texts and emails
          <span className="block font-normal text-stone-500">Reads as: "Reminder: dog walking at {f.place_name || f.name} tomorrow"</span>
          <input value={f.place_name} onChange={set('place_name')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" />
        </label>
      </section>

      <section className={box}>
        <h2 className={h} style={{ color: BRAND.green }}>Note at the top of the page</h2>
        <p className="text-sm text-stone-500">Shown in a yellow box above everything else. Good for closures, what to wear, or where to check in. Leave it empty to hide it.</p>
        <textarea rows={3} value={f.memo} onChange={set('memo')} className="w-full border rounded-lg px-3 py-2" />
      </section>

      <section className={box}>
        <h2 className={h} style={{ color: BRAND.green }}>Walk hours</h2>
        <p className="text-sm text-stone-500">Volunteers can only sign up for these times. Changing hours doesn't affect walks people already booked.</p>
        <HoursEditor schedule={schedule} onChange={setSchedule} />
        <div className="text-sm rounded-lg p-3" style={{ background: BRAND.cream }}>
          <span className="font-bold">Shows on the page as: </span>
          {summary.length ? summary.map(s => `${s.days} ${s.text}`).join(' · ') : 'No walk hours (nobody can sign up)'}
        </div>
        <label className="block text-sm font-semibold">How many days ahead people can sign up
          <input type="number" min="1" max="90" value={f.booking_window_days} onChange={set('booking_window_days')} className="block mt-1 w-24 border rounded-lg px-3 py-2 font-normal" />
        </label>
      </section>

      <section className={box}>
        <h2 className={h} style={{ color: BRAND.green }}>Location & staff</h2>
        <label className="block font-semibold">Address<input value={f.address} onChange={set('address')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <label className="block font-semibold">Email staff when someone signs up (comma separated)<input value={f.notify_emails} onChange={set('notify_emails')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
        <label className="block font-semibold">Staff who can use this page (their login emails)<input value={f.admin_emails} onChange={set('admin_emails')} className="mt-1 w-full border rounded-lg px-3 py-2 font-normal" /></label>
      </section>

      <section className={box}>
        <h2 className={h} style={{ color: BRAND.green }}>Waiver</h2>
        <p className="text-sm text-stone-500">If you change it, sign-ups after that record the new version (v{program.waiver_version + 1}).</p>
        <textarea rows={12} value={f.waiver_text} onChange={set('waiver_text')} className="w-full border rounded-lg px-3 py-2 font-mono text-sm" />
      </section>

      <div className="sticky bottom-4">
        <button disabled={busy} className="px-8 py-3 rounded-full font-bold text-white shadow-lg" style={{ background: BRAND.orange }}>{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  );
}
