import { useEffect, useState } from 'react';
import { Check, Dog, PawPrint } from 'lucide-react';
import { BRAND, walksApi, fmtTime, fmtDate } from '@/components/walks/walksApi';

const HOUR_CHOICES = [0.5, 1, 1.5, 2, 2.5, 3];
const hoursLabel = (h) => (h < 1 ? '30 min' : `${h} hr${h === 1 ? '' : 's'}`);

export default function WalkCheckIn() {
  const token = new URLSearchParams(window.location.search).get('t');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState([]);
  const [other, setOther] = useState('');
  const [hours, setHours] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [cancelled, setCancelled] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    if (!token) { setError('This link is missing something. Please use the link from your text or email.'); return; }
    walksApi.booking(token).then(d => {
      setData(d);
      setPicked(d.booking.dog_ids?.length ? d.booking.dog_ids : (d.booking.requested_dog_ids || []));
      setOther(d.booking.dogs_other || '');
      const def = d.booking.hours ?? d.booking.default_hours;
      setHours(HOUR_CHOICES.reduce((best, h) => (Math.abs(h - def) < Math.abs(best - def) ? h : best), HOUR_CHOICES[0]));
    }).catch(e => setError(e.message));
  }, [token]);

  const toggle = (id) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  const save = async () => {
    setError('');
    setSaving(true);
    try {
      const r = await walksApi.checkin({ token, dog_ids: picked, dogs_other: other, hours });
      setSaved(r);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  };

  const doCancel = async () => {
    setError('');
    try { await walksApi.cancel(token); setCancelled(true); } catch (e) { setError(e.message); }
  };

  const shell = (children) => (
    <div className="walk-page min-h-screen pb-16" style={{ background: BRAND.cream }}>
      <header className="px-4 py-6" style={{ background: BRAND.green }}>
        <div className="max-w-2xl mx-auto flex items-center gap-2 text-white">
          <PawPrint className="w-6 h-6" style={{ color: BRAND.tan }} />
          <span className="text-xl font-black">{data?.program?.name || 'Dog walking'}</span>
        </div>
      </header>
      <main className="max-w-2xl mx-auto px-4 pt-6 space-y-5">{children}</main>
    </div>
  );
  const card = 'bg-white rounded-3xl p-6 shadow-sm';
  const cardStyle = { border: `1px solid ${BRAND.tan}` };

  if (!data) return shell(error ? <p className={`${card} text-xl`} style={cardStyle}>{error}</p> : <div className="w-10 h-10 mx-auto mt-16 border-4 rounded-full animate-spin" style={{ borderColor: BRAND.tan, borderTopColor: BRAND.green }} />);

  const { booking: b, volunteer, dogs } = data;
  const backLink = `/walk/${data.program.slug}`;

  if (cancelled || b.status === 'cancelled') {
    return shell(
      <div className={`${card} text-center`} style={cardStyle}>
        <h1 className="text-3xl font-black mb-2" style={{ color: BRAND.green }}>Your walk is cancelled</h1>
        <p className="text-lg text-stone-600 mb-6">Thanks for letting us know. We hope to see you another time!</p>
        <a href={backLink} className="inline-block px-6 py-4 rounded-full text-lg font-bold text-white" style={{ background: BRAND.orange }}>Pick a new time</a>
      </div>
    );
  }

  if (saved) {
    return shell(
      <div className={`${card} text-center`} style={cardStyle}>
        <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4" style={{ background: BRAND.green }}>
          <Check className="w-9 h-9 text-white" strokeWidth={3} />
        </div>
        <h1 className="text-3xl font-black mb-2" style={{ color: BRAND.green }}>Thank you, {volunteer.first_name}!</h1>
        <p className="text-xl mb-1">You have walked</p>
        <p className="text-5xl font-black mb-1" style={{ color: BRAND.orange }}>{saved.month_hours} hours</p>
        <p className="text-xl mb-6">this month.</p>
        <a href={backLink} className="inline-block px-6 py-4 rounded-full text-lg font-bold text-white" style={{ background: BRAND.orange }}>Sign up for another walk</a>
      </div>
    );
  }

  return shell(
    <>
      <div className={card} style={cardStyle}>
        <p className="text-lg text-stone-500">Hi {volunteer.first_name}! Your walk:</p>
        <h1 className="text-3xl font-black" style={{ color: BRAND.green }}>{fmtDate(b.walk_date)}</h1>
        <p className="text-xl">{b.label} · {fmtTime(b.start)} – {fmtTime(b.end)}</p>
        {data.program.address && <p className="text-base text-stone-500 mt-1">{data.program.address}</p>}
        <p className="text-base mt-3 font-semibold" style={{ color: BRAND.greenSoft }}>Your hours this month: {data.month_hours}</p>
      </div>

      {b.can_check_in ? (
        <>
          <div className={card} style={cardStyle}>
            <h2 className="text-2xl font-black mb-1" style={{ color: BRAND.green }}>Which dogs did you walk?</h2>
            <p className="text-lg text-stone-600 mb-4">Tap each dog you walked.</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {dogs.map(d => {
                const on = picked.includes(d.id);
                return (
                  <button
                    key={d.id} type="button" onClick={() => toggle(d.id)}
                    className="relative rounded-2xl overflow-hidden border-4 text-left"
                    style={{ borderColor: on ? BRAND.orange : 'transparent', outline: on ? 'none' : `1px solid ${BRAND.tan}` }}
                  >
                    <div className="aspect-square bg-stone-100 flex items-center justify-center">
                      {d.photo_url ? <img src={d.photo_url} alt="" className="w-full h-full object-cover" /> : <Dog className="w-12 h-12 text-stone-300" />}
                    </div>
                    <div className="p-2 text-lg font-black" style={{ color: BRAND.green, background: on ? '#FBEDE4' : '#fff' }}>{d.name}</div>
                    {on && <span className="absolute top-2 right-2 w-9 h-9 rounded-full flex items-center justify-center" style={{ background: BRAND.orange }}><Check className="w-6 h-6 text-white" strokeWidth={3} /></span>}
                  </button>
                );
              })}
            </div>
            <label className="block mt-5">
              <span className="block text-lg font-bold mb-1" style={{ color: BRAND.green }}>A dog not on the list?</span>
              <input value={other} onChange={e => setOther(e.target.value)} placeholder="Type their name" className="w-full text-xl px-4 py-4 rounded-2xl border-2 outline-none" style={{ borderColor: BRAND.tan }} />
            </label>
          </div>

          <div className={card} style={cardStyle}>
            <h2 className="text-2xl font-black mb-4" style={{ color: BRAND.green }}>About how long were you there?</h2>
            <div className="grid grid-cols-3 gap-3">
              {HOUR_CHOICES.map(h => (
                <button key={h} type="button" onClick={() => setHours(h)} className="py-4 rounded-2xl text-xl font-bold border-2"
                  style={{ borderColor: hours === h ? BRAND.orange : BRAND.tan, background: hours === h ? '#FBEDE4' : '#fff', color: BRAND.green }}>
                  {hoursLabel(h)}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-lg font-semibold p-3 rounded-xl" style={{ background: '#FEE2E2', color: '#991B1B' }}>{error}</p>}
          <button onClick={save} disabled={saving} className="w-full py-5 rounded-full text-2xl font-black text-white disabled:opacity-60" style={{ background: BRAND.orange }}>
            {saving ? 'Saving…' : b.status === 'completed' ? 'Update my walk' : 'Done'}
          </button>
        </>
      ) : (
        <div className={card} style={cardStyle}>
          <p className="text-lg">After your walk, come back to this page (or tap the link we text you) to tell us which dogs you walked.</p>
        </div>
      )}

      {b.can_cancel && (
        <div className="text-center pt-2">
          {error && !b.can_check_in && <p className="text-lg font-semibold p-3 rounded-xl mb-3" style={{ background: '#FEE2E2', color: '#991B1B' }}>{error}</p>}
          {confirmCancel ? (
            <div className={card} style={cardStyle}>
              <p className="text-xl font-bold mb-4">Cancel your walk on {fmtDate(b.walk_date, { weekday: 'long', month: 'short', day: 'numeric' })}?</p>
              <div className="flex gap-3 justify-center">
                <button onClick={doCancel} className="px-6 py-4 rounded-full text-lg font-bold text-white" style={{ background: '#b91c1c' }}>Yes, cancel it</button>
                <button onClick={() => setConfirmCancel(false)} className="px-6 py-4 rounded-full text-lg font-bold" style={{ border: `2px solid ${BRAND.green}`, color: BRAND.green }}>No, keep it</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmCancel(true)} className="text-lg font-bold underline" style={{ color: '#b91c1c' }}>I can't make it — cancel my walk</button>
          )}
        </div>
      )}
    </>
  );
}
