// Lead storage (Supabase) and lead emails (Resend). Uses the same tables as the previous sahig.ca.
export const STATUSES = ['New', 'Contacted', 'Ongoing', 'Completed'];
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const line = (v, max) => text(v, max).replace(/\s+/g, ' ');

export function readLead(body = {}) {
  const lead = {
    name: line(body.name, 120), email: line(body.email, 200), phone: line(body.phone, 40), service: line(body.service, 80),
    contact_method: /mail/i.test(body.contact) ? 'Email' : 'Call', message: text(body.details, 4000), status: 'New',
  };
  if (!lead.name || !lead.service) return { error: 'Please fill in your name and what you need.' };
  if (!EMAIL.test(lead.email)) return { error: 'Please check your email address.' };
  if (lead.phone.replace(/\D/g, '').length < 7) return { error: 'Please check your phone number.' };
  // The leads table has no column for the kind of space, so it opens the message.
  if (['Residential', 'Commercial'].includes(body.space)) lead.message = `[${body.space}] ${lead.message}`.trim();
  return { lead };
}

export function readRecipients(value) {
  const list = [...new Set(text(value, 1000).split(/[,;\s]+/).filter(Boolean))];
  return list.length && list.length <= 10 && list.every(e => EMAIL.test(e)) ? list : null;
}

const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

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
  // Project managers and notes live in their own table, one row per key. database/lead-center.sql creates it.
  const own = key => `lead_center?key=eq.${encodeURIComponent(key)}`;
  const read = async key => (await db(`${own(key)}&select=value`))[0]?.value;
  const write = (key, value) => db('lead_center?on_conflict=key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify({ key, value }) });
  const store = {
    add: lead => db('leads', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify(lead) }),
    list: () => db('leads?select=*&order=created_at.desc&limit=1000'),
    setStatus: async (id, status) => (await db(`leads?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify({ status }) }))[0],
    get: async id => (await db(`leads?id=eq.${encodeURIComponent(id)}&select=*`))[0],
    async remove(id) {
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
const details = lead => [['Name', lead.name], ['Phone', lead.phone], ['Email', lead.email], ['Needs', lead.service], ['Contact by', lead.contact_method], ['Project', lead.message || 'No details given']];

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
    const html = frame('New lead from sahig.ca', `${table(details(lead))}
<p style="padding:0 22px">Reply to this email to answer ${esc(lead.name)}, or <a href="${esc(site)}/admin/leads">open the lead center</a>.</p>`);
    const failed = [];
    for (const to of recipients) {
      try { await post({ to: [to], reply_to: lead.email, subject: `New lead: ${lead.name}, ${lead.service}`, html }); }
      catch (err) { failed.push(to); console.error(`Lead email to ${to} failed:`, err.message); }
    }
    return failed;
  }
  // Replies go to the office, so a note meant for Sahig never reaches the customer by accident.
  send.assign = (lead, manager, notes, office) => post({
    to: [manager.email], reply_to: office, subject: `Lead for you: ${lead.name}, ${lead.service}`,
    html: frame('A lead for you', `<p style="padding:0 22px">Hi ${esc(manager.name)}, please look after this lead.</p>${notes ? `<p style="margin:0 22px 16px;padding:12px 16px;background:#f4efe2;white-space:pre-line"><b>Notes</b>\n${esc(notes)}</p>` : ''}${table(details(lead))}
<p style="padding:0 22px">Contact the customer with the phone number or email above. Replying to this email goes to the Sahig office.</p>`),
  });
  return send;
}
