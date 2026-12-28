// Spielerprofile: Bild, Umbenennen, Löschen und Statistik über alle Spiele. Alles liegt nur auf diesem Gerät.
// Jedes Spiel hat einen eigenen Eintrag, der bei jedem Wurf neu berechnet wird. So stimmen auch Korrekturen und Zurück.
'use strict';
let bilder = {}; try { bilder = JSON.parse(localStorage.getItem('bilder')) || {}; } catch (e) {}

// Ab wann die Statistik zählt: nach dem Zurücksetzen kommen Spiele von davor nicht wieder
let ab = {}; try { ab = JSON.parse(localStorage.getItem('statab')) || {}; } catch (e) {}
const alteStats = name => archiv().filter(([, e]) => e.m !== 'hundert' && e.s.some(x => x.n === name));
function statsLeeren(name) {
  ab[name] = Date.now(); merken('statab', ab);
  for (const [k, e] of alteStats(name)) { e.s = e.s.filter(x => x.n !== name); if (e.s.length) merken(k, e); else localStorage.removeItem(k); }
}

function archivieren(sp) {
  if (!sp || !sp.id) return;
  const k = 's:' + sp.id;
  if (!sp.ereignisse.some(e => e.art === 'dart')) { localStorage.removeItem(k); return; }
  const jetzt = berechnen(sp), z = jetzt.zug, uhr = jetzt.uhr || !!jetzt.uebung;
  // Eine fertige Aufnahme abschließen, damit auch der letzte Wurf vom Spiel ganz mitzählt
  const s = z.fertig ? berechnen({ ...sp, ereignisse: [...sp.ereignisse, { art: 'weiter' }] }) : jetzt;
  const e = { m: sp.modus, z: sp.ziel ? zielName(sp.ziel) : undefined, zz: sp.ziel, ende: z.spielsieg ? 1 : 0, zahl: sp.namen.length, s: s.spieler.map((x, i) => {
    const eigene = s.verlauf.filter(v => v.sieger === i).map(v => v.werte[i].darts);
    return { n: !sp.online ? x.name : x.name === sp.online.ich ? sp.online.profil : null, p: x.punkte, d: x.darts, t: x.treffer, l: eigene.length, w: z.spielsieg && jetzt.dran === i ? 1 : 0, a: x.hoch, b: x.beste, f: x.finish, r: jetzt.uebung ? x.rest : undefined, g: sp.ziel ? x.genau : undefined, o: sp.ziel ? x.orte : undefined, k: eigene.length ? Math.min(...eigene) : 0, q: uhr ? x.quote.map(q => [q.wurf, q.treffer]) : undefined };
  }).filter(x => opt.spieler.includes(x.n) && (sp.modus === 'hundert' || !(ab[x.n] > sp.id))) };
  if (!e.s.length) { localStorage.removeItem(k); return; }
  try { localStorage.setItem(k, JSON.stringify(e)); } catch (f) { console.warn(f); }
}
// Fertige Durchgänge einer Übung, ältester zuerst. w ist das Ergebnis: Punkte, beim Warm-up die Trefferquote
const ergebnisse = (name, art, ohne, ziel) => archiv().filter(([k, e]) => e.m === art && (!ziel || e.z === ziel) && e.ende && k !== 's:' + ohne).map(([k, e]) => ({ id: +k.slice(2), z: e.z, zz: e.zz, s: e.s.find(x => x.n === name) })).filter(x => x.s && x.s.d)
  .map(x => ({ id: x.id, z: x.z, zz: x.zz, o: x.s.o, g: x.s.g, t: x.s.t, d: x.s.d, w: art === 'warm' ? Math.round(100 * x.s.t / x.s.d) : x.s.r, q: x.s.q })).sort((a, b) => a.id - b.id);
const archiv = () => Object.keys(localStorage).filter(k => k.startsWith('s:')).map(k => [k, lesen(k, null)]).filter(x => x[1]);

function gesamt(name) {
  const g = { spiele: 0, siege: 0, duelle: 0, x: { p: 0, d: 0, l: 0, a: [0, 0, 0], b: 0, f: 0, k: 0 }, c: { t: 0, d: 0 }, u: { d: 0, t: 0, k: 0, q: RUNDE_ZIELE.map(() => [0, 0]) } };
  const kurz = (a, b) => !a ? b : !b ? a : Math.min(a, b);
  for (const [, e] of archiv()) {
    const s = e.s.find(x => x.n === name); if (!s || !s.d || UEBUNGEN[e.m]) continue;
    g.spiele++; if (e.ende && e.zahl > 1) { g.duelle++; g.siege += s.w; }
    if (e.m === 'uhr') { g.u.d += s.d; g.u.t += s.t; g.u.k = kurz(g.u.k, s.k); s.q.forEach((q, i) => { g.u.q[i][0] += q[0]; g.u.q[i][1] += q[1]; }); }
    else if (e.m === 'cricket') { g.c.d += s.d; g.c.t += s.t; }
    else { const x = g.x; x.p += s.p; x.d += s.d; x.l += s.l; s.a.forEach((n, i) => x.a[i] += n); x.b = Math.max(x.b, s.b); x.f = Math.max(x.f, s.f); if (e.m === 501) x.k = kurz(x.k, s.k); }
  }
  return g;
}

function umbenennen(alt, neu) {
  neu = neu.trim(); if (!neu || neu === alt) return '';
  if (opt.spieler.includes(neu)) return 'Den Namen gibt es schon.';
  const t = l => l.map(n => n === alt ? neu : n);
  for (const [k, e] of archiv()) if (e.s.some(x => x.n === alt)) { e.s.forEach(x => { if (x.n === alt) x.n = neu; }); merken(k, e); }
  opt.spieler = t(opt.spieler); opt.dabei = t(opt.dabei); merken('dart2', opt);
  if (bilder[alt]) { bilder[neu] = bilder[alt]; delete bilder[alt]; merken('bilder', bilder); }
  if (ab[alt]) { ab[neu] = ab[alt]; delete ab[alt]; merken('statab', ab); }
  const l = lesen('spiel2', null); if (l) { if (l.online) { if (l.online.profil === alt) l.online.profil = neu; } else l.namen = t(l.namen); merken('spiel2', l); }
  return '';
}
function loeschen(name) {
  opt.spieler = opt.spieler.filter(n => n !== name); opt.dabei = opt.dabei.filter(n => n !== name); merken('dart2', opt);
  delete bilder[name]; merken('bilder', bilder); delete ab[name]; merken('statab', ab);
  for (const [k, e] of archiv()) if (e.s.some(x => x.n === name)) { e.s = e.s.filter(x => x.n !== name); if (e.s.length) merken(k, e); else localStorage.removeItem(k); }
}
// Foto quadratisch zuschneiden und klein speichern
async function bildSetzen(name, datei) {
  const u = URL.createObjectURL(datei), i = new Image();
  try {
    await new Promise((f, x) => { i.onload = f; i.onerror = () => x(new Error('Das Bild lässt sich nicht öffnen.')); i.src = u; });
    const c = document.createElement('canvas'), b = i.naturalWidth, h = i.naturalHeight, s = Math.min(b, h); c.width = c.height = 320;
    c.getContext('2d').drawImage(i, (b - s) / 2, (h - s) * .4, s, s, 0, 0, 320, 320);
    bilder[name] = c.toDataURL('image/jpeg', .85); merken('bilder', bilder);
  } finally { URL.revokeObjectURL(u); }
}
// Kopf mit Bild oder Anfangsbuchstabe
function gesicht(e, name, gewaehlt) {
  const b = bilder[name]; e.textContent = gewaehlt ? '✓' : b ? '' : name[0];
  e.style.background = b ? (gewaehlt ? 'linear-gradient(rgba(26,165,131,.72),rgba(26,165,131,.72)),' : '') + `url(${b}) center/cover` : gewaehlt ? 'var(--gruen)' : farbe(name); return e;
}

let profilName = '', profilZurueck = null;
function profilListe() {
  seite('profile');
  $('profilliste').replaceChildren(...opt.spieler.map(n => {
    const g = gesamt(n), b = mach('button', 'profil'), t = mach('div');
    t.append(mach('span', '', n), mach('small', '', g.spiele ? g.spiele + (g.spiele === 1 ? ' Spiel' : ' Spiele') + (g.x.d ? ', Ø ' + komma(3 * g.x.p / g.x.d) : '') : 'Noch kein Spiel'));
    b.append(gesicht(mach('i'), n), t); b.onclick = () => profilZeigen(n, profilListe); return b;
  }));
  if (!opt.spieler.length) $('profilliste').textContent = 'Noch keine Spieler. Leg sie in der Spielerauswahl mit „Neu“ an.';
  $('apptipp').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}
function profilZeigen(name, zurueck) {
  profilName = name; if (zurueck) profilZurueck = zurueck;
  const g = gesamt(name), kachel = (wert, text) => { const d = mach('div'); d.append(mach('b', '', wert), mach('small', '', text)); return d; };
  const block = (titel, l) => { const d = mach('div', 'werte'), k = mach('h3', '', titel), r = mach('div'); r.append(...l); d.append(k, r); return d; };
  gesicht($('profilbild'), name); $('profilname').textContent = name; $('profilname').hidden = false; $('profileingabe').hidden = true; $('profilfehler').textContent = '';
  $('bildweg').hidden = !bilder[name]; $('profilweg').textContent = 'Löschen'; $('profilweg').classList.remove('ernst');
  $('statweg').hidden = !alteStats(name).length; $('statweg').textContent = 'Stats zurücksetzen'; $('statweg').classList.remove('ernst');
  const teile = [], x = g.x, u = g.u;
  if (g.spiele) teile.push(block('Alle Spiele', [kachel(g.spiele, g.spiele === 1 ? 'Spiel' : 'Spiele'), ...g.duelle ? [kachel(g.siege + ' von ' + g.duelle, 'Duelle gewonnen')] : []]));
  if (x.d) teile.push(block('301, 501, 701', [kachel(komma(3 * x.p / x.d), 'Schnitt pro Aufnahme'), kachel(x.l, 'Legs gewonnen'), kachel(x.b, 'Beste Aufnahme'), kachel(x.f || '–', 'Höchstes Finish'), kachel(x.k ? x.k + ' Darts' : '–', 'Kürzestes 501-Leg'), kachel(x.a[2], 'Mal 180'), kachel(x.a[1], 'Mal 140 bis 179'), kachel(x.a[0], 'Mal 100 bis 139')]));
  if (g.c.d) teile.push(block('Cricket', [kachel(komma(3 * g.c.t / g.c.d), 'Treffer pro Aufnahme')]));
  if (u.d) {
    const b = block('Rund um die Uhr', [kachel(Math.round(100 * u.t / u.d) + ' %', u.t + ' von ' + u.d + ' getroffen'), kachel(u.k ? u.k + ' Darts' : '–', 'Schnellste Runde')]), q = mach('div', 'quote'), z = mach('div', 'zahlen');
    z.append(...u.q.map((w, i) => quotenFeld(RUNDE_ZIELE[i], w[0], w[1]))); q.append(z); b.append(q); teile.push(b);
  }
  for (const [art, ue] of Object.entries(UEBUNGEN)) {
    if (art === 'hundert') { // jedes Ziel für sich, die Karte über alle Durchgänge
      const l = ergebnisse(name, art);
      for (const n of [...new Set(l.map(x => x.z))]) {
        const m = l.filter(x => x.z === n), b = block('100 auf ' + n, [kachel(m.length, 'Mal gemacht'), kachel(Math.max(...m.map(x => x.w)), 'Rekord von 100'), kachel(m[m.length - 1].w, 'Letztes Ergebnis')]);
        const k = mach('button', '', 'Jeden Durchgang einzeln ansehen'); k.onclick = () => frueher(name, n); b.append(k, trefferKarte(m.flatMap(x => x.o), m[0].zz)); teile.push(b);
      }
      continue;
    }
    const l = ergebnisse(name, art); if (!l.length) continue; const e = art === 'warm' ? ' %' : '', letzte = l.slice(-5);
    const b = block(ue.name, [kachel(l.length, 'Mal gemacht'), kachel(Math.max(...l.map(x => x.w)) + e, 'Rekord'), kachel(Math.round(letzte.reduce((a, x) => a + x.w, 0) / letzte.length) + e, letzte.length > 1 ? 'Schnitt der letzten ' + letzte.length : 'Letztes Ergebnis')]);
    if (art !== 'punkte') {
      const n = [...new Set(ue.runden.map(zielName))], q = mach('div', 'quote'), z = mach('div', 'zahlen');
      z.append(...n.map((t, i) => quotenFeld(t, ...[0, 1].map(j => l.reduce((a, x) => a + x.q[i][j], 0))))); q.append(z); b.append(q);
    }
    teile.push(b);
  }
  if (!teile.length) teile.push(mach('p', '', 'Noch kein Spiel. Ab dem ersten Wurf zählt hier alles mit.'));
  $('profilwerte').replaceChildren(...teile); $('profil').hidden = false;
}
function quotenFeld(ziel, wurf, treffer) {
  const e = mach('div'), p = wurf ? Math.round(100 * treffer / wurf) : 0;
  if (wurf) e.style.background = `hsl(${p * 1.3} 62% 78%)`;
  e.append(mach('span', 'z', ziel === 25 ? 'Bull' : ziel), mach('span', '', wurf ? p + ' %' : '–'), mach('small', '', wurf ? treffer + ' von ' + wurf : 'offen')); return e;
}
function profileStarten() {
  $('zuprofilen').onclick = profilListe; $('profilezu').onclick = menue; $('neuladen').onclick = () => location.reload();
  const zu = () => { $('profil').hidden = true; if (profilZurueck) profilZurueck(); };
  $('profilzu').onclick = zu;
  $('profilbild').onclick = $('bildneu').onclick = () => $('bilddatei').click();
  $('bilddatei').onchange = async e => {
    const d = e.target.files[0]; e.target.value = ''; if (!d) return;
    try { await bildSetzen(profilName, d); profilZeigen(profilName); } catch (f) { $('profilfehler').textContent = f.name === 'QuotaExceededError' ? 'Kein Platz mehr für das Bild.' : f.message; }
  };
  $('bildweg').onclick = () => { delete bilder[profilName]; merken('bilder', bilder); profilZeigen(profilName); };
  const eingabe = $('profileingabe'), fertig = () => {
    if (eingabe.hidden) return; const neu = eingabe.value.trim(), f = umbenennen(profilName, neu);
    if (f) { $('profilfehler').textContent = f; return; }
    profilZeigen(neu || profilName);
  };
  $('profilum').onclick = $('profilname').onclick = () => { if (!eingabe.hidden) { fertig(); return; } eingabe.value = profilName; eingabe.hidden = false; $('profilname').hidden = true; eingabe.focus(); eingabe.select(); };
  $('profilum').onpointerdown = e => { if (!eingabe.hidden) e.preventDefault(); }; // sonst speichert das Verlassen vom Feld schon vorher
  eingabe.onblur = fertig; eingabe.onkeydown = t => { if (t.key === 'Enter') fertig(); };
  $('profilweg').onclick = () => {
    const b = $('profilweg'); if (!b.classList.contains('ernst')) { b.classList.add('ernst'); b.textContent = 'Wirklich? Bild und Statistik sind dann weg'; return; }
    loeschen(profilName); zu();
  };
  $('statweg').onclick = () => {
    const b = $('statweg'); if (!b.classList.contains('ernst')) { b.classList.add('ernst'); b.textContent = 'Wirklich? Nur „100 auf X“ bleibt'; return; }
    statsLeeren(profilName); profilZeigen(profilName);
  };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  archivieren(lesen('spiel2', null)); // das letzte Spiel von vor dem Update mitnehmen
}
