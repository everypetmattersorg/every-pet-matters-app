import { supabase } from '@/api/supabaseClient';
import { apiFetch } from '@/lib/apiFetch';

// Lost & found reports live in lost_found_pets. The pages use the names pets have elsewhere.
const toView = (row) => ({
  ...row,
  pet_type: row.species,
  location: row.last_seen_location,
  date_lost_found: row.last_seen_date,
  photo_url: row.photo_urls?.[0] || '',
  special_notes: row.special_characteristics,
  is_lost_found: true,
});
const check = ({ data, error }) => { if (error) throw error; return data; };

// Public listings, without the reporter's name, email or phone
export const listLostFound = async () => check(await supabase.rpc('lost_found_listings')).map(toView);
export const getLostFound = async (id) => check(await supabase.rpc('lost_found_listings', { p_id: id })).map(toView)[0] || null;

export async function listMyReports() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  return check(await supabase.from('lost_found_pets').select('*').eq('created_by', user.id).order('created_date', { ascending: false })).map(toView);
}
export const deleteReport = async (id) => check(await supabase.from('lost_found_pets').delete().eq('id', id));
export const markReunited = async (id) => {
  const rows = check(await supabase.from('lost_found_pets').update({ status: 'reunited', reunited_date: new Date().toLocaleDateString('en-CA') }).eq('id', id).select('id'));
  if (!rows.length) throw new Error('You can only update your own reports.');
};

export async function reportPet(status, form) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Please sign in to report a pet.');
  const required = [['pet_type', 'the type of pet'], ['description', 'a description'], ['city', 'the city'], ['state', 'the state'], ['contact_name', 'your name']];
  const missing = required.find(([field]) => !String(form[field] || '').trim());
  if (missing) throw new Error(`Please add ${missing[1]}.`);
  const id = crypto.randomUUID();
  check(await supabase.from('lost_found_pets').insert({
    id, status, created_by: user.id,
    name: form.name || null, species: form.pet_type, breed: form.breed || null, color: form.color || null,
    size: form.size || null, gender: form.gender || 'unknown', description: form.description, photo_urls: form.photo_urls || [],
    last_seen_location: [form.location_description, form.city, form.state].map((s) => s?.trim()).filter(Boolean).join(', '),
    last_seen_date: form.date_lost_found || null, latitude: form.latitude ?? null, longitude: form.longitude ?? null,
    reporter_name: form.contact_name, reporter_email: form.contact_email || user.email, reporter_phone: form.contact_phone || null,
    special_characteristics: form.special_notes || null, has_collar: !!form.has_collar, is_microchipped: !!form.is_microchipped,
    allow_email_contact: !!form.allow_email_contact,
  }));
  // The report is saved; people with matching alerts are told in the background
  apiFetch('/api/lost-found', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'alerts', pet_id: id }) }).catch(() => {});
  return id;
}

export async function messageReporter(petId, { name, email, message }) {
  const res = await apiFetch('/api/lost-found', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'contact', pet_id: petId, name, email, message }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Your message could not be sent. Please try again.');
}
