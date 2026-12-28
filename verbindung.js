// Direkte Verbindung zwischen Handy und iPad (WebRTC). Der PeerJS-Vermittler hilft nur beim Finden, Punkte und Bild laufen von Gerät zu Gerät.
'use strict';
const VORSILBE = 'tmdart-';
function neuerCode() {
  const z = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(8));
  return [...r].map(x => z[x % z.length]).join('');
}
class Netz {
  // ich: 'ipad' wartet unter dem Code, 'handy' ruft dort an
  constructor(ich, empfangen, status) {
    Object.assign(this, { ich, empfangen, status, code: '', peer: null, conn: null, strom: null, ruf: null, offen: false, warte: [], gehoert: 0, beiBild: null, versuch: 0, scharf: false });
    setInterval(() => this.takt(), 2000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.takt(); });
  }
  start(code) { this.code = code; this.neu(); }
  neu() {
    clearTimeout(this.wecker);
    if (this.peer) { const p = this.peer; this.peer = null; p.destroy(); }
    this.conn = this.ruf = null; this.setzen(false);
    const p = this.peer = this.ich === 'ipad' ? new Peer(VORSILBE + this.code) : new Peer();
    this.versuch = Date.now();
    p.on('open', () => { if (this.peer === p && this.ich === 'handy') this.verbinden(p.connect(VORSILBE + this.code, { serialization: 'raw', reliable: true, metadata: this.marke })); });
    p.on('connection', c => this.verbinden(c));
    p.on('call', r => { if (this.fremd && this.fremd(r.peer)) { r.close(); return; } r.answer(); r.on('stream', s => { if (this.peer === p && this.beiBild) this.beiBild(s); }); });
    // Fällt nur der Vermittler aus, läuft die bestehende Verbindung weiter.
    p.on('disconnected', () => { if (this.peer === p && !p.destroyed) setTimeout(() => { if (this.peer === p && p.disconnected && !p.destroyed) p.reconnect(); }, 1500); });
    p.on('error', e => { if (this.peer === p && !this.offen) this.spaeter(e.type); });
  }
  spaeter() { clearTimeout(this.wecker); this.wecker = setTimeout(() => { if (!this.offen) this.neu(); }, 2500); }
  verbinden(c) {
    c.on('open', () => {
      if (this.ablehnen && this.ablehnen(c)) { c.send('{"art":"voll"}'); setTimeout(() => c.close(), 1000); return; }
      if (this.conn && this.conn !== c) this.conn.close();
      this.conn = c; this.gehoert = Date.now(); this.setzen(true);
      for (const m of this.warte.splice(0)) c.send(m);
      this.zeigen();
    });
    c.on('data', d => {
      if (c !== this.conn) return;
      this.gehoert = Date.now();
      const m = JSON.parse(d);
      if (m.art !== 'ping') try { this.empfangen(m); } catch (e) { console.error(e); }
    });
    c.on('close', () => { if (c === this.conn) { this.conn = null; this.setzen(false); if (this.ich === 'handy') this.spaeter(); } });
  }
  setzen(an) { if (an !== this.offen) { this.offen = an; this.status(an); } }
  takt() {
    if (!this.code) return;
    if (this.offen) {
      this.conn.send('{"art":"ping"}');
      if (Date.now() - this.gehoert > 9000) { this.conn.close(); this.conn = null; this.setzen(false); if (this.ich === 'handy') this.neu(); }
    } else if (Date.now() - this.versuch > 15000 && (this.ich === 'handy' || !this.peer || !this.peer.open)) this.neu();
  }
  senden(m) {
    const t = JSON.stringify(m);
    if (this.offen) this.conn.send(t);
    else if (m.art === 'dart' || m.art === 'geleert') { this.warte.push(t); if (this.warte.length > 30) this.warte.shift(); }
  }
  // Handy: Kamerabild ans iPad schicken, damit dort Clips entstehen
  bild(strom) { this.strom = strom; this.zeigen(); }
  zeigen() {
    if (this.ich !== 'handy' || !this.offen || !this.strom) return;
    if (this.ruf) this.ruf.close();
    const r = this.ruf = this.peer.call(VORSILBE + this.code, this.strom);
    const pc = r && r.peerConnection;
    if (pc) pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'connected') this.guete(); });
  }
  // Zum Spielen reicht 720p, das hält Handy und WLAN ruhig. Volle Schärfe nur beim Ausrichten.
  guete(scharf = this.scharf) {
    this.scharf = scharf; const pc = this.ruf && this.ruf.peerConnection; if (!pc) return;
    for (const s of pc.getSenders()) if (s.track) {
      const p = s.getParameters(); if (!p.encodings || !p.encodings.length) continue;
      const hoch = s.track.getSettings ? s.track.getSettings().height || 1080 : 1080;
      Object.assign(p.encodings[0], { maxBitrate: scharf ? 8e6 : 3.5e6, scaleResolutionDownBy: scharf ? 1 : Math.max(1, hoch / 720) }); p.degradationPreference = 'maintain-resolution';
      s.setParameters(p).catch(() => {});
    }
  }
  // Neue Kamera in die laufende Verbindung setzen
  tausch(strom) {
    this.strom = strom; const pc = this.ruf && this.ruf.peerConnection, s = pc && pc.getSenders().find(x => x.track && x.track.kind === 'video');
    if (s && pc.connectionState === 'connected') s.replaceTrack(strom.getVideoTracks()[0]).then(() => this.guete()).catch(() => this.zeigen()); else this.zeigen();
  }
}
// Merkt, wann zuletzt ein neues Bild in einem Video ankam
class Puls {
  constructor(v) {
    this.v = v; this.neu(); this.zahl = 0; this.rate = 0; let stelle = -1, davor = 0;
    if (v.requestVideoFrameCallback) { let vor = 0; const f = () => { const t = performance.now(); if (t - vor < 700) this.letztes = t; vor = t; this.zahl++; /* ein einzelnes Bild zählt nicht als laufendes Video */ v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); }
    else setInterval(() => { if (v.currentTime !== stelle) { stelle = v.currentTime; this.letztes = performance.now(); } }, 250);
    setInterval(() => { this.rate = (this.zahl - davor) / 2; davor = this.zahl; }, 2000);
  }
  neu() { this.letztes = performance.now(); }
  get still() { return (performance.now() - this.letztes) / 1000; }
}
function wachHalten() {
  let sperre = null, laeuft = false;
  const an = async () => {
    if (laeuft || !navigator.wakeLock || document.visibilityState !== 'visible' || (sperre && !sperre.released)) return;
    laeuft = true; try { sperre = await navigator.wakeLock.request('screen'); } catch (e) {} laeuft = false;
  };
  an(); setInterval(an, 5000); // iOS beendet die Sperre manchmal von selbst
  document.addEventListener('visibilitychange', an);
}