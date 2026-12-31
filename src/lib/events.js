import { supabase } from '@/api/supabaseClient';

// Event dates have no time zone: read them as local days, so an event today is not already over
export const eventDay = (event) => new Date(`${event.event_date}T00:00:00`);
export const isUpcomingEvent = (event) => event.event_date >= new Date().toLocaleDateString('en-CA');

const check = ({ error }) => { if (error) throw error; };
export const saveRsvp = async (event, user, status, guests = 1) => check(await supabase.from('event_rsvps')
  .upsert({ event_id: event.id, user_email: user.email, status, guests, created_by: user.id }, { onConflict: 'event_id,user_email' }));
export const setReminder = async (event, user, on) => check(on
  ? await supabase.from('event_reminders').upsert({ event_id: event.id, user_email: user.email, reminder_type: 'day_before', created_by: user.id }, { onConflict: 'event_id,user_email', ignoreDuplicates: true })
  : await supabase.from('event_reminders').delete().eq('event_id', event.id).eq('user_email', user.email));
