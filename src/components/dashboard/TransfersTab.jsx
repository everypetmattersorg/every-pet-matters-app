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
  ArrowRight, Calendar, MapPin, Pencil, X, Trash2,
  UserPlus, CheckCircle2, FileUp, FileText
} from "lucide-react";
import { toast } from "sonner";
import { createPageUrl } from "@/utils";


const fmtTime = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
};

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
    ? animals.map(a => {
        const species = a.pet_species ? ` (${a.pet_species})` : '';
        const link = a.source_pet_id ? ` — https://everypetmatters.org/PetDetails?id=${a.source_pet_id}` : '';
        return `• ${a.pet_name}${species}${link}`;
      }).join('\n')
    : '• (no animals added yet)';

  const openNeeds = [];
  if (!run.driver_name) openNeeds.push('🚗 Transport Driver');
  if (animals.some(a => !a.foster_name && !a.external_contact_name)) openNeeds.push('🏠 Foster Home');

  const signupLink = `https://everypetmatters.org/TransportSignup?run=${run.id}`;

  return `🐾 Transport Run: ${run.run_name}
📅 Date: ${date}
📍 From: ${run.pickup_location || run.shelter_source || 'TBD'} → ${run.dropoff_location || run.receiving_org_name || 'TBD'}

Animals:
${animalList}

${openNeeds.length ? `Needs Help With:\n${openNeeds.join('\n')}\n` : ''}${run.notes ? `Notes: ${run.notes}\n` : ''}
Can you help? Sign up here: ${signupLink}
Or reply here / contact ${run.coordinator_name || 'the coordinator'}.`;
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
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Share Transport Run</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="bg-slate-50 rounded-xl p-4 text-sm whitespace-pre-wrap font-mono text-slate-700 max-h-72 overflow-y-auto border">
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

const BLANK_LEG = () => ({
  _key: Math.random(),
  id: null,
  pickup_name: '', pickup_address: '', pickup_time: '',
  dropoff_name: '', dropoff_address: '', dropoff_time: '',
  driver_name: '', driver_email: '', driver_phone: '',
  notes: '',
});

const BLANK_ANIMAL = () => ({
  _key: Math.random(),
  id: null,
  pet_name: '', pet_species: '', pet_size: '',
  foster_name: '', foster_email: '', foster_phone: '',
  crate_number: '', notes: '',
  transport_status: 'pending',
  rescue_name: '',
  source_pet_id: null, photo_url: null,
  pickup_confirmed_at: null, dropoff_confirmed_at: null,
});

function RunForm({ run, existingLegs, existingAnimals, rescueEmail, isAdmin, onSaved, onClose }) {
  const isEdit = !!run;
  const [form, setForm] = useState({
    run_name: run?.run_name || '',
    transport_date: run?.transport_date || '',
    receiving_org_name: run?.receiving_org_name || '',
    receiving_contact_name: run?.receiving_contact_name || '',
    receiving_contact_email: run?.receiving_contact_email || '',
    receiving_contact_phone: run?.receiving_contact_phone || '',
    coordinator_name: run?.coordinator_name || '',
    coordinator_email: run?.coordinator_email || '',
    notes: run?.notes || '',
    status: run?.status || 'pending',
  });
  const [legs, setLegs] = useState(
    existingLegs?.length
      ? existingLegs.map(l => ({ ...l, _key: Math.random() }))
      : [BLANK_LEG()]
  );
  const [animals, setAnimals] = useState(
    existingAnimals?.length
      ? existingAnimals.map(a => ({
          ...a,
          _key: Math.random(),
          foster_name: a.foster_name || a.external_contact_name || '',
          foster_email: a.foster_email || a.external_contact_email || '',
          foster_phone: a.foster_phone || a.external_contact_phone || '',
        }))
      : []
  );
  const [saving, setSaving] = useState(false);
  const [showPetPicker, setShowPetPicker] = useState(false);
  const [petSearch, setPetSearch] = useState('');

  const { data: rescuePets = [] } = useQuery({
    queryKey: ['rescue-pets-for-transport', rescueEmail],
    queryFn: async () => {
      const { data: rescue } = await supabase
        .from('rescues')
        .select('name')
        .eq('email', rescueEmail)
        .maybeSingle();
      // No rescue record: admins see all pets, non-admins see nothing
      if (!rescue?.name && !isAdmin) return [];
      let query = supabase
        .from('pets')
        .select('id, name, species, breed, size, photo_url, contact_name, contact_email, contact_phone, source')
        .order('name', { ascending: true })
        .limit(500);
      if (rescue?.name) {
        query = query.ilike('source', rescue.name);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: !!rescueEmail,
  });

  const addFromRescuePet = (pet) => {
    const alreadyAdded = animals.some(a => a.source_pet_id === pet.id);
    if (alreadyAdded) { toast.error(`${pet.name} is already on this run`); return; }
    setAnimals(as => [...as, {
      ...BLANK_ANIMAL(),
      pet_name: pet.name || '',
      pet_species: pet.species || '',
      pet_size: pet.size || '',
      source_pet_id: pet.id,
      photo_url: pet.photo_url || '',
      rescue_name: pet.source || '',
      foster_name: pet.contact_name || '',
      foster_email: pet.contact_email || '',
      foster_phone: pet.contact_phone || '',
    }]);
  };

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setLeg = (i, k, v) => setLegs(ls => ls.map((l, idx) => idx === i ? { ...l, [k]: v } : l));
  const addLeg = () => setLegs(ls => [...ls, BLANK_LEG()]);
  const removeLeg = (i) => setLegs(ls => ls.filter((_, idx) => idx !== i));
  const setAnimal = (i, k, v) => setAnimals(as => as.map((a, idx) => idx === i ? { ...a, [k]: v } : a));
  const addAnimal = () => setAnimals(as => [...as, BLANK_ANIMAL()]);
  const removeAnimal = (i) => setAnimals(as => as.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    if (!form.run_name) return toast.error('Run name is required');
    setSaving(true);
    try {
      let runId = run?.id;
      if (isEdit) {
        const { error } = await supabase.from('transport_runs').update(form).eq('id', runId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('transport_runs')
          .insert({ ...form, created_by: rescueEmail, shelter_source: rescueEmail })
          .select().single();
        if (error) throw error;
        runId = data.id;
      }

      // Upsert legs: delete removed, upsert the rest
      const existingIds = (existingLegs || []).map(l => l.id).filter(Boolean);
      const keptIds = legs.filter(l => l.id).map(l => l.id);
      const deletedIds = existingIds.filter(id => !keptIds.includes(id));
      if (deletedIds.length) {
        await supabase.from('transport_legs').delete().in('id', deletedIds);
      }
      for (let i = 0; i < legs.length; i++) {
        const { _key, id, ...legData } = legs[i];
        const payload = { ...legData, run_id: runId, leg_order: i };
        if (id) {
          await supabase.from('transport_legs').update(payload).eq('id', id);
        } else {
          await supabase.from('transport_legs').insert(payload);
        }
      }

      // Upsert animals
      const existingAnimalIds = (existingAnimals || []).map(a => a.id).filter(Boolean);
      const keptAnimalIds = animals.filter(a => a.id).map(a => a.id);
      const deletedAnimalIds = existingAnimalIds.filter(id => !keptAnimalIds.includes(id));
      if (deletedAnimalIds.length) {
        await supabase.from('transport_animals').delete().in('id', deletedAnimalIds);
      }
      for (const animal of animals) {
        const { _key, id, foster_name, foster_email, foster_phone, ...rest } = animal;
        const animalData = {
          ...rest,
          external_contact_name: foster_name || null,
          external_contact_email: foster_email || null,
          external_contact_phone: foster_phone || null,
        };
        if (id) {
          await supabase.from('transport_animals').update(animalData).eq('id', id);
        } else {
          await supabase.from('transport_animals').insert({ ...animalData, run_id: runId });
        }
      }

      // Notify rescues whose animals are on this run (fire and forget)
      supabase.functions.invoke('notify-rescue-transport', {
        body: { run_id: runId, is_update: isEdit },
      }).catch(console.error);

      toast.success(isEdit ? 'Transfer run updated!' : 'Transfer run created!');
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

          {/* Run basics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <Label>Run Name *</Label>
              <Input value={form.run_name} onChange={e => set('run_name', e.target.value)} placeholder="e.g. Yuma → Denver, Dec 15" />
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={form.transport_date} onChange={e => set('transport_date', e.target.value)} />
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
          </div>

          {/* Legs */}
          <div className="border-t pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-sm" style={{ color: '#0F3D1F' }}>
                Legs {legs.length > 1 && <span className="text-slate-400 font-normal">({legs.length} segments)</span>}
              </p>
              <Button size="sm" variant="outline" onClick={addLeg} className="gap-1 text-xs h-7">
                <Plus className="w-3 h-3" /> Add Leg
              </Button>
            </div>
            {legs.map((leg, i) => (
              <div key={leg._key} className="border rounded-xl p-4 space-y-3 bg-slate-50">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Leg {i + 1}{legs.length > 1 ? ` of ${legs.length}` : ''}
                  </p>
                  {legs.length > 1 && (
                    <button onClick={() => removeLeg(i)} className="p-1 hover:bg-red-50 rounded">
                      <X className="w-3.5 h-3.5 text-red-400" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-slate-500">Pickup name</Label>
                    <Input className="h-9 text-sm" value={leg.pickup_name} onChange={e => setLeg(i, 'pickup_name', e.target.value)} placeholder="e.g. Yuma Humane Society" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-slate-500">Pickup time</Label>
                    <Input type="time" className="h-9 text-sm" value={leg.pickup_time} onChange={e => setLeg(i, 'pickup_time', e.target.value)} />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label className="text-xs text-slate-500">Pickup address</Label>
                    <Input className="h-9 text-sm" value={leg.pickup_address} onChange={e => setLeg(i, 'pickup_address', e.target.value)} placeholder="123 Main St, Yuma, AZ 85364" />
                  </div>
                </div>

                <div className="flex items-center gap-2 text-slate-300">
                  <div className="flex-1 border-t border-dashed" />
                  <ArrowRight className="w-3.5 h-3.5" />
                  <div className="flex-1 border-t border-dashed" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-slate-500">Drop-off name</Label>
                    <Input className="h-9 text-sm" value={leg.dropoff_name} onChange={e => setLeg(i, 'dropoff_name', e.target.value)} placeholder="e.g. Phoenix Petco (parking lot)" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-slate-500">Drop-off time</Label>
                    <Input type="time" className="h-9 text-sm" value={leg.dropoff_time} onChange={e => setLeg(i, 'dropoff_time', e.target.value)} />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label className="text-xs text-slate-500">Drop-off address</Label>
                    <Input className="h-9 text-sm" value={leg.dropoff_address} onChange={e => setLeg(i, 'dropoff_address', e.target.value)} placeholder="456 Route 66, Phoenix, AZ 85001" />
                  </div>
                </div>

                <div className="border-t pt-3 space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Driver for this leg <span className="font-normal">(leave blank if still needed)</span></p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input className="h-9 text-sm" value={leg.driver_name} onChange={e => setLeg(i, 'driver_name', e.target.value)} placeholder="Name" />
                    <Input className="h-9 text-sm" value={leg.driver_email} onChange={e => setLeg(i, 'driver_email', e.target.value)} placeholder="Email" />
                    <Input className="h-9 text-sm" value={leg.driver_phone} onChange={e => setLeg(i, 'driver_phone', e.target.value)} placeholder="Phone" />
                  </div>
                </div>

                {legs.length > 1 && i < legs.length - 1 && (
                  <p className="text-xs text-slate-400 italic">
                    💡 Tip: set the next leg's pickup to match this drop-off for a smooth handoff.
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* Animals */}
          <div className="border-t pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="font-semibold text-sm" style={{ color: '#0F3D1F' }}>
                Animals {animals.length > 0 && <span className="text-slate-400 font-normal">({animals.length})</span>}
              </p>
              <div className="flex gap-2">
                {rescuePets.length > 0 && (
                  <Button size="sm" variant="outline" onClick={() => setShowPetPicker(true)} className="gap-1 text-xs h-7" style={{ borderColor: '#2B5242', color: '#2B5242' }}>
                    <Plus className="w-3 h-3" /> From Your Rescue
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={addAnimal} className="gap-1 text-xs h-7">
                  <Plus className="w-3 h-3" /> Add Manually
                </Button>
              </div>
            </div>
            {animals.length === 0 && (
              <p className="text-xs text-slate-400">No animals added yet. Choose from your rescue or add manually.</p>
            )}

            {/* Pet picker dialog */}
            {showPetPicker && (
              <Dialog open onOpenChange={() => { setShowPetPicker(false); setPetSearch(''); }}>
                <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
                  <DialogHeader>
                    <DialogTitle>Choose Animals from Your Rescue</DialogTitle>
                  </DialogHeader>
                  <Input
                    className="mt-1"
                    placeholder="Search by name or breed…"
                    value={petSearch}
                    onChange={e => setPetSearch(e.target.value)}
                  />
                  <div className="overflow-y-auto flex-1 mt-2 space-y-2 pr-1">
                    {rescuePets
                      .filter(p => !petSearch || p.name?.toLowerCase().includes(petSearch.toLowerCase()) || p.breed?.toLowerCase().includes(petSearch.toLowerCase()))
                      .map(pet => {
                        const added = animals.some(a => a.source_pet_id === pet.id);
                        return (
                          <button
                            key={pet.id}
                            disabled={added}
                            onClick={() => { addFromRescuePet(pet); }}
                            className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${added ? 'opacity-40 cursor-not-allowed bg-slate-50' : 'hover:bg-green-50'}`}
                            style={{ borderColor: '#E8DDD4' }}>
                            {pet.photo_url
                              ? <img src={pet.photo_url} alt={pet.name} className="w-10 h-10 rounded-lg object-cover shrink-0" />
                              : <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-xl shrink-0">🐾</div>
                            }
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-sm truncate" style={{ color: '#0F3D1F' }}>{pet.name}</p>
                              <p className="text-xs text-slate-400 truncate">{[pet.species, pet.size, pet.source].filter(Boolean).join(' · ')}</p>
                            </div>
                            {added
                              ? <span className="text-xs text-slate-400 shrink-0">Added</span>
                              : <span className="text-xs shrink-0" style={{ color: '#2B5242' }}>+ Add</span>
                            }
                          </button>
                        );
                      })}
                  </div>
                  <div className="pt-3 border-t">
                    <Button variant="outline" className="w-full" onClick={() => { setShowPetPicker(false); setPetSearch(''); }}>Done</Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
            {animals.map((animal, i) => (
              <div key={animal._key} className="border rounded-xl p-4 space-y-3 bg-slate-50">
                <div className="flex items-center gap-3 mb-1">
                  {animal.photo_url && (
                    <img src={animal.photo_url} alt={animal.pet_name} className="w-10 h-10 rounded-lg object-cover shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Animal {i + 1}</p>
                    {animal.source_pet_id && (
                      <a
                        href={`/PetDetails?id=${animal.source_pet_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs underline"
                        style={{ color: '#2B5242' }}>
                        View profile ↗
                      </a>
                    )}
                  </div>
                  <button onClick={() => removeAnimal(i)} className="p-1 hover:bg-red-50 rounded shrink-0">
                    <X className="w-3.5 h-3.5 text-red-400" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-500">Name *</Label>
                    <Input className="h-9 text-sm" value={animal.pet_name} onChange={e => setAnimal(i, 'pet_name', e.target.value)} placeholder="Pet name" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-500">Species</Label>
                    <Input className="h-9 text-sm" value={animal.pet_species} onChange={e => setAnimal(i, 'pet_species', e.target.value)} placeholder="Dog, Cat…" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-500">Size</Label>
                    <Select value={animal.pet_size} onValueChange={v => setAnimal(i, 'pet_size', v)}>
                      <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Size…" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="small">Small</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="large">Large</SelectItem>
                        <SelectItem value="xlarge">X-Large</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-500">Crate #</Label>
                    <Input className="h-9 text-sm" value={animal.crate_number} onChange={e => setAnimal(i, 'crate_number', e.target.value)} placeholder="e.g. 3A" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-500">Notes</Label>
                    <Input className="h-9 text-sm" value={animal.notes} onChange={e => setAnimal(i, 'notes', e.target.value)} placeholder="Medical, behavior, handling…" />
                  </div>
                </div>
                <div className="border-t pt-3 space-y-1">
                  <p className="text-xs font-semibold text-slate-500">Foster <span className="font-normal">(leave blank if still needed)</span></p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input className="h-9 text-sm" value={animal.foster_name} onChange={e => setAnimal(i, 'foster_name', e.target.value)} placeholder="Name" />
                    <Input className="h-9 text-sm" value={animal.foster_email} onChange={e => setAnimal(i, 'foster_email', e.target.value)} placeholder="Email" />
                    <Input className="h-9 text-sm" value={animal.foster_phone} onChange={e => setAnimal(i, 'foster_phone', e.target.value)} placeholder="Phone" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Receiving org */}
          <div className="border-t pt-4 space-y-3">
            <p className="font-semibold text-sm" style={{ color: '#0F3D1F' }}>Receiving Organization</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input value={form.receiving_org_name} onChange={e => set('receiving_org_name', e.target.value)} placeholder="Org name" />
              <Input value={form.receiving_contact_name} onChange={e => set('receiving_contact_name', e.target.value)} placeholder="Contact name" />
              <Input value={form.receiving_contact_email} onChange={e => set('receiving_contact_email', e.target.value)} placeholder="Contact email" />
              <Input value={form.receiving_contact_phone} onChange={e => set('receiving_contact_phone', e.target.value)} placeholder="Contact phone" />
            </div>
          </div>

          {/* Coordinator */}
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
            <Button onClick={handleSave} disabled={saving} className="bg-primary hover:bg-primary/90">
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

const NEED_OPTIONS = [
  { type: 'driver', label: 'Driver', icon: '🚗' },
  { type: 'overnight', label: 'Overnight Stop', icon: '🏠' },
  { type: 'foster', label: 'Foster', icon: '🐾' },
  { type: 'coordinator', label: 'Coordinator', icon: '📋' },
  { type: 'other', label: 'Other', icon: '🤝' },
];

function RecruitModal({ run, rescueEmail, onClose }) {
  const [needs, setNeeds] = useState(
    (run.volunteer_needs || []).length > 0
      ? run.volunteer_needs
      : [{ type: 'driver', label: '', description: '', spots: 1 }]
  );
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const signupUrl = `${window.location.origin}/TransportSignup?run=${run.id}`;

  const addNeed = () => setNeeds(n => [...n, { type: 'driver', label: '', description: '', spots: 1 }]);
  const removeNeed = (i) => setNeeds(n => n.filter((_, idx) => idx !== i));
  const updateNeed = (i, k, v) => setNeeds(n => n.map((item, idx) => idx === i ? { ...item, [k]: v } : item));

  const handleSave = async () => {
    setSaving(true);
    const { error } = await supabase.from('transport_runs').update({ volunteer_needs: needs }).eq('id', run.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success('Needs saved!');
    onClose(true);
  };

  const copyLink = () => {
    navigator.clipboard.writeText(signupUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success('Link copied!');
    });
  };

  return (
    <Dialog open onOpenChange={() => onClose(false)}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Recruit Volunteers</DialogTitle>
        </DialogHeader>
        <div className="space-y-5 pt-1">
          <p className="text-sm text-slate-500">List what you need help with, then share the signup link with your network.</p>

          <div className="space-y-3">
            {needs.map((need, i) => (
              <div key={i} className="border rounded-xl p-4 space-y-3 bg-slate-50">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-700">Need {i + 1}</p>
                  {needs.length > 1 && (
                    <button onClick={() => removeNeed(i)} className="p-1 hover:bg-red-50 rounded">
                      <X className="w-3.5 h-3.5 text-red-400" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Type</Label>
                    <Select value={need.type} onValueChange={v => updateNeed(i, 'type', v)}>
                      <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {NEED_OPTIONS.map(o => (
                          <SelectItem key={o.type} value={o.type}>{o.icon} {o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Spots needed</Label>
                    <Input
                      type="number" min={1} max={20}
                      className="h-9 text-sm"
                      value={need.spots}
                      onChange={e => updateNeed(i, 'spots', Number(e.target.value) || 1)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Label (optional)</Label>
                  <Input className="h-9 text-sm" placeholder="e.g. Leg 1: Phoenix → Flagstaff" value={need.label || ''} onChange={e => updateNeed(i, 'label', e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Details (optional)</Label>
                  <Input className="h-9 text-sm" placeholder="e.g. Must have SUV or truck" value={need.description || ''} onChange={e => updateNeed(i, 'description', e.target.value)} />
                </div>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={addNeed} className="gap-1.5 text-xs">
              <Plus className="w-3 h-3" /> Add Another Need
            </Button>
          </div>

          <div className="flex gap-3 border-t pt-4">
            <Button onClick={handleSave} disabled={saving} className="bg-primary hover:bg-primary/90">
              {saving ? 'Saving…' : 'Save & Get Link'}
            </Button>
            <Button variant="outline" onClick={() => onClose(false)}>Cancel</Button>
          </div>

          <div className="border rounded-xl p-4 bg-primary/5 border-primary/20 space-y-3">
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Volunteer Signup Link</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-white border rounded-lg px-3 py-2 truncate text-slate-700">{signupUrl}</code>
              <Button size="sm" variant="outline" onClick={copyLink} className="shrink-0 gap-1.5">
                {copied ? <><Check className="w-3.5 h-3.5" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
              </Button>
            </div>
            <p className="text-xs text-slate-500">Share this link in your WhatsApp group, Messenger, or anywhere your volunteers hang out.</p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Health papers are private: open them with a link that expires
async function openDoc(doc) {
  const tab = window.open('', '_blank');
  const { data, error } = await supabase.storage.from('transport-docs').createSignedUrl(doc.file_path, 300);
  if (error) { tab?.close(); toast.error('Could not open that document'); return; }
  if (tab) { tab.opener = null; tab.location.href = data.signedUrl; } else window.location.href = data.signedUrl;
}

function RunCard({ run, legs, animals, signups, onEdit, onDelete, onShare, onAddAnimal, onEditAnimal, onDeleteAnimal, onStatusChange, onRecruit, onRefresh, onConfirmSignup }) {
  const [expanded, setExpanded] = useState(false);
  const [confirmingSignup, setConfirmingSignup] = useState(null);

  const { data: animalDocs = [] } = useQuery({
    queryKey: ['transport-animal-docs', run.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('transport_animal_docs').select('*').eq('run_id', run.id);
      if (error) throw error;
      return data || [];
    },
    enabled: expanded,
  });
  const docsByAnimal = animalDocs.reduce((acc, d) => {
    if (!acc[d.transport_animal_id]) acc[d.transport_animal_id] = [];
    acc[d.transport_animal_id].push(d);
    return acc;
  }, {});
  const status = STATUS_COLORS[run.status] || STATUS_COLORS.pending;
  const date = run.transport_date ? new Date(run.transport_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : null;
  const needsDriver = legs.some(l => !l.driver_name);
  const needsFosters = animals.some(a => !a.foster_name && !a.external_contact_name);
  const firstLeg = legs[0];
  const lastLeg = legs[legs.length - 1];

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
            {date && <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" />{date}{firstLeg?.pickup_time ? ` · ${fmtTime(firstLeg.pickup_time)}` : ''}</span>}
            {(firstLeg?.pickup_name || lastLeg?.dropoff_name) && (
              <span className="flex items-center gap-1 flex-wrap">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{firstLeg.pickup_name || firstLeg.pickup_address || '?'}</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
                <span>{lastLeg.dropoff_name || lastLeg.dropoff_address || run.receiving_org_name || '?'}</span>
                {legs.length > 1 && <span className="text-xs text-slate-400">({legs.length} legs)</span>}
              </span>
            )}
            <span className="flex items-center gap-1"><Truck className="w-3.5 h-3.5" />{animals.length} animal{animals.length !== 1 ? 's' : ''}</span>
          </div>
        </div>
        <div className="flex gap-2 shrink-0 flex-wrap justify-end">
          <Button size="sm" variant="outline" onClick={() => onRecruit(run)} className="rounded-lg gap-1.5 text-xs text-primary border-primary/30 hover:bg-primary/5">
            <UserPlus className="w-3.5 h-3.5" /> Recruit
          </Button>
          <Button size="sm" variant="outline" onClick={() => onShare(run)} className="rounded-lg gap-1.5 text-xs">
            <Share2 className="w-3.5 h-3.5" /> Share
          </Button>
          <Button size="sm" variant="outline" onClick={() => onEdit(run)} className="rounded-lg gap-1.5 text-xs">
            <Pencil className="w-3.5 h-3.5" /> Edit
          </Button>
          <Button size="sm" variant="outline" onClick={() => onDelete(run)} className="rounded-lg gap-1.5 text-xs text-red-600 border-red-200 hover:bg-red-50">
            <Trash2 className="w-3.5 h-3.5" /> Delete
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

          {/* Legs timeline */}
          {legs.length > 0 && (
            <div>
              <p className="text-sm font-semibold mb-2" style={{ color: '#0F3D1F' }}>
                Route {legs.length > 1 ? `· ${legs.length} legs` : ''}
              </p>
              <div className="space-y-2">
                {legs.map((leg, i) => (
                  <div key={leg.id} className="rounded-xl border text-sm overflow-hidden" style={{ borderColor: '#E8DDD4' }}>
                    <div className="px-4 py-2 flex items-center gap-3" style={{ background: '#F8F4F0' }}>
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wide w-10 shrink-0">Leg {i + 1}</span>
                      <div className="flex-1 flex items-center gap-2 flex-wrap min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="font-medium truncate" style={{ color: '#0F3D1F' }}>{leg.pickup_name || leg.pickup_address || '?'}</span>
                          {leg.pickup_time && <span className="text-slate-400 text-xs shrink-0">@ {fmtTime(leg.pickup_time)}</span>}
                        </div>
                        <ArrowRight className="w-3 h-3 text-slate-300 shrink-0" />
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-medium truncate" style={{ color: '#0F3D1F' }}>{leg.dropoff_name || leg.dropoff_address || '?'}</span>
                          {leg.dropoff_time && <span className="text-slate-400 text-xs shrink-0">@ {fmtTime(leg.dropoff_time)}</span>}
                        </div>
                      </div>
                    </div>
                    {(leg.pickup_address || leg.dropoff_address || leg.driver_name) && (
                      <div className="px-4 py-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5 text-xs text-slate-500">
                        {leg.pickup_address && <span>📍 {leg.pickup_address}</span>}
                        {leg.dropoff_address && <span>📍 {leg.dropoff_address}</span>}
                        {leg.driver_name
                          ? <span className="text-green-700">🚗 {leg.driver_name}{leg.driver_phone ? ` · ${leg.driver_phone}` : ''}</span>
                          : <span className="text-orange-600 font-medium">🚗 Driver needed</span>
                        }
                      </div>
                    )}
                    {!leg.pickup_address && !leg.dropoff_address && !leg.driver_name && (
                      <div className="px-4 py-1.5 text-xs">
                        {leg.driver_name
                          ? <span className="text-green-700">🚗 {leg.driver_name}{leg.driver_phone ? ` · ${leg.driver_phone}` : ''}</span>
                          : <span className="text-orange-600 font-medium">🚗 Driver needed</span>
                        }
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Receiving org & coordinator */}
          {(run.receiving_org_name || run.coordinator_name) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {run.receiving_org_name && (
                <div className="rounded-xl p-3" style={{ background: '#F8F4F0' }}>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Receiving Org</p>
                  <p className="font-medium" style={{ color: '#0F3D1F' }}>{run.receiving_org_name}</p>
                  {run.receiving_contact_name && <p className="text-slate-500">{run.receiving_contact_name}</p>}
                  {run.receiving_contact_phone && <p className="text-slate-500">{run.receiving_contact_phone}</p>}
                </div>
              )}
              {run.coordinator_name && (
                <div className="rounded-xl p-3" style={{ background: '#F8F4F0' }}>
                  <p className="text-xs font-semibold text-slate-500 mb-1">Coordinator</p>
                  <p className="font-medium" style={{ color: '#0F3D1F' }}>{run.coordinator_name}</p>
                  {run.coordinator_email && <p className="text-slate-500 truncate">{run.coordinator_email}</p>}
                </div>
              )}
            </div>
          )}

          {run.notes && (
            <p className="text-sm text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200">{run.notes}</p>
          )}

          {/* Volunteer signups */}
          {signups.length > 0 && (
            <div>
              <p className="text-sm font-semibold mb-2" style={{ color: '#0F3D1F' }}>Volunteer Signups ({signups.length})</p>
              <div className="space-y-2">
                {signups.map(s => (
                  <div key={s.id} className="p-3 rounded-xl border text-sm space-y-2" style={{ borderColor: '#E8DDD4' }}>
                    <div className="flex items-start gap-3">
                      <span className="text-lg mt-0.5">{NEED_OPTIONS.find(o => o.type === s.need_type)?.icon || '🤝'}</span>
                      <div className="flex-1 min-w-0">
                        <span className="font-semibold" style={{ color: '#0F3D1F' }}>{s.volunteer_name}</span>
                        <span className="text-slate-500 ml-2 capitalize text-xs">· {s.need_type}</span>
                        {s.volunteer_phone && <p className="text-xs text-slate-400">{s.volunteer_phone}</p>}
                        {s.volunteer_email && <p className="text-xs text-slate-400">{s.volunteer_email}</p>}
                        {(s.vehicle_make || s.vehicle_model || s.vehicle_color) && (
                          <p className="text-xs text-slate-400">🚗 {[s.vehicle_color, s.vehicle_make, s.vehicle_model].filter(Boolean).join(' ')}</p>
                        )}
                        {s.notes && <p className="text-xs text-slate-400 italic mt-0.5">"{s.notes}"</p>}
                      </div>
                      <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${
                        s.status === 'confirmed' ? 'bg-green-100 text-green-700' :
                        s.status === 'declined' ? 'bg-red-100 text-red-600' :
                        'bg-yellow-100 text-yellow-700'
                      }`}>
                        {s.status === 'confirmed' ? 'Confirmed' : s.status === 'declined' ? 'Declined' : 'Pending'}
                      </span>
                    </div>
                    {s.status === 'pending' && (
                      <div className="flex gap-2 pl-9">
                        <Button size="sm" className="h-7 text-xs gap-1 bg-green-600 hover:bg-green-700 text-white"
                          onClick={() => setConfirmingSignup(s)}>
                          <Check className="w-3 h-3" /> Confirm
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-red-500 border-red-200 hover:bg-red-50"
                          onClick={() => onConfirmSignup(s, 'declined', null)}>
                          <X className="w-3 h-3" /> Decline
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Leg assignment dialog */}
          {confirmingSignup && (
            <Dialog open onOpenChange={() => setConfirmingSignup(null)}>
              <DialogContent className="max-w-sm">
                <DialogHeader>
                  <DialogTitle>Confirm Volunteer</DialogTitle>
                </DialogHeader>
                <div className="space-y-3 py-1">
                  <p className="text-sm text-slate-600">
                    Confirming <strong>{confirmingSignup.volunteer_name}</strong> as a volunteer.
                    Would you like to assign them as the driver for a specific leg?
                  </p>
                  <div className="space-y-2">
                    {legs.map((leg, i) => (
                      <button key={leg.id || leg._key || i}
                        className="w-full text-left p-3 rounded-xl border hover:bg-green-50 text-sm transition-colors"
                        style={{ borderColor: '#E8DDD4' }}
                        onClick={() => { onConfirmSignup(confirmingSignup, 'confirmed', leg); setConfirmingSignup(null); }}>
                        <span className="font-medium" style={{ color: '#0F3D1F' }}>Leg {i + 1}</span>
                        <span className="text-slate-500 ml-2 text-xs">
                          {leg.pickup_name || leg.pickup_address || '?'} → {leg.dropoff_name || leg.dropoff_address || '?'}
                          {leg.pickup_time ? ` · ${fmtTime(leg.pickup_time)}` : ''}
                        </span>
                      </button>
                    ))}
                    <button
                      className="w-full text-left p-3 rounded-xl border hover:bg-slate-50 text-sm text-slate-500 transition-colors"
                      style={{ borderColor: '#E8DDD4' }}
                      onClick={() => { onConfirmSignup(confirmingSignup, 'confirmed', null); setConfirmingSignup(null); }}>
                      Confirm without assigning a leg
                    </button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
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
                {animals.map(a => {
                  const docs = docsByAnimal[a.id] || [];
                  return (
                    <div key={a.id} className="p-3 rounded-xl border text-sm" style={{ borderColor: '#E8DDD4' }}>
                      <div className="flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <span className="font-semibold" style={{ color: '#0F3D1F' }}>{a.pet_name}</span>
                          {a.pet_size && <span className="text-slate-500 capitalize"> · {a.pet_size}</span>}
                          {a.crate_number && <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-xs">Crate {a.crate_number}</span>}
                          {a.rescue_name && <span className="ml-2 text-blue-600 text-xs font-medium">🏠 {a.rescue_name}</span>}
                          {!(a.rescue_name) && (a.foster_name || a.external_contact_name) && (
                            <span className="ml-2 text-green-700 text-xs">🏠 {a.foster_name || a.external_contact_name}</span>
                          )}
                          {!(a.rescue_name) && !(a.foster_name || a.external_contact_name) && (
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
                      {/* Confirmation status + docs */}
                      <div className="flex flex-wrap gap-2 mt-2">
                        {a.pickup_confirmed_at ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700 font-medium">
                            <CheckCircle2 className="w-3 h-3" /> Pickup confirmed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-500">
                            Pickup pending
                          </span>
                        )}
                        {a.dropoff_confirmed_at ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700 font-medium">
                            <CheckCircle2 className="w-3 h-3" /> Dropoff confirmed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-500">
                            Dropoff pending
                          </span>
                        )}
                        {docs.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-700 font-medium">
                            <FileText className="w-3 h-3" /> {docs.length} doc{docs.length !== 1 ? 's' : ''} uploaded
                          </span>
                        )}
                      </div>
                      {/* Docs list */}
                      {docs.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {docs.map(doc => (
                            <button
                              type="button"
                              key={doc.id}
                              onClick={() => openDoc(doc)}
                              className="flex items-center gap-1.5 text-xs text-blue-600 hover:underline"
                            >
                              <FileText className="w-3 h-3" /> {doc.file_name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function TransfersTab({ rescueEmail, rescueName, isAdmin = false }) {
  const qc = useQueryClient();
  const [showRunForm, setShowRunForm] = useState(false);
  const [uploadingAnimalId, setUploadingAnimalId] = useState(null);
  const [editingRun, setEditingRun] = useState(null);
  const [sharingRun, setSharingRun] = useState(null);
  const [recruitingRun, setRecruitingRun] = useState(null);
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
      const { data, error } = await supabase.from('transport_animals').select('*').in('run_id', runIds);
      if (error) throw error;
      return data;
    },
    enabled: runs.length > 0,
  });

  const { data: signups = [] } = useQuery({
    queryKey: ['transport-signups', rescueEmail],
    queryFn: async () => {
      if (!runs.length) return [];
      const runIds = runs.map(r => r.id);
      const { data, error } = await supabase.from('transport_volunteer_signups').select('*').in('run_id', runIds);
      if (error) throw error;
      return data;
    },
    enabled: runs.length > 0,
  });

  const { data: legs = [] } = useQuery({
    queryKey: ['transport-legs', rescueEmail],
    queryFn: async () => {
      if (!runs.length) return [];
      const runIds = runs.map(r => r.id);
      const { data, error } = await supabase.from('transport_legs').select('*').in('run_id', runIds).order('leg_order', { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: runs.length > 0,
  });

  // Participating runs: runs where this rescue's animals appear (not created by them)
  const { data: participatingAnimals = [], refetch: refetchParticipating } = useQuery({
    queryKey: ['participating-transport-animals', rescueName],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('transport_animals')
        .select('*, transport_runs(*), transport_animal_docs(*)')
        .ilike('rescue_name', rescueName)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!rescueName,
  });

  // Group participating animals by run
  const participatingRuns = participatingAnimals.reduce((acc, a) => {
    const run = a.transport_runs;
    if (!run) return acc;
    if (!acc[run.id]) acc[run.id] = { run, animals: [] };
    acc[run.id].animals.push(a);
    return acc;
  }, {});

  const confirmPickup = async (animalId) => {
    await supabase.from('transport_animals').update({ pickup_confirmed_at: new Date().toISOString() }).eq('id', animalId);
    refetchParticipating();
    qc.invalidateQueries({ queryKey: ['transport-animal-docs'] });
  };

  const confirmDropoff = async (animalId) => {
    await supabase.from('transport_animals').update({ dropoff_confirmed_at: new Date().toISOString() }).eq('id', animalId);
    refetchParticipating();
  };

  const handleDocUpload = async (animalId, runId, file) => {
    if (!file) return;
    setUploadingAnimalId(animalId);
    try {
      const path = `${runId}/${animalId}/${Date.now()}_${file.name}`;
      const { data: stored, error: uploadErr } = await supabase.storage.from('transport-docs').upload(path, file);
      if (uploadErr) throw uploadErr;
      await supabase.from('transport_animal_docs').insert({
        transport_animal_id: animalId,
        run_id: runId,
        file_name: file.name,
        file_path: stored.path,
        file_size: file.size,
        uploaded_by_email: rescueEmail,
        doc_type: 'other',
      });
      toast.success('Document uploaded!');
      refetchParticipating();
      qc.invalidateQueries({ queryKey: ['transport-animal-docs', runId] });
    } catch (err) {
      toast.error('Upload failed: ' + err.message);
    }
    setUploadingAnimalId(null);
  };

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['transport-runs', rescueEmail] });
    qc.invalidateQueries({ queryKey: ['transport-animals', rescueEmail] });
    qc.invalidateQueries({ queryKey: ['transport-signups', rescueEmail] });
    qc.invalidateQueries({ queryKey: ['transport-legs', rescueEmail] });
  };

  const handleStatusChange = async (runId, status) => {
    const { error } = await supabase.from('transport_runs').update({ status }).eq('id', runId);
    if (error) return toast.error(error.message);
    refresh();
  };

  const handleConfirmSignup = async (signup, newStatus, assignToLeg) => {
    // Update signup status
    const { error } = await supabase
      .from('transport_volunteer_signups')
      .update({ status: newStatus, leg_id: assignToLeg?.id ?? signup.leg_id })
      .eq('id', signup.id);
    if (error) return toast.error(error.message);

    // If confirming to a leg, auto-fill that leg's driver fields
    if (newStatus === 'confirmed' && assignToLeg?.id) {
      await supabase.from('transport_legs').update({
        driver_name: signup.volunteer_name,
        driver_email: signup.volunteer_email || '',
        driver_phone: signup.volunteer_phone || '',
      }).eq('id', assignToLeg.id);
    }

    // Send email notification
    const run = runs.find(r => r.id === signup.run_id);
    if (signup.volunteer_email) {
      try {
        await supabase.functions.invoke('send-transport-confirmation', {
          body: {
            signup_id: signup.id,
            volunteer_name: signup.volunteer_name,
            volunteer_email: signup.volunteer_email,
            run_name: run?.run_name || 'Transport Run',
            transport_date: run?.transport_date || null,
            leg: assignToLeg || null,
            status: newStatus,
          },
        });
      } catch (e) {
        console.warn('Email notification failed:', e);
      }
    }

    toast.success(newStatus === 'confirmed' ? 'Volunteer confirmed!' : 'Signup declined.');
    refresh();
  };

  const handleDeleteAnimal = async (animalId) => {
    const { error } = await supabase.from('transport_animals').delete().eq('id', animalId);
    if (error) return toast.error(error.message);
    toast.success('Animal removed');
    refresh();
  };

  const handleDeleteRun = async (run) => {
    if (!confirm(`Delete transport run "${run.title}"? This will also remove all legs, animals, and signups. This cannot be undone.`)) return;
    await supabase.from('transport_legs').delete().eq('run_id', run.id);
    await supabase.from('transport_animals').delete().eq('run_id', run.id);
    await supabase.from('transport_signups').delete().eq('run_id', run.id);
    const { error } = await supabase.from('transport_runs').delete().eq('id', run.id);
    if (error) return toast.error(error.message);
    toast.success('Transport run deleted.');
    refresh();
  };

  const filteredRuns = runs.filter(r => {
    if (statusFilter === 'active') return r.status !== 'complete' && r.status !== 'cancelled';
    if (statusFilter === 'complete') return r.status === 'complete';
    if (statusFilter === 'cancelled') return r.status === 'cancelled';
    return true;
  });

  const animalsForRun = (runId) => animals.filter(a => a.run_id === runId);
  const legsForRun = (runId) => legs.filter(l => l.run_id === runId);
  const signupsForRun = (runId) => signups.filter(s => s.run_id === runId);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold" style={{ color: '#0F3D1F' }}>Transport Logistics</h2>
          <p className="text-sm text-slate-500 mt-0.5">Coordinate transport runs and notify your network</p>
        </div>
        <Button onClick={() => setShowRunForm(true)} className="rounded-xl gap-2" style={{ background: '#0F3D1F' }}>
          <Plus className="w-4 h-4" /> New Transport Run
        </Button>
      </div>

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
              legs={legsForRun(run.id)}
              animals={animalsForRun(run.id)}
              signups={signupsForRun(run.id)}
              onEdit={r => setEditingRun(r)}
              onDelete={handleDeleteRun}
              onShare={r => setSharingRun({ run: r, animals: animalsForRun(r.id) })}
              onRecruit={r => setRecruitingRun(r)}
              onAddAnimal={runId => setAddAnimalRunId(runId)}
              onEditAnimal={a => setEditingAnimal(a)}
              onDeleteAnimal={handleDeleteAnimal}
              onStatusChange={handleStatusChange}
              onConfirmSignup={handleConfirmSignup}
              onRefresh={refresh}
            />
          ))}
        </div>
      )}

      {/* Participating Transport Runs (rescue's animals on someone else's runs) */}
      {rescueName && Object.keys(participatingRuns).length > 0 && (
        <div className="mt-10">
          <div className="flex items-center gap-2 mb-4">
            <Truck className="w-5 h-5" style={{ color: '#0F3D1F' }} />
            <h3 className="text-lg font-bold" style={{ color: '#0F3D1F' }}>Transport Runs with My Animals</h3>
          </div>
          <p className="text-sm text-slate-500 mb-4">These runs include animals from your rescue. Confirm pickup and dropoff, and upload required paperwork for each animal.</p>
          <div className="space-y-4">
            {Object.values(participatingRuns).map(({ run, animals: pAnimals }) => {
              const dateStr = run.transport_date
                ? new Date(run.transport_date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
                : 'Date TBD';
              const from = run.pickup_location || run.shelter_source || 'TBD';
              const to = run.dropoff_location || run.receiving_org_name || 'TBD';
              return (
                <div key={run.id} className="bg-white rounded-2xl border overflow-hidden" style={{ borderColor: '#DEC0AA' }}>
                  <div className="p-4 border-b" style={{ borderColor: '#E8DDD4', background: '#FAF5F0' }}>
                    <div className="font-bold" style={{ color: '#0F3D1F' }}>{run.run_name}</div>
                    <div className="text-sm text-slate-500 flex flex-wrap gap-3 mt-1">
                      <span>📅 {dateStr}</span>
                      <span>📍 {from} → {to}</span>
                      {run.coordinator_name && <span>👤 {run.coordinator_name}</span>}
                    </div>
                    {run.notes && <p className="text-xs text-slate-400 mt-1">{run.notes}</p>}
                  </div>
                  <div className="p-4 space-y-3">
                    {pAnimals.map(a => {
                      const docs = a.transport_animal_docs || [];
                      return (
                        <div key={a.id} className="rounded-xl border p-3 text-sm" style={{ borderColor: '#E8DDD4' }}>
                          <div className="font-semibold mb-2" style={{ color: '#0F3D1F' }}>
                            {a.pet_name}
                            {a.pet_species && <span className="font-normal text-slate-500 capitalize"> · {a.pet_species}</span>}
                            {a.pet_size && <span className="font-normal text-slate-500 capitalize"> · {a.pet_size}</span>}
                            {a.crate_number && <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-xs">Crate {a.crate_number}</span>}
                          </div>

                          {/* Confirmation buttons */}
                          <div className="flex flex-wrap gap-2 mb-2">
                            {a.pickup_confirmed_at ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs bg-green-100 text-green-700 font-medium">
                                <CheckCircle2 className="w-3 h-3" /> Pickup confirmed
                              </span>
                            ) : (
                              <button
                                onClick={() => confirmPickup(a.id)}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium border hover:bg-green-50 transition"
                                style={{ borderColor: '#0F3D1F', color: '#0F3D1F' }}
                              >
                                <CheckCircle2 className="w-3 h-3" /> Confirm Pickup
                              </button>
                            )}
                            {a.dropoff_confirmed_at ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs bg-green-100 text-green-700 font-medium">
                                <CheckCircle2 className="w-3 h-3" /> Dropoff confirmed
                              </span>
                            ) : (
                              <button
                                onClick={() => confirmDropoff(a.id)}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium border hover:bg-green-50 transition"
                                style={{ borderColor: '#0F3D1F', color: '#0F3D1F' }}
                              >
                                <CheckCircle2 className="w-3 h-3" /> Confirm Dropoff
                              </button>
                            )}

                            {/* Upload doc button */}
                            <label className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium border cursor-pointer hover:bg-blue-50 transition" style={{ borderColor: '#3b82f6', color: '#3b82f6' }}>
                              {uploadingAnimalId === a.id ? (
                                <span>Uploading…</span>
                              ) : (
                                <>
                                  <FileUp className="w-3 h-3" /> Upload Doc
                                  <input
                                    type="file"
                                    className="hidden"
                                    accept="image/*,application/pdf"
                                    onChange={e => handleDocUpload(a.id, run.id, e.target.files[0])}
                                  />
                                </>
                              )}
                            </label>
                          </div>

                          {/* Existing docs */}
                          {docs.length > 0 && (
                            <div className="space-y-1">
                              {docs.map(doc => (
                                <button
                                  type="button"
                                  key={doc.id}
                                  onClick={() => openDoc(doc)}
                                  className="flex items-center gap-1.5 text-xs text-blue-600 hover:underline"
                                >
                                  <FileText className="w-3 h-3" /> {doc.file_name}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modals */}
      {(showRunForm || editingRun) && (
        <RunForm
          run={editingRun}
          existingLegs={editingRun ? legsForRun(editingRun.id) : []}
          existingAnimals={editingRun ? animalsForRun(editingRun.id) : []}
          rescueEmail={rescueEmail}
          isAdmin={isAdmin}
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
      {recruitingRun && (
        <RecruitModal
          run={recruitingRun}
          rescueEmail={rescueEmail}
          onClose={(saved) => { setRecruitingRun(null); if (saved) refresh(); }}
        />
      )}
    </div>
  );
}
