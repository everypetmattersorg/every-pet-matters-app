import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.RESEND_API_KEY = 're_test';

const TOKEN = 'a'.repeat(48);
const PET = '11111111-1111-1111-1111-111111111111';
let hits, sent, writes, invite, pet, claimed;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (input, init = {}) => {
  const url = decodeURIComponent(String(input.url || input));
  const method = init.method || 'GET';
  const body = init.body ? JSON.parse(init.body) : null;
  if (url.includes('/auth/v1/user')) return new Headers(init.headers).get('authorization') === 'Bearer good' ? reply({ id: 'u1', email: 'a@b.co' }) : reply({}, 401);
  if (url.includes('/rpc/hit_rate_limit')) { hits[body.p_key] = (hits[body.p_key] || 0) + 1; return reply(hits[body.p_key]); }
  if (url.includes('resend.com')) { sent.push(body); return reply({ id: 'e' }); }
  if (url.includes('/rescues')) return reply(url.includes('rescue@x.org') ? [{ name: 'X', email: 'rescue@x.org' }] : []);
  if (url.includes('/profiles')) return reply([{ email: 'owner@real.co', role: 'user' }]);
  if (url.includes('/volunteer_opportunities')) return reply([{ id: 'o1', title: 'Walker', rescue_email: 'rescue@x.org', rescue_name: 'X' }]);
  if (url.includes('/volunteer_applications')) {
    if (method === 'GET') return reply(url.includes(TOKEN) && invite ? [invite] : []);
    writes.push({ method, ...body });
    return reply(method === 'POST' ? { id: 'v1' } : [{ id: 'v1' }]);
  }
  if (url.includes('/lost_found_pets')) {
    if (method === 'PATCH') { if (claimed || !url.includes('created_by=eq.u1')) return reply([]); claimed = true; }
    return reply([pet]);
  }
  if (url.includes('/alerts')) return reply([
    { name: 'dogs', email: 'one@x.co', created_by: 'u2', status_filter: 'both', pet_type: 'dog' },
    { name: 'dup', email: 'ONE@x.co', created_by: 'u2', status_filter: 'lost', pet_type: 'any' },
    { name: 'cats', email: 'two@x.co', created_by: 'u3', status_filter: 'both', pet_type: 'cat' },
    { name: 'mine', email: 'a@b.co', created_by: 'u1', status_filter: 'both', pet_type: 'any' }]);
  if (url.includes('/notifications')) return reply([]);
  throw new Error('unexpected ' + url);
};
const call = async (name, body, token, method = 'POST', query = {}) => {
  const handler = (await import(`../api/${name}.js`)).default;
  let status, json; const res = { status(s) { status = s; return this; }, json(j) { json = j; return this; }, end() { return this; } };
  await handler({ method, body, query, headers: { 'x-real-ip': '1.2.3.4', ...(token ? { authorization: `Bearer ${token}` } : {}) } }, res);
  return { status, json };
};
test.beforeEach(() => {
  hits = {}; sent = []; writes = []; claimed = false;
  invite = { id: 'i1', rescue_email: 'rescue@x.org', volunteer_email: 'invited@x.co', created_date: new Date().toISOString() };
  pet = { id: PET, name: 'Bo', species: 'dog', status: 'lost', reporter_email: 'epm-abc@everypetmatters.org', reporter_phone: '555', created_by: 'u1', allow_email_contact: true };
});

test('volunteering: visitors can apply, the rescue is told', async () => {
  assert.equal((await call('volunteer', { action: 'apply', rescue_email: 'rescue@x.org', name: 'V', email: 'v@w.co', message: 'hi', status: 'approved' })).status, 200);
  assert.equal(writes[0].status, 'pending');
  assert.deepEqual(sent[0].to, ['rescue@x.org']);
  assert.equal((await call('volunteer', { action: 'apply', opportunity_id: 'o1', name: 'V', email: 'v@w.co' })).status, 200);
  assert.equal(writes[1].opportunity_title, 'Walker');
  assert.equal((await call('volunteer', { action: 'apply', rescue_email: 'victim@y.co', name: 'V', email: 'v@w.co' })).status, 400);
  assert.equal((await call('volunteer', { action: 'apply', rescue_email: 'rescue@x.org', name: 'V' })).status, 400);
});
test('invitations: keep the invited address, expire after 7 days, hide it from the link', async () => {
  const seen = await call('volunteer', null, null, 'GET', { token: TOKEN });
  assert.equal(seen.status, 200);
  assert.ok(!JSON.stringify(seen.json).includes('@'));
  assert.equal((await call('volunteer', { action: 'accept', token: TOKEN, name: 'V', email: 'else@w.co' })).status, 200);
  assert.equal(writes[0].volunteer_email, undefined);
  assert.equal(writes[0].invite_token, null);
  assert.equal(sent[0].reply_to, 'invited@x.co');
  invite.created_date = new Date(Date.now() - 8 * 86400000).toISOString();
  assert.equal((await call('volunteer', { action: 'accept', token: TOKEN, name: 'V' })).status, 404);
});
test('lost & found messages reach the reporter without revealing them', async () => {
  const msg = { action: 'contact', pet_id: PET, name: 'S', email: 's@w.co', message: 'saw <b>him</b>' };
  const r = await call('lost-found', msg);
  assert.equal(r.status, 200);
  assert.deepEqual(sent[0].to, ['owner@real.co']);
  assert.ok(sent[0].html.includes('&lt;b&gt;'));
  assert.ok(!JSON.stringify(r.json).includes('owner@'));
  pet.allow_email_contact = false;
  assert.equal((await call('lost-found', msg)).status, 403);
  hits['lostfound:x'] = 0; pet.allow_email_contact = true;
  for (let i = 0; i < 4; i++) await call('lost-found', msg);
  assert.equal((await call('lost-found', msg)).status, 429);
});
test('pet alerts: only the reporter triggers them, once, one email per person', async () => {
  assert.equal((await call('lost-found', { action: 'alerts', pet_id: PET })).status, 401);
  assert.equal((await call('lost-found', { action: 'alerts', pet_id: PET }, 'good')).json.notified, 1);
  assert.deepEqual(sent.map((s) => s.to[0].toLowerCase()), ['one@x.co']);
  assert.equal((await call('lost-found', { action: 'alerts', pet_id: PET }, 'good')).json.notified, 0);
});
test('alert matching: distance and kind', async () => {
  const { matchesAlert } = await import('../api/_lib/alert-match.js');
  const p = { status: 'found', species: 'dog', latitude: 33.45, longitude: -112.07 };
  assert.ok(matchesAlert(p, { status_filter: 'found_injured', pet_type: 'any', latitude: 33.49, longitude: -111.92, radius_miles: 25 }));
  assert.ok(!matchesAlert(p, { status_filter: 'both', pet_type: 'any', latitude: 32.22, longitude: -110.97, radius_miles: 25 }));
  assert.ok(!matchesAlert(p, { status_filter: 'lost', pet_type: 'any' }));
});
