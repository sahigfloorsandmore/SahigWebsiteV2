// Lead storage (Supabase) and lead emails (Resend). Uses the same tables as the previous sahig.ca.
export const STATUSES = ['New', 'Contacted', 'Ongoing', 'Completed'];
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const line = (v, max) => text(v, max).replace(/\s+/g, ' ');

// Two businesses share the lead center. The leads table has no column for that, so a delivery lead's message
// opens with this mark. Every lead without it belongs to Sahig Design and Construction.
const DELIVERY = '[Sahig Delivery]';
export const isDelivery = lead => (lead.message || '').startsWith(DELIVERY);
const business = lead => isDelivery(lead) ? 'Sahig Delivery, Moving and Garbage Disposal' : 'Sahig Design and Construction';
const project = lead => (isDelivery(lead) ? lead.message.slice(DELIVERY.length).trim() : isBid(lead) ? lead.message.slice(BID.length).trim() : lead.message) || 'No details given';

// A builder's invitation to bid, from /invite-to-bid. The leads table has no columns for it either, so the message
// opens with this mark and then lists one answer per line.
const BID = '[Bid invitation]';
export const isBid = lead => (lead.message || '').startsWith(BID);
export const kindOf = lead => isDelivery(lead) ? 'delivery' : isBid(lead) ? 'bid' : '';
function readBid(body, lead) {
  const company = line(body.company, 120), project = line(body.project, 200), due = /^\d{4}-\d\d-\d\d$/.test(body.due) ? body.due : '';
  if (!company || !project) return { error: 'Please fill in your company and the project.' };
  const work = (Array.isArray(body.work) ? body.work : [body.work]).slice(0, 15).map(w => line(w, 60)).filter(Boolean).join(', ');
  const plan = [['Company', company], ['Project', project], ['Kind', line(body.kind, 60)], ['Work to price', work], ['Supply', line(body.supply, 60)], ['Bids due', due || 'Not given'], ['Work starts', line(body.start, 80)], ['Drawings', line(body.drawings, 500)]];
  lead.message = [BID, ...plan.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`), lead.message].filter(Boolean).join('\n');
  return { lead };
}
const answer = (lead, name) => new RegExp(`^${name}: (.*)$`, 'm').exec(lead.message)?.[1] || '';
const bidTitle = lead => [answer(lead, 'Company'), answer(lead, 'Project'), `due ${answer(lead, 'Bids due').replace('Not given', 'date not given')}`].join(', ');

// The web addresses of the delivery site, from DELIVERY_SITE_URL. Each counts with and without www.
export function readOrigins(value) {
  return new Set(text(value, 1000).split(/[,;\s]+/).filter(Boolean).flatMap(v => {
    try { const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`), bare = u.host.replace(/^www\./, ''); return [`${u.protocol}//${bare}`, `${u.protocol}//www.${bare}`]; } catch { return []; }
  }));
}

export function readLead(body = {}, delivery = false) {
  const bid = !delivery && body.business === 'bid';
  const lead = {
    name: line(body.name, 120), email: line(body.email, 200), phone: line(body.phone, 40), service: bid ? 'Bid invitation' : line(body.service, 80),
    contact_method: /mail/i.test(body.contact) ? 'Email' : 'Call', message: text(body.details, 4000), status: 'New',
  };
  if (!lead.name || !lead.service) return { error: 'Please fill in your name and what you need.' };
  // The delivery form does not ask everyone for an email.
  if (!EMAIL.test(lead.email) && !(delivery && !lead.email)) return { error: 'Please check your email address.' };
  if (lead.phone.replace(/\D/g, '').length < 7) return { error: 'Please check your phone number.' };
  if (bid) return readBid(body, lead);
  // The leads table has no column for the kind of space, so it opens the message.
  if (delivery) {
    const date = /^\d{4}-\d\d-\d\d$/.test(body.date) ? body.date : '', to = line(body.to, 200);
    const plan = [[to ? 'From' : 'Where', line(body.from, 200)], ['To', to], ['Day', date]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
    lead.message = [DELIVERY, plan, lead.message].filter(Boolean).join('\n');
  } else if (['Residential', 'Commercial'].includes(body.space)) lead.message = `[${body.space}] ${lead.message}`.trim();
  return { lead };
}

export function readRecipients(value) {
  const list = [...new Set(text(value, 1000).split(/[,;\s]+/).filter(Boolean))];
  return list.length && list.length <= 10 && list.every(e => EMAIL.test(e)) ? list : null;
}

const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

const PHOTOS = 'lead-photos';
export const PHOTO = /^([\w-]+)_([1-6])\.jpg$/, PHOTO_MAX = 4 * 1024 * 1024;

export function createStore(env) {
  const base = env.SUPABASE_URL?.replace(/\/+$/, ''), key = env.SUPABASE_SERVICE_ROLE_KEY;
  async function db(path, { prefer, ...opts } = {}) {
    if (!base || !key) throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set');
    const headers = { apikey: key, 'Content-Type': 'application/json', ...(prefer && { Prefer: prefer }) };
    // Newer sb_secret_ keys go in apikey only. Older keys are tokens and go in both.
    if (!key.startsWith('sb_')) headers.Authorization = `Bearer ${key}`;
    const res = await fetch(`${base}/rest/v1/${path}`, { ...opts, headers, signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      const raw = await res.text(); let said = {}; try { said = JSON.parse(raw); } catch {}
      // The code and message name the rule that failed. The details can hold customer data, so they stay out.
      const reason = [said.code, said.message].filter(Boolean).join(': ').slice(0, 200) || `answer ${res.status}`;
      throw Object.assign(new Error(`Database answered ${res.status}: ${reason}`), { reason, code: said.code });
    }
    const body = await res.text();
    return body ? JSON.parse(body) : null;
  }
  // Photos live in a private storage folder that only this server can open. It is made with the first photo.
  // Files are named <lead id>_<number>.jpg, so one listing shows which lead each photo belongs to.
  async function files(path, { type, ...opts } = {}) {
    if (!base || !key) throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set');
    const headers = { apikey: key, ...(type && { 'Content-Type': type }) };
    if (!key.startsWith('sb_')) headers.Authorization = `Bearer ${key}`;
    const res = await fetch(`${base}/storage/v1/${path}`, { ...opts, headers, signal: AbortSignal.timeout(30000) });
    if (res.ok) return res;
    let said = {}; try { said = JSON.parse(await res.text()); } catch {}
    throw Object.assign(new Error(`Photo storage answered ${res.status}: ${said.message || ''}`.slice(0, 200)), {
      reason: said.message, noFolder: /bucket not found/i.test(said.message), twice: res.status === 409 || said.statusCode === '409' });
  }
  const json = (method, body) => ({ method, type: 'application/json', body: JSON.stringify(body) });
  const photoNames = async search => {
    const names = [];
    try {
      for (let offset = 0; offset < 10000; offset += 1000) {
        const page = await (await files(`object/list/${PHOTOS}`, json('POST', { prefix: '', limit: 1000, offset, sortBy: { column: 'name', order: 'asc' }, ...(search && { search }) }))).json();
        names.push(...page.map(f => f.name)); if (page.length < 1000) break;
      }
    } catch (err) { if (!err.noFolder) throw err; }
    return names.filter(n => PHOTO.test(n));
  };
  // Project managers and notes live in their own table, one row per key. database/lead-center.sql creates it.
  const own = key => `lead_center?key=eq.${encodeURIComponent(key)}`;
  const read = async key => (await db(`${own(key)}&select=value`))[0]?.value;
  const write = (key, value) => db('lead_center?on_conflict=key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify({ key, value }) });
  const store = {
    add: async lead => (await db('leads', { method: 'POST', prefer: 'return=representation', body: JSON.stringify(lead) }))?.[0],
    // True when this address already sent a request in the last day. The newest one is the request just saved.
    async wroteBefore(email) { return (await db(`leads?email=eq.${encodeURIComponent(email)}&created_at=gte.${new Date(Date.now() - 864e5).toISOString()}&select=id&limit=2`)).length > 1; },
    async addPhoto(id, number, jpeg) {
      const put = () => files(`object/${PHOTOS}/${encodeURIComponent(`${id}_${number}.jpg`)}`, { method: 'POST', type: 'image/jpeg', body: jpeg });
      try { await put(); } catch (err) {
        if (err.twice) return; // A second try after a lost answer.
        if (!err.noFolder) throw err;
        await files('bucket', json('POST', { id: PHOTOS, name: PHOTOS, public: false, file_size_limit: PHOTO_MAX, allowed_mime_types: ['image/jpeg'] })).catch(e => { if (!e.twice) throw e; });
        await put().catch(e => { if (!e.twice) throw e; });
      }
    },
    async photos() { const all = {}; for (const n of await photoNames()) (all[PHOTO.exec(n)[1]] ||= []).push(n); return all; },
    photosOf: async id => (await photoNames(`${id}_`)).filter(n => PHOTO.exec(n)[1] === String(id)),
    photo: async name => Buffer.from(await (await files(`object/authenticated/${PHOTOS}/${encodeURIComponent(name)}`)).arrayBuffer()),
    list: () => db('leads?select=*&order=created_at.desc&limit=1000'),
    setStatus: async (id, status) => (await db(`leads?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify({ status }) }))[0],
    get: async id => (await db(`leads?id=eq.${encodeURIComponent(id)}&select=*`))[0],
    async remove(id) {
      // Photos go first: if they cannot be erased, the lead stays, so none are left behind without anyone knowing.
      const photos = await store.photosOf(id);
      if (photos.length) await files(`object/${PHOTOS}`, json('DELETE', { prefixes: photos }));
      const [gone] = await db(`leads?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', prefer: 'return=representation' });
      if (gone) await db(own(LEAD + id), { method: 'DELETE' }).catch(err => console.error('Notes were not removed:', err.message));
      return gone;
    },
    managers: async () => (await read(MANAGERS)) || [],
    saveManagers: list => write(MANAGERS, list),
    // Who each lead was sent to, newest first, by lead id.
    async sent() {
      const rows = await db(`lead_center?key=like.${encodeURIComponent(LEAD + '*')}&select=key,value`);
      return Object.fromEntries(rows.map(r => [r.key.slice(LEAD.length), r.value]));
    },
    async addSent(id, entry) { const list = [entry, ...(await read(LEAD + id)) || []].slice(0, 20); await write(LEAD + id, list); return list; },
    async recipients() {
      const [row] = await db('settings?key=eq.config&select=recipient_emails');
      return readRecipients(row?.recipient_emails) || readRecipients(env.LEAD_RECIPIENT_EMAILS) || ['admin@sahig.ca'];
    },
    // The settings table belongs to the previous site too and holds a single row, "config".
    async saveRecipients(list) {
      const recipient_emails = list.join(', ');
      const changed = await db('settings?key=eq.config', { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify({ recipient_emails }) });
      if (!changed?.length) await db('settings', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify({ key: 'config', recipient_emails }) });
    },
  };
  return store;
}

// Keys in the lead_center table.
const MANAGERS = 'project_managers', LEAD = 'lead:';

export function readManager(body = {}) {
  const name = line(body.name, 80), email = line(body.email, 200).toLowerCase();
  if (!name) return { error: "Please enter the project manager's name." };
  if (!EMAIL.test(email)) return { error: "Please check the project manager's email address." };
  return { manager: { name, email } };
}
export const readNotes = v => text(v, 4000);

const table = rows => `<table style="width:100%;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:10px 22px;border-bottom:1px solid #dcd9d0;font-weight:bold;vertical-align:top;width:110px">${k}</td><td style="padding:10px 22px;border-bottom:1px solid #dcd9d0;white-space:pre-line">${esc(v)}</td></tr>`).join('')}</table>`;
const frame = (title, inside) => `<div style="font:16px/1.5 Arial,sans-serif;color:#151612;max-width:600px"><h2 style="background:#0c0d0b;color:#cfa95e;padding:18px 22px;margin:0">${title}</h2>${inside}</div>`;
const details = lead => [['Business', business(lead)], ['Name', lead.name], ['Phone', lead.phone], ['Email', lead.email || 'Not given'], ['Needs', lead.service], ['Contact by', lead.contact_method], [isDelivery(lead) ? 'Job' : isBid(lead) ? 'Invitation' : 'Project', project(lead)]];

export function createMailer(env) {
  async function post(message) {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.LEAD_FROM_EMAIL || 'Sahig Website <onboarding@resend.dev>', ...message }),
    });
    if (!res.ok) throw Object.assign(new Error(`${res.status} ${(await res.text()).slice(0, 200)}`), { refused: res.status === 403 });
  }
  // One email per address, so one refused address does not stop the others. Returns the addresses that failed.
  async function send(lead, recipients, site) {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    const html = frame(isDelivery(lead) ? 'New lead for Sahig Delivery' : isBid(lead) ? 'New bid invitation from sahig.ca' : 'New lead from sahig.ca', `${table([...details(lead), ...(lead.photos ? [['Photos', `${lead.photos}, in the lead center`]] : [])])}
<p style="padding:0 22px">${lead.email ? `Reply to this email to answer ${esc(lead.name)}, or ` : 'This customer gave no email, so please call. You can also '}<a href="${esc(site)}/admin/leads">open the lead center</a>.</p>`);
    const failed = [];
    for (const to of recipients) {
      try { await post({ to: [to], ...(lead.email && { reply_to: lead.email }), subject: isBid(lead) ? `Bid invitation: ${bidTitle(lead)}` : `${isDelivery(lead) ? 'New Sahig Delivery lead' : 'New lead'}: ${lead.name}, ${lead.service}`, html }); }
      catch (err) { failed.push(to); console.error(`Lead email to ${to} failed:`, err.message); }
    }
    return failed;
  }
  // Replies go to the office, so a note meant for Sahig never reaches the customer by accident.
  send.assign = (lead, manager, notes, office, photos = []) => post({
    ...(photos.length && { attachments: photos.map((p, i) => ({ filename: `photo-${i + 1}.jpg`, content: p.toString('base64') })) }),
    to: [manager.email], reply_to: office, subject: isBid(lead) ? `Bid invitation for you: ${bidTitle(lead)}` : `${isDelivery(lead) ? 'Sahig Delivery lead' : 'Lead'} for you: ${lead.name}, ${lead.service}`,
    html: frame('A lead for you', `<p style="padding:0 22px">Hi ${esc(manager.name)}, please look after this lead.</p>${notes ? `<p style="margin:0 22px 16px;padding:12px 16px;background:#f4efe2;white-space:pre-line"><b>Notes</b>\n${esc(notes)}</p>` : ''}${table(details(lead))}
<p style="padding:0 22px">Contact the customer with the phone number or email above. Replying to this email goes to the Sahig office.</p>`),
  });
  // Thanks the customer. It holds nothing the visitor typed, so the form cannot be used to send someone else a message.
  const address = /<([^<>]+)>/.exec(env.LEAD_FROM_EMAIL || '')?.[1] || (env.LEAD_FROM_EMAIL || '').trim();
  send.thank = (to, office, kind) => post(kind === 'delivery' ? {
    from: `Sahig Delivery <${address}>`, to: [to], reply_to: office, subject: 'We got your request | Sahig Delivery', headers: { 'Auto-Submitted': 'auto-replied' },
    html: frame('We got your request', `<p style="padding:0 22px">Thank you for asking Sahig Delivery, Moving and Garbage Disposal for a price. We will contact you soon about your job.</p>
<p style="padding:0 22px">Want to add something? Reply to this email, or call us at <a href="tel:+17789567287">(778) 956-7287</a>.</p>
<p style="padding:0 22px">Sahig Delivery, Moving and Garbage Disposal<br>31053 Peardonville Rd, Abbotsford, BC</p>
<p style="padding:0 22px;color:#57554c;font-size:14px">You got this email because this address was entered in the form on our website. If that was not you, you can ignore it.</p>`),
  } : kind === 'bid' ? {
    to: [to], reply_to: office, subject: 'We got your bid invitation | Sahig Design and Construction', headers: { 'Auto-Submitted': 'auto-replied' },
    html: frame('We got your bid invitation', `<p style="padding:0 22px">Thank you for inviting Sahig Design and Construction to bid. We will look at your project and contact you.</p>
<p style="padding:0 22px">Have drawings, specifications or an addendum to send? Reply to this email and attach them, or call us at <a href="tel:+17789567287">(778) 956-7287</a>, Monday to Friday, 8:00 am to 5:00 pm.</p>
<p style="padding:0 22px">Sahig Design and Construction<br>31053 Peardonville Rd, Abbotsford, BC</p>
<p style="padding:0 22px;color:#57554c;font-size:14px">You got this email because this address was entered in the bid form on sahig.ca. If that was not you, you can ignore it.</p>`),
  } : {
    to: [to], reply_to: office, subject: 'We got your request | Sahig Design and Construction', headers: { 'Auto-Submitted': 'auto-replied' },
    html: frame('We got your request', `<p style="padding:0 22px">Thank you for asking Sahig Design and Construction for an estimate. We will contact you soon to talk about your project and set up a visit.</p>
<p style="padding:0 22px">Want to add something? Reply to this email, or call us at <a href="tel:+17789567287">(778) 956-7287</a>, Monday to Friday, 8:00 am to 5:00 pm.</p>
<p style="padding:0 22px">Sahig Design and Construction<br>31053 Peardonville Rd, Abbotsford, BC</p>
<p style="padding:0 22px;color:#57554c;font-size:14px">You got this email because this address was entered in the estimate form on sahig.ca. If that was not you, you can ignore it.</p>`),
  });
  return send;
}
