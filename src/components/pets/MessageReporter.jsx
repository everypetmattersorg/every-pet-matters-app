import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, CheckCircle } from 'lucide-react';
import { messageReporter } from '@/lib/lostFound';

// Writes to the person who reported a lost or found pet without showing their contact details
export default function MessageReporter({ pet, user }) {
  const [form, setForm] = useState({ name: user?.full_name || '', email: user?.email || '', message: '' });
  const [state, setState] = useState('idle'); // idle | sending | sent
  const [error, setError] = useState(null);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  if (pet.status === 'reunited') return <p className="text-sm text-slate-500">This pet is back home. 🎉</p>;
  if (!pet.allow_email_contact) return <p className="text-sm text-slate-500">The person who reported this pet isn't taking messages.</p>;
  if (state === 'sent') return <p className="text-sm text-emerald-700 flex items-center gap-2"><CheckCircle className="w-4 h-4" /> Message sent. They can reply to your email.</p>;

  const send = async (e) => {
    e.preventDefault();
    setState('sending');
    setError(null);
    try {
      await messageReporter(pet.id, form);
      setState('sent');
    } catch (err) {
      setError(err.message);
      setState('idle');
    }
  };

  return (
    <form onSubmit={send} className="space-y-3">
      <p className="text-sm text-slate-500">Send a message to the person who reported this pet. They'll see your email so they can reply; you won't see theirs until they do.</p>
      <Input required value={form.name} onChange={set('name')} placeholder="Your name" aria-label="Your name" />
      <Input required type="email" value={form.email} onChange={set('email')} placeholder="you@example.com" aria-label="Your email" />
      <Textarea required value={form.message} onChange={set('message')} placeholder="Where and when did you see this pet?" aria-label="Message" className="min-h-24" />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <Button type="submit" disabled={state === 'sending'} className="w-full">
        {state === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Send message'}
      </Button>
    </form>
  );
}
