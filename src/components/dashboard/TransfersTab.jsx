import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/api/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Plus, Truck, Share2, Copy, Check, ChevronDown, ChevronUp,
  MessageCircle, Phone, ArrowRight, User, Calendar, MapPin, Pencil, X, Settings2, Trash2
} from "lucide-react";
import { toast } from "sonner";

const COMM_PLATFORMS = [
  { id: 'whatsapp',   label: 'WhatsApp',           icon: '💬', placeholder: 'Phone number or link' },
  { id: 'sms',        label: 'Text / SMS',          icon: '📱', placeholder: 'Phone number' },
  { id: 'messenger',  label: 'Facebook Messenger',  icon: '🟦', placeholder: 'Paste your Messenger group link (m.me/g/...)', hint: 'Open the group in Messenger → tap the group name → Share Link → copy the m.me/g/… link.' },
  { id: 'groupme',    label: 'GroupMe',             icon: '🟩', placeholder: 'Group link or username' },
  { id: 'signal',     label: 'Signal',              icon: '🔒', placeholder: 'Phone number' },
  { id: 'telegram',   label: 'Telegram',            icon: '✈️', placeholder: '@username or phone' },
  { id: 'slack',      label: 'Slack',               icon: '💼', placeholder: 'Workspace/channel or @handle' },
  { id: 'email',      label: 'Email',               icon: '✉️', placeholder: 'Email address' },
  { id: 'other',      label: 'Other',               icon: '💡', placeholder: 'Handle, link, or note' },
];

function CommPrefs({ rescueEmail }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newPlatform, setNewPlatform] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [saving, setSaving] = useState(false);

  const { data: prefs = [], isLoading } = useQuery({
    queryKey: ['transport-comm-prefs', rescueEmail],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transport_comm_prefs')
        .select('*')
        .eq('user_email', rescueEmail)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: !!rescueEmail,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['transport-comm-prefs', rescueEmail] });

  const handleAdd = async () => {
    if (!newPlatform || !newHandle.trim()) return;
    setSaving(true);
    const { error } = await supabase.from('transport_comm_prefs').insert({
      user_email: rescueEmail,
      platform: newPlatform,
      handle: newHandle.trim(),
      label: newLabel.trim() || null,
      sort_order: prefs.length,
    });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success('Added!');
    setNewPlatform('');
    setNewHandle('');
    setNewLabel('');
    setAdding(false);
    refresh();
  };

  const handleDelete = async (id) => {
    const { error } = await supabase.from('transport_comm_prefs').delete().eq('id', id);
    if (error) return toast.error(error.message);
    toast.success('Removed');
    refresh();
  };

  const platformMeta = (id) => COMM_PLATFORMS.find(p => p.id === id) || { icon: '💡', label: id };

  return (
    <div className="border rounded-xl bg-white shadow-sm overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-5 py-4 text-left"
      >
        <div className="flex items-center gap-2">
          <Settings2 className="w-4 h-4" style={{ color: '#b1511d' }} />
          <span className="font-semibold text-sm">My Communication Preferences</span>
          {prefs.length > 0 && (
            <span className="text-xs bg-slate-100 text-slate-500 rounded-full px-2 py-0.5">{prefs.length}</span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>

      {open && (
        <div className="border-t px-5 py-4 space-y-4">
          <p className="text-xs text-slate-500">
            Save how you prefer to be reached for transfer coordination. These will be visible to others on runs you're assigned to.
          </p>

          {isLoading ? (
            <div className="text-sm text-slate-400 py-2">Loading…</div>
          ) : prefs.length === 0 ? (
            <div className="text-sm text-slate-400 py-2">No platforms added yet.</div>
          ) : (
            <div className="space-y-2">
              {prefs.map(pref => {
                const meta = platformMeta(pref.platform);
                return (
                  <div key={pref.id} className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border">
                    <span className="text-lg">{meta.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{meta.label}</p>
                      <p className="text-xs text-slate-500 truncate">{pref.handle}{pref.label ? ` · ${pref.label}` : ''}</p>
                    </div>
                    <button onClick={() => handleDelete(pref.id)} className="p-1.5 rounded hover:bg-red-50 transition shrink-0">
                      <Trash2 className="w-3.5 h-3.5 text-red-400" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {adding ? (
            <div className="space-y-3 p-4 rounded-xl border bg-slate-50">
              <div className="space-y-1.5">
                <Label className="text-xs">Platform</Label>
                <Select value={newPlatform} onValueChange={setNewPlatform}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue placeholder="Choose a platform…" />
                  </SelectTrigger>
                  <SelectContent>
                    {COMM_PLATFORMS.map(p => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.icon} {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Handle / Number / Link</Label>
                <Input
                  className="h-9 text-sm"
                  placeholder={COMM_PLATFORMS.find(p => p.id === newPlatform)?.placeholder || 'Your handle or contact info'}
                  value={newHandle}
                  onChange={e => setNewHandle(e.target.value)}
                />
                {COMM_PLATFORMS.find(p => p.id === newPlatform)?.hint && (
                  <p className="text-xs text-slate-400 leading-relaxed">
                    💡 {COMM_PLATFORMS.find(p => p.id === newPlatform).hint}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Label (optional)</Label>
                <Input
                  className="h-9 text-sm"
                  placeholder="e.g. Transport group, Personal, Work"
                  value={newLabel}
                  onChange={e => setNewLabel(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={!newPlatform || !newHandle.trim() || saving}
                  onClick={handleAdd}
                  style={{ background: '#b1511d' }}
                >
                  {saving ? 'Saving…' : 'Add'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="w-3.5 h-3.5" /> Add Platform
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

const STATUS_COLORS = {
  pending:    { bg: '#FEF3C7', text: '#92400E', label: 'Pending' },
  confirmed:  { bg: '#DBEAFE', text: '#1E40AF', label: 'Confirmed' },
  in_transit: { bg: '#E0F2FE', text: '#0369A1', label: 'In Transit' },
  complete:   { bg: '#D1FAE5', text: '#065F46', label: 'Complete' },
  cancelled:  { bg: '#FEE2E2', text: '#991B1B', label: 'Cancelled' },
};

const NEED_TYPES = ['Driver', 'Foster', 'Overnight Stop', 'Coordinator', 'Other'];

const PLATFORMS = [
  { id: 'whatsapp',  label: 'WhatsApp',         icon: '💬' },
  { id: 'sms',       label: 'Text / SMS',        icon: '📱' },
  { id: 'messenger', label: 'Facebook Messenger', icon: '🟦' },
  { id: 'email',     label: 'Email',              icon: '✉️' },
  { id: 'copy',      label: 'Copy Message',       icon: '📋' },
];

function buildShareMessage(run, animals) {
  const date = run.transport_date ? new Date(run.transport_date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : 'TBD';
  const animalList = animals.length
    ? animals.map(a => `• ${a.pet_name}${a.pet_breed ? ` (${a.pet_breed})` : ''}`).join('\n')
    : '• (no animals added yet)';

  const openNeeds = [];
  if (!run.driver_name) openNeeds.push('🚗 Transport Driver');
  if (animals.some(a => !a.foster_name)) openNeeds.push('🏠 Foster Home');

  return `🐾 Transport Run: ${run.run_name}
📅 Date: ${date}
📍 From: ${run.pickup_location || run.shelter_source || 'TBD'} → ${run.dropoff_location || run.receiving_org_name || 'TBD'}

Animals:
${animalList}

${openNeeds.length ? `Needs Help With:\n${openNeeds.join('\n')}\n` : ''}${run.notes ? `Notes: ${run.notes}\n` : ''}
Can you help? Reply here or contact ${run.coordinator_name || 'the coordinator'}.`;
}

function ShareModal({ run, animals, rescueEmail, onClose }) {
  const [copied, setCopied] = useState(false);
  const message = buildShareMessage(run, animals);
  const encoded = encodeURIComponent(message);

  const { data: commPrefs = [] } = useQuery({
    queryKey: ['transport-comm-prefs', rescueEmail],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transport_comm_prefs')
        .select('*')
        .eq('user_email', rescueEmail)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: !!rescueEmail,
  });

  const messengerGroups = commPrefs.filter(p => p.platform === 'messenger');

  const copyMessage = () => {
    navigator.clipboard.writeText(message).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success('Message copied to clipboard!');
    });
  };

  const handlePlatform = (platformId, handle) => {
    if (platformId === 'whatsapp') {
      window.open(`https://wa.me/?text=${encoded}`, '_blank');
    } else if (platformId === 'sms') {
      window.open(`sms:?body=${encoded}`, '_blank');
    } else if (platformId === 'messenger') {
      // If a saved group link is provided, open it and auto-copy the message
      const link = handle || null;
      copyMessage();
      if (link) {
        const url = link.startsWith('http') ? link : `https://${link}`;
        window.open(url, '_blank');
        toast.info('Message copied — just paste it in the group!');
      } else {
        toast.info('Message copied! Open your Messenger group and paste.');
      }
    } else if (platformId === 'email') {
      window.open(`mailto:?subject=${encodeURIComponent(`Transport Run: ${run.run_name}`)}&body=${encoded}`, '_blank');
    } else if (platformId === 'copy') {
      copyMessage();
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Share Transport Run</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="bg-slate-50 rounded-xl p-4 text-sm whitespace-pre-wrap font-mono text-slate-700 max-h-48 overflow-y-auto border">
            {message}
          </div>

          {/* Saved Messenger groups — shown prominently if configured */}
          {messengerGroups.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Your Messenger Groups</p>
              {messengerGroups.map(g => (
                <button
                  key={g.id}
                  onClick={() => handlePlatform('messenger', g.handle)}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border font-medium text-sm hover:bg-blue-50 transition text-left"
                  style={{ borderColor: '#3b5998', background: '#f0f4ff' }}
                >
                  <span className="text-lg">🟦</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-slate-800">{g.label || 'Messenger Group'}</p>
                    <p className="text-xs text-slate-500 truncate">{g.handle}</p>
                  </div>
                  <span className="text-xs text-blue-600 shrink-0">Open + Copy →</span>
                </button>
              ))}
            </div>
          )}

          <p className="text-sm text-slate-500">Share via:</p>
          <div className="grid grid-cols-2 gap-2">
            {PLATFORMS.map(p => (
              <button
                key={p.id}
                onClick={() => handlePlatform(p.id)}
                className="flex items-center gap-2 px-4 py-3 rounded-xl border font-medium text-sm hover:bg-slate-50 transition text-left"
                style={{ borderColor: '#DEC0AA' }}
              >
                <span className="text-lg">{p.icon}</span>
                {p.id === 'copy' && copied ? (
                  <span className="flex items-center gap-1 text-green-600"><Check className="w-3.5 h-3.5" /> Copied!</span>
                ) : (
                  <span>{p.label}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RunForm({ run, rescueEmail, onSaved, onClose }) {
  const isEdit = !!run;
  const [form, setForm] = useState({
    run_name: run?.run_name || '',
    transport_date: run?.transport_date || '',
    transport_time: run?.transport_time || '',
    pickup_location: run?.pickup_location || '',
    dropoff_location: run?.dropoff_location || '',
    receiving_org_name: run?.receiving_org_name || '',
    receiving_contact_name: run?.receiving_contact_name || '',
    receiving_contact_email: run?.receiving_contact_email || '',
    receiving_contact_phone: run?.receiving_contact_phone || '',
    driver_name: run?.driver_name || '',
    driver_email: run?.driver_email || '',
    driver_phone: run?.driver_phone || '',
    coordinator_name: run?.coordinator_name || '',
    coordinator_email: run?.coordinator_email || '',
    vehicle_info: run?.vehicle_info || '',
    notes: run?.notes || '',
    status: run?.status || 'pending',
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.run_name) return toast.error('Run name is required');
    setSaving(true);
    try {
      if (isEdit) {
        const { error } = await supabase.from('transport_runs').update(form).eq('id', run.id);
        if (error) throw error;
        toast.success('Transfer run updated!');
      } else {
        const { error } = await supabase.from('transport_runs').insert({ ...form, created_by: rescueEmail, shelter_source: rescueEmail });
        if (error) throw error;
        toast.success('Transfer run created!');
      }
      onSaved();
    } catch (err) {
      toast.error(err.message);
    }
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit' : 'New'} Transport Run</DialogTitle>
        </DialogHeader>
        <div className="space-y-5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <Label>Run Name *</Label>
              <Input value={form.run_name} onChange={e => set('run_name', e.target.value)} placeholder="e.g. Yuma → Phoenix, Dec 15" />
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={form.transport_date} onChange={e => set('transport_date', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Time</Label>
              <Input type="time" value={form.transport_time} onChange={e => set('transport_time', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Pickup Location</Label>
              <Input value={form.pickup_location} onChange={e => set('pickup_location', e.target.value)} placeholder="City, State or address" />
            </div>
            <div className="space-y-1.5">
              <Label>Drop-off Location</Label>
              <Input value={form.dropoff_location} onChange={e => set('dropoff_location', e.target.value)} placeholder="City, State or address" />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={v => set('status', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_COLORS).map(([v, { label }]) => (
                    <SelectItem key={v} value={v}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Vehicle Info</Label>
              <Input value={form.vehicle_info} onChange={e => set('vehicle_info', e.target.value)} placeholder="e.g. White van, seats 4 crates" />
            </div>
          </div>

          <div className="border-t pt-4 space-y-3">
            <p className="font-semibold text-sm" style={{ color: '#0F3D1F' }}>Receiving Organization</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input value={form.receiving_org_name} onChange={e => set('receiving_org_name', e.target.value)} placeholder="Org name" />
              <Input value={form.receiving_contact_name} onChange={e => set('receiving_contact_name', e.target.value)} placeholder="Contact name" />
              <Input value={form.receiving_contact_email} onChange={e => set('receiving_contact_email', e.target.value)} placeholder="Contact email" />
              <Input value={form.receiving_contact_phone} onChange={e => set('receiving_contact_phone', e.target.value)} placeholder="Contact phone" />
            </div>
          </div>

          <div className="border-t pt-4 space-y-3">
            <p className="font-semibold text-sm" style={{ color: '#0F3D1F' }}>Driver (leave blank if still needed)</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input value={form.driver_name} onChange={e => set('driver_name', e.target.value)} placeholder="Name" />
              <Input value={form.driver_email} onChange={e => set('driver_email', e.target.value)} placeholder="Email" />
              <Input value={form.driver_phone} onChange={e => set('driver_phone', e.target.value)} placeholder="Phone" />
            </div>
          </div>

          <div className="border-t pt-4 space-y-3">
            <p className="font-semibold text-sm" style={{ color: '#0F3D1F' }}>Coordinator</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input value={form.coordinator_name} onChange={e => set('coordinator_name', e.target.value)} placeholder="Name" />
              <Input value={form.coordinator_email} onChange={e => set('coordinator_email', e.target.value)} placeholder="Email" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Any special instructions, crate requirements, etc." />
          </div>

          <div className="flex gap-3 pt-2 border-t">
            <Button onClick={handleSave} disabled={saving} style={{ background: '#0F3D1F' }}>
              {saving ? 'Saving…' : (isEdit ? 'Update Run' : 'Create Run')}
            </Button>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AnimalForm({ runId, animal, onSaved, onClose }) {
  const isEdit = !!animal;
  const [form, setForm] = useState({
    pet_name: animal?.pet_name || '',
    pet_species: animal?.pet_species || '',
    pet_breed: animal?.pet_breed || '',
    foster_name: animal?.foster_name || '',
    foster_email: animal?.foster_email || '',
    foster_phone: animal?.foster_phone || '',
    crate_number: animal?.crate_number || '',
    notes: animal?.notes || '',
    transport_status: animal?.transport_status || 'pending',
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSave = async () => {
    if (!form.pet_name) return toast.error('Animal name is required');
    setSaving(true);
    try {
      if (isEdit) {
        const { error } = await supabase.from('transport_animals').update(form).eq('id', animal.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('transport_animals').insert({ ...form, run_id: runId });
        if (error) throw error;
      }
      toast.success(isEdit ? 'Animal updated!' : 'Animal added!');
      onSaved();
    } catch (err) {
      toast.error(err.message);
    }
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit' : 'Add'} Animal</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Name *</Label>
              <Input value={form.pet_name} onChange={e => set('pet_name', e.target.value)} placeholder="Pet name" />
            </div>
            <div className="space-y-1.5">
              <Label>Species</Label>
              <Input value={form.pet_species} onChange={e => set('pet_species', e.target.value)} placeholder="Dog, Cat…" />
            </div>
            <div className="space-y-1.5">
              <Label>Breed</Label>
              <Input value={form.pet_breed} onChange={e => set('pet_breed', e.target.value)} placeholder="Breed" />
            </div>
            <div className="space-y-1.5">
              <Label>Crate #</Label>
              <Input value={form.crate_number} onChange={e => set('crate_number', e.target.value)} placeholder="e.g. 3A" />
            </div>
          </div>
          <div className="border-t pt-3 space-y-2">
            <p className="text-sm font-semibold" style={{ color: '#0F3D1F' }}>Foster (leave blank if still needed)</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input value={form.foster_name} onChange={e => set('foster_name', e.target.value)} placeholder="Name" />
              <Input value={form.foster_email} onChange={e => set('foster_email', e.target.value)} placeholder="Email" />
              <Input value={form.foster_phone} onChange={e => set('foster_phone', e.target.value)} placeholder="Phone" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} placeholder="Medical notes, behavior, special handling…" />
          </div>
          <div className="flex gap-3 pt-1 border-t">
            <Button onClick={handleSave} disabled={saving} style={{ background: '#0F3D1F' }}>
              {saving ? 'Saving…' : (isEdit ? 'Update' : 'Add Animal')}
            </Button>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RunCard({ run, animals, onEdit, onShare, onAddAnimal, onEditAnimal, onDeleteAnimal, onStatusChange }) {
  const [expanded, setExpanded] = useState(false);
  const status = STATUS_COLORS[run.status] || STATUS_COLORS.pending;
  const date = run.transport_date ? new Date(run.transport_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : null;
  const needsDriver = !run.driver_name;
  const needsFosters = animals.some(a => !a.foster_name);

  return (
    <div className="bg-white rounded-2xl border overflow-hidden" style={{ borderColor: '#DEC0AA' }}>
      {/* Header row */}
      <div className="flex items-start gap-4 p-5">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="font-black text-base" style={{ color: '#0F3D1F' }}>{run.run_name}</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold" style={{ background: status.bg, color: status.text }}>
              {status.label}
            </span>
            {needsDriver && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-700">Needs Driver</span>}
            {needsFosters && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-700">Needs Fosters</span>}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" style={{ color: '#2B5242' }}>
            {date && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{date}{run.transport_time ? ` · ${run.transport_time}` : ''}</span>}
            {(run.pickup_location || run.dropoff_location) && (
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {run.pickup_location || '?'}
                <ArrowRight className="w-3 h-3" />
                {run.dropoff_location || run.receiving_org_name || '?'}
              </span>
            )}
            <span className="flex items-center gap-1"><Truck className="w-3.5 h-3.5" />{animals.length} animal{animals.length !== 1 ? 's' : ''}</span>
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button size="sm" variant="outline" onClick={() => onShare(run)} className="rounded-lg gap-1.5 text-xs">
            <Share2 className="w-3.5 h-3.5" /> Share
          </Button>
          <Button size="sm" variant="outline" onClick={() => onEdit(run)} className="rounded-lg gap-1.5 text-xs">
            <Pencil className="w-3.5 h-3.5" /> Edit
          </Button>
          <button onClick={() => setExpanded(e => !e)} className="p-2 rounded-lg hover:bg-slate-100 transition">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t px-5 pb-5 pt-4 space-y-4" style={{ borderColor: '#F0E6DC' }}>
          {/* Status changer */}
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-600">Status:</span>
            <div className="flex gap-1.5 flex-wrap">
              {Object.entries(STATUS_COLORS).map(([v, { label, bg, text }]) => (
                <button
                  key={v}
                  onClick={() => onStatusChange(run.id, v)}
                  className="px-3 py-1 rounded-full text-xs font-semibold border-2 transition"
                  style={run.status === v
                    ? { background: bg, color: text, borderColor: text }
                    : { background: 'transparent', color: '#64748b', borderColor: '#e2e8f0' }
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Run info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl p-3" style={{ background: '#F8F4F0' }}>
              <p className="text-xs font-semibold text-slate-500 mb-1">Driver</p>
              {run.driver_name ? (
                <>
                  <p className="font-medium" style={{ color: '#0F3D1F' }}>{run.driver_name}</p>
                  {run.driver_phone && <p className="text-slate-500">{run.driver_phone}</p>}
                  {run.driver_email && <p className="text-slate-500 truncate">{run.driver_email}</p>}
                </>
              ) : (
                <p className="text-orange-600 font-medium">⚠️ Needed</p>
              )}
            </div>
            <div className="rounded-xl p-3" style={{ background: '#F8F4F0' }}>
              <p className="text-xs font-semibold text-slate-500 mb-1">Receiving Org</p>
              <p className="font-medium" style={{ color: '#0F3D1F' }}>{run.receiving_org_name || '—'}</p>
              {run.receiving_contact_name && <p className="text-slate-500">{run.receiving_contact_name}</p>}
              {run.receiving_contact_phone && <p className="text-slate-500">{run.receiving_contact_phone}</p>}
            </div>
            <div className="rounded-xl p-3" style={{ background: '#F8F4F0' }}>
              <p className="text-xs font-semibold text-slate-500 mb-1">Coordinator</p>
              <p className="font-medium" style={{ color: '#0F3D1F' }}>{run.coordinator_name || '—'}</p>
              {run.coordinator_email && <p className="text-slate-500 truncate">{run.coordinator_email}</p>}
            </div>
          </div>

          {run.notes && (
            <p className="text-sm text-slate-600 bg-amber-50 rounded-xl px-3 py-2 border border-amber-100">{run.notes}</p>
          )}

          {/* Animals */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold" style={{ color: '#0F3D1F' }}>Animals on this run</p>
              <Button size="sm" variant="outline" onClick={() => onAddAnimal(run.id)} className="rounded-lg gap-1 text-xs h-7">
                <Plus className="w-3 h-3" /> Add Animal
              </Button>
            </div>
            {animals.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">No animals added yet.</p>
            ) : (
              <div className="space-y-2">
                {animals.map(a => (
                  <div key={a.id} className="flex items-center gap-3 p-3 rounded-xl border text-sm" style={{ borderColor: '#E8DDD4' }}>
                    <div className="flex-1 min-w-0">
                      <span className="font-semibold" style={{ color: '#0F3D1F' }}>{a.pet_name}</span>
                      {a.pet_breed && <span className="text-slate-500"> · {a.pet_breed}</span>}
                      {a.crate_number && <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-xs">Crate {a.crate_number}</span>}
                      {a.foster_name ? (
                        <span className="ml-2 text-green-700 text-xs">🏠 {a.foster_name}</span>
                      ) : (
                        <span className="ml-2 text-purple-600 text-xs font-medium">🏠 Foster needed</span>
                      )}
                      {a.notes && <p className="text-xs text-slate-400 mt-0.5 truncate">{a.notes}</p>}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => onEditAnimal(a)} className="p-1.5 rounded hover:bg-slate-100 transition">
                        <Pencil className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                      <button onClick={() => onDeleteAnimal(a.id)} className="p-1.5 rounded hover:bg-red-50 transition">
                        <X className="w-3.5 h-3.5 text-red-400" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TransfersTab({ rescueEmail }) {
  const qc = useQueryClient();
  const [showRunForm, setShowRunForm] = useState(false);
  const [editingRun, setEditingRun] = useState(null);
  const [sharingRun, setSharingRun] = useState(null);
  const [addAnimalRunId, setAddAnimalRunId] = useState(null);
  const [editingAnimal, setEditingAnimal] = useState(null);
  const [statusFilter, setStatusFilter] = useState('active');

  const { data: runs = [], isLoading: runsLoading } = useQuery({
    queryKey: ['transport-runs', rescueEmail],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transport_runs')
        .select('*')
        .eq('created_by', rescueEmail)
        .order('transport_date', { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!rescueEmail,
  });

  const { data: animals = [] } = useQuery({
    queryKey: ['transport-animals', rescueEmail],
    queryFn: async () => {
      if (!runs.length) return [];
      const runIds = runs.map(r => r.id);
      const { data, error } = await supabase
        .from('transport_animals')
        .select('*')
        .in('run_id', runIds);
      if (error) throw error;
      return data;
    },
    enabled: runs.length > 0,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['transport-runs', rescueEmail] });
    qc.invalidateQueries({ queryKey: ['transport-animals', rescueEmail] });
  };

  const handleStatusChange = async (runId, status) => {
    const { error } = await supabase.from('transport_runs').update({ status }).eq('id', runId);
    if (error) return toast.error(error.message);
    refresh();
  };

  const handleDeleteAnimal = async (animalId) => {
    const { error } = await supabase.from('transport_animals').delete().eq('id', animalId);
    if (error) return toast.error(error.message);
    toast.success('Animal removed');
    refresh();
  };

  const filteredRuns = runs.filter(r => {
    if (statusFilter === 'active') return r.status !== 'complete' && r.status !== 'cancelled';
    if (statusFilter === 'complete') return r.status === 'complete';
    if (statusFilter === 'cancelled') return r.status === 'cancelled';
    return true;
  });

  const animalsForRun = (runId) => animals.filter(a => a.run_id === runId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold" style={{ color: '#0F3D1F' }}>Transfer Logistics</h2>
          <p className="text-sm text-slate-500 mt-0.5">Coordinate transport runs and notify your network</p>
        </div>
        <Button onClick={() => setShowRunForm(true)} className="rounded-xl gap-2" style={{ background: '#0F3D1F' }}>
          <Plus className="w-4 h-4" /> New Transport Run
        </Button>
      </div>

      {/* Communication Preferences */}
      <CommPrefs rescueEmail={rescueEmail} />

      {/* Filter tabs */}
      <div className="flex gap-2">
        {[
          { id: 'active', label: 'Active' },
          { id: 'all', label: 'All' },
          { id: 'complete', label: 'Completed' },
          { id: 'cancelled', label: 'Cancelled' },
        ].map(f => (
          <button
            key={f.id}
            onClick={() => setStatusFilter(f.id)}
            className="px-4 py-1.5 rounded-full text-sm font-semibold transition"
            style={statusFilter === f.id
              ? { background: '#0F3D1F', color: '#fff' }
              : { background: '#F0EAE4', color: '#2B5242' }
            }
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Runs list */}
      {runsLoading ? (
        <div className="text-center py-16 text-slate-400">Loading…</div>
      ) : filteredRuns.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">🚐</div>
          <p className="text-slate-500 font-medium">No transport runs yet.</p>
          <p className="text-slate-400 text-sm mt-1">Create one to start coordinating transfers.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRuns.map(run => (
            <RunCard
              key={run.id}
              run={run}
              animals={animalsForRun(run.id)}
              onEdit={r => setEditingRun(r)}
              onShare={r => setSharingRun({ run: r, animals: animalsForRun(r.id) })}
              onAddAnimal={runId => setAddAnimalRunId(runId)}
              onEditAnimal={a => setEditingAnimal(a)}
              onDeleteAnimal={handleDeleteAnimal}
              onStatusChange={handleStatusChange}
            />
          ))}
        </div>
      )}

      {/* Modals */}
      {(showRunForm || editingRun) && (
        <RunForm
          run={editingRun}
          rescueEmail={rescueEmail}
          onSaved={() => { setShowRunForm(false); setEditingRun(null); refresh(); }}
          onClose={() => { setShowRunForm(false); setEditingRun(null); }}
        />
      )}
      {addAnimalRunId && (
        <AnimalForm
          runId={addAnimalRunId}
          onSaved={() => { setAddAnimalRunId(null); refresh(); }}
          onClose={() => setAddAnimalRunId(null)}
        />
      )}
      {editingAnimal && (
        <AnimalForm
          animal={editingAnimal}
          runId={editingAnimal.run_id}
          onSaved={() => { setEditingAnimal(null); refresh(); }}
          onClose={() => setEditingAnimal(null)}
        />
      )}
      {sharingRun && (
        <ShareModal
          run={sharingRun.run}
          animals={sharingRun.animals}
          rescueEmail={rescueEmail}
          onClose={() => setSharingRun(null)}
        />
      )}
    </div>
  );
}
