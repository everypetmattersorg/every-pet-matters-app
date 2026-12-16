import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, Clock, Dog, Facebook, Heart, Link2, MapPin, MessageSquare, PawPrint, StickyNote } from 'lucide-react';
import { BRAND, walksApi, fmtTime, fmtDate, hoursSummary } from '@/components/walks/walksApi';

const DEFAULT_PROGRAM = 'snowflake-aco';

function Section({ n, title, children, refEl }) {
  return (
    <section ref={refEl} className="bg-white rounded-3xl p-5 sm:p-7 shadow-sm" style={{ border: `1px solid ${BRAND.tan}` }}>
      <h2 className="flex items-center gap-3 text-2xl font-black mb-4" style={{ color: BRAND.green }}>
        {n && <span className="flex items-center justify-center w-10 h-10 rounded-full text-white text-xl shrink-0" style={{ background: BRAND.orange }}>{n}</span>}
        {title}
      </h2>
      {children}
    </section>
  );
}

function BigInput({ label, hint, ...props }) {
  return (
    <label className="block mb-4">
      <span className="block text-lg font-bold mb-1" style={{ color: BRAND.green }}>{label}</span>
      {hint && <span className="block text-base text-stone-500 mb-1">{hint}</span>}
      <input
        {...props}
        className="w-full text-xl px-4 py-4 rounded-2xl border-2 outline-none focus:ring-4"
        style={{ borderColor: BRAND.tan, '--tw-ring-color': 'rgba(177,81,29,.25)' }}
      />
    </label>
  );
}

function DogPicker({ dogs, picks, chosen, onToggle, onClear }) {
  return (
    <>
      <p className="text-lg text-stone-600 mb-4">Tap the dogs you'd like to walk. This is optional. Staff will do their best, but a dog may be adopted or busy that day.</p>
      <button
        type="button" onClick={onClear}
        className="w-full mb-4 flex items-center gap-3 rounded-2xl p-4 border-2 text-left text-xl font-bold"
        style={{ borderColor: chosen.length === 0 ? BRAND.orange : BRAND.tan, background: chosen.length === 0 ? '#FBEDE4' : '#fff', color: BRAND.green }}
      >
        <Heart className="w-7 h-7 shrink-0" style={{ color: BRAND.orange }} />
        <span className="flex-1">Any dog that needs a walk</span>
        {chosen.length === 0 && <Check className="w-8 h-8" style={{ color: BRAND.orange }} strokeWidth={3} />}
      </button>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {dogs.map(d => {
          const on = chosen.includes(d.id);
          const others = picks?.[d.id] || 0;
          return (
            <button
              type="button" key={d.id} onClick={() => onToggle(d.id)} aria-pressed={on}
              className="relative rounded-2xl overflow-hidden text-left border-4 transition"
              style={{ borderColor: on ? BRAND.orange : 'transparent', background: '#fff', boxShadow: `0 0 0 1px ${BRAND.tan}` }}
            >
              <div className="aspect-square bg-stone-100 flex items-center justify-center">
                {d.photo_url ? <img src={d.photo_url} alt={d.name} className="w-full h-full object-cover" loading="lazy" /> : <Dog className="w-12 h-12 text-stone-300" />}
              </div>
              {on && (
                <div className="absolute top-2 right-2 w-10 h-10 rounded-full flex items-center justify-center" style={{ background: BRAND.orange }}>
                  <Check className="w-6 h-6 text-white" strokeWidth={3} />
                </div>
              )}
              <div className="p-3">
                <div className="text-lg font-black" style={{ color: BRAND.green }}>{d.name}</div>
                {(d.sex || d.age_text) && <div className="text-sm text-stone-500">{[d.sex, d.age_text, d.size].filter(Boolean).join(' · ')}</div>}
                {d.notes && <div className="text-sm text-stone-600 mt-1">{d.notes}</div>}
                {others > 0 && <div className="text-sm font-bold mt-1" style={{ color: BRAND.orangeSoft }}>{others} other walker{others === 1 ? '' : 's'} picked {d.name}</div>}
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}

function ShareButtons({ title }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window !== 'undefined' ? window.location.href.split('?')[0] : '';
  return (
    <div className="flex flex-wrap gap-3">
      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
        target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-2 px-5 py-3 rounded-full font-bold text-white text-base"
        style={{ background: '#1877F2' }}
      >
        <Facebook className="w-5 h-5" /> Share on Facebook
      </a>
      <button
        type="button"
        onClick={async () => {
          try {
            if (navigator.share) await navigator.share({ title, url });
            else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); }
          } catch { /* dismissed */ }
        }}
        className="inline-flex items-center gap-2 px-5 py-3 rounded-full font-bold text-base"
        style={{ background: 'rgba(255,255,255,.14)', color: '#fff', border: '1.5px solid rgba(255,255,255,.35)' }}
      >
        <Link2 className="w-5 h-5" /> {copied ? 'Link copied!' : 'Copy link'}
      </button>
    </div>
  );
}

export default function WalkDogs() {
  const { slug: routeSlug } = useParams();
  const slug = routeSlug || new URLSearchParams(window.location.search).get('program') || DEFAULT_PROGRAM;

  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [date, setDate] = useState(null);
  const [sessionKey, setSessionKey] = useState(null);
  const [chosenDogs, setChosenDogs] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', phone: '', sms_opt_in: true, waiver_agree: false, waiver_signature: '' });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(null);

  const timeRef = useRef(null);
  const dogsRef = useRef(null);
  const infoRef = useRef(null);

  const load = () => walksApi.program(slug).then(d => { setData(d); setLoadError(''); }).catch(e => setLoadError(e.message));
  useEffect(() => { load(); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data?.program?.name) document.title = `${data.program.name} | Every Pet Matters`;
  }, [data?.program?.name]);

  const days = useMemo(() => {
    const map = new Map();
    for (const s of data?.sessions || []) {
      if (!map.has(s.date)) map.set(s.date, []);
      map.get(s.date).push(s);
    }
    return [...map.entries()].map(([d, sessions]) => ({
      date: d,
      sessions,
      open: sessions.some(s => !s.capacity || s.booked < s.capacity),
    }));
  }, [data]);

  const selectedDay = days.find(d => d.date === date);
  const selectedSession = selectedDay?.sessions.find(s => s.key === sessionKey);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const scrollTo = (ref) => setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!selectedSession) { setFormError('Please pick a day and a time first.'); return; }
    setSubmitting(true);
    try {
      const r = await walksApi.book({ program: slug, walk_date: date, session_key: sessionKey, requested_dog_ids: chosenDogs, ...form });
      setDone({ ...r, text: form.sms_opt_in && form.phone });
      setChosenDogs([]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      load();
    } catch (err) {
      setFormError(err.message);
      if (err.status === 409) load();
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) {
    return <div className="walk-page min-h-screen flex items-center justify-center p-6 text-xl text-center" style={{ background: BRAND.cream, color: BRAND.green }}>{loadError}</div>;
  }
  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: BRAND.cream }}>
        <div className="w-10 h-10 border-4 rounded-full animate-spin" style={{ borderColor: BRAND.tan, borderTopColor: BRAND.green }} />
      </div>
    );
  }

  const { program, dogs, recent, month } = data;
  const hours = hoursSummary(program.schedule);
  const needWalk = dogs.filter(d => !d.walked_today);
  // Dogs being walked today: picked for one of today's walk times, or already checked in as walked.
  const todayDogs = dogs
    .map(d => ({
      ...d,
      times: (data.sessions || []).filter(s => s.date === data.today && s.picks?.[d.id]).map(s => s.label),
    }))
    .filter(d => d.walked_today || d.times.length)
    .sort((a, b) => Number(a.walked_today) - Number(b.walked_today) || a.name.localeCompare(b.name));
  const hasDogs = dogs.length > 0;
  const step = (n) => String(hasDogs ? n : n - 1); // the dog step is skipped when no dogs are listed
  const toggleDog = (id) => setChosenDogs(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));
  const chosenNames = chosenDogs.map(id => dogs.find(d => d.id === id)?.name).filter(Boolean);

  return (
    <div className="walk-page min-h-screen pb-16" style={{ background: BRAND.cream }}>
      {/* Memo / note at the top */}
      {program.memo && (
        <div className="px-4 py-4 sm:py-5" style={{ background: '#FFF4C2', borderBottom: '2px solid #F0D774' }}>
          <div className="max-w-3xl mx-auto flex gap-3 items-start">
            <StickyNote className="w-7 h-7 shrink-0 mt-0.5" style={{ color: '#8A6D00' }} />
            <p className="text-lg sm:text-xl font-semibold leading-snug whitespace-pre-line" style={{ color: '#4A3A00' }}>{program.memo}</p>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="px-4 pt-8 pb-10" style={{ background: BRAND.green }}>
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center gap-2 mb-3 text-sm font-bold uppercase tracking-wide" style={{ color: BRAND.tan }}>
            <PawPrint className="w-4 h-4" /> Volunteer dog walking
          </div>
          <h1 className="text-4xl sm:text-5xl font-black text-white leading-tight mb-4">{program.name}</h1>
          <p className="text-xl text-white/85 mb-5">Pick a day, pick a time, and come walk a shelter dog. No account needed.</p>
          <div className="rounded-2xl p-4 mb-6" style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.18)' }}>
            <div className="flex items-center gap-2 text-white font-bold text-lg mb-2"><Clock className="w-5 h-5" /> Walking hours</div>
            <ul className="text-white/90 text-lg space-y-1">
              {hours.map(h => <li key={h.days}><span className="font-bold inline-block w-24">{h.days}</span>{h.text}</li>)}
            </ul>
            {program.address && <div className="flex items-start gap-2 text-white/80 text-base mt-3"><MapPin className="w-5 h-5 shrink-0" /> {program.address}</div>}
          </div>
          <ShareButtons title={program.name} />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 -mt-5 space-y-6">
        {/* This month */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { v: month.hours, l: 'hours walked this month' },
            { v: month.walks, l: 'walks this month' },
            { v: month.dogs_walked, l: 'dog walks this month' },
          ].map(s => (
            <div key={s.l} className="bg-white rounded-2xl p-4 text-center shadow-sm" style={{ border: `1px solid ${BRAND.tan}` }}>
              <div className="text-3xl font-black" style={{ color: BRAND.orange }}>{s.v}</div>
              <div className="text-sm font-semibold text-stone-500 leading-tight">{s.l}</div>
            </div>
          ))}
        </div>

        {done ? (
          <section className="bg-white rounded-3xl p-7 text-center shadow-sm" style={{ border: `2px solid ${BRAND.green}` }}>
            <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4" style={{ background: BRAND.green }}>
              <Check className="w-9 h-9 text-white" strokeWidth={3} />
            </div>
            <h2 className="text-3xl font-black mb-2" style={{ color: BRAND.green }}>You're signed up!</h2>
            <p className="text-xl mb-2">{done.when}</p>
            {done.dogs?.length > 0 && <p className="text-lg mb-2">Dogs you picked: <span className="font-bold">{done.dogs.join(', ')}</span></p>}
            <p className="text-lg text-stone-600 mb-6">
              We sent the details to your email{done.text ? ' and a text to your phone' : ''}.
              {done.text ? ' We will text you a reminder the day before.' : ''}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <a href={`/WalkCheckIn?t=${done.token}`} className="px-6 py-4 rounded-full text-lg font-bold text-white" style={{ background: BRAND.orange }}>See or cancel my walk</a>
              <button
                onClick={() => { setDone(null); setDate(null); setSessionKey(null); }}
                className="px-6 py-4 rounded-full text-lg font-bold" style={{ color: BRAND.green, border: `2px solid ${BRAND.green}` }}
              >Sign up for another time</button>
            </div>
          </section>
        ) : (
          <form onSubmit={submit} className="space-y-6">
            <Section n="1" title="Pick a day">
              {days.length === 0 ? (
                <p className="text-lg text-stone-600">There are no open walk times right now. Please check back soon.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {days.map(d => {
                    const active = d.date === date;
                    const isToday = d.date === data.today;
                    return (
                      <button
                        type="button" key={d.date} disabled={!d.open}
                        onClick={() => { setDate(d.date); setSessionKey(null); scrollTo(timeRef); }}
                        className="rounded-2xl p-4 text-left transition border-2 disabled:opacity-40"
                        style={{ borderColor: active ? BRAND.orange : BRAND.tan, background: active ? '#FBEDE4' : '#fff' }}
                      >
                        <div className="text-sm font-bold uppercase" style={{ color: BRAND.orangeSoft }}>{isToday ? 'Today' : fmtDate(d.date, { weekday: 'long' })}</div>
                        <div className="text-2xl font-black" style={{ color: BRAND.green }}>{fmtDate(d.date, { month: 'short', day: 'numeric' })}</div>
                        <div className="text-sm text-stone-500">{d.open ? `${d.sessions.length} time${d.sessions.length > 1 ? 's' : ''}` : 'Full'}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Section>

            {selectedDay && (
              <Section n="2" title="Pick a time" refEl={timeRef}>
                <p className="text-lg text-stone-600 mb-4">{fmtDate(date)}</p>
                <div className="space-y-3">
                  {selectedDay.sessions.map(s => {
                    const left = s.capacity ? s.capacity - s.booked : null;
                    const full = left !== null && left <= 0;
                    const active = s.key === sessionKey;
                    return (
                      <button
                        type="button" key={s.key} disabled={full}
                        onClick={() => { setSessionKey(s.key); scrollTo(hasDogs ? dogsRef : infoRef); }}
                        className="w-full flex items-center justify-between gap-3 rounded-2xl p-5 border-2 text-left disabled:opacity-40"
                        style={{ borderColor: active ? BRAND.orange : BRAND.tan, background: active ? '#FBEDE4' : '#fff' }}
                      >
                        <div>
                          <div className="text-2xl font-black" style={{ color: BRAND.green }}>{s.label}</div>
                          <div className="text-xl">{fmtTime(s.start)} – {fmtTime(s.end)}</div>
                        </div>
                        <div className="text-right shrink-0">
                          {active ? <Check className="w-9 h-9 ml-auto" style={{ color: BRAND.orange }} strokeWidth={3} /> : null}
                          <div className="text-base font-bold" style={{ color: full ? '#b91c1c' : BRAND.greenSoft }}>
                            {full ? 'Full' : left !== null ? `${left} spot${left === 1 ? '' : 's'} left` : 'Open'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Section>
            )}

            {selectedSession && (
              <>
                {hasDogs && (
                  <Section n="3" title="Pick dogs to walk" refEl={dogsRef}>
                    <DogPicker dogs={dogs} picks={selectedSession.picks} chosen={chosenDogs} onToggle={toggleDog} onClear={() => setChosenDogs([])} />
                    <button type="button" onClick={() => scrollTo(infoRef)} className="mt-5 w-full py-4 rounded-full text-xl font-black text-white" style={{ background: BRAND.green }}>
                      {chosenDogs.length ? `Next (${chosenDogs.length} dog${chosenDogs.length === 1 ? '' : 's'} picked)` : 'Next'}
                    </button>
                  </Section>
                )}

                <Section n={step(4)} title="About you" refEl={infoRef}>
                  <BigInput label="Your full name" autoComplete="name" required value={form.name} onChange={e => set('name', e.target.value)} />
                  <BigInput label="Your email" type="email" inputMode="email" autoComplete="email" required value={form.email} onChange={e => set('email', e.target.value)} />
                  <BigInput label="Your cell phone (for text reminders)" hint="Only shelter staff can see this. We never share it." type="tel" inputMode="tel" autoComplete="tel" placeholder="928-555-1234" value={form.phone} onChange={e => set('phone', e.target.value)} />
                  <label className="flex items-start gap-3 text-lg cursor-pointer select-none p-3 rounded-2xl" style={{ background: BRAND.cream }}>
                    <input type="checkbox" className="w-7 h-7 mt-0.5 shrink-0 accent-[#b1511d]" checked={form.sms_opt_in} onChange={e => set('sms_opt_in', e.target.checked)} />
                    <span><MessageSquare className="inline w-5 h-5 mr-1 -mt-1" />Text me a reminder the day before, and a quick question after my walk. <span className="text-stone-500 text-base">Reply STOP any time to stop texts.</span></span>
                  </label>
                </Section>

                <Section n={step(5)} title="Volunteer waiver">
                  <div className="max-h-64 overflow-y-auto rounded-2xl p-4 mb-4 text-base leading-relaxed whitespace-pre-line" style={{ background: BRAND.cream, border: `1px solid ${BRAND.tan}` }}>
                    {program.waiver_text}
                  </div>
                  <label className="flex items-start gap-3 text-lg cursor-pointer select-none mb-4">
                    <input type="checkbox" required className="w-7 h-7 mt-0.5 shrink-0 accent-[#b1511d]" checked={form.waiver_agree} onChange={e => set('waiver_agree', e.target.checked)} />
                    <span className="font-semibold">I have read the waiver and I agree to it.</span>
                  </label>
                  <BigInput label="Type your full name to sign" required value={form.waiver_signature} onChange={e => set('waiver_signature', e.target.value)} placeholder={form.name || 'Your full name'} />
                </Section>

                <div className="bg-white rounded-3xl p-5 sm:p-7 shadow-sm" style={{ border: `1px solid ${BRAND.tan}` }}>
                  <p className="text-xl mb-4"><span className="font-bold">{fmtDate(date)}</span><br />{selectedSession.label}, {fmtTime(selectedSession.start)} – {fmtTime(selectedSession.end)}
                    {chosenNames.length > 0 && <><br /><span className="text-lg text-stone-600">Dogs: {chosenNames.join(', ')}</span></>}</p>
                  {formError && <p className="text-lg font-semibold mb-4 p-3 rounded-xl" style={{ background: '#FEE2E2', color: '#991B1B' }}>{formError}</p>}
                  <button type="submit" disabled={submitting} className="w-full py-5 rounded-full text-2xl font-black text-white disabled:opacity-60" style={{ background: BRAND.orange }}>
                    {submitting ? 'Signing you up…' : 'Sign me up'}
                  </button>
                </div>
              </>
            )}
          </form>
        )}

        {/* Dogs */}
        <Section title={<span className="flex items-center gap-2"><Dog className="w-7 h-7" /> Our dogs</span>}>
          {dogs.length === 0 ? (
            <p className="text-lg text-stone-600">Staff will post the dogs here soon.</p>
          ) : (
            <>
              <p className="text-lg text-stone-600 mb-4">
                {needWalk.length === 0 ? 'Every dog has been walked today. Thank you!' : `${needWalk.length} of ${dogs.length} dogs still need a walk today.`}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[...dogs].sort((a, b) => Number(a.walked_today) - Number(b.walked_today)).map(d => (
                  <div key={d.id} className="rounded-2xl overflow-hidden bg-white" style={{ border: `1px solid ${BRAND.tan}` }}>
                    <div className="aspect-square bg-stone-100 flex items-center justify-center">
                      {d.photo_url ? <img src={d.photo_url} alt={d.name} className="w-full h-full object-cover" loading="lazy" /> : <Dog className="w-12 h-12 text-stone-300" />}
                    </div>
                    <div className="p-3">
                      <div className="text-lg font-black" style={{ color: BRAND.green }}>{d.name}</div>
                      <div className="text-sm font-bold" style={{ color: d.walked_today ? BRAND.greenSoft : BRAND.orange }}>
                        {d.walked_today ? '✓ Walked today' : d.last_walked ? `Last walk ${fmtDate(d.last_walked, { month: 'short', day: 'numeric' })}` : 'Needs a walk'}
                      </div>
                      {d.notes && <div className="text-sm text-stone-500 mt-1">{d.notes}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Section>

        {/* Who's walking / what's been walked */}
        <div className="grid sm:grid-cols-2 gap-6">
          <Section title={<span className="flex items-center gap-2"><Dog className="w-6 h-6" /> Dogs being walked today</span>}>
            {todayDogs.length === 0 ? <p className="text-lg text-stone-600">No dogs are signed up for a walk today yet.</p> : (
              <ul className="space-y-3">
                {todayDogs.map(d => (
                  <li key={d.id} className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-stone-100 shrink-0 flex items-center justify-center">
                      {d.photo_url ? <img src={d.photo_url} alt="" className="w-full h-full object-cover" loading="lazy" /> : <Dog className="w-6 h-6 text-stone-300" />}
                    </div>
                    <div>
                      <div className="text-lg font-bold" style={{ color: BRAND.green }}>{d.name}</div>
                      <div className="text-stone-600">{d.walked_today ? '✓ Walked today' : d.times.join(' & ')}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title={<span className="flex items-center gap-2"><Heart className="w-6 h-6" /> Recent walks</span>}>
            {recent.length === 0 ? <p className="text-lg text-stone-600">No walks logged this week yet.</p> : (
              <ul className="space-y-3">
                {recent.slice(0, 8).map((r, i) => (
                  <li key={i}>
                    <div className="font-bold" style={{ color: BRAND.green }}>{r.date === data.today ? 'Today' : fmtDate(r.date, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
                    <div className="text-stone-600">{r.dogs.join(', ')}</div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <p className="text-center text-sm text-stone-400 pt-4">Powered by <a href="/" className="underline">Every Pet Matters</a></p>
      </main>
    </div>
  );
}
