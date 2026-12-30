import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { supabase } from '@/api/supabaseClient';
import { base44 } from '@/api/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { CheckCircle, Loader2, Heart } from 'lucide-react';

export default function VolunteerSignup() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const rescueEmailParam = params.get('rescue');

  const [step, setStep] = useState('loading'); // loading | form | done | error
  const [invite, setInvite] = useState(null);
  const [rescue, setRescue] = useState(null);
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', message: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      const u = await base44.auth.me().catch(() => null);
      setUser(u);

      if (token) {
        // Invite flow — look up the pending record
        const { data, error } = await supabase
          .from('volunteer_applications')
          .select('*')
          .eq('invite_token', token)
          .single();
        if (error || !data) { setStep('error'); return; }
        if (data.status !== 'invited') { setStep('error'); return; }
        setInvite(data);
        if (u?.name) setForm(f => ({ ...f, name: u.name }));
        // Fetch rescue name
        const { data: r } = await supabase.from('rescues').select('name,logo_url').eq('email', data.rescue_email).single();
        setRescue(r);
        setStep('form');
      } else if (rescueEmailParam) {
        // Self-apply to a specific rescue
        const { data: r } = await supabase.from('rescues').select('name,logo_url,accept_volunteer_applications,email').eq('email', rescueEmailParam).single();
        if (!r) { setStep('error'); return; }
        setRescue(r);
        if (u?.name) setForm(f => ({ ...f, name: u.name }));
        setStep('form');
      } else {
        setStep('error');
      }
    })();
  }, [token, rescueEmailParam]);

  const submit = async () => {
    if (!form.name.trim()) { toast.error('Please enter your name'); return; }
    setSubmitting(true);
    try {
      const rescueEmail = invite?.rescue_email || rescueEmailParam;
      if (token && invite) {
        // Update the existing invite record
        await supabase.from('volunteer_applications').update({
          volunteer_name: form.name.trim(),
          volunteer_phone: form.phone.trim(),
          message: form.message.trim(),
          status: 'pending',
          volunteer_email: user?.email || invite.volunteer_email,
          invite_token: null,
          responded_at: new Date().toISOString(),
          updated_date: new Date().toISOString(),
        }).eq('id', invite.id);
      } else {
        // New self-application
        await supabase.from('volunteer_applications').insert({
          rescue_email: rescueEmail,
          volunteer_name: form.name.trim(),
          volunteer_email: user?.email || '',
          volunteer_phone: form.phone.trim(),
          message: form.message.trim(),
          status: 'pending',
          source: 'self',
        });
      }
      setStep('done');
    } catch (err) {
      toast.error(err.message || 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (step === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center space-y-3 max-w-sm">
          <p className="text-4xl">😕</p>
          <h1 className="text-xl font-bold text-slate-800">Link not found</h1>
          <p className="text-muted-foreground text-sm">This invite link may have expired or already been used.</p>
          <Link to="/Volunteer"><Button variant="outline">Browse volunteer opportunities</Button></Link>
        </div>
      </div>
    );
  }

  if (step === 'done') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center space-y-4 max-w-sm">
          <CheckCircle className="w-14 h-14 text-green-500 mx-auto" />
          <h1 className="text-2xl font-bold text-slate-800">Application submitted!</h1>
          <p className="text-muted-foreground text-sm">
            {rescue?.name || 'The rescue'} will review your application and reach out once approved. Thank you for wanting to help! 🐾
          </p>
          <Link to="/Volunteer"><Button style={{ backgroundColor: 'var(--primary)', color: 'white' }}>Browse more opportunities</Button></Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-sm border max-w-md w-full p-6 space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          {rescue?.logo_url ? (
            <img src={rescue.logo_url} alt={rescue.name} className="w-16 h-16 rounded-full object-cover mx-auto" />
          ) : (
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
              <Heart className="w-8 h-8 text-primary" />
            </div>
          )}
          <h1 className="text-xl font-bold text-slate-800">
            {token ? 'Accept volunteer invitation' : 'Apply to volunteer'}
          </h1>
          {rescue?.name && <p className="text-muted-foreground text-sm">with <strong>{rescue.name}</strong></p>}
        </div>

        <div className="space-y-4">
          <div>
            <Label className="mb-1.5 block">Your name <span className="text-red-500">*</span></Label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Jane Smith" />
          </div>
          <div>
            <Label className="mb-1.5 block">Phone number <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input type="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="(555) 000-0000" />
          </div>
          <div>
            <Label className="mb-1.5 block">Why do you want to volunteer? <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Textarea
              value={form.message}
              onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
              placeholder="Tell the rescue a little about yourself and your availability…"
              rows={3}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Button
            className="w-full"
            style={{ backgroundColor: 'var(--primary)', color: 'white' }}
            onClick={submit}
            disabled={submitting}
          >
            {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting…</> : 'Submit application'}
          </Button>
          <p className="text-xs text-center text-muted-foreground">
            Your application will be reviewed by {rescue?.name || 'the rescue'} before you're listed on their page.
          </p>
        </div>
      </div>
    </div>
  );
}
