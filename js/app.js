(() => {
const RM = globalThis.RM, $ = i => document.getElementById(i), KEY = 'raummass.v1';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const { fmt, get, set } = RM;
let projects = [], P = null, A = null, tab = 'room', active = null, three = false, undo = [], last = null, photo = 0, logo = null, intact = true;
let view = { k: 1, x: 0, y: 0 }, cam = { yaw: 0.6, pitch: 0.6, zoom: 1 }, tf = null, toastT, dragging = false;

// ---------- Speichern ----------
try { projects = (JSON.parse(localStorage.getItem(KEY)) || []).flatMap(p => { try { return [RM.clean(p)]; } catch { intact = false; return []; } }); }
catch { intact = false; try { localStorage.setItem(KEY + '.defekt', localStorage.getItem(KEY)); } catch {} }
try { const l = JSON.parse(localStorage.getItem(KEY + '.logo')); if (l && RM.isJpeg(l.data) && l.w > 0 && l.h > 0) logo = l; } catch {}
// Bilder gelöschter Fotos aufräumen, aber nur, wenn alle Projekte lesbar waren
if (intact && projects.length) RM.img.keep(new Set(projects.flatMap(p => p.areas.flatMap(x => x.photos.map(f => f.img))))).catch(() => {});
function save() {
  if (P) P.changed = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(projects)); }
  catch { toast('Speichern nicht möglich. Bitte das Projekt unter „Export“ als Datei sichern.', 6000); }
}
function act(fn) { // einzige Stelle für Änderungen: merkt sich den alten Stand
  undo.push(JSON.stringify(P)); if (undo.length > 60) undo.shift();
  fn(); save(); render();
}
function doUndo() {
  if (!undo.length) return;
  photo = 0; const old = JSON.parse(undo.pop()), i = projects.findIndex(p => p.id === P.id), aid = A?.id;
  projects[i] = P = old; A = P.areas.find(a => a.id === aid) || P.areas[0] || null;
  fixActive(); save(); render();
}
function toast(s, ms = 2600) { const t = $('toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }

// ---------- Laser ----------
const laser = new RM.Laser((type, e) => {
  if (type === 'state') { drawLaser(); if (e === 'on') { toast(laser.name + ' verbunden'); wake(); } }
  if (type === 'log') { const l = $('log'); if (l) { l.textContent = laser.log.join('\n'); l.scrollTop = l.scrollHeight; } }
  if (type === 'data') received(e);
});
let lock; const wake = async () => { try { if (laser.state === 'on' && !document.hidden) lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', wake);
function drawLaser() {
  const b = $('laser'); b.dataset.s = laser.state;
  b.lastElementChild.textContent = { off: 'Laser verbinden', busy: 'Verbinde …', on: 'Laser verbunden' }[laser.state];
  if (P) drawTarget();
}
function received(e) {
  if (e.type === 'error') return toast('Messung fehlgeschlagen. Bitte noch einmal messen.');
  if (e.type !== 'value') return;
  last = e;
  if (e.kind === 'Dauermessung') return P && drawTarget(); // läuft nur mit, setzt kein Maß
  navigator.vibrate?.(40);
  const use = e.isLength && A && active && !$('dlg').open;
  if (A) { A.sheet.unshift({ t: Date.now(), kind: e.kind, value: Math.round(e.value * 1000) / 1000, unit: e.unit, isLength: e.isLength, label: use ? RM.targets(A).find(x => x.path === active)?.label || '' : '' }); A.sheet.length = Math.min(A.sheet.length, 500); }
  if (use) return put(active, e.value);
  if (P) { save(); if (!$('dlg').open) render(); }
}
function put(path, v) {
  v = Math.round(v * 1000) / 1000;
  const t = RM.targets(A).find(x => x.path === path); if (!t) return;
  document.activeElement?.closest?.('#panel') && document.activeElement.blur();
  act(() => { set(A, path, v); active = RM.next(A, path); });
  toast(`${t.label}: ${fmt(v, 3)} m`);
  if (active) showTab(active);
}
async function connect(all) {
  try { await laser.connect(all); $('dlg').open && $('dlg').close(); }
  catch (e) {
    const m = e?.message, st = e?.step;
    if (m === 'nobluetooth') return laserDialog();
    laserDialog(m === 'unknown' ? 'Der Laser ist verbunden, aber ich finde den Kanal für die Messwerte nicht. Kopiere bitte das Protokoll unten und schick es an Claude.'
      : st === 'Auswahl' ? `Es wurde kein Gerät ausgewählt (${m}). Taucht der Laser nicht auf, tippe auf „Alle Geräte zeigen“ und prüfe, ob dein Browser in den Einstellungen Bluetooth benutzen darf.`
      : `Fehler beim Schritt „${st || 'Start'}“: ${m || RM.errText(e)}. Laser aus- und wieder einschalten, Bluetooth am Laser aktivieren und noch einmal verbinden. Hilft das nicht, schick das Protokoll unten an Claude.`);
  }
}
function laserDialog(msg = '') {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  dialog(`<h2>Laser</h2>${msg ? `<p>${esc(msg)}</p>` : ''}
  ${navigator.bluetooth ? `<ol><li>Laser einschalten und am Gerät Bluetooth aktivieren.</li><li>Die Bosch-App auf dem Handy ganz schließen. Der Laser nimmt nur eine Verbindung an.</li><li>Unten verbinden und den Laser in der Liste auswählen.</li></ol>
  <div class="row">${laser.state === 'off' ? '<button class="main" data-do="connect">Verbinden</button><button data-do="connectall">Alle Geräte zeigen</button>' : '<button data-do="disconnect">Trennen</button>'}</div>`
  : `<p><b>Dieser Browser kann kein Bluetooth.</b></p><p>${ios ? 'Öffne diese Seite auf iPhone und iPad in der App „Bluefy“ aus dem App Store.' : 'Öffne diese Seite in Chrome oder Edge.'} Maße kannst du hier trotzdem von Hand eintragen.</p>`}
  <h2>Protokoll <span class="dim">Version ${RM.VERSION}</span></h2><pre id="log">${esc(laser.log.join('\n') || 'Noch keine Daten.')}</pre><div class="row"><button data-do="copylog">Protokoll kopieren</button><button data-do="close">Schließen</button></div>`);
}

// ---------- Projektliste ----------
function renderList() {
  $('list').innerHTML = `<h1>Raummaß</h1><p class="dim">Räume und Bühnen mit dem Laser aufmessen. Alles bleibt auf diesem Gerät. Version ${RM.VERSION}</p>
  <ul class="projects">${[...projects].sort((a, b) => b.changed - a.changed).map(p => `<li><button class="open" data-open="${esc(p.id)}"><b>${esc(p.name)}</b><span class="dim">${p.areas.length} ${p.areas.length === 1 ? 'Bereich' : 'Bereiche'} · ${new Date(p.changed).toLocaleDateString('de-DE')}</span></button><button class="del" data-delp="${esc(p.id)}">Löschen</button></li>`).join('')}</ul>
  <div class="row"><button class="main" data-do="newproject">Neues Projekt</button><button data-do="import">Projektdatei laden</button></div>`;
}
function open(p) { P = p; A = p?.areas[0] || null; undo = []; view = { k: 1, x: 0, y: 0 }; tab = homeTab(); photo = 0; firstActive(); render(); if (p && !A) addDialog(); }
const homeTab = () => !A || A.room ? 'room' : A.stages.length || !A.photos.length ? 'stage' : 'photo';
function firstActive() { active = A ? (RM.targets(A).find(t => get(A, t.path) == null && t.group !== 'place')?.path ?? null) : null; if (A && RM.next(A, '') !== active) active = RM.next(A, ''); }
function fixActive() { if (!A || !RM.targets(A).some(t => t.path === active)) firstActive(); }
function showTab(path) { const t = path.startsWith('stages') ? 'stage' : path.startsWith('objects') ? 'obj' : path.startsWith('photos') ? 'photo' : /openings|roofs/.test(path) ? 'open' : 'room'; if (t !== tab) { tab = t; renderPanel(); } $('panel').querySelector('.f.on')?.scrollIntoView({ block: 'nearest' }); }

// ---------- Arbeitsansicht ----------
function render() {
  $('list').hidden = !!P; $('work').hidden = !P; $('home').hidden = !P; $('title').textContent = P ? P.name : 'Raummaß';
  if (!P) return renderList();
  $('areas').innerHTML = P.areas.map(a => `<button data-area="${esc(a.id)}" aria-current="${a === A}">${esc(a.name)}</button>`).join('') + '<button data-do="add">+ Hinzufügen</button>';
  $('undo').disabled = !undo.length; $('mode').textContent = three ? '2D' : '3D';
  drawTarget(); renderPanel(); draw();
}
function drawTarget() {
  const t = A && RM.targets(A).find(x => x.path === active), on = laser.state === 'on';
  $('target').innerHTML = `<div><small>${t ? (on ? 'Jetzt messen' : 'Als Nächstes') : 'Kein Feld gewählt'}</small><strong>${t ? esc(t.label) : A ? 'Feld antippen, dann messen' : 'Raum oder Bühne hinzufügen'}</strong></div>
  <div class="r">${last ? `<output>${fmt(last.value, last.unit === 'm' ? 3 : 2)} ${last.unit}</output>` : ''}${on ? '<button data-do="fire">Messen</button>' : ''}</div>`;
}
const field = (path, label, std, hint = '') => { const v = get(A, path); return `<div class="f${active === path ? ' on' : ''}"><button data-act="${path}">${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</button><label><input inputmode="decimal" autocomplete="off" data-in="${path}" aria-label="${esc(label)}" value="${v == null ? '' : fmt(v, Math.round(v * 1000) % 10 ? 3 : 2)}" placeholder="${std == null ? '–' : fmt(std)}"></label></div>`; };
const select = (attr, val, opts) => `<select ${attr}>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
function renderPanel() {
  if (tab === 'open' && !A?.room) tab = 'stage';
  if (tab === 'room' && A && !A.room) tab = 'stage';
  $('tabs').innerHTML = [['room', 'Raum'], ['open', 'Öffnungen'], ['stage', 'Bühne'], ['obj', 'Objekte'], ['photo', 'Fotos & Notiz'], ['out', 'Export']].filter(([k]) => A?.room || !['room', 'open'].includes(k)).map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}</button>`).join('');
  $('panel').innerHTML = !A ? '<p>Lege zuerst einen Raum oder eine Bühne an.</p><button class="main" data-do="add">Hinzufügen</button>' : { room: pRoom, open: pOpen, stage: pStage, obj: pObj, photo: pPhoto, out: pOut }[tab]();
  const ts = $('tabs').querySelector('[aria-selected=true]'); if (ts) $('tabs').scrollLeft = ts.offsetLeft - $('tabs').clientWidth / 2 + ts.offsetWidth / 2;
}
function pRoom() {
  const r = A.room, s = RM.solve(r), free = r.corners.some(c => c.free), n = r.walls.length;
  return `<h2>Wände</h2><p class="dim">Von innen im Uhrzeigersinn. ${s.missing ? `Es ${s.missing === 1 ? 'fehlt noch 1 Maß' : `fehlen noch ${s.missing} Maße`}.` : 'Die Form ist vollständig. Weitere Wände dienen zur Kontrolle.'}</p>
  ${r.walls.map((w, i) => field(`room.walls.${i}.len`, `Wand ${i + 1}`, s.lens[i])).join('')}
  ${field('room.height', 'Raumhöhe', null, r.walls.some(w => w.slope) ? 'an der höchsten Stelle' : '')}
  ${r.walls.map((w, i) => w.slope ? pSlope(r, s, i) : '').join('')}
  ${r.walls.every(w => w.slope) ? '' : `<div class="card"><h2>Dachschräge</h2><p class="dim">An welcher Wand ist die Decke niedriger?</p><div class="row">${select('id="sw" aria-label="Wand mit Dachschräge"', '', r.walls.flatMap((w, i) => w.slope ? [] : [[i, 'Wand ' + (i + 1)]]))}<button data-do="slope">Dachschräge hinzufügen</button></div></div>`}
  <label class="opt">Raum ist schief (Ecken nicht 90°)<input type="checkbox" data-skew ${free ? 'checked' : ''}></label>
  ${free ? `<p class="dim">Schiefe Ecken werden über Diagonalen bestimmt. Miss von Ecke zu Ecke, die Buchstaben stehen im Plan.</p>${r.diags.map((d, i) => field(`room.diags.${i}.len`, `Diagonale ${RM.letter(d.a)}–${RM.letter(d.b)}`, RM.dist(s.pts[d.a], s.pts[d.b]))).join('')}
  <div class="row"><button data-do="diag">Diagonale hinzufügen</button>${r.diags.length ? '<button class="del" data-do="undiag">Letzte entfernen</button>' : ''}</div>` : ''}
  <div class="card"><h2>Form ändern</h2><div class="row">${select('id="ew" aria-label="Wand"', active?.startsWith('room.walls.') ? active.split('.')[2] : 0, r.walls.map((_, i) => [i, 'Wand ' + (i + 1)]))}</div>
  <div class="row"><button data-shape="niche">Nische</button><button data-shape="bump">Vorsprung</button><button data-shape="split">Wand teilen</button><button data-shape="remove" ${n < 4 ? 'disabled' : ''}>Ecke am Wandanfang entfernen</button></div>
  <h2>Ecken</h2>${r.corners.map((c, i) => `<div class="opt"><span>Ecke ${RM.letter(i)} <span class="dim">(Wand ${i || n} / ${i + 1})</span></span>${select(`data-corner="${i}" aria-label="Ecke ${RM.letter(i)}"`, c.free ? 'free' : c.turn === 90 ? '90' : c.turn === -90 ? '-90' : 'fix', [['90', '90°'], ['-90', '270° (ragt in den Raum)'], ['free', 'Schief'], ['fix', c.free || Math.abs(c.turn) === 90 ? 'Fester Winkel …' : `Fest: ${fmt(180 - c.turn, 1)}°`]])}</div>`).join('')}</div>
  ${pArea()}`;
}
function pSlope(r, s, i) {
  const q = `room.walls.${i}.slope.`, H = r.height ?? RM.STD.height, k = r.walls[i].slope.knee ?? Math.min(RM.STD.knee, H * 0.4), run = r.walls[i].slope.run ?? RM.STD.run;
  return `<div class="card"><h2>Dachschräge an Wand ${i + 1}</h2>${field(q + 'knee', 'Kniestock', k, 'Wandhöhe bis zur Schräge')}${field(q + 'run', 'Tiefe', run, 'waagerecht von der Wand bis zur geraden Decke oder zum First')}
  <p class="dim">${k >= H ? 'Der Kniestock muss niedriger als die Raumhöhe sein.' : `Neigung ${r.height == null || r.walls[i].slope.knee == null || r.walls[i].slope.run == null ? 'ca. ' : ''}${Math.round(Math.atan((H - k) / run) * 180 / Math.PI)}°`}</p><button class="del" data-dslope="${i}">Schräge entfernen</button></div>`;
}
const pArea = () => `<div class="card"><h2>Bereich</h2><div class="row"><button data-do="rename">Umbenennen</button><button data-do="copyarea">Kopieren</button><button class="del" data-do="delarea">Löschen</button></div></div>`;
function pOpen() {
  const r = A.room, s = RM.solve(r), num = { door: 0, window: 0 };
  return `<div class="row"><button class="main" data-add="door">Tür hinzufügen</button><button data-add="window">Fenster hinzufügen</button>${r.walls.some(w => w.slope) ? '<button data-addroof="skylight">Dachfenster hinzufügen</button><button data-addroof="dormer">Gaube hinzufügen</button>' : ''}</div>
  ${r.walls.some(w => w.slope) ? '' : '<p class="dim">Dachfenster und Gauben erscheinen hier, sobald der Raum eine Dachschräge hat (Reiter „Raum“).</p>'}
  ${r.openings.map((o, i) => { const q = `room.openings.${i}.`, g = RM.openGeo(r, s, o); return `<div class="card"><h2>${o.kind === 'door' ? 'Tür' : 'Fenster'} ${++num[o.kind]}</h2>
  <div class="opt"><span>In</span>${select(`data-owall="${i}" aria-label="Wand"`, o.wall, r.walls.map((_, k) => [k, 'Wand ' + (k + 1)]))}</div>
  ${field(q + 'w', 'Breite', g.w)}${field(q + 'h', 'Höhe', g.h)}${field(q + 'off', 'Abstand links', g.off, 'von innen auf die Wand gesehen')}${o.kind === 'window' ? field(q + 'sill', 'Brüstungshöhe', g.sill) : ''}
  <button class="del" data-delo="${i}">Entfernen</button></div>`; }).join('')}${r.roofs.map((o, i) => pRoof(r, s, o, i)).join('')}`;
}
function pRoof(r, s, o, i) {
  const q = `room.roofs.${i}.`, g = RM.roofGeo(r, s, o), dorm = o.kind === 'dormer';
  return `<div class="card"><h2>${RM.roofName(r, i)}</h2><div class="opt"><span>In der Schräge an</span>${select(`data-rwall="${i}" aria-label="Schräge"`, o.wall, r.walls.flatMap((w, k) => w.slope ? [[k, 'Wand ' + (k + 1)]] : []))}</div>
  ${g ? (dorm ? `<div class="opt"><span>Dachform</span>${select(`data-rform="${i}" aria-label="Dachform"`, o.roof, [['flat', 'Flach'], ['gable', 'Giebel']])}</div>
  ${field(q + 'w', 'Breite', g.w, 'innen')}${field(q + 'h', 'Innenhöhe vorne', g.h, g.gable ? 'Boden bis Decke, an der Seite' : 'Boden bis Decke der Gaube')}${g.gable ? field(q + 'ridge', 'Firsthöhe', g.ridge, 'Boden bis höchste Stelle der Gaube') : ''}${field(q + 'off', 'Abstand links', g.off, 'von innen auf die Schräge gesehen')}${field(q + 'front', 'Abstand zur Wand', g.front, '0, wenn die Gaubenfront auf der Wand steht')}
  ${field(q + 'winW', 'Fenster Breite', null, 'leer lassen, wenn kein Fenster')}${field(q + 'winH', 'Fenster Höhe', null)}${field(q + 'winSill', 'Fenster Brüstung', 0.9)}`
  : `${field(q + 'w', 'Breite', g.w)}${field(q + 'h', 'Länge', g.h, 'entlang der Schräge')}${field(q + 'sill', 'Unterkante', g.sill, 'senkrecht vom Boden')}${field(q + 'off', 'Abstand links', g.off, 'von innen auf die Schräge gesehen')}`) : ''}
  ${g?.ok ? '' : `<p class="bad">${!g ? 'Die Schräge ist ungültig. Bitte Kniestock und Raumhöhe prüfen.' : dorm ? 'So passt die Gaube nicht: Ihre Innenhöhe muss höher sein als die Schräge an der Front.' : 'So liegt das Fenster nicht in der Schräge. Bitte Unterkante und Länge prüfen.'}</p>`}
  <button class="del" data-delr="${i}">Entfernen</button></div>`;
}
function pStage() {
  const sol = A.room && RM.solve(A.room), b = sol && RM.bbox(sol.pts);
  return `${A.stages.map((s, i) => { const q = `stages.${i}.`, g = RM.stageGeo(A, s, sol?.pts), k = RM.podeste(g.w, g.d), cl = A.room?.height != null && !A.room.walls.some(w => w.slope) ? Math.max(0, A.room.height - g.h) : null;
  return `<div class="${i ? 'card' : ''}"><h2>${esc(s.name)}</h2>${field(q + 'w', 'Breite', g.w)}${field(q + 'd', 'Tiefe', g.d)}${field(q + 'h', 'Höhe', g.h)}${field(q + 'clear', 'Lichte Höhe', cl, 'Bühnenboden bis Decke')}
  ${b ? `<p class="dim">Position: im Plan verschieben oder messen.</p>${field(q + 'x', 'Abstand links', g.box[0] - b.x)}${field(q + 'y', 'Abstand oben', g.box[1] - b.y, 'von Wand 1')}<div class="row"><button data-turn="${i}">Um 90° drehen</button><button data-center="${i}">Mittig</button></div>` : ''}
  <label class="opt">In Podeste 2 × 1 m aufteilen<input type="checkbox" data-pod="${i}" ${s.podeste ? 'checked' : ''}></label>
  ${s.podeste ? `<p class="dim">${k.count} Podeste${k.restW > 0.005 ? `, ${fmt(k.restW)} m Rest in der Breite` : ''}${k.restD > 0.005 ? `, ${fmt(k.restD)} m Rest in der Tiefe` : ''}</p>` : ''}
  ${s.stairs.map((t, j) => { const z = RM.stairGeo(s, g, t), p = `${q}stairs.${j}.`; return `<h2>Treppe ${j + 1}</h2><div class="opt"><span>Seite</span>${select(`data-sside="${i}.${j}" aria-label="Seite"`, t.side, Object.entries(RM.SIDES))}</div>
  <div class="opt"><span>Stufen</span>${select(`data-steps="${i}.${j}" aria-label="Stufen"`, t.steps ?? '', [['', `Automatisch (${z.n})`], ...Array.from({ length: 12 }, (_, x) => [x + 1, x + 1])])}</div>${field(p + 'w', 'Breite', z.w)}${field(p + 'off', 'Abstand', z.off, t.side === 'left' || t.side === 'right' ? 'von der Hinterkante' : 'von der linken Bühnenkante im Plan')}<button class="del" data-delst="${i}.${j}">Treppe entfernen</button>`; }).join('')}
  <div class="row"><button data-stair="${i}">Treppe hinzufügen</button><button data-rens="${i}">Umbenennen</button><button class="del" data-dels="${i}">Bühne entfernen</button></div></div>`; }).join('')}
  <div class="row"><button class="${A.stages.length ? '' : 'main'}" data-do="stage">${A.stages.length ? 'Weitere Bühne' : 'Bühne hinzufügen'}</button></div>${A.room ? '' : pArea()}`;
}
function pObj() {
  const sol = A.room && RM.solve(A.room), b = sol ? RM.bbox(sol.pts) : { x: 0, y: 0 };
  return `<div class="row">${select('id="okind" aria-label="Objekt"', 'table', Object.entries(RM.OBJECTS).map(([k, v]) => [k, k === 'box' ? 'Eigenes Objekt' : v[0]]))}<button class="main" data-do="object">Hinzufügen</button></div><p class="dim">Im Plan mit dem Finger verschieben. Auf einer Bühne stehen Objekte in 3D oben drauf.</p>
  ${A.objects.map((o, i) => { const g = RM.objGeo(A, o, sol?.pts), p = `objects.${i}.`; return `<div class="card"><h2>${esc(o.name)}</h2>${active?.startsWith(p) ? `${field(p + 'w', 'Breite', g.w)}${field(p + 'd', 'Tiefe', g.d)}${field(p + 'h', 'Höhe', g.h)}${field(p + 'x', 'Abstand links', Math.max(0, g.box[0] - b.x))}${field(p + 'y', 'Abstand oben', Math.max(0, g.box[1] - b.y), A.room ? 'von Wand 1' : '')}
  <div class="row"><button data-oturn="${i}">Um 45° drehen</button><button data-ocopy="${i}">Duplizieren</button><button data-oname="${i}">Umbenennen</button><button class="del" data-odel="${i}">Entfernen</button></div>` : `<div class="row"><button data-act="${p}w">Bearbeiten</button><span class="dim">${fmt(g.w)} × ${fmt(g.d)} × ${fmt(g.h)} m</span></div>`}</div>`; }).join('')}`;
}
function pPhoto() {
  const f = A.photos[photo];
  return `<h2>Fotos</h2><div class="row"><button class="main" data-do="photo">Foto hinzufügen</button>${A.photos.length > 1 ? select('id="fsel" aria-label="Foto"', photo, A.photos.map((x, i) => [i, x.name])) : ''}</div>
  ${f ? `<p class="dim">Ziehe oben im Foto eine Linie und miss dann die Strecke.</p>${f.marks.map((m, j) => `<div class="mark">${field(`photos.${photo}.marks.${j}.len`, 'Maß ' + (j + 1), null)}<button class="del" data-mdel="${j}" aria-label="Maß ${j + 1} entfernen">✕</button></div>`).join('')}
  <div class="row"><button data-out="photo">Bild sichern</button><button data-do="photoname">Umbenennen</button><button class="del" data-do="photodel">Foto entfernen</button></div>` : '<p class="dim">Mach ein Foto und trage Maße direkt darin ein.</p>'}
  <div class="card"><h2>Notiz</h2><textarea id="note" class="txt" rows="5" maxlength="5000" aria-label="Notiz">${esc(A.note)}</textarea></div>${A.room || A.stages.length ? '' : pArea()}`;
}
function pOut() {
  return `<h2>${esc(A.name)}</h2><dl>${RM.facts(A).map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
  <div class="card"><h2>Plan ausgeben</h2><div class="row"><button class="main" data-out="pdf">PDF, dieser Bereich</button><button data-out="pdfall">PDF, ganzes Projekt</button><button data-out="png">Bild (PNG)</button><button data-out="dxf">CAD (DXF)</button></div><p class="dim">Das PDF enthält Plan, Maße, Notiz und Fotos.</p></div>
  <div class="card"><h2>Eigenes Logo</h2>${logo ? `<img class="logo" src="${logo.data}" alt="Dein Logo">` : '<p class="dim">Erscheint oben rechts auf jeder PDF-Seite.</p>'}<div class="row"><button data-do="logo">${logo ? 'Logo ändern' : 'Logo auswählen'}</button>${logo ? '<button class="del" data-do="nologo">Entfernen</button>' : ''}</div></div>
  <div class="card"><h2>Projekt sichern</h2><p class="dim">Die Projektdatei kannst du auf einem anderen Gerät laden.</p><div class="row"><button data-out="json">Projektdatei sichern</button></div></div>
  <div class="card"><h2>Messwerte in „${esc(A.name)}“</h2><p class="dim">Automatisch gespeichert und dem Feld zugeordnet. Antippen setzt den Wert in das gewählte Feld.</p>${A.sheet.length ? '<div class="row"><button data-out="csv">Tabelle (CSV)</button></div>' : ''}<ul class="vals">${A.sheet.slice(0, 60).map((v, i) => `<li><button data-val="${i}" ${v.isLength && active ? '' : 'disabled'}><span>${esc(v.label || v.kind)}<small>${new Date(v.t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</small></span><b>${fmt(v.value, v.unit === 'm' ? 3 : 2)} ${v.unit}</b></button></li>`).join('') || '<li class="dim">Noch keine.</li>'}</ul></div>`;
}

// ---------- Zeichnen ----------
const cv = $('cv'), ctx = cv.getContext('2d');
function draw() {
  if (!P) return;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1; if (!W || !H) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); tf = null;
  const dark = matchMedia('(prefers-color-scheme: dark)').matches, w = $('warn');
  w.hidden = true;
  if (tab === 'photo' && A?.photos[photo]) return drawPhoto(ctx, W, H);
  if (!A || (!A.room && !A.stages.length && !A.objects.length)) return;
  if (A.room) {
    const s = RM.solve(A.room);
    if (s.dev > 0.01) { w.hidden = false; w.textContent = `Die Maße passen nicht ganz zusammen (bis ${fmt(s.dev * 100, 1)} cm). ${A.room.corners.some(c => c.free) ? 'Bitte Wände und Diagonalen prüfen.' : 'Nachmessen oder „Raum ist schief“ einschalten.'}`; }
  }
  if (three) return RM.draw3d(ctx, W, H, A, cam, dark
    ? { floor: '#2b2f36', wall: '#4a505a', roof: '#8f9bd0', door: '#8a6a4a', window: '#5f8fb5', object: '#7f93a6', objectside: '#5b6c7c', stage: '#c98a35', stageside: '#8f5d1c', stair: '#d9a65e', stairside: '#a5722c', line: '#0f1114' }
    : { floor: '#ecebe6', wall: '#d3d6da', roof: '#8f9bd0', door: '#a98560', window: '#a9d0ea', object: '#dbe5ee', objectside: '#aebdcb', stage: '#ffd08a', stageside: '#d9962f', stair: '#ffe2b5', stairside: '#e0ac5a', line: '#50565f' });
  const pxmm = Math.max(3.6, Math.min(5, W / 110)), top = 14, foot = 62; // unten Platz für die Knöpfe
  let mm = 0.05, P2, b, k; // Schriftgröße hängt vom Maßstab ab, daher zweimal rechnen
  for (let i = 0; i < 3; i++) { P2 = RM.plan(A, { mm, active: active || '' }); b = RM.bounds(P2); k = Math.min((W - 24) / (b.X - b.x), (H - top - foot) / (b.Y - b.y)); mm = pxmm / k; }
  mm = pxmm / (k * view.k); P2 = RM.plan(A, { mm, active: active || '' });
  const cx = (b.x + b.X) / 2, cy = (b.y + b.Y) / 2, z = k * view.k;
  tf = { f: p => [W / 2 + view.x + (p[0] - cx) * z, (H + top - foot) / 2 + view.y + (p[1] - cy) * z], inv: (x, y) => [(x - W / 2 - view.x) / z + cx, (y - (H + top - foot) / 2 - view.y) / z + cy], z, P: P2 };
  RM.drawCanvas(ctx, P2, tf.f, pxmm, dark ? { ...RM.LIGHT, bg: '#1d2025', BODEN: '#2a2e35', SCHRAEGE: '#343a52', GAUBE: '#23272d', FENSTER: '#3f6785', WAND: '#d6d9dd', OEFFNUNG: '#1d2025', ink: '#f1f2f4', MASS: '#a2a9b3', guess: '#8b929c', BUEHNE: '#6b4615', BUEHNE_S: '#f0ab4c', TREPPE: '#523714', OBJEKT: '#43525f', active: '#ff4a68' } : RM.LIGHT);
}
const pics = new Map(); // geladene Bilder
function picture(k) { if (!pics.has(k)) { const i = new Image(); pics.set(k, i); i.onload = draw; RM.img.get(k).then(d => { if (RM.isJpeg(d)) i.src = d; else toast('Dieses Bild fehlt auf diesem Gerät.'); }).catch(() => {}); } return pics.get(k); }
let ptf = null, sketch = null;
function marks(x, f, F, u, act) { // u: Grundgröße der Linien
  x.lineCap = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `600 ${u * 7}px system-ui, Arial`;
  f.marks.concat(sketch && act != null ? [sketch] : []).forEach((m, j) => {
    const a = F(m.a), b = F(m.b), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], t = m.len == null ? String(j + 1) : fmt(m.len) + ' m';
    for (const [col, w] of [['#fff', 2.8], [j === act ? '#e0062e' : '#1c1f24', 1.5]]) { x.strokeStyle = col; x.lineWidth = w * u; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); }
    if (m === sketch) return;
    const w = x.measureText(t).width + u * 5; x.fillStyle = '#fff'; x.fillRect(c[0] - w / 2, c[1] - u * 5, w, u * 10); x.fillStyle = j === act ? '#c20026' : '#1c1f24'; x.fillText(t, ...c);
  });
}
function drawPhoto(x, W, H) {
  const f = A.photos[photo], i = picture(f.img), k = Math.min(W / f.w, (H - 56) / f.h), w = f.w * k, h = f.h * k, ox = (W - w) / 2, oy = (H - 56 - h) / 2;
  ptf = { f: p => [ox + p[0] * w, oy + p[1] * h], inv: p => [(p[0] - ox) / w, (p[1] - oy) / h].map(v => Math.max(0, Math.min(1, v))) };
  if (i.naturalWidth) x.drawImage(i, ox, oy, w, h);
  marks(x, f, ptf.f, 2, active?.startsWith(`photos.${photo}.`) ? +active.split('.')[3] : -1);
}
new ResizeObserver(draw).observe(cv);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', draw);

const segDist = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };
const inPhoto = () => tab === 'photo' && A?.photos[photo] && ptf, geo = (s, pp) => A.objects.includes(s) ? RM.objGeo(A, s, pp) : RM.stageGeo(A, s, pp);
const ptr = new Map(); let start = null;
const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function zoomAt(x, y, f) {
  if (three) { cam.zoom = Math.max(0.4, Math.min(5, cam.zoom * f)); return draw(); }
  const k = Math.max(0.5, Math.min(12, view.k * f)); f = k / view.k; const cx = x - cv.clientWidth / 2, cy = y - (cv.clientHeight - 48) / 2;
  view = { k, x: cx - (cx - view.x) * f, y: cy - (cy - view.y) * f }; draw();
}
cv.addEventListener('pointerdown', e => {
  try { cv.setPointerCapture(e.pointerId); } catch {}
  const p = at(e); ptr.set(e.pointerId, p);
  if (ptr.size === 1) {
    start = { p, moved: false };
    if (inPhoto()) { sketch = { a: ptf.inv(p), b: ptf.inv(p) }; return; }
    if (!three && tf && A) { const w = tf.inv(...p), pp = A.room && RM.solve(A.room).pts; const s = [...A.stages].reverse().find(s => RM.inside(w, RM.stageGeo(A, s, pp).pts));
      const r = 12 / tf.z; // kleine Objekte bekommen eine größere Trefferfläche
      start.obj = [...A.objects].reverse().find(o => { const g = RM.objGeo(A, o, pp); return RM.inside(w, g.pts) || (Math.max(g.box[2], g.box[3]) < 2 * r && Math.hypot(w[0] - g.c[0], w[1] - g.c[1]) < r); });
      start.stage = start.obj || s; start.w = w;
    }
  } else { sketch = null; if (start) { start.stage = null; start.moved = true; } }
});
cv.addEventListener('pointermove', e => {
  if (!ptr.has(e.pointerId) || !start) return;
  const old = ptr.get(e.pointerId), p = at(e);
  if (inPhoto()) { ptr.set(e.pointerId, p); if (sketch) { sketch.b = ptf.inv(p); draw(); } return; }
  if (ptr.size === 2) {
    const o = [...ptr.entries()].find(([i]) => i !== e.pointerId)[1], d0 = Math.hypot(old[0] - o[0], old[1] - o[1]), d1 = Math.hypot(p[0] - o[0], p[1] - o[1]);
    ptr.set(e.pointerId, p); if (d0 > 10) zoomAt((p[0] + o[0]) / 2, (p[1] + o[1]) / 2, d1 / d0); return;
  }
  ptr.set(e.pointerId, p);
  if (!start.moved && Math.hypot(p[0] - start.p[0], p[1] - start.p[1]) < 6) return;
  const first = !start.moved; start.moved = true;
  if (three) { cam.yaw -= (p[0] - old[0]) * 0.01; cam.pitch = Math.max(0.08, Math.min(1.5, cam.pitch + (p[1] - old[1]) * 0.01)); return draw(); }
  const s = start.stage;
  if (s && (A.room || start.obj)) {
    const pp = A.room && RM.solve(A.room).pts, b = pp ? RM.bbox(pp) : { x: 0, y: 0, X: -99, Y: -99 };
    if (first) { undo.push(JSON.stringify(P)); const g = geo(s, pp); start.o = [g.box[0] - b.x, g.box[1] - b.y, g.box[2], g.box[3]]; start.tf = tf; dragging = true; }
    const w = start.tf.inv(...p), snap = (v, len, max) => { for (const t of [0, max - len, (max - len) / 2]) if (Math.abs(v - t) < 10 / start.tf.z) return t; return v; };
    s.x = Math.round(snap(start.o[0] + w[0] - start.w[0], start.o[2], b.X - b.x) * 100) / 100; s.y = Math.round(snap(start.o[1] + w[1] - start.w[1], start.o[3], b.Y - b.y) * 100) / 100;
    return draw();
  }
  view.x += p[0] - old[0]; view.y += p[1] - old[1]; draw();
});
const up = e => {
  if (!ptr.delete(e.pointerId) || ptr.size) return;
  const s = start; start = null;
  if (inPhoto()) {
    const k = sketch, f = A.photos[photo]; sketch = null; if (!k || e.type === 'pointercancel') return draw();
    const a = ptf.f(k.a), b = ptf.f(k.b);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 18) return f.marks.length < 60 && act(() => { f.marks.push({ ...k, len: null }); active = `photos.${photo}.marks.${f.marks.length - 1}.len`; });
    const j = f.marks.findIndex(m => segDist(a, ptf.f(m.a), ptf.f(m.b)) < 24); if (j >= 0) { active = `photos.${photo}.marks.${j}.len`; render(); showTab(active); } return draw();
  }
  if (dragging) { dragging = false; save(); return render(); }
  if (!s || s.moved || three || !tf || e.type === 'pointercancel') return;
  if (s.obj) { active = `objects.${A.objects.indexOf(s.obj)}.w`; tab = 'obj'; return render(); }
  if (s.stage) { const i = A.stages.indexOf(s.stage); active = ['w', 'd', 'h'].map(k => `stages.${i}.${k}`).find(p => get(A, p) == null) || `stages.${i}.w`; tab = 'stage'; return render(); }
  let best = null, bd = 26;
  for (const q of tf.P) if (q.wall != null) { const [a, b] = q.k === 'poly' ? q.pts : q.k === 'line' ? [q.a, q.b] : [q.p, q.p], d = segDist(s.p, tf.f(a), tf.f(b)); if (d < bd) { bd = d; best = q.wall; } }
  if (best != null) { active = `room.walls.${best}.len`; tab = 'room'; render(); showTab(active); }
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(...at(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

// ---------- Ausgabe ----------
async function give(name, data, type) {
  const blob = new Blob([data], { type }), file = new File([blob], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const fname = (s, ext) => s.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/ +/g, '-') + '.' + ext;
const images = async areas => { const o = {}; for (const f of areas.flatMap(x => x.photos)) { const data = await RM.img.get(f.img).catch(() => null); if (RM.isJpeg(data)) o[f.img] = { data, w: f.w, h: f.h }; } return o; };
async function output(kind) {
  const latin = s => Uint8Array.from(s, c => c.charCodeAt(0));
  if (kind === 'json') {
    const im = await images(P.areas); return give(fname(P.name || 'Projekt', 'raummass.json'), JSON.stringify({ ...P, images: Object.fromEntries(Object.entries(im).map(([k, v]) => [k, v.data])) }), 'application/json');
  }
  if (kind === 'csv') {
    const c = s => '"' + String(s).replace(/^[=+@-]/, "'$&").replace(/"/g, '""') + '"';
    return give(fname(A.name, 'csv'), '\ufeffZeit;Feld;Art;Wert;Einheit\r\n' + A.sheet.map(v => [c(new Date(v.t).toLocaleString('de-DE')), c(v.label), c(v.kind), String(v.value).replace('.', ','), v.unit].join(';')).join('\r\n'), 'text/csv');
  }
  if (kind === 'photo') {
    const f = A.photos[photo], i = picture(f.img); if (!i.naturalWidth) return toast('Das Bild wird noch geladen.');
    const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; const x = c.getContext('2d'); x.drawImage(i, 0, 0, f.w, f.h);
    marks(x, f, p => [p[0] * f.w, p[1] * f.h], Math.max(f.w, f.h) / 320); return c.toBlob(b => give(fname(f.name, 'jpg'), b, 'image/jpeg'), 'image/jpeg', 0.9);
  }
  if (['png', 'dxf'].includes(kind) && !A.room && !A.stages.length && !A.objects.length) return toast('Hier gibt es noch keinen Plan.');
  if (kind === 'dxf') return give(fname(A.name, 'dxf'), RM.dxf(A), 'application/dxf');
  if (kind === 'pdf') return give(fname(A.name, 'pdf'), latin(RM.pdf(P, [A], { logo, images: await images([A]) })), 'application/pdf');
  if (kind === 'pdfall') return give(fname(P.name, 'pdf'), latin(RM.pdf(P, P.areas, { logo, images: await images(P.areas) })), 'application/pdf');
  const c = document.createElement('canvas'), W = 2400, px = 14; let mm = 0.05, q, b, k;
  for (let i = 0; i < 3; i++) { q = RM.plan(A, { mm }); b = RM.bounds(q); k = Math.min((W - 160) / (b.X - b.x), 3000 / (b.Y - b.y)); mm = px / k; }
  c.width = W; c.height = Math.ceil((b.Y - b.y) * k + 280); const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#23262b'; x.font = '600 56px system-ui, Arial'; x.fillText(A.name, 80, 100);
  RM.drawCanvas(x, q, p => [(W - (b.X - b.x) * k) / 2 + (p[0] - b.x) * k, 180 + (p[1] - b.y) * k], px);
  c.toBlob(bl => give(fname(A.name, 'png'), bl, 'image/png'), 'image/png');
}

// ---------- Dialoge ----------
let onOk = null;
function dialog(html, ok) { const d = $('dlg'); d.innerHTML = html; onOk = ok; if (!d.open) d.showModal(); }
const ask = (title, val, ok) => { dialog(`<h2>${esc(title)}</h2><input class="txt" id="askv" value="${esc(val)}" maxlength="80"><div class="row"><button class="main" data-do="ok">Übernehmen</button><button data-do="close">Abbrechen</button></div>`, () => { const v = $('askv').value.trim(); if (v) { $('dlg').close(); ok(v); } }); $('askv').select(); };
const confirmBox = (text, yes, ok) => dialog(`<p>${esc(text)}</p><div class="row"><button class="main" data-do="ok">${esc(yes)}</button><button data-do="close">Abbrechen</button></div>`, () => { $('dlg').close(); ok(); });
function addDialog() {
  dialog(`<h2>Was möchtest du aufmessen?</h2><div class="shapes">
  <button data-new="rect"><svg viewBox="0 0 64 48"><path d="M6 6h52v36H6z"/></svg>Raum, rechteckig</button>
  <button data-new="l"><svg viewBox="0 0 64 48"><path d="M6 6h52v18H34v18H6z"/></svg>Raum, L-Form</button>
  <button data-new="roof"><svg viewBox="0 0 64 48"><path d="M6 42V28L24 8h16l18 20v14z"/></svg>Raum mit Dachschrägen</button>
  <button data-new="free"><svg viewBox="0 0 64 48"><path d="M6 14 26 6h32v22L44 42H6z"/></svg>Raum, freie Form</button>
  <button data-new="stage"><svg viewBox="0 0 64 48"><path d="M8 12h48v20H8zM26 32h12v8H26z"/></svg>Nur Bühne</button>
  <button data-new="photo"><svg viewBox="0 0 64 48"><path d="M6 12h14l4-6h16l4 6h14v30H6z"/><circle cx="32" cy="26" r="9"/></svg>Foto-Aufmaß</button></div><button data-do="close">Abbrechen</button>`);
}
function addArea(room, stages, base) {
  const n = P.areas.filter(a => a.name === base || a.name.startsWith(base + ' ')).length + 1;
  act(() => { A = RM.mkArea(n > 1 ? `${base} ${n}` : base, room, stages); P.areas.push(A); view = { k: 1, x: 0, y: 0 }; photo = 0; tab = room ? 'room' : stages.length ? 'stage' : 'photo'; active = RM.next(A, ''); });
}
let pts = [];
function freeDialog() {
  pts = [];
  dialog(`<h2>Form skizzieren</h2><p class="dim">Tippe die Ecken der Reihe nach an. Die Größe ist egal, die echten Maße kommen danach.</p><canvas id="grid"></canvas><div class="row"><button class="main" data-do="freeok" disabled>Fertig</button><button data-do="freeback">Letzte Ecke zurück</button><button data-do="close">Abbrechen</button></div>`);
  const g = $('grid'); g.width = g.height = 960; drawGrid();
  g.addEventListener('pointerdown', e => {
    const r = g.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top].map(v => Math.max(1, Math.min(15, Math.round(v / r.width * 16))));
    if (pts.length > 2 && p[0] === pts[0][0] && p[1] === pts[0][1]) return finishFree();
    if (pts.length < 40 && !pts.some(q => q[0] === p[0] && q[1] === p[1])) pts.push(p); drawGrid();
  });
}
const crosses = p => { // Kanten dürfen sich nicht schneiden
  const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), n = p.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { if (j === i + 1 || (i === 0 && j === n - 1)) continue; const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n]; if (o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b)) return true; }
  return false;
};
function drawGrid() {
  const c = $('grid').getContext('2d'), u = 60, dark = matchMedia('(prefers-color-scheme: dark)').matches; c.clearRect(0, 0, 960, 960);
  c.fillStyle = dark ? '#6b727c' : '#a9afb7'; for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) c.fillRect(i * u - 3, j * u - 3, 6, 6);
  c.lineWidth = 8; c.strokeStyle = c.fillStyle = dark ? '#f1f2f4' : '#1c1f24'; c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p[0] * u, p[1] * u)); c.stroke();
  pts.forEach((p, i) => { c.fillStyle = i ? c.strokeStyle : '#e0062e'; c.beginPath(); c.arc(p[0] * u, p[1] * u, 15, 0, 7); c.fill(); });
  $('dlg').querySelector('[data-do=freeok]').disabled = pts.length < 3;
}
function finishFree() {
  const p = pts.filter((q, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; return Math.abs((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0])) > 1e-9; });
  if (p.length < 3 || crosses(p)) return toast('Diese Linie kreuzt sich. Bitte die Ecken der Reihe nach setzen.');
  $('dlg').close(); addArea(RM.fromPoints(p), [], 'Raum');
}
function pick(accept, ok) { const f = document.createElement('input'); f.type = 'file'; f.accept = accept; f.style.display = 'none'; document.body.append(f); f.onchange = () => { f.remove(); if (f.files[0]) ok(f.files[0]); }; f.click(); }
const importFile = () => pick('.json,application/json', async file => {
  let p, raw; try { raw = JSON.parse(await file.text()); p = RM.clean(raw); } catch { return toast('Diese Datei ist kein Raummaß-Projekt.', 4000); }
  try { // Bilder unter neuen Schlüsseln ablegen
    const map = new Map();
    for (const f of p.areas.flatMap(x => x.photos)) { if (!map.has(f.img)) { const d = raw.images && Object.hasOwn(raw.images, f.img) ? raw.images[f.img] : null; map.set(f.img, RM.isJpeg(d) ? await RM.img.put(d) : f.img); } f.img = map.get(f.img); }
  } catch { toast('Die Fotos konnten nicht gespeichert werden.', 5000); }
  projects.push(p); open(p); save(); toast('Projekt geladen');
});
const addPhoto = () => pick('image/*', async file => {
  const area = A; let s, k; try { s = await RM.shrink(file, 1600); } catch { return toast('Dieses Bild kann nicht gelesen werden.', 4000); }
  try { k = await RM.img.put(s.data); } catch { return toast('Kein Speicherplatz für das Foto.', 5000); }
  if (A !== area) return toast('Foto verworfen, weil der Bereich gewechselt wurde.');
  act(() => { A.photos.push({ id: k, img: k, name: 'Foto ' + (A.photos.length + 1), w: s.w, h: s.h, marks: [] }); photo = A.photos.length - 1; tab = 'photo'; });
  if (!await RM.img.persistent()) toast('Dieser Browser speichert Fotos nicht dauerhaft. Bitte das Projekt als Datei sichern.', 6000);
});
const pickLogo = () => pick('image/*', async file => { try { const l = await RM.shrink(file, 700, 0.92); localStorage.setItem(KEY + '.logo', JSON.stringify(l)); logo = l; render(); } catch { toast('Dieses Bild kann nicht verwendet werden.', 4000); } });
function autoDiag() { const g = RM.suggestDiag(A.room); if (g) A.room.diags.push(g); return g; }

const DO = {
  newproject: () => ask('Name des Projekts', 'Neues Projekt', n => { const p = RM.mkProject(n); projects.push(p); save(); open(p); }),
  import: importFile, add: addDialog, close: () => $('dlg').close(), ok: () => onOk?.(),
  connect: () => connect(false), connectall: () => connect(true), disconnect: () => { laser.disconnect(); $('dlg').close(); },
  copylog: async () => { try { await navigator.clipboard.writeText(laser.log.join('\n')); toast('Protokoll kopiert'); } catch { toast('Bitte den Text markieren und kopieren.'); } },
  fire: () => laser.measure().catch(() => toast('Der Laser antwortet nicht. Bitte die Taste am Gerät drücken.')),
  rename: () => ask('Name des Bereichs', A.name, n => act(() => A.name = n)),
  copyarea: () => act(() => { const c = RM.clean({ areas: [A] }).areas[0]; c.name = A.name + ' (Kopie)'; P.areas.push(c); A = c; fixActive(); }),
  delarea: () => confirmBox(`„${A.name}“ löschen?`, 'Löschen', () => act(() => { P.areas = P.areas.filter(a => a !== A); A = P.areas[0] || null; firstActive(); })),
  stage: () => act(() => { A.stages.push(RM.mkStage(A.stages.length + 1)); active = `stages.${A.stages.length - 1}.w`; }),
  diag: () => {
    const g = RM.suggestDiag(A.room); if (g) return act(() => { A.room.diags.push(g); active = `room.diags.${A.room.diags.length - 1}.len`; });
    const n = A.room.walls.length, L = A.room.walls.map((_, i) => [i, 'Ecke ' + RM.letter(i)]);
    dialog(`<h2>Diagonale zur Kontrolle</h2><div class="row">${select('id="da" aria-label="Von"', 0, L)}${select('id="db" aria-label="Bis"', Math.min(2, n - 1), L)}</div><div class="row"><button class="main" data-do="ok">Hinzufügen</button><button data-do="close">Abbrechen</button></div>`, () => { const a = +$('da').value, b = +$('db').value; if (a === b) return; $('dlg').close(); act(() => { A.room.diags.push({ a, b, len: null }); active = `room.diags.${A.room.diags.length - 1}.len`; }); });
  },
  undiag: () => act(() => { A.room.diags.pop(); fixActive(); }),
  slope: () => { const i = +$('sw').value; act(() => { A.room.walls[i].slope = { knee: null, run: null }; active = A.room.height == null ? 'room.height' : `room.walls.${i}.slope.knee`; }); showTab(active); },
  object: () => { const k = $('okind').value; act(() => { A.objects.push(RM.mkObject(k)); active = `objects.${A.objects.length - 1}.w`; }); showTab(active); },
  photo: addPhoto, logo: pickLogo, nologo: () => { logo = null; try { localStorage.removeItem(KEY + '.logo'); } catch {} render(); },
  photoname: () => ask('Name des Fotos', A.photos[photo].name, n => act(() => A.photos[photo].name = n)),
  photodel: () => confirmBox('Dieses Foto mit seinen Maßen entfernen?', 'Entfernen', () => act(() => { A.photos.splice(photo, 1); photo = 0; fixActive(); })),
  freeok: finishFree, freeback: () => { pts.pop(); drawGrid(); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.do) return DO[d.do]?.();
  if (d.open) return open(projects.find(p => p.id === d.open));
  if (d.delp) { const p = projects.find(x => x.id === d.delp); return confirmBox(`Projekt „${p.name}“ endgültig löschen?`, 'Löschen', () => { projects = projects.filter(x => x !== p); save(); render(); }); }
  if (d.area) { A = P.areas.find(a => a.id === d.area); view = { k: 1, x: 0, y: 0 }; photo = 0; if (tab !== 'out') tab = homeTab(); firstActive(); return render(); }
  if (d.tab) { tab = d.tab; $('panel').scrollTop = 0; renderPanel(); return draw(); }
  if (d.act) { active = d.act; drawTarget(); renderPanel(); return draw(); }
  if (d.new) { $('dlg').close(); return d.new === 'free' ? freeDialog() : d.new === 'photo' ? addArea(null, [], 'Foto-Aufmaß') : d.new === 'stage' ? addArea(null, [RM.mkStage()], 'Bühne') : addArea(RM.SHAPES[d.new](), [], 'Raum'); }
  if (d.add) return act(() => { A.room.openings.push({ kind: d.add, wall: 0, off: null, w: null, h: null, sill: null }); active = `room.openings.${A.room.openings.length - 1}.w`; });
  if (d.addroof) { act(() => { A.room.roofs.push(RM.mkRoof(d.addroof, A.room.walls.findIndex(w => w.slope))); active = `room.roofs.${A.room.roofs.length - 1}.w`; }); return showTab(active); }
  if (d.delr) return act(() => { A.room.roofs.splice(+d.delr, 1); fixActive(); });
  if (d.delo) return act(() => { A.room.openings.splice(+d.delo, 1); fixActive(); });
  if (d.shape) { const i = +$('ew').value, go = () => act(() => { A.room = RM.editShape(A.room, i, d.shape); firstActive(); }); return d.shape === 'remove' ? confirmBox('Die Ecke wird entfernt. Wandmaße, Türen, Fenster und Dachschrägen dieses Raums müssen danach neu erfasst werden.', 'Ecke entfernen', go) : A.room.walls.length > 35 ? toast('Mehr Ecken sind nicht möglich.') : go(); }
  if (d.turn) return act(() => { const s = A.stages[+d.turn]; s.rot = (s.rot + 90) % 360; s.x = s.y = null; });
  if (d.center) return act(() => { const s = A.stages[+d.center], b = RM.bbox(RM.solve(A.room).pts), g = RM.stageGeo(A, s, RM.solve(A.room).pts); s.x = Math.max(0, Math.round((b.X - b.x - g.box[2]) * 50) / 100); });
  if (d.stair) return act(() => { const s = A.stages[+d.stair]; s.stairs.push({ side: ['front', 'left', 'right', 'back'][s.stairs.length % 4], off: null, w: null, steps: null }); });
  if (d.delst) return act(() => { const [i, j] = d.delst.split('.'); A.stages[i].stairs.splice(j, 1); fixActive(); });
  if (d.dels) return act(() => { A.stages.splice(+d.dels, 1); fixActive(); });
  if (d.rens) return ask('Name der Bühne', A.stages[+d.rens].name, n => act(() => A.stages[+d.rens].name = n));
  const pp = (d.oturn || d.ocopy) && A.room && RM.solve(A.room).pts, b0 = pp ? RM.bbox(pp) : { x: 0, y: 0 }, cm = v => Math.round(v * 100) / 100;
  if (d.oturn) return act(() => { const o = A.objects[+d.oturn], c = RM.objGeo(A, o, pp).c; o.rot = (o.rot + 45) % 360; const g = RM.objGeo(A, o, pp).box; o.x = cm(c[0] - g[2] / 2 - b0.x); o.y = cm(c[1] - g[3] / 2 - b0.y); });
  if (d.ocopy) { act(() => { const o = A.objects[+d.ocopy], g = RM.objGeo(A, o, pp).box; A.objects.push({ ...o, id: RM.mkObject('box').id, x: cm(g[0] - b0.x + g[2] + 0.1), y: cm(g[1] - b0.y) }); active = `objects.${A.objects.length - 1}.w`; }); return showTab(active); }
  if (d.dslope) return act(() => { delete A.room.walls[+d.dslope].slope; A.room.roofs = A.room.roofs.filter(o => o.wall !== +d.dslope); fixActive(); });
  if (d.oname) return ask('Name des Objekts', A.objects[+d.oname].name, n => act(() => A.objects[+d.oname].name = n));
  if (d.odel) return act(() => { A.objects.splice(+d.odel, 1); active = null; });
  if (d.mdel) return act(() => { A.photos[photo].marks.splice(+d.mdel, 1); active = null; });
  if (d.out) return output(d.out);
  if (d.val) return put(active, A.sheet[+d.val].value);
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.in) {
    const v = t.value.trim() ? RM.parseLen(t.value) : null, zero = /\.(off|x|y|sill|knee|front|winSill)$/.test(d.in);
    if (t.value.trim() && (v == null || (v === 0 && !zero))) { toast('Bitte eine Länge eingeben, zum Beispiel 4,25'); t.value = ''; const o = get(A, d.in); if (o != null) t.value = fmt(o, 3); return; }
    return act(() => { set(A, d.in, v); if (v != null && active === d.in) active = RM.next(A, d.in); });
  }
  if (t.id === 'note') return act(() => { A.note = t.value; });
  if (t.id === 'fsel') { photo = +t.value; renderPanel(); return draw(); }
  if ('skew' in d) return act(() => { const r = A.room; RM.settle(r); r.corners.forEach(c => { if (t.checked) { if (Math.abs(c.turn) === 90) c.free = true; } else { c.free = false; if (Math.abs(c.turn) !== 90) c.turn = c.turn < 0 ? -90 : Math.abs(c.turn) < 20 ? 0 : 90; } }); r.diags = t.checked ? r.diags : []; if (t.checked) for (let i = 0; i < r.walls.length && autoDiag(); i++); firstActive(); });
  if (d.corner) {
    const i = +d.corner, c = A.room.corners[i];
    if (t.value === 'fix') { renderPanel(); return ask(`Innenwinkel an Ecke ${RM.letter(i)} in Grad`, fmt(180 - c.turn, 1), v => { const g = parseFloat(v.replace(',', '.')); if (!(g >= 5 && g <= 355)) return toast('Bitte einen Winkel zwischen 5 und 355 Grad eingeben.'); act(() => { c.turn = 180 - g; c.free = false; }); }); }
    return act(() => { RM.settle(A.room); if (t.value === 'free') { c.free = true; autoDiag(); } else { c.free = false; c.turn = +t.value; } });
  }
  if (d.owall) return act(() => { A.room.openings[+d.owall].wall = +t.value; });
  if (d.rwall) return act(() => { A.room.roofs[+d.rwall].wall = +t.value; });
  if (d.rform) return act(() => { A.room.roofs[+d.rform].roof = t.value; fixActive(); });
  if (d.pod) return act(() => { A.stages[+d.pod].podeste = t.checked; });
  if (d.sside) return act(() => { const [i, j] = d.sside.split('.'); Object.assign(A.stages[i].stairs[j], { side: t.value, off: null }); });
  if (d.steps) return act(() => { const [i, j] = d.steps.split('.'); A.stages[i].stairs[j].steps = t.value ? +t.value : null; });
});
document.addEventListener('focusin', e => { const p = e.target.dataset?.in; if (p && p !== active) { active = p; drawTarget(); document.querySelectorAll('.f').forEach(f => f.classList.toggle('on', f.contains(e.target))); draw(); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.dataset?.in) e.target.blur();
  if (e.key === 'Enter' && e.target.id === 'askv') onOk?.();
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && P && !e.target.closest('input')) { e.preventDefault(); doUndo(); }
});
$('home').onclick = () => { P = A = null; active = null; render(); };
$('title').onclick = () => P && ask('Name des Projekts', P.name, n => act(() => P.name = n));
$('laser').onclick = () => laserDialog();
$('undo').onclick = doUndo;
$('fit').onclick = () => { view = { k: 1, x: 0, y: 0 }; cam = { yaw: 0.6, pitch: 0.6, zoom: 1 }; draw(); };
$('mode').onclick = () => { three = !three; $('mode').textContent = three ? '2D' : '3D'; draw(); };
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.RM_SINGLE) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
})();
