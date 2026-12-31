import { apiFetch } from '@/lib/apiFetch';

// Saves an adoption or foster application and notifies the rescue. Throws a message to show if it fails.
export async function submitApplication(type, application, rescue) {
  const res = await apiFetch('/api/application-submitted', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, application, rescue_email: rescue?.email }),
  });
  if (res.ok) return;
  const { error } = await res.json().catch(() => ({}));
  throw new Error(error || 'Your application could not be sent. Please try again.');
}
