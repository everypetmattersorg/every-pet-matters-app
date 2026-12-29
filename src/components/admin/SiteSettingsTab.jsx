import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/api/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Globe, Image, FileText, Share2 } from 'lucide-react';

export default function SiteSettingsTab() {
  const qc = useQueryClient();

  const { data: settings, isLoading } = useQuery({
    queryKey: ['site_settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('site_settings').select('*').eq('id', 'global').single();
      if (error) throw error;
      return data;
    },
  });

  const [form, setForm] = useState(null);
  const current = form ?? settings ?? {};

  const set = (field) => (e) => setForm((f) => ({ ...(f ?? settings ?? {}), [field]: e.target.value }));

  const { mutate: save, isPending } = useMutation({
    mutationFn: async (values) => {
      const { error } = await supabase.from('site_settings').upsert({ id: 'global', ...values, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['site_settings'] });
      setForm(null);
      toast.success('Site settings saved. Changes go live with the next deploy.');
    },
    onError: (err) => toast.error(err.message),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground p-4">Loading…</p>;

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2 mb-1">
          <Globe className="w-5 h-5 text-primary" /> Social Media & SEO Settings
        </h2>
        <p className="text-sm text-muted-foreground">
          These values appear when someone shares the Every Pet Matters website on Facebook, Twitter/X, iMessage, or any other platform that reads Open Graph tags.
        </p>
      </div>

      <div className="border rounded-xl p-5 space-y-5 bg-white">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700 border-b pb-3">
          <Share2 className="w-4 h-4" /> Preview when sharing the homepage
        </div>

        {/* Live preview */}
        <div className="rounded-lg border overflow-hidden text-sm bg-slate-50">
          {current.og_image_url && (
            <img
              src={current.og_image_url}
              alt="OG preview"
              className="w-full h-40 object-cover"
              onError={(e) => { e.target.style.display = 'none'; }}
            />
          )}
          <div className="p-3 space-y-0.5">
            <p className="text-xs text-slate-400 uppercase tracking-wide">everypetmatters.org</p>
            <p className="font-semibold text-slate-800 line-clamp-1">{current.og_title || '—'}</p>
            <p className="text-slate-500 line-clamp-2 text-xs">{current.og_description || '—'}</p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <Label className="flex items-center gap-1.5 mb-1.5">
              <Image className="w-3.5 h-3.5" /> Share image URL
            </Label>
            <Input
              value={current.og_image_url ?? ''}
              onChange={set('og_image_url')}
              placeholder="https://everypetmatters.org/images/your-image.jpg"
            />
            <p className="text-xs text-muted-foreground mt-1">Recommended: 1200×630 px. Use a hosted image URL (Supabase storage, Cloudinary, etc.).</p>
          </div>

          <div>
            <Label className="flex items-center gap-1.5 mb-1.5">
              <FileText className="w-3.5 h-3.5" /> Share title
            </Label>
            <Input
              value={current.og_title ?? ''}
              onChange={set('og_title')}
              placeholder="Every Pet Matters — Rescue & Transfer Search"
            />
          </div>

          <div>
            <Label className="flex items-center gap-1.5 mb-1.5">
              <FileText className="w-3.5 h-3.5" /> Share description
            </Label>
            <Textarea
              value={current.og_description ?? ''}
              onChange={set('og_description')}
              placeholder="Find adoptable pets from rescues and shelters across the network."
              rows={3}
            />
            <p className="text-xs text-muted-foreground mt-1">Keep under 160 characters for best display.</p>
          </div>
        </div>

        <div className="pt-2 flex items-center gap-3">
          <Button
            onClick={() => save({ og_title: current.og_title, og_description: current.og_description, og_image_url: current.og_image_url })}
            disabled={isPending || !form}
            style={{ backgroundColor: 'var(--primary)', color: 'white' }}
          >
            {isPending ? 'Saving…' : 'Save changes'}
          </Button>
          {form && (
            <Button variant="ghost" size="sm" onClick={() => setForm(null)}>
              Discard
            </Button>
          )}
        </div>
      </div>

      <div className="text-xs text-muted-foreground bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-1">
        <p className="font-medium text-amber-800">Note about pet cards</p>
        <p className="text-amber-700">When someone shares a specific pet's link, the pet's own photo is used automatically — these settings only apply to the homepage and any page without a specific pet.</p>
      </div>
    </div>
  );
}
