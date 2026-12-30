import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/api/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { Bell, ClipboardList, Home } from 'lucide-react';

export default function RescueSettingsTab({ rescueEmail }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(null);

  const { data: rescue, isLoading } = useQuery({
    queryKey: ['rescueProfile', rescueEmail],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('rescues')
        .select('id,accept_adopt_applications,accept_foster_applications,application_notification_email,name,email')
        .eq('email', rescueEmail)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!rescueEmail,
  });

  const current = form ?? rescue ?? {};
  const set = (field) => (val) => setForm(f => ({ ...(f ?? rescue ?? {}), [field]: val }));

  const { mutate: save, isPending } = useMutation({
    mutationFn: async (values) => {
      const { error } = await supabase
        .from('rescues')
        .update({ ...values, updated_date: new Date().toISOString() })
        .eq('email', rescueEmail);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rescueProfile', rescueEmail] });
      setForm(null);
      toast.success('Settings saved.');
    },
    onError: (err) => toast.error(err.message),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground p-4">Loading…</p>;
  if (!rescue) return <p className="text-sm text-muted-foreground p-4">No rescue profile found for this account.</p>;

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-800 mb-1">Application Settings</h2>
        <p className="text-sm text-muted-foreground">
          Control whether adopters and fosters can apply directly through Every Pet Matters. Applications are on by default.
        </p>
      </div>

      <div className="border rounded-xl p-5 bg-white space-y-5">
        {/* Adoption toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ClipboardList className="w-5 h-5 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="font-medium text-slate-800 text-sm">Accept adoption applications</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Show an "Apply to Adopt" button on your pet listings
              </p>
            </div>
          </div>
          <Switch
            checked={current.accept_adopt_applications ?? true}
            onCheckedChange={(checked) => set('accept_adopt_applications')(checked)}
          />
        </div>

        <div className="border-t" />

        {/* Foster toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Home className="w-5 h-5 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="font-medium text-slate-800 text-sm">Accept foster applications</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Allow people to apply to foster through Every Pet Matters
              </p>
            </div>
          </div>
          <Switch
            checked={current.accept_foster_applications ?? true}
            onCheckedChange={(checked) => set('accept_foster_applications')(checked)}
          />
        </div>

        <div className="border-t" />

        {/* Notification email */}
        <div className="flex items-start gap-3">
          <Bell className="w-5 h-5 text-primary mt-0.5 shrink-0" />
          <div className="flex-1 space-y-1.5">
            <Label className="text-sm font-medium text-slate-800">Notification email for new applications</Label>
            <Input
              type="email"
              value={current.application_notification_email ?? ''}
              onChange={(e) => set('application_notification_email')(e.target.value)}
              placeholder={rescueEmail}
            />
            <p className="text-xs text-muted-foreground">
              Leave blank to use your account email ({rescueEmail}). Separate multiple addresses with commas.
            </p>
          </div>
        </div>

        <div className="pt-1 flex gap-3">
          <Button
            onClick={() => save({
              accept_adopt_applications: current.accept_adopt_applications ?? true,
              accept_foster_applications: current.accept_foster_applications ?? true,
              application_notification_email: current.application_notification_email || null,
            })}
            disabled={isPending || !form}
            style={{ backgroundColor: 'var(--primary)', color: 'white' }}
          >
            {isPending ? 'Saving…' : 'Save changes'}
          </Button>
          {form && (
            <Button variant="ghost" size="sm" onClick={() => setForm(null)}>Discard</Button>
          )}
        </div>
      </div>
    </div>
  );
}
