// Online-Modus: zwei iPads teilen sich einen Spielstand. Nur wer dran ist, ändert ihn. Jede Änderung zählt v hoch, der höhere Stand gilt.
// Dazu läuft das Bild der eigenen Scheibe zum Gegner. Es liegt nichts auf einem Server.
'use strict';
class GegnerNetz extends Netz {
  constructor(empfangen, status) { super('ipad', empfangen, status); this.gast = ''; }
  // Ist der andere erreichbar, die Verbindung kommt aber nicht zustande, liegt es am Netz
  neu() { if (this.peer && this.peer.open && !this.fehlt && !this.offen && this.ich === 'handy') this.zu = (this.zu || 0) + 1; this.fehlt = false; super.neu(); onlineZeigen(); }
  spaeter(art) { if (art === 'peer-unavailable') { this.fehlt = true; this.zu = 0; } super.spaeter(); }
  get laeuft() { return !!this.code; }
  los(raum, host) { if (this.code === raum) return; this.aus(); this.ich = host ? 'ipad' : 'handy'; this.gast = ''; this.zu = 0; this.start(raum); }
  aus() { this.code = ''; clearTimeout(this.wecker); const p = this.peer; this.peer = this.conn = this.ruf = null; if (p) p.destroy(); this.setzen(false); }
  // Solange der Gegner verbunden ist, kommt kein Dritter mit dem Link dazwischen
  ablehnen(c) {
    if (this.ich !== 'ipad') return false;
    if (this.offen && c.metadata !== this.gast && Date.now() - this.gehoert < 7000) return true;
    this.gast = c.metadata; return false;
  }
  fremd(id) { return !this.conn || this.conn.peer !== id; }
  zeigen() {
    if (!this.offen || !this.strom || !this.peer || this.peer.disconnected) return;
    if (this.ruf) this.ruf.close();
    const r = this.ruf = this.peer.call(this.conn.peer, this.strom), pc = r && r.peerConnection;
    if (pc) pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'connected') this.guete(); });
  }
  guete() {
    const pc = this.ruf && this.ruf.peerConnection; if (!pc) return;
    for (const s of pc.getSenders()) if (s.track) { const p = s.getParameters(); if (!p.encodings || !p.encodings.length) continue; p.encodings[0].maxBitrate = 2e6; p.degradationPreference = 'maintain-resolution'; s.setParameters(p).catch(() => {}); }
  }
}
let marke = localStorage.getItem('marke'); if (!marke) localStorage.setItem('marke', marke = neuerCode());

let einladung = null, beitritt = null, gegnerKam = false, liveAus = false, sendeFlaeche = null, kamGesagt = null, geuebt = false;
const live = document.createElement('video'); live.muted = live.playsInline = live.autoplay = true; live.id = 'live';
const pulsLive = new Puls(live);
const gegner = new GegnerNetz(m => {
  if (m.art === 'da') hostStart(m);
  else if (m.art === 'spiel') vomGegner(m);
  else if (m.art === 'kam') { gegnerKam = !!m.an; onlineZeigen(); }
  else if (m.art === 'bild') gegner.zeigen();
  else if (m.art === 'voll') { gegner.aus(); beitritt = null; onlineText('In diesem Spiel sind schon zwei. Lass dir einen neuen Link schicken.'); }
}, an => {
  kamGesagt = null; if (!an) gegnerKam = false;
  if (an) { if (spiel && spiel.online) schicken(); else if (beitritt) gegner.senden({ art: 'da', name: beitritt.name }); }
  if (spiel && spiel.online) zeigen(); onlineZeigen();
});
gegner.marke = marke;
gegner.beiBild = s => { pulsLive.neu(); live.srcObject = s; live.play().catch(() => {}); };

// ---------- Spielstand ----------
const amZug = s => !spiel.online || s.spieler[s.dran].name === spiel.online.ich;
const seiteVon = () => spiel.online ? spiel.online.host ? 'h' : 'g' : undefined;
const andererName = () => spiel.namen.find(n => n !== spiel.online.ich);
function schicken() {
  const { modus, doppel, legs, saetze, bis, id, namen, ereignisse, v } = spiel;
  gegner.senden({ art: 'spiel', du: andererName(), s: { modus, doppel, legs, saetze, bis: !!bis, id, namen, v, ereignisse: ereignisse.map(e => e.art === 'dart' ? { art: 'dart', x: e.feld.x ?? null, y: e.feld.y ?? null, von: e.von, unsicher: !!e.unsicher } : { art: 'weiter', von: e.von }) } });
}
function geaendert() { if (!spiel || !spiel.online) return; spiel.v = (spiel.v || 0) + 1; merken('spiel2', spiel); schicken(); }
// Was vom anderen Gerät kommt, wird geprüft und neu aufgebaut
function pruefen(s) {
  const zahl = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, ort = x => typeof x === 'number' && Math.abs(x) < 1000;
  if (!s || ![301, 501, 701, 'cricket'].includes(s.modus) || !zahl(s.legs, 1, 7) || !zahl(s.saetze, 1, 7) || !zahl(s.id, 1, 1e15) || !zahl(s.v, 1, 1e9)) return null;
  if (!Array.isArray(s.namen) || s.namen.length !== 2 || s.namen[0] === s.namen[1] || !s.namen.every(n => typeof n === 'string' && n && n.length <= 16)) return null;
  if (!Array.isArray(s.ereignisse) || s.ereignisse.length > 6000 || !s.ereignisse.every(e => e && (e.art === 'weiter' || (e.art === 'dart' && (e.x === null || (ort(e.x) && ort(e.y))))))) return null;
  return { modus: s.modus, doppel: !!s.doppel, legs: s.legs, saetze: s.saetze, bis: !!s.bis, id: s.id, v: s.v, namen: [...s.namen], ereignisse: s.ereignisse.map(e => {
    const von = e.von === 'h' ? 'h' : 'g'; return e.art === 'weiter' ? { art: 'weiter', von } : { art: 'dart', feld: e.x === null ? feld(0, -200) : { ...feld(e.x, e.y), x: e.x, y: e.y }, von, unsicher: !!e.unsicher };
  }) };
}
function hostStart(m) {
  if (spiel && spiel.online) { schicken(); return; }
  if (!einladung) return;
  const e = einladung; let er = String(m.name || '').trim().slice(0, 12) || 'Gast'; if (er === e.name) er += ' 2';
  einladung = null; $('online').hidden = true;
  oeffnen({ modus: e.modus, doppel: e.doppel, legs: e.legs, saetze: e.saetze, bis: true, id: Date.now(), v: 1, namen: [e.name, er], ereignisse: [], online: { raum: gegner.code, host: true, profil: e.name, ich: e.name } });
  schicken(); sagen('Game on');
}
function vomGegner(m) {
  const s = pruefen(m.s); if (!s) return;
  if (!spiel || !spiel.online) {
    if (!beitritt || !s.namen.includes(m.du)) return;
    const o = { raum: gegner.code, host: false, profil: beitritt.name, ich: m.du }; beitritt = null; $('online').hidden = true;
    oeffnen({ ...s, online: o }); sagen('Game on'); return;
  }
  const alt = spiel, o = alt.online;
  if (s.v < alt.v) { schicken(); return; }
  if (s.v === alt.v && o.host) { if (s.ereignisse.length !== alt.ereignisse.length || s.id !== alt.id) schicken(); return; }
  if (!s.namen.includes(o.ich)) return;
  if (s.id !== alt.id) { oeffnen({ ...s, online: o }); sagen('Game on'); return; }
  const vorher = berechnen(alt), mehr = s.ereignisse.length - alt.ereignisse.length; spiel = { ...s, online: o };
  auswahl = -1; $('korrektur').hidden = true;
  const l = s.ereignisse[s.ereignisse.length - 1];
  if (mehr === 1 && l.art === 'dart') { neuNr = s.ereignisse.length - 1; dartAnsagen(vorher, l.feld); }
  else if (mehr === 1) weiterAnsagen();
  if (geuebt && amZug(berechnen(spiel))) { geuebt = false; netz.senden({ art: 'neu' }); } // Darts, die ich vorher zum Üben geworfen habe, zählen nicht
  zeigen();
}

// ---------- Livebild ----------
// Eigene Scheibe ausschneiden und schicken. Ist der Gegner dran, reichen 2 Bilder pro Sekunde.
function sendeBild() {
  if (!sendeFlaeche) {
    const c = sendeFlaeche = document.createElement('canvas'); c.width = c.height = 640; c.style.cssText = 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none;left:0;bottom:0'; document.body.append(c);
    c.getContext('2d').fillRect(0, 0, 640, 640); if (c.captureStream) gegner.strom = c.captureStream(15);
  }
  const v = clip.scheibe, b = v.videoWidth, h = v.videoHeight; if (!b) return;
  const m = clip.mitte, k = m ? b / m.b : 1, a = Math.min(b, h, m ? m.r * 2.7 * k : h), mx = m ? m.x * k : b / 2, my = m ? m.y * k : h / 2;
  sendeFlaeche.getContext('2d').drawImage(v, Math.min(b - a, Math.max(0, mx - a / 2)), Math.min(h - a, Math.max(0, my - a / 2)), a, a, 0, 0, 640, 640);
}
let sendeZeit = 0, bildBitte = 0;
setInterval(() => {
  if (!gegner.laeuft || !spiel || !spiel.online) return;
  const t = performance.now(), schnell = amZug(berechnen(spiel)); if (!schnell && t - sendeZeit < 480) return;
  sendeZeit = t; sendeBild();
}, 66);
setInterval(() => {
  if (!spiel || !spiel.online || !gegner.offen) return;
  const an = netz.offen && clip.scheibe.videoWidth > 0; if (an !== kamGesagt) { kamGesagt = an; gegner.senden({ art: 'kam', an }); if (an) gegner.zeigen(); }
  if (gegnerKam && !document.hidden) {
    if (live.paused) live.play().catch(() => {});
    if (pulsLive.still > 5 && performance.now() - bildBitte > 8000) { bildBitte = performance.now(); gegner.senden({ art: 'bild' }); }
  }
  liveZeigen();
}, 1000);
const liveDa = () => !!(spiel && spiel.online && gegner.offen && gegnerKam && live.videoWidth && pulsLive.still < 6);
// Quelle für Clips und das kleine Bild: Ist der Gegner dran, seine Scheibe
clip.gast = () => liveDa() && !amZug(berechnen(spiel)) ? live : null;
function liveZeigen() {
  const an = liveDa() && !amZug(berechnen(spiel)), gross = spiel && spiel.modus === 'cricket' ? liveAus : !liveAus;
  $('feld').classList.toggle('live', an && gross); $('livetext').hidden = !an; $('livetext').textContent = gross ? 'Live' : 'Tippen für Livebild';
}
$('feld').onclick = () => { if ($('livetext').hidden) return; liveAus = !liveAus; liveZeigen(); };

// ---------- Fenster ----------
const onlineText = t => { $('onlinetext').textContent = t; };
let onlineArt = 501, onlineName = '';
function onlineLink() { return new URL('anzeige.html#mit=' + gegner.code, location.href).href; }
function onlineOeffnen(raum) {
  onlineName = opt.dabei[0] || opt.spieler[0] || ''; $('onlinename').value = /^Spieler \d$/.test(onlineName) ? '' : onlineName; $('onlinecode').value = raum || '';
  onlineText(raum ? 'Schreib deinen Namen rein und tipp auf „Mitspielen“.' : ''); $('online').hidden = false; onlineZeigen();
}
function onlineZeigen() {
  if ($('online').hidden) return;
  const wartet = !!einladung || !!beitritt, w = (t, an, f) => { const b = mach('button', '', t); b.setAttribute('aria-pressed', an); b.onclick = () => { f(); merken('dart2', opt); onlineZeigen(); }; return b; };
  $('onlineich').replaceChildren(...opt.spieler.filter(n => !/^Spieler \d$/.test(n)).slice(0, 6).map(n => w(n, $('onlinename').value.trim() === n, () => { $('onlinename').value = n; })));
  $('onlineart').replaceChildren(...[301, 501, 701].map(z => w(z, onlineArt === z, () => onlineArt = z)), w('Cricket', onlineArt === 'cricket', () => onlineArt = 'cricket'), ...onlineArt === 'cricket' ? [] : [w('Doppel aus', opt.doppel, () => opt.doppel = !opt.doppel)]);
  const a = onlineArt === 'cricket' ? 'cricket' : '501';
  $('onlinelaenge').replaceChildren(mach('span', '', 'Legs für einen Satz'), ...ZAHLEN.map(k => w(k, opt.legs[a] === k, () => opt.legs[a] = k)), mach('i'), mach('span', '', 'Sätze zum Sieg'), ...ZAHLEN.map(k => w(k, opt.saetze[a] === k, () => opt.saetze[a] = k)));
  $('onlinewahl').hidden = wartet; $('onlinewarten').hidden = !wartet; $('onlineteilen').hidden = !einladung;
  if (einladung) { $('onlineraum').textContent = 'Code ' + gegner.code; onlineText('Schick deinem Mitspieler den Link. Sobald er da ist, geht es los. Lass diese Seite so lange offen.'); }
  else if (beitritt) { $('onlineraum').textContent = 'Verbinde ...'; onlineText(gegner.zu >= 2 ? 'Eure beiden Netze lassen sich nicht direkt verbinden. Geht am besten beide ins WLAN statt über einen Handy-Hotspot. Ich versuche es weiter.' : 'Der andere muss die Dart-Seite offen haben. Ich versuche es immer wieder.'); }
}
function onlineWer() {
  const n = $('onlinename').value.trim(); if (!n) { onlineText('Schreib erst deinen Namen rein.'); return ''; }
  if (!opt.spieler.includes(n)) { opt.spieler.push(n); merken('dart2', opt); } return n;
}
$('zuonline').onclick = () => onlineOeffnen();
$('onlinename').oninput = onlineZeigen;
$('onlineladen').onclick = () => {
  const name = onlineWer(); if (!name) return; const a = onlineArt === 'cricket' ? 'cricket' : '501';
  einladung = { name, modus: onlineArt, doppel: opt.doppel, legs: opt.legs[a], saetze: opt.saetze[a] }; beitritt = null; gegner.los(neuerCode().slice(0, 6), true); onlineZeigen();
};
$('onlineteilen').onclick = async () => {
  const url = onlineLink();
  if (navigator.share) { try { await navigator.share({ title: 'Dart', text: 'Spiel Dart gegen mich. Öffne den Link am besten auf einem iPad:', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); onlineText('Link kopiert. Schick ihn deinem Mitspieler.'); } catch (e) { onlineText(url); }
};
$('onlinemit').onclick = () => {
  const raum = $('onlinecode').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (raum.length !== 6) { onlineText('Der Code hat 6 Zeichen.'); return; }
  const name = onlineWer(); if (!name) return;
  einladung = null; beitritt = { name }; gegner.los(raum, false); onlineZeigen();
};
$('onlinezu').onclick = () => { einladung = beitritt = null; gegner.aus(); $('online').hidden = true; };
function linkPruefen() { const m = /^#mit=([A-Z0-9]{6})$/.exec(location.hash); if (!m) return; history.replaceState(null, '', location.pathname + location.search); if (spiel) { spiel = null; clip.zug(null); } gegner.aus(); menue(); onlineOeffnen(m[1]); }
window.addEventListener('hashchange', linkPruefen);
