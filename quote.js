// The estimate form, on the homepage, /book and /property-managers-realtors, and the bid form on /invite-to-bid/form.
const $ = s => document.querySelector(s);
// Photos for the estimate form. Each is made smaller here first, which also drops the location a phone hides in the file.
const picker = $('#q-files'), shots = $('#q-photos ul'), photoHint = $('#q-hint'), hintText = photoHint.textContent;
let picked = [], reading = Promise.resolve();
async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); img.close();
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .82)); if (!blob) throw new Error('No picture'); return blob;
}
function showShots() {
  shots.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
  shots.hidden = !picked.length; photoHint.textContent = picked.length ? `${picked.length} of 6 photos added. Only our team can see them.` : hintText;
  shots.replaceChildren(...picked.map((p, i) => {
    const li = document.createElement('li'), img = new Image(), x = document.createElement('button');
    img.src = URL.createObjectURL(p); img.alt = `Photo ${i + 1}`; x.type = 'button'; x.textContent = '\u00d7'; x.setAttribute('aria-label', `Remove photo ${i + 1}`);
    x.addEventListener('click', () => { picked = picked.filter(q => q !== p); showShots(); picker.focus(); }); li.append(img, x); return li;
  }));
}
picker.addEventListener('change', () => {
  const chosen = [...picker.files]; picker.value = '';
  reading = reading.then(async () => {
    let bad = 0, extra = 0; photoHint.textContent = 'Getting your photos ready...';
    for (const f of chosen) { if (picked.length >= 6) { extra++; continue; } try { picked.push(await shrink(f)); } catch { bad++; } }
    showShots();
    const trouble = [bad && `${bad === 1 ? 'One file' : `${bad} files`} could not be opened. Try a JPG or PNG.`, extra && 'You can add up to 6 photos.'].filter(Boolean).join(' ');
    if (trouble) photoHint.textContent = trouble;
  });
});
async function sendPhoto(blob, number, pass) {
  for (let i = 0; i < 2; i++) try { if ((await fetch(`/api/leads/photos/${number}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Photo-Pass': pass }, body: blob })).ok) return true; } catch {}
  return false;
}
const form = $('#quote'), parts = [...form.querySelectorAll('.part')], small = matchMedia('(max-width:700px)');
// A button on another page can fill in the first answers: /book?space=Commercial or /book?service=Flooring&details=...
const asked = new URLSearchParams(location.search), space = [...form.querySelectorAll('[name=space]')].find(i => i.value === asked.get('space')), service = form.elements.service;
if (space) space.checked = true;
if (service && [...service.options].some(o => o.text === asked.get('service'))) service.value = asked.get('service');
if (asked.get('details')) form.elements.details.value = asked.get('details').slice(0, 1000);
// Computers show the whole form at once. Phones show one short part at a time.
const button = form.querySelector('.go'), next = document.createElement('button'), back = document.createElement('button'), count = document.createElement('p');
let at = 0;
Object.assign(next, { type: 'submit', className: 'btn big go onward', textContent: 'Next' }); Object.assign(back, { type: 'button', className: 'back', textContent: 'Back' }); count.className = 'count'; count.tabIndex = -1;
button.before(back, next); form.prepend(count);
function showPart(n, move) {
  const paged = form.noValidate = small.matches, last = n === parts.length - 1;
  at = n; parts.forEach((p, i) => { p.hidden = paged && i !== n; });
  count.hidden = !paged; count.textContent = `Step ${n + 1} of ${parts.length}: ${parts[n].querySelector('.name').textContent}`; form.classList.toggle('paged', paged); count.style.setProperty('--done', (n + 1) / parts.length);
  next.hidden = !paged || last; back.hidden = !paged || !n; button.hidden = paged && !last; form.querySelector('.fine').hidden = paged && !last;
  if (move) { $('#sent').textContent = ''; count.focus({ preventScroll: true }); form.scrollIntoView({ block: 'start', behavior: 'instant' }); }
}
const filled = part => [...part.querySelectorAll('input,select,textarea')].every(f => f.reportValidity());
back.addEventListener('click', () => showPart(at - 1, true));
small.addEventListener('change', () => showPart(at));
showPart(0);
form.addEventListener('submit', async e => {
  e.preventDefault();
  const say = $('#sent');
  if (form.noValidate) {
    if (!filled(parts[at])) return;
    if (at < parts.length - 1) return showPart(at + 1, true);
    const gap = parts.findIndex(p => p.querySelector(':invalid'));
    if (gap >= 0) { showPart(gap, true); filled(parts[gap]); return; }
  }
  if (/claude/.test(location.hostname)) { say.textContent = 'This is a preview, so nothing was sent. On the live site this goes to the Sahig lead center.'; return; }
  button.disabled = true; say.textContent = 'Sending...';
  try {
    await reading;
    const mine = picked, fields = new FormData(form);
    const res = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(fields), ...(fields.has('work') && { work: fields.getAll('work') }), photos: mine.length }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      // The request is safe now. A photo that fails never makes it look lost.
      let missed = 0;
      for (const [i, p] of mine.entries()) { say.textContent = `Sending photo ${i + 1} of ${mine.length}...`; if (!data.photoPass || !await sendPhoto(p, i + 1, data.photoPass)) missed++; }
      form.reset(); picked = []; showShots(); form.classList.add('done');
      say.textContent = (form.dataset.thanks || 'Thank you. We have your request and will contact you to set up a visit.') + (missed ? ` ${missed === mine.length ? 'Your photos' : `${missed} of your photos`} did not come through. You can email them to admin@sahig.ca.` : '');
      form.scrollIntoView({ block: small.matches ? 'start' : 'nearest', behavior: 'instant' }); say.focus({ preventScroll: true });
    } else say.textContent = `${data.message || 'Your request did not go through.'} You can also call (778) 956-7287.`;
  } catch { say.textContent = 'Your request did not go through. Please try again, or call (778) 956-7287.'; }
  button.disabled = false;
});
