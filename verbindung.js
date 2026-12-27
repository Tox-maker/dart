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
    Object.assign(this, { ich, empfangen, status, code: '', peer: null, conn: null, strom: null, ruf: null, offen: false, warte: [], gehoert: 0, beiBild: null, versuch: 0 });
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
    p.on('open', () => { if (this.peer === p && this.ich === 'handy') this.verbinden(p.connect(VORSILBE + this.code, { serialization: 'raw', reliable: true })); });
    p.on('connection', c => this.verbinden(c));
    p.on('call', r => { r.answer(); r.on('stream', s => { if (this.peer === p && this.beiBild) this.beiBild(s); }); });
    // Fällt nur der Vermittler aus, läuft die bestehende Verbindung weiter.
    p.on('disconnected', () => { if (this.peer === p && !p.destroyed) setTimeout(() => { if (this.peer === p && p.disconnected && !p.destroyed) p.reconnect(); }, 1500); });
    p.on('error', e => { if (this.peer === p && !this.offen) this.spaeter(e.type); });
  }
  spaeter() { clearTimeout(this.wecker); this.wecker = setTimeout(() => { if (!this.offen) this.neu(); }, 2500); }
  verbinden(c) {
    c.on('open', () => {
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
    if (!pc) return;
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState !== 'connected') return;
      for (const s of pc.getSenders()) if (s.track) {
        const p = s.getParameters();
        if (!p.encodings || !p.encodings.length) return;
        p.encodings[0].maxBitrate = 8e6; p.degradationPreference = 'maintain-resolution';
        s.setParameters(p).catch(() => {});
      }
    });
  }
}
function wachHalten() {
  const an = () => { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(() => {}); };
  an();
  document.addEventListener('visibilitychange', an);
}
