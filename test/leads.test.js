import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../lib/app.js';
import { createStore, createMailer } from '../lib/leads.js';

const good = { space: 'Commercial', name: 'Test Person', phone: '604 555 0199', email: 'test@example.com', service: 'Flooring', contact: 'Phone call', details: 'Two rooms\nAbbotsford' };
const listen = app => new Promise(r => { const s = http.createServer(app).listen(0, '127.0.0.1', () => r({ s, url: `http://127.0.0.1:${s.address().port}` })); });

async function site(t, { ownTable, storageStuck, env = { ADMIN_PASSWORD: 'right', RESEND_API_KEY: 'x' }, dbDown = false, mail } = {}) {
  const files = new Map(); let bucket = false;
  const rows = [], thanked = [], mails = [], assigned = [], settings = new Map();
  // A small stand-in for the Supabase REST API.
  const db = await listen((req, res) => {
    const parts = []; req.on('data', d => parts.push(d)).on('end', () => {
      const raw = Buffer.concat(parts), u = new URL(req.url, 'http://x'), body = raw.length && req.headers['content-type'] === 'application/json' && JSON.parse(raw), out = (c, v) => { res.writeHead(c); res.end(v === undefined ? '' : JSON.stringify(v)); };
      if (dbDown) return out(500, { message: 'down' });
      assert.equal(req.headers.apikey, 'k');
      if (u.pathname.startsWith('/storage/v1/')) {
        const p = u.pathname.slice(12), name = p.split('/').at(-1);
        if (p === 'bucket') { assert.equal(body.public, false); bucket = true; return out(200, {}); }
        if (!bucket) return out(400, { statusCode: '404', message: 'Bucket not found' });
        if (p === 'object/list/lead-photos') return out(200, [...files.keys()].filter(n => n.startsWith(body.search || '')).map(n => ({ name: n })));
        if (req.method === 'DELETE') { if (storageStuck) return out(500, { message: 'stuck' }); body.prefixes.forEach(n => files.delete(n)); return out(200, []); }
        if (req.method === 'POST') { if (files.has(name)) return out(400, { statusCode: '409', message: 'The resource already exists' }); files.set(name, raw); return out(200, {}); }
        res.writeHead(200); return res.end(files.get(name));
      }
      if (u.pathname !== '/rest/v1/leads') {
        const mine = u.pathname === '/rest/v1/lead_center';
        if (mine && ownTable) return out(404, ownTable);
        const want = u.searchParams.get('key') || '', hit = [...settings.values()].filter(r => mine === (r.key !== 'config') && (want.startsWith('like.') ? r.key.startsWith(want.slice(5, -1)) : want === `eq.${r.key}`));
        if (req.method === 'POST') { if (!mine && (body.key !== 'config' || settings.has('config'))) return out(400, { code: '23514', message: 'single_row' }); settings.set(body.key, body); return out(201); }
        if (req.method === 'PATCH') { hit.forEach(r => Object.assign(r, body)); return out(200, hit); }
        if (req.method === 'DELETE') { hit.forEach(r => settings.delete(r.key)); return out(204); }
        return out(200, hit);
      }
      if (req.method === 'POST') { rows.unshift({ id: String(rows.length + 1), created_at: new Date().toISOString(), ...body }); return out(201, [rows[0]]); }
      if (req.method === 'PATCH') { const r = rows.find(x => `eq.${x.id}` === u.searchParams.get('id')); return r ? out(200, [Object.assign(r, body)]) : out(200, []); }
      if (req.method === 'DELETE') { const i = rows.findIndex(x => `eq.${x.id}` === u.searchParams.get('id')); return out(200, i < 0 ? [] : rows.splice(i, 1)); }
      const id = u.searchParams.get('id'), email = u.searchParams.get('email'); if (email) return out(200, rows.filter(x => `eq.${x.email}` === email).slice(0, 2)); out(200, id ? rows.filter(x => `eq.${x.id}` === id) : rows);
    });
  });
  const app = await listen(createServer(env, { store: createStore({ ...env, SUPABASE_URL: db.url, SUPABASE_SERVICE_ROLE_KEY: 'k' }), mail: mail || Object.assign(async (l, to) => { mails.push({ l, to }); return []; }, { assign: async (...a) => { assigned.push(a); }, thank: async (...a) => { thanked.push(a); } }) }));
  t.after(() => { db.s.close(); app.s.close(); });
  const call = (method, path, body, cookie) => fetch(app.url + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const signIn = async () => (await call('POST', '/api/admin/session', { password: 'right' })).headers.get('set-cookie').split(';')[0];
  return { url: app.url, files, thanked, rows, mails, assigned, settings, call, signIn };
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
test('without the new table the leads still show, the email still goes, and the setup step is shown', async t => {
  const dana = { name: 'Dana', email: 'dana@example.com' };
  const { call, signIn, assigned } = await site(t, { ownTable: { code: 'PGRST205', message: 'no table' } });
  await call('POST', '/api/leads', good); const cookie = await signIn();
  const d = await (await call('GET', '/api/admin/leads', null, cookie)).json();
  assert.equal(d.leads.length, 1); assert.match(d.setup.sql, /create table if not exists public\.lead_center/); assert.equal(d.notice, '');
  assert.match((await (await call('POST', '/api/admin/managers', dana, cookie)).json()).message, /setup step/);
  const r = await call('POST', '/api/admin/leads/1/send', dana, cookie);
  assert.equal(r.status, 200); assert.equal(assigned.length, 1); assert.match((await r.json()).warning, /setup step/);
  assert.equal((await call('PUT', '/api/admin/recipients', { recipients: 'a@example.com' }, cookie)).status, 200);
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
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
const sendPhoto = (s, number, pass, body = jpeg, type = 'image/jpeg') => fetch(`${s.url}/api/leads/photos/${number}`, { method: 'POST', headers: { 'Content-Type': type, ...(pass && { 'X-Photo-Pass': pass }) }, body });
test('photos are private, belong to one lead, and are erased with it', async t => {
  const s = await site(t);
  const first = await (await s.call('POST', '/api/leads', good)).json(), second = await (await s.call('POST', '/api/leads', good)).json();
  for (const n of [1, 2]) assert.equal((await sendPhoto(s, n, first.photoPass)).status, 200);
  assert.equal((await sendPhoto(s, 1, first.photoPass)).status, 200); // The same photo again is fine.
  await sendPhoto(s, 1, second.photoPass);
  assert.deepEqual([...s.files.keys()], ['1_1.jpg', '1_2.jpg', '2_1.jpg']);
  const [id, until, mark] = first.photoPass.split('.');
  for (const [n, p] of [[1], [7, first.photoPass], [3, `2.${until}.${mark}`], [3, `${id}.${+until + 1}.${mark}`]]) assert.equal((await sendPhoto(s, n, p)).status, 403);
  assert.equal((await sendPhoto(s, 3, first.photoPass, Buffer.from('<svg>'.repeat(50)))).status, 400);
  assert.equal((await sendPhoto(s, 3, first.photoPass, jpeg, 'text/html')).status, 400);
  assert.equal((await sendPhoto(s, 3, first.photoPass, Buffer.alloc(4.1 * 1024 * 1024))).status, 413);
  assert.equal((await s.call('GET', '/api/admin/photos/1_1.jpg')).status, 401);
  const cookie = await s.signIn();
  const got = await s.call('GET', '/api/admin/photos/1_1.jpg', null, cookie);
  assert.equal(got.headers.get('content-type'), 'image/jpeg'); assert.ok(Buffer.from(await got.arrayBuffer()).equals(jpeg));
  assert.equal((await s.call('GET', '/api/admin/photos/..%2Fsecret', null, cookie)).status, 404);
  assert.deepEqual((await (await s.call('GET', '/api/admin/leads', null, cookie)).json()).photos, { 1: ['1_1.jpg', '1_2.jpg'], 2: ['2_1.jpg'] });
  await s.call('POST', '/api/admin/leads/1/send', { name: 'Dana', email: 'dana@example.com' }, cookie);
  assert.equal(s.assigned[0][4].length, 2);
  await s.call('DELETE', '/api/admin/leads/1', null, cookie);
  assert.deepEqual([...s.files.keys()], ['2_1.jpg']);
});
test('a lead stays when its photos cannot be erased', async t => {
  const s = await site(t, { storageStuck: true });
  await sendPhoto(s, 1, (await (await s.call('POST', '/api/leads', good)).json()).photoPass);
  assert.equal((await s.call('DELETE', '/api/admin/leads/1', null, await s.signIn())).status, 500); assert.equal(s.rows.length, 1);
});
test('the automatic reply goes out once a day per address and never from the test sender', async t => {
  const env = { ADMIN_PASSWORD: 'right', RESEND_API_KEY: 'x', LEAD_FROM_EMAIL: 'leads@example.com' }, wait = () => new Promise(r => setTimeout(r, 80));
  const s = await site(t, { env });
  await s.call('POST', '/api/leads', good); await wait(); await s.call('POST', '/api/leads', { ...good, email: 'TEST@example.com' }); await wait();
  assert.deepEqual(s.thanked, [['test@example.com', 'admin@sahig.ca', '']]);
  for (const n of [1, 2, 3, 4]) await s.call('POST', '/api/leads', { ...good, email: `p${n}@example.com` }); await wait();
  assert.equal(s.thanked.length, 3); // One visitor can cause three a day.
  const again = await site(t, { env }); again.rows.push({ id: '9', email: good.email }); // Known from the database after a restart.
  await again.call('POST', '/api/leads', good); await wait(); assert.equal(again.thanked.length, 0);
  const plain = await site(t); await plain.call('POST', '/api/leads', good); await wait(); assert.equal(plain.thanked.length, 0);
});
test('the delivery site sends leads here, from its own address only', async t => {
  const env = { ADMIN_PASSWORD: 'right', RESEND_API_KEY: 'x', LEAD_FROM_EMAIL: 'x@example.com', DELIVERY_SITE_URL: 'delivery.example.com/' };
  const s = await site(t, { env }), home = 'https://delivery.example.com';
  const job = { business: 'delivery', name: 'Mo', phone: '604 555 0100', email: '', service: 'Moving', from: 'Surrey', to: 'Langley', date: '2027-01-05', details: 'One sofa' };
  const from = (origin, body, method = 'POST', path = '/api/leads') => fetch(s.url + path, { method, headers: { 'Content-Type': 'application/json', ...(origin && { Origin: origin }) }, body: body && JSON.stringify(body) });
  let r = await from(home, null, 'OPTIONS'); assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), home); assert.match(r.headers.get('access-control-allow-headers'), /X-Photo-Pass/);
  assert.equal((await from(home, null, 'OPTIONS', '/api/leads/photos/1')).status, 204);
  for (const bad of ['https://evil.example', 'http://delivery.example.com', 'https://delivery.example.com.evil.example']) { r = await from(bad, null, 'OPTIONS'); assert.equal(r.status, 403); assert.equal(r.headers.get('access-control-allow-origin'), null); }
  assert.equal((await from(home, null, 'GET', '/api/admin/leads')).headers.get('access-control-allow-origin'), null);
  for (const o of [undefined, 'https://evil.example', 'https://sahig.ca']) assert.equal((await from(o, job)).status, 403);
  r = await from(home, job); assert.equal(r.status, 200); assert.ok((await r.json()).photoPass);
  assert.equal(s.rows[0].message, '[Sahig Delivery]\nFrom: Surrey\nTo: Langley\nDay: 2027-01-05\nOne sofa');
  await from('https://www.delivery.example.com', { ...job, service: 'Garbage disposal', to: '', date: 'x', email: 'mo@example.com' });
  assert.equal(s.rows[0].message, '[Sahig Delivery]\nWhere: Surrey\nOne sofa');
  await new Promise(r => setTimeout(r, 80)); assert.deepEqual(s.thanked, [['mo@example.com', 'admin@sahig.ca', 'delivery']]);
  assert.equal((await from(home, { ...job, email: 'bad' })).status, 400);
  assert.equal((await s.call('POST', '/api/leads', { ...good, email: '' })).status, 400); // The main form still needs one.
});
test('a builder invites us to bid', async t => {
  const env = { ADMIN_PASSWORD: 'right', RESEND_API_KEY: 'x', LEAD_FROM_EMAIL: 'x@example.com' }, s = await site(t, { env });
  const bid = { business: 'bid', company: 'Test Homes', name: 'Bo', phone: '604 555 0100', email: 'bo@example.com', contact: 'Email', project: 'Lot 5,\nSurrey', kind: 'Renovation', work: ['Flooring', 'Stairs'], supply: 'Supply and install', due: '2027-02-01', start: 'March', drawings: 'https://example.com/a', details: 'Company: Other' };
  assert.equal((await s.call('POST', '/api/leads', bid)).status, 200);
  assert.equal(s.rows[0].service, 'Bid invitation'); assert.equal(s.rows[0].contact_method, 'Email');
  assert.equal(s.rows[0].message, '[Bid invitation]\nCompany: Test Homes\nProject: Lot 5, Surrey\nKind: Renovation\nWork to price: Flooring, Stairs\nSupply: Supply and install\nBids due: 2027-02-01\nWork starts: March\nDrawings: https://example.com/a\nCompany: Other');
  await new Promise(r => setTimeout(r, 80)); assert.deepEqual(s.thanked, [['bo@example.com', 'admin@sahig.ca', 'bid']]);
  for (const bad of [{ company: '' }, { project: ' ' }, { email: 'x' }, { phone: '' }]) assert.equal((await s.call('POST', '/api/leads', { ...bid, ...bad })).status, 400);
  await s.call('POST', '/api/leads', { ...bid, work: 'Flooring', due: 'soon', kind: '', supply: '', start: {}, drawings: '', details: '' });
  assert.equal(s.rows[0].message, '[Bid invitation]\nCompany: Test Homes\nProject: Lot 5, Surrey\nWork to price: Flooring\nBids due: Not given');
  const real = globalThis.fetch, out = []; globalThis.fetch = async (u, o) => { out.push(JSON.parse(o.body)); return new Response('{}'); }; t.after(() => { globalThis.fetch = real; });
  const send = createMailer(env); await send(s.rows[1], ['a@example.com'], 'https://x'); await send.assign(s.rows[0], { name: 'D', email: 'd@example.com' }, '', 'o@example.com'); await send.thank('bo@example.com', 'o@example.com', 'bid');
  assert.deepEqual(out.map(m => m.subject), ['Bid invitation: Test Homes, Lot 5, Surrey, due 2027-02-01', 'Bid invitation for you: Test Homes, Lot 5, Surrey, due date not given', 'We got your bid invitation | Sahig Design and Construction']);
  assert.ok(!out.some(m => m.html.includes('[Bid'))); assert.ok(!out[2].html.includes('Test Homes'));
});
test('emails name the right business', async t => {
  const real = globalThis.fetch, out = []; globalThis.fetch = async (u, o) => { out.push(JSON.parse(o.body)); return new Response('{}'); }; t.after(() => { globalThis.fetch = real; });
  const send = createMailer({ RESEND_API_KEY: 'x', LEAD_FROM_EMAIL: 'Sahig Website <leads@example.com>' }), lead = { name: 'Mo', phone: '1', email: '', service: 'Moving', message: '[Sahig Delivery]\nFrom: Surrey' };
  await send(lead, ['a@example.com'], 'https://x'); await send.assign(lead, { name: 'D', email: 'd@example.com' }, '', 'o@example.com'); await send.thank('c@example.com', 'o@example.com', 'delivery');
  await send({ ...lead, email: 'c@example.com', message: '[Residential] Hi' }, ['a@example.com'], 'https://x'); await send.thank('c@example.com', 'o@example.com', '');
  assert.deepEqual(out.map(m => m.subject), ['New Sahig Delivery lead: Mo, Moving', 'Sahig Delivery lead for you: Mo, Moving', 'We got your request | Sahig Delivery', 'New lead: Mo, Moving', 'We got your request | Sahig Design and Construction']);
  assert.ok(!('reply_to' in out[0])); assert.equal(out[2].from, 'Sahig Delivery <leads@example.com>'); assert.equal(out[4].from, 'Sahig Website <leads@example.com>');
  for (const m of out.slice(0, 3)) { assert.match(m.html, /Delivery, Moving and Garbage Disposal/); assert.ok(!/Design and Construction|\[Sahig/.test(m.html)); }
  for (const m of out.slice(3)) assert.ok(!/Sahig Delivery/.test(m.html));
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
  for (const p of ['/', '/blog', '/about', '/book', '/property-managers-realtors', '/invite-to-bid', '/invite-to-bid/form', '/quote.js', '/services', '/services/flooring', '/areas/surrey', '/areas/north-vancouver', '/areas/burnaby', '/areas/langley', '/sitemap.xml', '/admin/leads', '/style.css', '/logo/favicon.svg']) assert.equal((await call('GET', p)).status, 200, p);
  const r = await call('GET', '/blog/'); assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/blog');
  assert.equal((await call('GET', '//evil.example/')).headers.get('location'), '/evil.example');
  for (const p of ['/server.js', '/package.json', '/lib/app.js', '/.env', '/.env.example', '/.git/config', '/build/pages.py', '/blog/..%2f..%2fserver.js', '/blog/%2e%2e/server.js', '/README.md', '/nope']) assert.equal((await call('GET', p)).status, 404, p);
});
