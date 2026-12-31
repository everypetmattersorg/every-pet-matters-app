import { apiFetch } from '@/lib/apiFetch';

export async function volunteerRequest(payload) {
  const res = await apiFetch('/api/volunteer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Your sign-up could not be sent. Please try again.');
}
