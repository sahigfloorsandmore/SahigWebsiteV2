import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import { STATUSES, readLead, kindOf, readOrigins, readRecipients, readManager, readNotes, PHOTO, PHOTO_MAX, createStore, createMailer } from './leads.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Only these are public. Everything else in the repository stays off the web.
const FOLDERS = ['about', 'blog', 'book', 'property-managers-realtors', 'invite-to-bid', 'services', 'areas', 'privacy', 'img', 'photos', 'portfolio', 'logo', 'brand', 'vendor'];
const FILES = ['index.html', 'app.js', 'quote.js', 'scene.js', 'style.css', 'pages.css', 'favicon.ico', 'robots.txt', 'sitemap.xml'];
const DAYS = 14, COOKIE = 'sahig_admin';

// Counts tries per visitor within a time window.
function limiter(max, ms) {
  const seen = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of seen) if (v.until < now) seen.delete(k); }, ms).unref();
  const get = k => { const v = seen.get(k); return v && v.until > Date.now() ? v : null; };
  return { full: k => (get(k)?.n || 0) >= max, add: k => { const v = get(k); if (v) v.n++; else seen.set(k, { n: 1, until: Date.now() + ms }); } };
}

export function createServer(env, { store = createStore(env), mail = createMailer(env) } = {}) {
  const app = express(), password = env.ADMIN_PASSWORD || '';
  const secret = crypto.createHash('sha256').update(`sahig-session|${password}|${env.SUPABASE_SERVICE_ROLE_KEY || ''}`).digest();
  const sign = v => crypto.createHmac('sha256', secret).update(v).digest('base64url');
  const same = (a, b) => { const h = v => crypto.createHash('sha256').update(String(v)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
  const signedIn = req => {
    const token = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    const [until, mark] = (token || '').split('.');
    return !!password && !!mark && same(mark, sign(until)) && +until > Date.now();
  };
  const cookie = (req, value, age) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${/^(localhost|127\.0\.0\.1)$/.test(req.hostname) ? '' : '; Secure'}`;
  let mailProblem = '';
  // The answers PostgREST and Postgres give for a table that does not exist.
  const noTable = err => ['PGRST205', '42P01'].includes(err.code);
  const project = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(env.SUPABASE_URL || '')?.[1];
  const setup = () => ({ sql: fs.readFileSync(path.join(ROOT, 'database', 'lead-center.sql'), 'utf8'), link: project ? `https://supabase.com/dashboard/project/${project}/sql/new` : 'https://supabase.com/dashboard' });
  const reason = err => noTable(err) ? 'One setup step is left. See Project managers at the bottom of the lead center.' : err.code === '42501' ? 'The database refused it. Check that SUPABASE_SERVICE_ROLE_KEY in Hostinger is the service role key, not the anon key.' : err.reason ? `The database said: ${err.reason}` : 'The database did not answer. Please try again.';

  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
    next();
  });
  app.use(compression());

  const api = express.Router();
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  // The delivery site has its own web address, so browsers ask first if it may send here. Only the addresses in
  // DELIVERY_SITE_URL may, and only to send a request and its photos. The lead center itself stays closed to them.
  const deliverySites = readOrigins(env.DELIVERY_SITE_URL);
  const fromDelivery = req => deliverySites.has(req.get('Origin'));
  api.use('/leads', (req, res, next) => {
    res.vary('Origin');
    if (fromDelivery(req)) res.set({ 'Access-Control-Allow-Origin': req.get('Origin'), 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Photo-Pass', 'Access-Control-Max-Age': '7200' });
    if (req.method === 'OPTIONS') return res.sendStatus(fromDelivery(req) ? 204 : 403);
    next();
  });
  api.use(express.json({ limit: '20kb' }));
  const admin = (req, res, next) => signedIn(req) ? next() : res.status(401).json({ message: 'Please sign in.' });

  // The automatic reply. Anyone can type any address into the form, so each address gets one a day,
  // each visitor can cause three a day, and all together stay well under the email plan's daily limit.
  const DAY = 864e5, toAddress = limiter(1, DAY), fromVisitor = limiter(3, DAY), replies = limiter(40, DAY);
  async function thank({ email, ...lead }, ip) {
    if (!email || !env.RESEND_API_KEY || !env.LEAD_FROM_EMAIL) return; // The test sender cannot reach customers.
    const address = email.toLowerCase();
    if (toAddress.full(address) || fromVisitor.full(ip) || replies.full('all')) return;
    toAddress.add(address); fromVisitor.add(ip); replies.add('all');
    try { if (!await store.wroteBefore(email)) await mail.thank(email, (await store.recipients())[0], kindOf(lead)); }
    catch (err) { console.error('Automatic reply failed:', err.message); }
  }

  const photoTries = limiter(60, 10 * 60e3), allPhotos = limiter(1000, DAY);
  api.post('/leads/photos/:number', (req, res, next) => {
    const [, pass, id, until, mark] = /^(([\w-]+)\.(\d+))\.([\w-]+)$/.exec(req.get('X-Photo-Pass') || '') || [];
    if (!pass || !same(mark, sign(`photo|${pass}`)) || +until < Date.now() || !/^[1-6]$/.test(req.params.number)) return res.status(403).json({ message: 'This photo cannot be added.' });
    if (photoTries.full(req.ip) || allPhotos.full('all')) return res.status(429).json({ message: 'Too many photos in a short time.' });
    photoTries.add(req.ip); allPhotos.add('all'); req.leadId = id; next();
  }, express.raw({ type: 'image/jpeg', limit: PHOTO_MAX }), async (req, res) => {
    const b = req.body;
    if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return res.status(400).json({ message: 'That is not a photo we can read.' });
    await store.addPhoto(req.leadId, req.params.number, b);
    res.json({ success: true });
  });

  const sent = limiter(6, 10 * 60e3);
  api.post('/leads', async (req, res) => {
    const body = req.body || {};
    if (body.website) return res.json({ success: true }); // Hidden field: only spam bots fill it in.
    const delivery = fromDelivery(req);
    if (body.business === 'delivery' && !delivery) return res.status(403).json({ message: 'This website is not connected to the lead center yet.' });
    const { lead, error } = readLead(body, delivery);
    if (error) return res.status(400).json({ message: error });
    if (sent.full(req.ip)) return res.status(429).json({ message: 'That is a lot of requests in a short time. Please call us instead.' });
    sent.add(req.ip);
    let saved = true, row;
    try { row = await store.add(lead); } catch (err) { saved = false; console.error('Lead was not saved:', err.message); }
    const deliver = async () => {
      let to;
      try { to = await store.recipients(); } catch { to = readRecipients(env.LEAD_RECIPIENT_EMAILS) || ['admin@sahig.ca']; }
      try {
        const failed = await mail({ ...lead, photos: saved ? Math.min(6, Math.max(0, parseInt(body.photos) || 0)) : 0 }, to, `https://${req.hostname}`);
        mailProblem = failed.length ? `The last lead email did not reach ${failed.join(', ')}.` : '';
        return failed.length < to.length;
      } catch (err) { mailProblem = 'Lead emails are not set up yet, so new leads show only here.'; console.error('Lead email failed:', err.message); return false; }
    };
    // A saved lead is safe, so the visitor does not wait for the email. If saving failed, the email has to get through.
    if (saved) {
      // Photos follow one by one with this pass, which works for this lead only and for half an hour.
      const pass = row?.id && `${row.id}.${Date.now() + 30 * 60e3}`;
      res.json({ success: true, ...(pass && { photoPass: `${pass}.${sign(`photo|${pass}`)}` }) });
      await deliver(); await thank(lead, req.ip);
    }
    else if (await deliver()) res.json({ success: true });
    else res.status(502).json({ message: 'Your request did not go through.' });
  });

  const tries = limiter(8, 15 * 60e3), allTries = limiter(200, 15 * 60e3);
  api.post('/admin/session', (req, res) => {
    if (!password) return res.status(503).json({ message: 'The lead center has no password yet. Add ADMIN_PASSWORD in Hostinger.' });
    if (tries.full(req.ip) || allTries.full('all')) return res.status(429).json({ message: 'Too many tries. Please wait 15 minutes.' });
    if (typeof req.body?.password !== 'string' || !same(req.body.password, password)) { tries.add(req.ip); allTries.add('all'); return res.status(401).json({ message: 'That password is not right.' }); }
    const until = String(Date.now() + DAYS * 864e5);
    res.set('Set-Cookie', cookie(req, `${until}.${sign(until)}`, DAYS * 86400)).json({ success: true });
  });
  api.delete('/admin/session', (req, res) => { res.set('Set-Cookie', cookie(req, '', 0)).json({ success: true }); });

  api.get('/admin/leads', admin, async (req, res) => {
    // The leads show even when the extra lists cannot be read.
    let trouble = '', missing; const lost = err => {
      if (noTable(err)) { missing = setup(); return; }
      console.error('A list could not be read:', err.message); trouble = `Project managers and notes could not be read. ${reason(err)}`; };
    const noPhotos = err => { console.error('Photos could not be listed:', err.message); trouble ||= 'Customer photos could not be loaded. Press Refresh to try again.'; };
    const [leads, recipients, managers = [], sent = {}, photos = {}] = await Promise.all([store.list(), store.recipients(), store.managers().catch(lost), store.sent().catch(lost), store.photos().catch(noPhotos)]);
    res.json({ leads, recipients, managers, sent, photos, setup: missing, notice: trouble || mailProblem || (env.RESEND_API_KEY ? '' : 'Lead emails are not set up yet, so new leads show only here.') });
  });
  api.get('/admin/photos/:name', admin, async (req, res) => {
    if (!PHOTO.test(req.params.name)) return res.status(404).json({ message: 'Not found.' });
    const photo = await store.photo(req.params.name);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }).send(photo);
  });
  api.patch('/admin/leads/:id', admin, async (req, res) => {
    if (!STATUSES.includes(req.body?.status)) return res.status(400).json({ message: 'Unknown status.' });
    const lead = await store.setStatus(req.params.id, req.body.status);
    if (!lead) return res.status(404).json({ message: 'That lead no longer exists.' });
    res.json({ lead });
  });
  api.delete('/admin/leads/:id', admin, async (req, res) => {
    if (!await store.remove(req.params.id)) return res.status(404).json({ message: 'That lead was already removed.' });
    res.json({ success: true });
  });
  api.post('/admin/managers', admin, async (req, res) => {
    const { manager, error } = readManager(req.body);
    if (error) return res.status(400).json({ message: error });
    const list = (await store.managers()).filter(m => m.email !== manager.email).concat(manager).sort((a, b) => a.name.localeCompare(b.name));
    if (list.length > 50) return res.status(400).json({ message: 'The list is full. Remove someone first.' });
    await store.saveManagers(list);
    res.json({ managers: list });
  });
  api.delete('/admin/managers/:email', admin, async (req, res) => {
    const list = (await store.managers()).filter(m => m.email !== req.params.email);
    await store.saveManagers(list);
    res.json({ managers: list });
  });
  // Emails a lead with notes to a project manager. With by "app" the person sends it from their own email app, so this only records it.
  // Saving who has the lead comes last and is reported on its own, so a problem there never stops the email.
  api.post('/admin/leads/:id/send', admin, async (req, res) => {
    const { manager, error } = readManager(req.body);
    if (error) return res.status(400).json({ message: error });
    const lead = await store.get(req.params.id);
    if (!lead) return res.status(404).json({ message: 'That lead no longer exists.' });
    const notes = readNotes(req.body.notes), by = req.body.by === 'app' ? 'app' : 'email'; let warning = '';
    if (by === 'email') {
      let photos = [];
      try { photos = await Promise.all((await store.photosOf(lead.id)).map(store.photo)); } catch (err) { console.error('Photos were not attached:', err.message); warning = 'The photos could not be attached. '; }
      try { await mail.assign(lead, manager, notes, (await store.recipients())[0], photos); } catch (err) {
        console.error('Project manager email failed:', err.message);
        const why = !env.RESEND_API_KEY ? 'Emails are not set up yet.' : err.refused ? 'The email service refused it. This usually means sahig.ca is not verified in Resend yet.' : 'The email service did not accept it.';
        return res.status(502).json({ message: `Not sent. ${why} You can use your own email app instead.` });
      }
    }
    const entry = { name: manager.name, email: manager.email, notes, by, at: new Date().toISOString() };
    let sent = [entry], managers;
    try {
      sent = await store.addSent(lead.id, entry);
      const known = await store.managers();
      if (!known.some(m => m.email === manager.email)) { managers = known.concat(manager).sort((x, y) => x.name.localeCompare(y.name)); await store.saveManagers(managers); }
    } catch (err) { console.error('Assignment was not saved:', err.message); warning += `The lead center could not save who has this lead. ${reason(err)}`; }
    res.json({ sent, managers, warning });
  });
  api.put('/admin/recipients', admin, async (req, res) => {
    const list = readRecipients(req.body?.recipients);
    if (!list) return res.status(400).json({ message: 'Enter one to ten email addresses, separated by commas.' });
    await store.saveRecipients(list);
    res.json({ recipients: list });
  });
  api.use((req, res) => res.status(404).json({ message: 'Not found.' }));
  api.use((err, req, res, next) => {
    if (err.status < 500) return res.status(err.status).json({ message: 'That request could not be read.' });
    console.error('Lead center error:', err.message);
    res.status(500).json({ message: reason(err) });
  });
  app.use('/api', api);

  const page = (res, ...p) => res.sendFile(p.join('/'), { root: ROOT });
  app.use('/admin', (req, res, next) => { res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" }); next(); });
  app.get('/admin', (req, res) => res.redirect('/admin/leads'));
  app.get('/admin/leads', (req, res) => page(res, 'admin', 'leads.html'));
  for (const f of ['leads.js', 'leads.css']) app.get(`/admin/${f}`, (req, res) => page(res, 'admin', f));

  // /blog/ goes to /blog, and /blog shows blog/index.html: the addresses the sitemap uses.
  app.use((req, res, next) => {
    if (req.path.length > 1 && req.path.endsWith('/')) return res.redirect(301, '/' + req.path.replace(/^\/+|\/+$/g, ''));
    next();
  });
  app.get('/', (req, res) => page(res, 'index.html'));
  app.get('/areas', (req, res) => res.redirect('/#areas'));
  for (const f of FILES) app.get(`/${f}`, (req, res) => page(res, f));
  for (const d of FOLDERS) {
    const dir = path.join(ROOT, d);
    app.use(`/${d}`, express.static(dir, { index: false, redirect: false, maxAge: ['about', 'blog', 'book', 'property-managers-realtors', 'invite-to-bid', 'services', 'areas', 'privacy'].includes(d) ? 0 : '7d' }), (req, res, next) => {
      let file; try { file = path.join(dir, decodeURIComponent(req.path), 'index.html'); } catch { return next(); }
      if (req.method === 'GET' && file.startsWith(dir + path.sep) && fs.existsSync(file)) return res.sendFile(path.relative(ROOT, file), { root: ROOT });
      next();
    });
  }
  app.use((req, res) => res.status(404).type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Page not found | Sahig</title><body style="font:18px/1.5 Arial,sans-serif;background:#0c0d0b;color:#fff;padding:12vh 8vw"><h1>We can\'t find that page</h1><p><a style="color:#cfa95e" href="/">Go to the Sahig homepage</a></p>'));
  return app;
}
