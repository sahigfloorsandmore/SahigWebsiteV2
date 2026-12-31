// Page behaviour. Everything readable is already in the HTML; this adds the 3D home.
const $ = s => document.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const steps = [...document.querySelectorAll('.step')];
const canvas = $('#room'), rest = $('#rest');
let room = null, target = 0, shown = 0, running = false, last = 0;

// Each step holds its stage while it is centred, then hands over to the next.
function progress() {
  const mid = innerHeight / 2, c = steps.map(s => s.getBoundingClientRect().bottom - mid);
  if (c[0] >= mid) return 0;
  for (let i = 0; i < c.length - 1; i++) if (c[i + 1] > mid) {
    const t = (mid - c[i]) / (c[i + 1] - c[i]);
    return i + Math.min(1, Math.max(0, (t - 0.1) / 0.8));
  }
  return steps.length - 1;
}
function paintPage(v) { document.body.classList.toggle('blue', v < 1.5); }
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  shown += (target - shown) * (reduced ? 1 : 1 - Math.exp(-dt * 7));
  if (Math.abs(target - shown) < 0.0008) shown = target;
  const s = room.state;
  s.px += (aimX - s.px) * 0.07; s.py += (aimY - s.py) * 0.07;
  const busy = room.step(dt);
  s.p = Math.min(4, reduced ? Math.round(shown) : shown); s.view = shown;
  if (!fadePhoto(shown)) room.draw();
  const covered = rest.getBoundingClientRect().top <= 0;
  running = !covered && !document.hidden && (busy || shown !== target || Math.abs(aimX - s.px) + Math.abs(aimY - s.py) > 0.002);
  if (running) requestAnimationFrame(frame);
}
function wake() { if (room && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
let aimX = 0, aimY = 0;
const keep = $('#keep'), story = $('#story');
function onScroll() {
  target = progress(); paintPage(target); wake();
  const b = story.getBoundingClientRect(), last = steps.length - 1;
  keep.classList.toggle('up', b.top < innerHeight * 0.35 && target < last - 0.5);
  keep.style.setProperty('--done', Math.min(1, Math.max(0, -b.top) / (b.height - innerHeight * 2)));
}
addEventListener('scroll', onScroll, { passive: true });
document.addEventListener('visibilitychange', wake);
if (!reduced && matchMedia('(hover: hover)').matches) addEventListener('pointermove', e => { aimX = e.clientX / innerWidth * 2 - 1; aimY = e.clientY / innerHeight * 2 - 1; wake(); }, { passive: true });
onScroll();

// Hero: the drawing wipes away once, then the handle is yours to drag.
const hero = $('#hero'), wipe = $('#wipe'), pic = $('.pic');
function setWipe(v) { v = Math.round(Math.min(96, Math.max(4, v)) * 10) / 10; hero.classList.remove('sweep'); hero.style.setProperty('--at', v + '%'); wipe.setAttribute('aria-valuenow', Math.round(v)); }
if (!reduced) hero.classList.add('sweep');
let dragging = false;
wipe.addEventListener('pointerdown', e => { dragging = true; e.preventDefault(); wipe.focus({ preventScroll: true }); wipe.setPointerCapture(e.pointerId); });
for (const end of ['pointerup', 'pointercancel']) wipe.addEventListener(end, () => { dragging = false; });
wipe.addEventListener('pointermove', e => { if (dragging) { const b = pic.getBoundingClientRect(); setWipe((e.clientX - b.x) / b.width * 100); } });
wipe.addEventListener('keydown', e => { const d = { ArrowLeft: -4, ArrowDown: -4, ArrowRight: 4, ArrowUp: 4 }[e.key]; if (d) { e.preventDefault(); setWipe(+wipe.getAttribute('aria-valuenow') + d); } });

// Sections rise as they arrive, the photo band drifts, and phones get a call bar between the hero and the form.
if (!reduced) {
  const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.classList.add('rose'); e.target.classList.remove('rise', 'wait'); } }), { threshold: .12 });
  document.querySelectorAll('#spaces article>div,#projects .head h2,.about,#start>div,#areas h2,#quote,.split>div').forEach(e => { e.classList.add('rise'); seen.observe(e); });
  $('#map').classList.add('wait'); seen.observe($('#map'));
  const band = $('#start');
  addEventListener('scroll', () => { const b = band.getBoundingClientRect(); if (b.top < innerHeight && b.bottom > 0) band.style.setProperty('--drift', (b.top + b.height / 2 - innerHeight / 2) * -.07 + 'px'); }, { passive: true });
}
const bar = $('#bar'), hide = new Set([hero]);
const barWatch = new IntersectionObserver(es => { es.forEach(e => e.isIntersecting ? hide.add(e.target) : hide.delete(e.target)); bar.classList.toggle('up', !hide.size); document.body.classList.toggle('barred', !hide.size); });
barWatch.observe(hero); barWatch.observe($('#story')); barWatch.observe($('#estimate'));
document.querySelectorAll('[data-space]').forEach(a => a.addEventListener('click', () => { $(`#q-space [value=${a.dataset.space}]`).checked = true; }));

let floor = 'hardwood', cabinet = '#30363d';

// The finishes step swaps the 3D for photo-real rooms. Each room has one image per cabinet colour and one cut-out per floor.
const colours = ['charcoal', 'white', 'blue', 'sage'];
const rooms = {
  kitchen: { cabinets: 'Cabinets', service: 'Kitchen remodel', say: (c, f) => `I like ${c} cabinets with a ${f} floor for my kitchen.`,
    floors: { hardwood: ['Hardwood', '#b58c62'], laminate: ['Laminate', '#d9c3a1'], lvp: ['Vinyl plank', '#90847a'], tile: ['Tile', '#bdb7ae'] } },
  bathroom: { cabinets: 'Vanity', service: 'Bathroom remodel', say: (c, f) => `I like a ${c} vanity with a ${f} floor for my bathroom.`,
    floors: { stone: ['Stone tile', '#b0a99d'], marble: ['White tile', '#dfdedb'], slate: ['Charcoal tile', '#4a4d51'], lvp: ['Vinyl plank', '#90847a'] } },
  bedroom: { cabinets: 'Wardrobe', service: 'Design and build', say: (c, f) => `I like a ${c} built-in wardrobe with a ${f} floor for my bedroom.`,
    floors: { hardwood: ['Hardwood', '#a88862'], laminate: ['Laminate', '#cbb89f'], lvp: ['Vinyl plank', '#8f8377'], herringbone: ['Herringbone', 'repeating-linear-gradient(45deg,#b8986f 0 5px,#94734c 5px 7px)'] } },
  garage: { cabinets: 'Storage cabinets', service: 'Design and build', say: (c, f) => `I like ${c} storage cabinets with a ${f} floor for my garage.`,
    floors: { concrete: ['Concrete', '#aaa9a6'], flakegrey: ['Grey epoxy', '#8f9295'], flakecharcoal: ['Charcoal epoxy', '#45484c'], flaketan: ['Tan epoxy', '#b3a68f'] } },
};
const photo = $('#photo');
let roomName = 'kitchen', photoReady = false, photoAsked = false, wrote = '';
for (const [name, r] of Object.entries(rooms)) {
  r.chosen = { cabinets: 'charcoal', floors: Object.keys(r.floors)[0] };
  r.box = document.createElement('div'); r.box.dataset.room = name;
  r.stacks = { cabinets: document.createElement('div'), floors: document.createElement('div') };
  r.box.append(r.stacks.cabinets, r.stacks.floors); photo.append(r.box);
}
function picture(name, kind, look) {
  const stack = rooms[name].stacks[kind];
  let img = stack.querySelector(`[data-name=${look}]`);
  if (!img) { img = new Image(); img.alt = ''; img.dataset.name = look; img.src = `photos/${name}-${kind}-${look}.webp`; stack.append(img); }
  return img;
}
async function showLook(name, kind, look) {
  const r = rooms[name]; r.chosen[kind] = look;
  const img = picture(name, kind, look);
  try { await img.decode(); } catch { return; }
  if (r.chosen[kind] === look) for (const i of r.stacks[kind].children) i.classList.toggle('on', i === img);
}
async function showRoom(name) {
  const r = rooms[name];
  await Promise.all([showLook(name, 'cabinets', r.chosen.cabinets), showLook(name, 'floors', r.chosen.floors)]);
  if (name !== roomName || !r.stacks.cabinets.querySelector('.on')) return;
  for (const o of Object.values(rooms)) o.box.classList.toggle('on', o === r);
  photoReady = true; wake();
  for (const c of colours) picture(name, 'cabinets', c);
  for (const f in r.floors) picture(name, 'floors', f);
}
function loadPhoto() { if (!photoAsked) { photoAsked = true; showRoom(roomName); } }
function fadePhoto(v) {
  if (v > 4.2) loadPhoto();
  const t = photoReady ? Math.min(1, Math.max(0, (v - 6.35) / 0.4)) : 0;
  photo.style.opacity = t; return t === 1;
}
$('#room-choice').addEventListener('change', e => {
  roomName = e.target.value; const r = rooms[roomName];
  $('#cabinet-choice legend').textContent = r.cabinets;
  $(`#c-${r.chosen.cabinets}`).checked = true;
  $('#floor-choice').querySelectorAll('label').forEach(l => l.remove());
  for (const [key, [label, swatch]] of Object.entries(r.floors)) {
    const l = document.createElement('label'), input = document.createElement('input'), s = document.createElement('span'), i = document.createElement('i');
    Object.assign(input, { type: 'radio', name: 'floor', id: `f-${key}`, value: key, checked: key === r.chosen.floors });
    i.style.background = swatch; s.append(i, label); l.append(input, s); $('#floor-choice').append(l);
  }
  photoAsked = true; showRoom(roomName);
});
$('#floor-choice').addEventListener('change', e => {
  showLook(roomName, 'floors', e.target.value);
  if (roomName === 'kitchen') { floor = e.target.value; if (room) { room.setFloor(floor); wake(); } }
});
$('#cabinet-choice').addEventListener('change', e => {
  showLook(roomName, 'cabinets', e.target.dataset.look);
  if (roomName === 'kitchen') { cabinet = e.target.value; if (room) { room.setCabinets(cabinet); wake(); } }
});
document.querySelectorAll('[data-service]').forEach(a => a.addEventListener('click', () => { $('#q-service').value = a.dataset.service; }));
$('#ask').addEventListener('click', () => {
  const r = rooms[roomName], d = $('#q-details');
  $('#q-service').value = r.service;
  if (!d.value || d.value === wrote) d.value = wrote = r.say(r.chosen.cabinets, r.floors[r.chosen.floors][0].toLowerCase());
});
// Portfolio: sort by type or room, slide each row, switch stages, and open any photo full screen.
const sorter = $('#sort'), viewer = $('#viewer'), cases = [...document.querySelectorAll('.case')];
const showStage = (box, stage) => { box.querySelectorAll('img[data-stage]').forEach(i => i.classList.toggle('on', i.dataset.stage === stage)); box.querySelectorAll('.stages button').forEach(b => b.setAttribute('aria-pressed', b.dataset.stage === stage)); };
sorter.hidden = false;
sorter.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const want = b.textContent;
  sorter.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  for (const c of cases) {
    const whole = want === 'All work' || want === c.dataset.kind;
    const left = [...c.querySelectorAll('.frame')].filter(f => !(f.hidden = !whole && f.dataset.room !== want));
    c.hidden = !left.length; c.querySelector('.strip').scrollLeft = 0; c.slide?.();
  }
});
for (const c of cases) {
  const strip = c.querySelector('.strip'), arrows = c.querySelector('.arrows'), [back, on] = arrows.children;
  c.slide = () => { const end = strip.scrollWidth - strip.clientWidth; arrows.hidden = end < 8; back.disabled = strip.scrollLeft < 8; on.disabled = strip.scrollLeft > end - 8; };
  arrows.addEventListener('click', e => { const b = e.target.closest('button'); if (b) strip.scrollBy({ left: b.dataset.go * strip.clientWidth * .7, behavior: reduced ? 'auto' : 'smooth' }); });
  strip.addEventListener('scroll', c.slide, { passive: true }); new ResizeObserver(c.slide).observe(strip); c.slide();
}
let viewing = null;
const inView = () => [...document.querySelectorAll('.case:not([hidden]) .frame:not([hidden])')];
function view(f) {
  viewing = f; const img = f.querySelector('img.on'), big = viewer.querySelector('img'), st = f.querySelector('.stages');
  big.src = img.src; big.alt = img.alt; viewer.querySelector('p').textContent = f.querySelector('figcaption').textContent;
  viewer.querySelector('.stages').replaceChildren(...(st ? [...st.children].map(b => b.cloneNode(true)) : []));
}
function turn(d) { const all = inView(); view(all[(all.indexOf(viewing) + d + all.length) % all.length]); }
$('#projects').addEventListener('click', e => {
  const f = e.target.closest('.frame'), s = e.target.closest('.stages button');
  if (s) showStage(f, s.dataset.stage); else if (e.target.closest('.open')) { view(f); viewer.showModal(); }
});
viewer.addEventListener('click', e => {
  const s = e.target.closest('.stages button'), t = e.target.closest('.turn');
  if (s) { const at = s.dataset.stage; showStage(viewing, at); view(viewing); viewer.querySelector(`.stages [data-stage="${at}"]`).focus(); } else if (t) turn(+t.dataset.go); else if (e.target.closest('.shut')) viewer.close();
});
viewer.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) turn(d); });
viewer.addEventListener('close', () => viewing?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' }));

// The live Google map loads on the real site as the form comes near. Previews keep the street sketch, since they block other sites.
const where = $('#where');
if (!/claude|^localhost$/.test(location.hostname)) new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return; io.disconnect();
  const f = document.createElement('iframe'); Object.assign(f, { src: where.dataset.map, title: 'Google map of our office at 31053 Peardonville Rd, Abbotsford', referrerPolicy: 'strict-origin-when-cross-origin' }); where.append(f);
}, { rootMargin: '600px' }).observe(where);

// Services: point at a group or a part of the house and the two light up together. Lines join each group to its pin on wide screens.
const groups = $('.groups'), house = $('#house');
function light(n) {
  if (n) groups.dataset.on = n; else delete groups.dataset.on;
  groups.querySelectorAll('[data-s]').forEach(e => e.classList.toggle('on', e.dataset.s === n));
}
groups.querySelectorAll('article').forEach(e => {
  e.addEventListener('pointerenter', p => p.pointerType === 'mouse' && !openFor && light(e.dataset.s));
  e.addEventListener('pointerleave', p => p.pointerType === 'mouse' && !openFor && light(null));
});
// Pointing at a part of the house shows how that project goes, step by step. A click or a key press keeps the steps open.
let openFor = null, kept = false, soon;
const cards = [...groups.querySelectorAll('.steps')], pins = [...house.querySelectorAll('.pin[role]')];
cards.forEach(c => { c.hidden = true; c.classList.add('live'); c.querySelectorAll('li').forEach((l, i) => l.style.setProperty('--i', i)); });
groups.querySelectorAll('.how').forEach(b => b.hidden = false);
function showSteps(n) {
  openFor = n; if (!n) kept = false;
  cards.forEach(c => c.hidden = c.dataset.for !== n);
  pins.forEach(p => p.setAttribute('aria-expanded', p.closest('[data-s]').dataset.s === n));
  if (n) groups.dataset.steps = n % 2 ? 'l' : 'r'; else delete groups.dataset.steps;
  light(n);
}
function keepSteps(n, read) {
  clearTimeout(soon);
  if (openFor === n && kept) return showSteps(null);
  if (openFor !== n) showSteps(n);
  kept = true;
  const c = cards.find(c => c.dataset.for === n);
  if (read) c.querySelector('h3').focus({ preventScroll: true });
  if (innerWidth <= 1100) c.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
}
house.addEventListener('pointerover', p => {
  const n = p.target.closest('[data-s]')?.dataset.s; clearTimeout(soon);
  if (p.pointerType === 'mouse' && n && n !== openFor && !kept) soon = setTimeout(() => showSteps(n), openFor ? 220 : 90);
});
groups.addEventListener('pointerleave', () => { clearTimeout(soon); if (openFor && !kept) soon = setTimeout(() => showSteps(null), 300); });
groups.addEventListener('pointerover', p => { if (!house.contains(p.target)) clearTimeout(soon); });
house.addEventListener('click', p => { const n = p.target.closest('[data-s]')?.dataset.s; if (n) keepSteps(n); });
house.addEventListener('keydown', k => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); keepSteps(k.target.closest('[data-s]').dataset.s, true); } });
function foldSteps() { const n = openFor, inside = document.activeElement.closest('.steps'); showSteps(null); if (inside) pins.find(p => p.closest('[data-s]').dataset.s === n).focus({ preventScroll: true }); }
groups.addEventListener('click', e => { const b = e.target.closest('.how'); if (b) keepSteps(b.dataset.open, true); else if (e.target.closest('.fold')) foldSteps(); });
groups.addEventListener('keydown', k => { if (k.key === 'Escape' && openFor) foldSteps(); });
function joinPins() {
  const o = groups.getBoundingClientRect(), box = house.getBoundingClientRect(), k = box.width / 880;
  $('#leads').innerHTML = [...groups.querySelectorAll('article')].map(a => {
    const n = a.dataset.s, left = n % 2, r = a.getBoundingClientRect(), c = house.querySelector(`[data-s="${n}"] [data-main] circle`);
    const px = box.x - o.x + c.cx.baseVal.value * k, py = box.y - o.y + c.cy.baseVal.value * k;
    const y = r.y - o.y + a.querySelector('.num').offsetHeight / 2, x = left ? r.right - o.x : r.x - o.x - 10, h = a.querySelector('h3'), g = document.createRange();
    g.selectNodeContents(h); const sx = left ? g.getBoundingClientRect().right - o.x + 10 : x;
    return `<path data-s="${n}" d="M${sx} ${y}H${left ? Math.max(sx, x) + 8 : x - 8}L${px + (left ? -1 : 1) * 27 * k} ${py}"/>`;
  }).join('');
}
joinPins(); new ResizeObserver(joinPins).observe(groups); document.fonts?.ready.then(joinPins);
if (!reduced) {
  groups.classList.add('wait');
  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); groups.classList.add('come'); groups.classList.remove('wait'); setTimeout(() => groups.classList.remove('come'), 2600); } }, { threshold: .2 }).observe(house);
}
// Reviews drift in two rows. Copies fill the loop and are hidden from screen readers; the button lays every review out still.
const wall = $('#wall'), allButton = $('#reviews-all');
function moveReviews(on) {
  wall.querySelectorAll('.copy').forEach(c => c.remove());
  if (on) for (const row of wall.children) {
    const set = row.firstElementChild, half = [set];
    const add = () => { const c = set.cloneNode(true); c.classList.add('copy'); c.setAttribute('aria-hidden', 'true'); row.append(c); return c; };
    const n = Math.max(1, Math.ceil(2600 / (set.children.length * 420)));
    while (half.length < n * 2) half.push(add());
  }
  wall.classList.toggle('moving', on);
  allButton.textContent = on ? 'Show all reviews' : 'Let them move';
}
if (!reduced) {
  allButton.hidden = false; moveReviews(true);
  allButton.addEventListener('click', () => moveReviews(!wall.classList.contains('moving')));
  new IntersectionObserver(([e]) => wall.classList.toggle('away', !e.isIntersecting)).observe(wall);
}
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
$('#quote').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget, say = $('#sent'), button = form.querySelector('.go');
  if (/claude/.test(location.hostname)) { say.textContent = 'This is a preview, so nothing was sent. On the live site this goes to the Sahig lead center.'; return; }
  button.disabled = true; say.textContent = 'Sending...';
  try {
    await reading;
    const mine = picked;
    const res = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), photos: mine.length }) });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      // The request is safe now. A photo that fails never makes it look lost.
      let missed = 0;
      for (const [i, p] of mine.entries()) { say.textContent = `Sending photo ${i + 1} of ${mine.length}...`; if (!data.photoPass || !await sendPhoto(p, i + 1, data.photoPass)) missed++; }
      form.reset(); wrote = ''; picked = []; showShots();
      say.textContent = 'Thank you. We have your request and will contact you to set up a visit.' + (missed ? ` ${missed === mine.length ? 'Your photos' : `${missed} of your photos`} did not come through. You can email them to admin@sahig.ca.` : '');
    } else say.textContent = `${data.message || 'Your request did not go through.'} You can also call (778) 956-7287.`;
  } catch { say.textContent = 'Your request did not go through. Please try again, or call (778) 956-7287.'; }
  button.disabled = false;
});

async function start() {
  try {
    const { createRoom } = await import('./scene.js');
    room = createRoom(canvas, { reduced });
    if (floor !== 'hardwood') room.setFloor(floor);
    room.setCabinets(cabinet);
    shown = target = progress();
    new ResizeObserver(() => { room.resize(); target = progress(); running = false; wake(); }).observe(canvas);
    canvas.classList.add('on'); window.sahigRoom = room; wake();
  } catch (err) { console.warn('3D room unavailable, page works without it:', err); }
}
// Text paints first, then the 3D loads.
if (document.readyState === 'complete') start(); else addEventListener('load', start);
