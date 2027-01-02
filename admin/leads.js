const $ = s => document.querySelector(s);
const STATUSES = ['New', 'Contacted', 'Ongoing', 'Completed'];
// The current list is every lead that is not completed. Completed leads stay under their own tab.
const CURRENT = 'Current', inTab = (l, tab) => tab === CURRENT ? l.status !== 'Completed' : l.status === tab;
let managers = [], sent = {}, photos = {};
let leads = [], show = CURRENT;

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
  if (closed) { $('#ask').close(); $('#send').close(); leads = []; managers = []; sent = {}; photos = {}; $('#photo').close(); $('#photo img').removeAttribute('src'); $('#list').replaceChildren(); $('#password').focus(); }
}
function make(tag, props = {}, ...kids) { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }

const when = v => new Date(v).toLocaleString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
// The form puts the business or the kind of space at the start of the message. No mark means Design and Construction.
function split(l) {
  const m = /^\[(Residential|Commercial|Sahig Delivery|Bid invitation)\]\s*/.exec(l.message || ''), delivery = m?.[1] === 'Sahig Delivery', bid = m?.[1] === 'Bid invitation';
  return { bid, space: delivery || bid ? '' : m?.[1] || '', business: delivery ? 'Delivery' : 'Construction', text: (l.message || '').slice(m?.[0].length || 0) };
}
const BUSINESS = { Construction: 'Design and Construction', Delivery: 'Delivery and Moving' };
const picked = () => { const b = $('#business').value; return b === 'Bid' ? leads.filter(l => split(l).bid) : b ? leads.filter(l => split(l).business === b) : leads; };
const photoLink = n => `/api/admin/photos/${encodeURIComponent(n)}`;
function gallery(l) {
  return make('div', { className: 'photos' }, ...photos[l.id].map((n, i) => {
    const b = make('button', { type: 'button' }, make('img', { src: photoLink(n), alt: `Photo ${i + 1} from ${l.name}`, loading: 'lazy' })); b.dataset.photo = n; return b;
  }));
}
function visible(tab = show) {
  const q = $('#search').value.trim().toLowerCase(), digits = q.replace(/\D/g, '');
  return picked().filter(l => inTab(l, tab) && (!q || [l.name, l.email, l.phone, l.service, l.message, ...(sent[l.id] || []).flatMap(s => [s.name, s.notes])].join(' ').toLowerCase().includes(q) || (digits.length > 3 && (l.phone || '').replace(/\D/g, '').includes(digits))));
}
function draw() {
  $('#tabs').replaceChildren(...[CURRENT, ...STATUSES].map(s => {
    const b = make('button', { type: 'button' }, make('b', { textContent: picked().filter(l => inTab(l, s)).length }), s === CURRENT ? 'Current leads' : s);
    b.dataset.show = s; b.setAttribute('aria-pressed', s === show); return b;
  }));
  const some = visible();
  $('#say').textContent = some.length ? `${some.length} ${some.length === 1 ? 'lead' : 'leads'}, newest first` : leads.length ? 'No leads here.' : 'No leads yet. New estimate requests from sahig.ca will show here.';
  const done = show !== 'Completed' && $('#search').value.trim() ? visible('Completed').length : 0;
  if (done) $('#say').textContent += ` ${done} more under Completed.`;
  $('#export').disabled = !some.length;
  $('#list').replaceChildren(...some.map(l => {
    const { bid, space, business, text } = split(l), pick = make('select');
    for (const s of new Set([...STATUSES, l.status])) pick.append(make('option', { value: s, textContent: s, selected: s === l.status }));
    pick.dataset.id = l.id;
    const hand = make('button', { type: 'button', className: 'send', textContent: sent[l.id]?.length ? 'Send again' : 'Send to manager' });
    hand.dataset.id = l.id; hand.setAttribute('aria-label', `Send ${l.name} to a project manager`);
    const gone = make('button', { type: 'button', className: 'remove', textContent: 'Remove' });
    gone.dataset.id = l.id; gone.setAttribute('aria-label', `Remove ${l.name}`);
    return make('li', { className: l.status === 'New' ? 'new' : '' },
      make('div', {}, make('p', { className: `firm ${bid ? 'bid' : business.toLowerCase()}`, textContent: bid ? 'Bid invitation' : BUSINESS[business] }), make('h2', { textContent: l.name }), make('time', { dateTime: l.created_at, textContent: when(l.created_at) }),
        make('a', { href: `tel:${(l.phone || '').replace(/[^\d+]/g, '')}`, textContent: l.phone }), l.email ? make('a', { href: `mailto:${encodeURIComponent(l.email).replace('%40', '@')}`, textContent: l.email }) : make('p', { className: 'via', textContent: 'No email given' })),
      make('div', {}, make('p', { className: 'need', textContent: bid ? 'Wants our bid' : [l.service, space].filter(Boolean).join(', ') }), make('p', { className: 'via', textContent: `Prefers ${/mail/i.test(l.contact_method) ? 'email' : 'a phone call'}` }), make('p', { className: 'text', textContent: text || 'No details given.' }), ...(photos[l.id] ? [gallery(l)] : []), ...(sent[l.id] || []).map(s => make('div', { className: 'sent' },
        make('b', { textContent: s.by === 'app' ? `Assigned to ${s.name}` : `Sent to ${s.name}` }), make('br'), make('small', { textContent: `${when(s.at)}${s.by === 'app' ? ', from your email app' : ''}` }), ...(s.notes ? [make('p', { textContent: s.notes })] : [])))),
      make('div', {}, make('label', { textContent: 'Status' }, pick), hand, gone));
  }));
}
async function load() {
  $('#refresh').disabled = true;
  try {
    const d = await api('GET', 'leads');
    leads = d.leads; managers = d.managers; sent = d.sent; photos = d.photos; drawTeam();
    $('#setup').hidden = !d.setup; $('#team form').hidden = !!d.setup;
    if (d.setup) { $('#setup pre').textContent = d.setup.sql; $('#setup a').href = d.setup.link; } $('#recipients').value = d.recipients.join(', ');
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
$('#business').addEventListener('change', draw);
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { show = b.dataset.show; draw(); $(`#tabs [data-show=${show}]`).focus(); } });
$('#list').addEventListener('change', async e => {
  const pick = e.target.closest('select'), lead = leads.find(l => String(l.id) === pick.dataset.id), before = lead.status;
  pick.disabled = true;
  try { await api('PATCH', `leads/${encodeURIComponent(lead.id)}`, { status: pick.value }); lead.status = pick.value; draw(); $('#say').textContent = `${lead.name} moved to ${lead.status}.`; $('#say').focus(); }
  catch (err) { pick.value = before; pick.disabled = false; $('#say').textContent = err.message; }
});
// Project managers, and sending a lead to one of them.
function drawTeam() {
  $('#team ul').replaceChildren(...managers.map(m => {
    const b = make('button', { type: 'button', textContent: 'Remove' }); b.dataset.email = m.email; b.setAttribute('aria-label', `Remove ${m.name} from project managers`);
    return make('li', {}, make('span', {}, m.name, make('small', { textContent: m.email })), b);
  }));
}
$('#team form').addEventListener('submit', async e => {
  e.preventDefault(); const say = $('#team .say'), form = e.currentTarget;
  try { managers = (await api('POST', 'managers', { name: $('#m-name').value, email: $('#m-email').value })).managers; form.reset(); drawTeam(); say.textContent = 'Added.'; }
  catch (err) { say.textContent = err.message; }
});
$('#setup button').addEventListener('click', async e => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText($('#setup pre').textContent); b.textContent = 'Copied'; }
  catch { getSelection().selectAllChildren($('#setup pre')); b.textContent = 'Selected. Press Ctrl+C'; }
  setTimeout(() => { b.textContent = 'Copy'; }, 4000);
});
$('#team ul').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; b.disabled = true;
  try { managers = (await api('DELETE', `managers/${encodeURIComponent(b.dataset.email)}`)).managers; drawTeam(); $('#team .say').textContent = 'Removed from this list. Leads already sent stay as they are.'; }
  catch (err) { b.disabled = false; $('#team .say').textContent = err.message; }
});
const send = $('#send'), sendSay = send.querySelector('.say'); let sending = null;
const pickSomeone = () => { const add = $('#who').value === ''; $('#someone').hidden = !add; $('#new-name').required = $('#new-email').required = add; };
function fillWho(email) {
  $('#who').replaceChildren(...managers.map(m => make('option', { value: m.email, textContent: m.name })), make('option', { value: '', textContent: 'Add someone new' }));
  $('#who').value = managers.some(m => m.email === email) ? email : managers[0]?.email || ''; pickSomeone();
}
$('#who').addEventListener('change', pickSomeone);
$('#list').addEventListener('click', e => {
  const b = e.target.closest('.send'); if (!b) return;
  sending = leads.find(l => String(l.id) === b.dataset.id);
  $('#send-form').reset(); fillWho(sent[sending.id]?.[0]?.email); sendSay.textContent = '';
  const count = photos[sending.id]?.length;
  $('#send .hint').textContent = `The lead's contact details and project are included.${count ? ` Send email also attaches the ${count === 1 ? 'photo' : `${count} photos`}. Your own email app cannot.` : ''}`;
  $('#send-title').textContent = `Send ${sending.name} to a project manager`; send.showModal();
});
$('#cancel').addEventListener('click', () => send.close());
// Email apps cut off very long links, so long text is shortened to fit.
function appLink(l, m, notes) {
  const { space, business, text } = split(l), fit = (v, max) => { let s = v; while (encodeURIComponent(s).length > max) s = [...s].slice(0, -20).join(''); return s === v ? v : `${s.trim()}...`; };
  const body = [`Hi ${m.name}, please look after this lead.`, notes && `Notes:\n${fit(notes, 1000)}`, [`Business: Sahig ${BUSINESS[business]}`, `Name: ${l.name}`, `Phone: ${l.phone}`, `Email: ${l.email || 'Not given'}`, `Needs: ${[l.service, space].filter(Boolean).join(', ')}`, `Prefers: ${/mail/i.test(l.contact_method) ? 'email' : 'a phone call'}`].join('\n'), `${business === 'Delivery' ? 'Job' : 'Project'}:\n${fit(text || 'No details given.', 500)}`].filter(Boolean).join('\n\n');
  return `mailto:${encodeURIComponent(m.email).replace('%40', '@')}?subject=${encodeURIComponent(`${business === 'Delivery' ? 'Sahig Delivery lead' : 'Lead'} for you: ${l.name}, ${l.service}`)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
}
async function handOver(by) {
  if (!$('#send-form').reportValidity()) return;
  const lead = sending, notes = $('#notes').value.trim(), buttons = send.querySelectorAll('button');
  buttons.forEach(b => b.disabled = true); sendSay.textContent = by === 'email' ? 'Sending...' : '';
  try {
    const m = managers.find(x => x.email === $('#who').value) || { name: $('#new-name').value.trim(), email: $('#new-email').value.trim() };
    const d = await api('POST', `leads/${encodeURIComponent(lead.id)}/send`, { ...m, notes, by });
    sent[lead.id] = d.sent; if (d.managers && !d.warning) { managers = d.managers; drawTeam(); }
    send.close(); draw(); $('#say').textContent = by === 'email' ? `Sent to ${m.name}.` : `Assigned to ${m.name}. Your email app should open. Press send there.`; if (d.warning) $('#say').textContent += ` ${d.warning}`; $('#say').focus();
    if (by === 'app') {
      const link = appLink(lead, m, notes);
      if (/\.\.\.(%0D|$)/.test(link)) $('#say').textContent += ' Long text was shortened to fit, so check it first.';
      location.href = link;
    }
  } catch (err) { sendSay.textContent = err.message; }
  buttons.forEach(b => b.disabled = false);
}
$('#send-form').addEventListener('submit', e => { e.preventDefault(); handOver('email'); });
$('#own').addEventListener('click', () => handOver('app'));
$('#list').addEventListener('click', e => {
  const b = e.target.closest('[data-photo]'); if (!b) return;
  const big = $('#photo img'); big.src = photoLink(b.dataset.photo); big.alt = b.firstChild.alt; $('#photo a').href = big.src; $('#photo').showModal();
});
$('#photo').addEventListener('click', e => { if (!e.target.closest('a')) $('#photo').close(); });
const ask = $('#ask'); let asked = null;
$('#list').addEventListener('click', e => {
  const b = e.target.closest('.remove'); if (!b) return;
  asked = leads.find(l => String(l.id) === b.dataset.id);
  $('#ask-title').textContent = `Remove ${asked.name}?`; ask.querySelector('.say').textContent = ''; ask.showModal(); $('#keep').focus();
});
$('#keep').addEventListener('click', () => ask.close());
$('#erase').addEventListener('click', async e => {
  const lead = asked, button = e.currentTarget; button.disabled = true;
  try { await api('DELETE', `leads/${encodeURIComponent(lead.id)}`); leads = leads.filter(l => l !== lead); ask.close(); draw(); $('#say').textContent = `${lead.name} was removed.`; $('#say').focus(); }
  catch (err) { ask.querySelector('.say').textContent = err.message; }
  button.disabled = false;
});
$('#routing').addEventListener('submit', async e => {
  e.preventDefault(); const say = $('#routing .say');
  try { const d = await api('PUT', 'recipients', { recipients: $('#recipients').value }); $('#recipients').value = d.recipients.join(', '); say.textContent = 'Saved.'; }
  catch (err) { say.textContent = err.message; }
});
$('#export').addEventListener('click', () => {
  // A leading = or @ would run as a formula in a spreadsheet, so those cells are marked as text.
  const cell = v => { v = String(v ?? ''); if (/^[=@\t\r]/.test(v) || (/^[+-]/.test(v) && !/^\+?[\d\s().-]+$/.test(v))) v = `'${v}`; return `"${v.replace(/"/g, '""')}"`; };
  const rows = [['Business', 'Date', 'Name', 'Phone', 'Email', 'Needs', 'Space', 'Contact by', 'Project', 'Status', 'Project manager', 'Notes'], ...visible().map(l => { const { space, business, text } = split(l); return [BUSINESS[business], when(l.created_at), l.name, l.phone, l.email, l.service, space, l.contact_method, text, l.status, sent[l.id]?.[0]?.name, sent[l.id]?.[0]?.notes]; })];
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  make('a', { href: url, download: `sahig-leads-${new Date().toLocaleDateString('en-CA')}.csv` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
});
load();
