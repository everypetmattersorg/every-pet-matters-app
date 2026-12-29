import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { supabase } from '@/api/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Loader2, Truck, Calendar, MapPin, ArrowRight, CheckCircle2 } from 'lucide-react';

const fmtTime = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
};
import { createPageUrl } from '@/utils';
import { toast } from 'sonner';

const NEED_ICONS = {
  driver: '🚗',
  overnight: '🏠',
  foster: '🐾',
  coordinator: '📋',
  other: '🤝',
};

export default function TransportSignup() {
  const [params] = useSearchParams();
  const runId = params.get('run');

  const [run, setRun] = useState(null);
  const [animals, setAnimals] = useState([]);
  const [existingSignups, setExistingSignups] = useState([]);
  const [runLegs, setRunLegs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    need_type: '',
    volunteer_name: '',
    volunteer_email: '',
    volunteer_phone: '',
    vehicle_make: '',
    vehicle_model: '',
    vehicle_color: '',
    notes: '',
  });

  useEffect(() => {
    if (!runId) { setLoading(false); return; }
    Promise.all([
      supabase.from('transport_runs').select('*').eq('id', runId).single(),
      supabase.from('transport_animals').select('*').eq('run_id', runId),
      supabase.from('transport_volunteer_signups').select('*').eq('run_id', runId),
      supabase.from('transport_legs').select('*').eq('run_id', runId).order('leg_order', { ascending: true }),
    ]).then(([runRes, animalsRes, signupsRes, legsRes]) => {
      setRun(runRes.data);
      setAnimals(animalsRes.data || []);
      setExistingSignups(signupsRes.data || []);
      setRunLegs(legsRes.data || []);
    }).finally(() => setLoading(false));
  }, [runId]);

  const needs = run?.volunteer_needs || [];
  const claimedTypes = existingSignups.map(s => s.need_type);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.need_type) return toast.error('Please select what you can help with.');
    if (!form.volunteer_name.trim() || !form.volunteer_email.trim()) return toast.error('Name and email are required.');
    if (!form.volunteer_phone.trim()) return toast.error('Phone number is required.');
    setSubmitting(true);
    try {
      const payload = {
        run_id: runId,
        need_type: form.need_type,
        volunteer_name: form.volunteer_name.trim(),
        volunteer_email: form.volunteer_email.trim(),
        volunteer_phone: form.volunteer_phone.trim(),
        vehicle_make: form.vehicle_make.trim() || null,
        vehicle_model: form.vehicle_model.trim() || null,
        vehicle_color: form.vehicle_color.trim() || null,
        notes: form.notes.trim() || null,
        status: 'pending',
      };
      const { error } = await supabase.from('transport_volunteer_signups').insert(payload);
      if (error) throw error;
      setSubmitted(true);
    } catch (err) {
      toast.error(err.message || 'Something went wrong. Please try again.');
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!runId || !run) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center">
          <div className="text-5xl mb-4">🚐</div>
          <h1 className="text-2xl font-bold text-slate-800 mb-2">Transport run not found</h1>
          <p className="text-slate-500 mb-6">This link may have expired or the run was removed.</p>
          <Link to={createPageUrl('Home')}><Button>Go to Every Pet Matters</Button></Link>
        </div>
      </div>
    );
  }

  const date = run.transport_date
    ? new Date(run.transport_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
    : null;

  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary/5 to-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl shadow-lg p-10 max-w-md w-full text-center">
          <CheckCircle2 className="w-16 h-16 text-primary mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-900 mb-2">You're signed up!</h1>
          <p className="text-slate-600 mb-6">
            Thanks for helping with <strong>{run.run_name}</strong>. The coordinator will be in touch to confirm your spot.
          </p>
          <Link to={createPageUrl('Home')}>
            <Button variant="outline" className="rounded-xl">Back to Every Pet Matters</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 to-slate-50 py-10 px-4">
      <div className="max-w-lg mx-auto space-y-6">

        {/* Run details card */}
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-6">
          <div className="flex items-center gap-2 mb-1">
            <Truck className="w-5 h-5 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wide">Transport Run</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-3">{run.run_name}</h1>
          <div className="space-y-1.5 text-sm text-slate-600">
            {date && (
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-400" />
                <span>{date}</span>
              </div>
            )}
          </div>

          {runLegs.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Route {runLegs.length > 1 ? `· ${runLegs.length} legs` : ''}
              </p>
              {runLegs.map((leg, i) => (
                <div key={leg.id} className="rounded-xl border border-slate-100 overflow-hidden text-sm">
                  <div className="px-3 py-2 bg-slate-50 flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-400 uppercase shrink-0">Leg {i + 1}</span>
                    <span className="font-medium text-slate-800">{leg.pickup_name || leg.pickup_address || '?'}</span>
                    {leg.pickup_time && <span className="text-slate-400 text-xs">@ {fmtTime(leg.pickup_time)}</span>}
                    <ArrowRight className="w-3 h-3 text-slate-300 shrink-0" />
                    <span className="font-medium text-slate-800">{leg.dropoff_name || leg.dropoff_address || '?'}</span>
                    {leg.dropoff_time && <span className="text-slate-400 text-xs">@ {fmtTime(leg.dropoff_time)}</span>}
                  </div>
                  {(leg.pickup_address || leg.dropoff_address) && (
                    <div className="px-3 py-1.5 text-xs text-slate-500 flex flex-wrap gap-x-4">
                      {leg.pickup_address && <span>📍 {leg.pickup_address}</span>}
                      {leg.dropoff_address && <span>📍 {leg.dropoff_address}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {animals.length > 0 && (
            <div className="mt-4 pt-4 border-t">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Animals on this run</p>
              <div className="flex flex-wrap gap-2">
                {animals.map(a => (
                  a.source_pet_id ? (
                    <a
                      key={a.id}
                      href={`/PetDetails?id=${a.source_pet_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm bg-primary/10 px-3 py-1 rounded-full hover:bg-primary/20 transition-colors underline-offset-2 flex items-center gap-1"
                      style={{ color: 'hsl(135,48%,28%)' }}>
                      🐾 {a.pet_name}{a.pet_size ? ` · ${a.pet_size}` : ''} ↗
                    </a>
                  ) : (
                    <span key={a.id} className="text-sm bg-primary/10 text-primary px-3 py-1 rounded-full">
                      🐾 {a.pet_name}{a.pet_size ? ` · ${a.pet_size}` : ''}
                    </span>
                  )
                ))}
              </div>
            </div>
          )}
          {run.notes && (
            <p className="mt-4 text-sm text-slate-600 bg-slate-50 rounded-xl px-4 py-3">{run.notes}</p>
          )}
        </div>

        {/* Open needs */}
        {needs.length > 0 && (
          <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-6">
            <h2 className="font-bold text-slate-800 mb-3">Help needed</h2>
            <div className="space-y-2">
              {needs.map((need, i) => {
                const claimed = claimedTypes.filter(t => t === need.type).length;
                const spots = need.spots || 1;
                const full = claimed >= spots;
                return (
                  <div key={i} className={`flex items-center gap-3 p-3 rounded-xl border text-sm ${full ? 'opacity-50' : 'border-primary/20 bg-primary/5'}`}>
                    <span className="text-xl">{NEED_ICONS[need.type] || '🤝'}</span>
                    <div className="flex-1">
                      <p className="font-semibold text-slate-800 capitalize">{need.type}{need.label ? ` · ${need.label}` : ''}</p>
                      {need.description && <p className="text-xs text-slate-500">{need.description}</p>}
                    </div>
                    <Badge className={full ? 'bg-slate-100 text-slate-500' : 'bg-primary/10 text-primary border-0'}>
                      {full ? 'Filled' : `${spots - claimed} spot${spots - claimed !== 1 ? 's' : ''} open`}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Signup form */}
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-6">
          <h2 className="font-bold text-slate-800 mb-5">Sign up to help</h2>
          <form onSubmit={handleSubmit} className="space-y-4">

            <div className="space-y-2">
              <Label>What can you help with? *</Label>
              <div className="grid grid-cols-2 gap-2">
                {needs.length > 0
                  ? needs.map((need, i) => {
                    const claimed = claimedTypes.filter(t => t === need.type).length;
                    const full = claimed >= (need.spots || 1);
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={full}
                        onClick={() => setForm(f => ({ ...f, need_type: need.type }))}
                        className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium transition text-left ${
                          form.need_type === need.type
                            ? 'border-primary bg-primary text-white'
                            : full
                            ? 'border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed'
                            : 'border-slate-200 hover:border-primary/50 hover:bg-primary/5'
                        }`}
                      >
                        <span>{NEED_ICONS[need.type] || '🤝'}</span>
                        <span className="capitalize">{need.label || need.type}</span>
                      </button>
                    );
                  })
                  : [
                    { type: 'driver', label: 'Driver' },
                    { type: 'overnight', label: 'Overnight Stop' },
                    { type: 'foster', label: 'Foster' },
                    { type: 'coordinator', label: 'Coordinator' },
                    { type: 'other', label: 'Other' },
                  ].map(opt => (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, need_type: opt.type }))}
                      className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium transition text-left ${
                        form.need_type === opt.type
                          ? 'border-primary bg-primary text-white'
                          : 'border-slate-200 hover:border-primary/50 hover:bg-primary/5'
                      }`}
                    >
                      <span>{NEED_ICONS[opt.type]}</span>
                      <span>{opt.label}</span>
                    </button>
                  ))
                }
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Your name *</Label>
              <Input
                value={form.volunteer_name}
                onChange={e => setForm(f => ({ ...f, volunteer_name: e.target.value }))}
                placeholder="Full name"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Email *</Label>
              <Input
                type="email"
                value={form.volunteer_email}
                onChange={e => setForm(f => ({ ...f, volunteer_email: e.target.value }))}
                placeholder="your@email.com"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Phone *</Label>
              <Input
                type="tel"
                value={form.volunteer_phone}
                onChange={e => setForm(f => ({ ...f, volunteer_phone: e.target.value }))}
                placeholder="(555) 123-4567"
                required
              />
              <p className="text-xs text-slate-500 leading-relaxed">
                By choosing to sign up for a transport volunteer slot, please note that we will share your contact info with others in your transport group to ensure you have ways to efficiently communicate for dropoff and pickup.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Vehicle <span className="text-slate-400 font-normal">(optional)</span></Label>
              <div className="grid grid-cols-3 gap-2">
                <Input
                  value={form.vehicle_make}
                  onChange={e => setForm(f => ({ ...f, vehicle_make: e.target.value }))}
                  placeholder="Make"
                />
                <Input
                  value={form.vehicle_model}
                  onChange={e => setForm(f => ({ ...f, vehicle_model: e.target.value }))}
                  placeholder="Model"
                />
                <Input
                  value={form.vehicle_color}
                  onChange={e => setForm(f => ({ ...f, vehicle_color: e.target.value }))}
                  placeholder="Color"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Notes <span className="text-slate-400 font-normal">(optional)</span></Label>
              <Textarea
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Vehicle type, crate capacity, availability window, any questions…"
                className="min-h-20"
              />
            </div>

            <Button type="submit" disabled={submitting} className="w-full rounded-xl bg-primary hover:bg-primary/90 h-12 text-base font-semibold">
              {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting…</> : 'Claim This Spot'}
            </Button>
          </form>
        </div>

        <p className="text-center text-xs text-slate-400 pb-6">
          Powered by <Link to={createPageUrl('Home')} className="text-primary hover:underline">Every Pet Matters</Link>
        </p>
      </div>
    </div>
  );
}
