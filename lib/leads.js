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
    if (!res.ok) throw new Error(`Database answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = await res.text();
    return body ? JSON.parse(body) : null;
  }
  const store = {
    add: lead => db('leads', { method: 'POST', prefer: 'return=minimal', body: JSON.stringify(lead) }),
    list: () => db('leads?select=*&order=created_at.desc&limit=1000'),
    setStatus: async (id, status) => (await db(`leads?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify({ status }) }))[0],
    remove: async id => (await db(`leads?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', prefer: 'return=representation' }))[0],
    async recipients() {
      const [row] = await db('settings?key=eq.config&select=recipient_emails');
      return readRecipients(row?.recipient_emails) || readRecipients(env.LEAD_RECIPIENT_EMAILS) || ['admin@sahig.ca'];
    },
    saveRecipients: list => db('settings', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify({ key: 'config', recipient_emails: list.join(', ') }) }),
  };
  return store;
}

export function createMailer(env) {
  // One email per address, so one refused address does not stop the others. Returns the addresses that failed.
  return async function send(lead, recipients, site) {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    const rows = [['Name', lead.name], ['Phone', lead.phone], ['Email', lead.email], ['Needs', lead.service], ['Contact by', lead.contact_method], ['Project', lead.message || 'No details given']];
    const html = `<div style="font:16px/1.5 Arial,sans-serif;color:#151612;max-width:600px"><h2 style="background:#0c0d0b;color:#cfa95e;padding:18px 22px;margin:0">New lead from sahig.ca</h2>
<table style="width:100%;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:10px 22px;border-bottom:1px solid #dcd9d0;font-weight:bold;vertical-align:top;width:110px">${k}</td><td style="padding:10px 22px;border-bottom:1px solid #dcd9d0;white-space:pre-line">${esc(v)}</td></tr>`).join('')}</table>
<p style="padding:0 22px">Reply to this email to answer ${esc(lead.name)}, or <a href="${esc(site)}/admin/leads">open the lead center</a>.</p></div>`;
    const failed = [];
    for (const to of recipients) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST', signal: AbortSignal.timeout(10000),
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: env.LEAD_FROM_EMAIL || 'Sahig Website <onboarding@resend.dev>', to: [to], reply_to: lead.email, subject: `New lead: ${lead.name}, ${lead.service}`, html }),
        });
        if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
      } catch (err) { failed.push(to); console.error(`Lead email to ${to} failed:`, err.message); }
    }
    return failed;
  };
}
