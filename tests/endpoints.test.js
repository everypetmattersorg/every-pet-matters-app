import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.RESEND_API_KEY = 're_test';
process.env.ANTHROPIC_API_KEY = 'k';

let hits, sent, aiCalls;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (input, init = {}) => {
  const url = String(input.url || input);
  const headers = new Headers(init.headers);
  if (url.includes('/auth/v1/user')) return headers.get('authorization') === 'Bearer good' ? reply({ id: 'u1', email: 'a@b.co' }) : reply({ msg: 'bad' }, 401);
  if (url.includes('/rpc/hit_rate_limit')) { const k = JSON.parse(init.body).p_key; hits[k] = (hits[k] || 0) + 1; return reply(hits[k]); }
  if (url.includes('/rest/v1/profiles')) return reply({ role: 'user' });
  if (url.includes('/rest/v1/rescues')) return reply(url.includes('eq.rescue%40x.org') ? [{ id: 1 }] : []);
  if (url.includes('/rest/v1/')) return reply([]);
  if (url.includes('resend.com')) { sent.push(JSON.parse(init.body)); return reply({ id: 'e1' }); }
  if (url.includes('anthropic.com')) { aiCalls++; return reply({ content: [{ type: 'text', text: 'hi' }] }); }
  throw new Error('unexpected ' + url);
};
const call = async (name, body, token) => {
  const handler = (await import(`../api/${name}.js`)).default;
  let status; const res = { status(s) { status = s; return this; }, json() { return this; }, end() { return this; } };
  await handler({ method: 'POST', body, query: {}, headers: { 'x-real-ip': '1.2.3.4', ...(token ? { authorization: `Bearer ${token}` } : {}) } }, res);
  return status;
};
test.beforeEach(() => { hits = {}; sent = []; aiCalls = 0; });

test('send-email needs a real login and never sends caller HTML', async () => {
  const mail = { to: 'x@y.co', subject: 'Hi', message: 'a <b>c</b>', html: '<script>1</script>' };
  assert.equal(await call('send-email', mail), 401);
  assert.equal(await call('send-email', mail, 'fake'), 401);
  assert.equal(sent.length, 0);
  assert.equal(await call('send-email', mail, 'good'), 200);
  assert.equal(sent[0].html, 'a &lt;b&gt;c&lt;/b&gt;');
  assert.equal(await call('send-email', { ...mail, to: Array(6).fill('x@y.co') }, 'good'), 400);
});
test('send-email stops at the daily limit', async () => {
  hits['email:u1'] = 50;
  assert.equal(await call('send-email', { to: 'x@y.co', subject: 'Hi', message: 'm' }, 'good'), 429);
});
test('contact form only reaches our inbox, 5 per hour', async () => {
  const form = { name: 'A', email: 'v@w.co', subject: 'S', message: '<img src=x>', to: 'victim@y.co' };
  for (let i = 0; i < 5; i++) assert.equal(await call('contact', form), 200);
  assert.equal(await call('contact', form), 429);
  assert.deepEqual(sent[0].to, ['bark@everypetmatters.org', 'erin@everypetmatters.org']);
  assert.ok(!sent[0].html.includes('<img src=x>'));
});
test('chatbot works for visitors within limits', async () => {
  assert.equal(await call('invoke-llm', { prompt: 'hello' }), 200);
  assert.equal(await call('invoke-llm', { prompt: 'x'.repeat(60001) }), 413);
  assert.equal(await call('invoke-llm', { prompt: 'a', file_urls: ['https://evil.test/a.png'] }), 400);
  hits['ai:all-visitors'] = 500;
  assert.equal(await call('invoke-llm', { prompt: 'hello' }), 429);
  assert.equal(await call('invoke-llm', { prompt: 'hello' }, 'good'), 200);
  assert.equal(aiCalls, 2);
});
test('application notices only go to known rescues; invites need a login', async () => {
  const app = { type: 'adopt', application: { applicant_name: '<b>x' } };
  assert.equal(await call('application-submitted', { ...app, rescue_email: 'victim@y.co' }), 400);
  assert.equal(await call('application-submitted', { ...app, rescue_email: 'rescue@x.org' }), 200);
  assert.ok(sent[0].html.includes('&lt;b&gt;x'));
  assert.equal(await call('volunteer-invite', { invite_email: 'x@y.co', rescue_email: 'rescue@x.org' }), 401);
});
test('bell notifications need a login, a known type and an on-site link', async () => {
  const n = { user_email: 'x@y.co', type: 'pet_alert', title: 'T', message: 'M', action_url: '/Volunteer' };
  assert.equal(await call('notify', n), 401);
  assert.equal(await call('notify', n, 'good'), 200);
  assert.equal(await call('notify', { ...n, type: 'system' }, 'good'), 400);
  for (const action_url of ['https://evil.test', '//evil.test', 'javascript:alert(1)']) assert.equal(await call('notify', { ...n, action_url }, 'good'), 400);
});
