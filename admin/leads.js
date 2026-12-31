const $ = s => document.querySelector(s);
const STATUSES = ['New', 'Contacted', 'Ongoing', 'Completed'];
let leads = [], show = 'All';

async function api(method, path, body) {
  let res;
  try { res = await fetch(`/api/admin/${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
  catch { throw new Error('No connection. Please try again.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== 'session') door(true);
  if (!res.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
}
function door(closed) {
  $('#signin').hidden = !closed; $('#center').hidden = closed;
  if (closed) { leads = []; $('#list').replaceChildren(); $('#password').focus(); }
}
function make(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }

const when = v => new Date(v).toLocaleString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
// The form puts the kind of space at the start of the message.
function split(l) { const m = /^\[(Residential|Commercial)\]\s*/.exec(l.message || ''); return { space: m?.[1] || '', text: (l.message || '').slice(m?.[0].length || 0) }; }
function visible() {
  const q = $('#search').value.trim().toLowerCase(), digits = q.replace(/\D/g, '');
  return leads.filter(l => (show === 'All' || l.status === show) && (!q || [l.name, l.email, l.phone, l.service, l.message].join(' ').toLowerCase().includes(q) || (digits.length > 3 && (l.phone || '').replace(/\D/g, '').includes(digits))));
}
function draw() {
  $('#tabs').replaceChildren(...['All', ...STATUSES].map(s => {
    const b = make('button', { type: 'button' }, make('b', { textContent: s === 'All' ? leads.length : leads.filter(l => l.status === s).length }), s === 'All' ? 'All leads' : s);
    b.dataset.show = s; b.setAttribute('aria-pressed', s === show); return b;
  }));
  const some = visible();
  $('#say').textContent = some.length ? `${some.length} ${some.length === 1 ? 'lead' : 'leads'}, newest first` : leads.length ? 'No leads match.' : 'No leads yet. New estimate requests from sahig.ca will show here.';
  $('#export').disabled = !some.length;
  $('#list').replaceChildren(...some.map(l => {
    const { space, text } = split(l), pick = make('select');
    for (const s of new Set([...STATUSES, l.status])) pick.append(make('option', { value: s, textContent: s, selected: s === l.status }));
    pick.dataset.id = l.id;
    return make('li', { className: l.status === 'New' ? 'new' : '' },
      make('div', {}, make('h2', { textContent: l.name }), make('time', { dateTime: l.created_at, textContent: when(l.created_at) }),
        make('a', { href: `tel:${(l.phone || '').replace(/[^\d+]/g, '')}`, textContent: l.phone }), make('a', { href: `mailto:${encodeURIComponent(l.email || '').replace('%40', '@')}`, textContent: l.email })),
      make('div', {}, make('p', { className: 'need', textContent: [l.service, space].filter(Boolean).join(', ') }), make('p', { className: 'via', textContent: `Prefers ${/mail/i.test(l.contact_method) ? 'email' : 'a phone call'}` }), make('p', { className: 'text', textContent: text || 'No details given.' })),
      make('label', { textContent: 'Status' }, pick));
  }));
}
async function load() {
  $('#refresh').disabled = true;
  try {
    const d = await api('GET', 'leads');
    leads = d.leads; $('#recipients').value = d.recipients.join(', ');
    $('#notice').textContent = d.notice; $('#notice').hidden = !d.notice;
    door(false); draw();
  } catch (e) {
    // Signed in, but the leads could not be read: say so instead of showing an empty list.
    if ($('#signin').hidden) { door(false); $('#say').textContent = e.message; }
  }
  $('#refresh').disabled = false;
}

$('#login').addEventListener('submit', async e => {
  e.preventDefault(); const say = $('#login .say'); say.textContent = '';
  try { await api('POST', 'session', { password: $('#password').value }); $('#password').value = ''; $('#signin').hidden = true; load(); }
  catch (err) { say.textContent = err.message; }
});
$('#out').addEventListener('click', async () => { try { await api('DELETE', 'session'); door(true); } catch (e) { $('#say').textContent = e.message; } });
$('#refresh').addEventListener('click', load);
$('#search').addEventListener('input', draw);
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { show = b.dataset.show; draw(); $(`#tabs [data-show=${show}]`).focus(); } });
$('#list').addEventListener('change', async e => {
  const pick = e.target.closest('select'), lead = leads.find(l => String(l.id) === pick.dataset.id), before = lead.status;
  pick.disabled = true;
  try { await api('PATCH', `leads/${encodeURIComponent(lead.id)}`, { status: pick.value }); lead.status = pick.value; draw(); $('#say').textContent = `${lead.name} moved to ${lead.status}.`; }
  catch (err) { pick.value = before; pick.disabled = false; $('#say').textContent = err.message; }
});
$('#routing').addEventListener('submit', async e => {
  e.preventDefault(); const say = $('#routing .say');
  try { const d = await api('PUT', 'recipients', { recipients: $('#recipients').value }); $('#recipients').value = d.recipients.join(', '); say.textContent = 'Saved.'; }
  catch (err) { say.textContent = err.message; }
});
$('#export').addEventListener('click', () => {
  // A leading = or @ would run as a formula in a spreadsheet, so those cells are marked as text.
  const cell = v => { v = String(v ?? ''); if (/^[=@\t\r]/.test(v) || (/^[+-]/.test(v) && !/^\+?[\d\s().-]+$/.test(v))) v = `'${v}`; return `"${v.replace(/"/g, '""')}"`; };
  const rows = [['Date', 'Name', 'Phone', 'Email', 'Needs', 'Space', 'Contact by', 'Project', 'Status'], ...visible().map(l => { const { space, text } = split(l); return [when(l.created_at), l.name, l.phone, l.email, l.service, space, l.contact_method, text, l.status]; })];
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  make('a', { href: url, download: `sahig-leads-${new Date().toLocaleDateString('en-CA')}.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
});
load();
