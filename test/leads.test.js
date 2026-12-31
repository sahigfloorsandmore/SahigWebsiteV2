import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../lib/app.js';
import { createStore, createMailer } from '../lib/leads.js';

const good = { space: 'Commercial', name: 'Test Person', phone: '604 555 0199', email: 'test@example.com', service: 'Flooring', contact: 'Phone call', details: 'Two rooms\nAbbotsford' };
const listen = app => new Promise(r => { const s = http.createServer(app).listen(0, '127.0.0.1', () => r({ s, url: `http://127.0.0.1:${s.address().port}` })); });

async function site(t, { settingsRule, env = { ADMIN_PASSWORD: 'right', RESEND_API_KEY: 'x' }, dbDown = false, mail } = {}) {
  const rows = [], mails = [], assigned = [], settings = new Map();
  // A small stand-in for the Supabase REST API.
  const db = await listen((req, res) => {
    let b = ''; req.on('data', d => b += d).on('end', () => {
      const u = new URL(req.url, 'http://x'), body = b && JSON.parse(b), out = (c, v) => { res.writeHead(c); res.end(v === undefined ? '' : JSON.stringify(v)); };
      if (dbDown) return out(500, { message: 'down' });
      assert.equal(req.headers.apikey, 'k');
      if (u.pathname === '/rest/v1/settings') {
        const want = u.searchParams.get('key') || '', hit = [...settings.values()].filter(r => want.startsWith('like.') ? r.key.startsWith(want.slice(5, -1)) : want === `eq.${r.key}`);
        if (req.method === 'POST') {
          if (u.search || settings.has(body.key)) return out(400, { code: '42P10', message: 'no unique constraint' });
          const no = settingsRule?.(body); if (no) return out(400, no);
          settings.set(body.key, body); return out(201);
        }
        if (req.method === 'PATCH') { hit.forEach(r => Object.assign(r, body)); return out(200, hit); }
        if (req.method === 'DELETE') { hit.forEach(r => settings.delete(r.key)); return out(204); }
        return out(200, hit);
      }
      if (req.method === 'POST') { rows.unshift({ id: String(rows.length + 1), created_at: new Date().toISOString(), ...body }); return out(201); }
      if (req.method === 'PATCH') { const r = rows.find(x => `eq.${x.id}` === u.searchParams.get('id')); return r ? out(200, [Object.assign(r, body)]) : out(200, []); }
      if (req.method === 'DELETE') { const i = rows.findIndex(x => `eq.${x.id}` === u.searchParams.get('id')); return out(200, i < 0 ? [] : rows.splice(i, 1)); }
      const id = u.searchParams.get('id'); out(200, id ? rows.filter(x => `eq.${x.id}` === id) : rows);
    });
  });
  const app = await listen(createServer(env, { store: createStore({ ...env, SUPABASE_URL: db.url, SUPABASE_SERVICE_ROLE_KEY: 'k' }), mail: mail || Object.assign(async (l, to) => { mails.push({ l, to }); return []; }, { assign: async (...a) => { assigned.push(a); } }) }));
  t.after(() => { db.s.close(); app.s.close(); });
  const call = (method, path, body, cookie) => fetch(app.url + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const signIn = async () => (await call('POST', '/api/admin/session', { password: 'right' })).headers.get('set-cookie').split(';')[0];
  return { rows, mails, assigned, settings, call, signIn };
}

test('a request is saved, emailed and shown in the lead center', async t => {
  const { rows, mails, call, signIn } = await site(t);
  assert.equal((await call('POST', '/api/leads', good)).status, 200);
  assert.equal(rows[0].message, '[Commercial] Two rooms\nAbbotsford');
  assert.equal(rows[0].contact_method, 'Call');
  const cookie = await signIn();
  await call('PUT', '/api/admin/recipients', { recipients: 'a@example.com, b@example.com' }, cookie);
  assert.deepEqual((await (await call('GET', '/api/admin/leads', null, cookie)).json()).recipients, ['a@example.com', 'b@example.com']);
  await call('POST', '/api/leads', good); await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(mails.map(m => m.to), [['admin@sahig.ca'], ['a@example.com', 'b@example.com']]);
  assert.equal((await call('PATCH', '/api/admin/leads/1', { status: 'Contacted' }, cookie)).status, 200);
  assert.equal(rows.find(r => r.id === '1').status, 'Contacted');
  assert.equal((await call('PATCH', '/api/admin/leads/1', { status: 'Nope' }, cookie)).status, 400);
  assert.equal((await call('PATCH', '/api/admin/leads/99', { status: 'New' }, cookie)).status, 404);
});
test('removing a lead erases that lead only, and only when signed in', async t => {
  const { rows, call, signIn } = await site(t);
  for (let i = 0; i < 3; i++) await call('POST', '/api/leads', good);
  assert.equal((await call('DELETE', '/api/admin/leads/2')).status, 401); assert.equal(rows.length, 3);
  const cookie = await signIn();
  assert.equal((await call('DELETE', '/api/admin/leads/2', null, cookie)).status, 200);
  assert.deepEqual(rows.map(r => r.id), ['3', '1']);
  assert.equal((await call('DELETE', '/api/admin/leads/2', null, cookie)).status, 404);
  assert.equal((await call('DELETE', '/api/admin/leads', null, cookie)).status, 404); assert.equal(rows.length, 2);
});
test('a lead is sent to a project manager with notes', async t => {
  const { rows, assigned, settings, call, signIn } = await site(t);
  await call('POST', '/api/leads', good);
  const cookie = await signIn(), dana = { name: 'Dana', email: 'dana@example.com' }, go = body => call('POST', '/api/admin/leads/1/send', body, cookie);
  for (const [m, p, b] of [['POST', '/api/admin/managers', dana], ['DELETE', '/api/admin/managers/x'], ['POST', '/api/admin/leads/1/send', dana]]) assert.equal((await call(m, p, b)).status, 401);
  assert.equal((await go({ email: dana.email })).status, 400);
  assert.equal((await call('POST', '/api/admin/managers', { name: 'Bad', email: 'x' }, cookie)).status, 400);
  assert.equal((await call('POST', '/api/admin/managers', dana, cookie)).status, 200);
  assert.equal((await go({ email: dana.email, name: 'Dana', notes: 'Call before noon' })).status, 200);
  assert.deepEqual(assigned.map(([l, m, n, office]) => [l.name, m, n, office]), [['Test Person', dana, 'Call before noon', 'admin@sahig.ca']]);
  await go({ ...dana, notes: 'Second', by: 'app' }); assert.equal(assigned.length, 1);
  const seen = await (await call('GET', '/api/admin/leads', null, cookie)).json();
  assert.deepEqual(seen.sent['1'].map(s => [s.name, s.notes, s.by]), [['Dana', 'Second', 'app'], ['Dana', 'Call before noon', 'email']]);
  assert.deepEqual(seen.recipients, ['admin@sahig.ca']);
  assert.deepEqual((await (await call('DELETE', '/api/admin/managers/dana%40example.com', null, cookie)).json()).managers, []);
  await call('DELETE', '/api/admin/leads/1', null, cookie); assert.equal(rows.length, 0); assert.ok(!settings.has('lead:1'));
});
test('saving works when no column may be empty, and a refused save does not stop the email', async t => {
  const dana = { name: 'Dana', email: 'dana@example.com', notes: 'Hi' };
  const strict = await site(t, { settingsRule: b => ['webhook_secret', 'instagram_webhook', 'linkedin_webhook'].some(c => b[c] == null) && { code: '23502', message: 'null value' } });
  await strict.call('POST', '/api/leads', good); let cookie = await strict.signIn();
  let d = await (await strict.call('POST', '/api/admin/leads/1/send', dana, cookie)).json();
  assert.equal(d.warning, ''); assert.deepEqual(d.managers, [{ name: 'Dana', email: 'dana@example.com' }]);
  const old = await site(t, { settingsRule: b => 'webhook_secret' in b && { code: 'PGRST204', message: 'no column' } });
  await old.call('POST', '/api/leads', good); cookie = await old.signIn();
  assert.equal((await (await old.call('POST', '/api/admin/leads/1/send', dana, cookie)).json()).warning, '');
  const shut = await site(t, { settingsRule: () => ({ code: '42501', message: 'row-level security', details: 'private' }) });
  await shut.call('POST', '/api/leads', good); cookie = await shut.signIn();
  const r = await shut.call('POST', '/api/admin/leads/1/send', dana, cookie); d = await r.json();
  assert.equal(r.status, 200); assert.equal(shut.assigned.length, 1); assert.match(d.warning, /service role key/);
  const other = await site(t, { settingsRule: () => ({ code: '23514', message: 'check constraint', details: 'private' }) });
  cookie = await other.signIn(); const m = await (await other.call('POST', '/api/admin/managers', dana, cookie)).json();
  assert.match(m.message, /23514: check constraint/); assert.ok(!m.message.includes('private'));
});
test('an email that is refused is not shown as sent', async t => {
  const { call, signIn } = await site(t, { mail: Object.assign(async () => [], { assign: async () => { throw Object.assign(new Error('403'), { refused: true }); } }) });
  await call('POST', '/api/leads', good); const cookie = await signIn();
  await call('POST', '/api/admin/managers', { name: 'Dana', email: 'dana@example.com' }, cookie);
  const r = await call('POST', '/api/admin/leads/1/send', { name: 'Dana', email: 'dana@example.com' }, cookie);
  assert.equal(r.status, 502); assert.match((await r.json()).message, /not verified in Resend/);
  assert.deepEqual((await (await call('GET', '/api/admin/leads', null, cookie)).json()).sent, {});
});
test('email text from visitors and notes is escaped', async t => {
  const real = globalThis.fetch, out = []; globalThis.fetch = async (u, o) => { out.push(JSON.parse(o.body)); return new Response('{}'); }; t.after(() => { globalThis.fetch = real; });
  const send = createMailer({ RESEND_API_KEY: 'x' }), lead = { name: '<b>x', phone: '1', email: 'c@example.com', service: 's', contact_method: 'Call', message: '<img>' };
  await send.assign(lead, { name: 'Dana', email: 'd@example.com' }, '<script>', 'office@example.com'); await send(lead, ['a@example.com'], 'https://x');
  assert.equal(out.length, 2); assert.equal(out[0].reply_to, 'office@example.com'); assert.equal(out[1].reply_to, 'c@example.com');
  for (const m of out) assert.ok(!/<script>|<img>|<b>x/.test(m.html));
});
test('leads stay private without the password', async t => {
  const { call } = await site(t);
  const later = String(Date.now() + 1e9);
  for (const c of [undefined, 'sahig_admin=', `sahig_admin=${later}.x`, `sahig_admin=${later}`]) {
    assert.equal((await call('GET', '/api/admin/leads', null, c)).status, 401);
    assert.equal((await call('PATCH', '/api/admin/leads/1', { status: 'New' }, c)).status, 401);
    assert.equal((await call('PUT', '/api/admin/recipients', { recipients: 'a@b.co' }, c)).status, 401);
  }
  for (let i = 0; i < 8; i++) assert.equal((await call('POST', '/api/admin/session', { password: 'sahigadmin' })).status, 401);
  assert.equal((await call('POST', '/api/admin/session', { password: 'right' })).status, 429);
});
test('nobody can sign in when no password is set', async t => {
  const { call } = await site(t, { env: {} });
  for (const password of ['', 'undefined', 'sahigadmin']) assert.equal((await call('POST', '/api/admin/session', { password })).status, 503);
});
test('a lead is never lost silently', async t => {
  const byMail = await site(t, { dbDown: true });
  assert.equal((await byMail.call('POST', '/api/leads', good)).status, 200); assert.equal(byMail.mails.length, 1);
  const none = await site(t, { dbDown: true, mail: async () => { throw new Error('off'); } });
  assert.equal((await none.call('POST', '/api/leads', good)).status, 502);
});
test('bad requests and spam are not saved', async t => {
  const { rows, call } = await site(t);
  assert.equal((await call('POST', '/api/leads', { ...good, website: 'spam' })).status, 200);
  for (const bad of [{ name: '' }, { email: 'nope' }, { phone: '12' }, { name: { a: 1 } }]) assert.equal((await call('POST', '/api/leads', { ...good, ...bad })).status, 400);
  assert.equal(rows.length, 0);
  for (let i = 0; i < 6; i++) await call('POST', '/api/leads', good);
  assert.equal((await call('POST', '/api/leads', good)).status, 429);
});
test('pages keep their addresses and private files stay private', async t => {
  const { call } = await site(t);
  for (const p of ['/', '/blog', '/about', '/services', '/services/flooring', '/sitemap.xml', '/admin/leads', '/style.css', '/logo/favicon.svg']) assert.equal((await call('GET', p)).status, 200, p);
  const r = await call('GET', '/blog/'); assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/blog');
  assert.equal((await call('GET', '//evil.example/')).headers.get('location'), '/evil.example');
  for (const p of ['/server.js', '/package.json', '/lib/app.js', '/.env', '/.env.example', '/.git/config', '/build/pages.py', '/blog/..%2f..%2fserver.js', '/blog/%2e%2e/server.js', '/README.md', '/nope']) assert.equal((await call('GET', p)).status, 404, p);
});
