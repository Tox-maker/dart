// Nimmt auf dem iPad laufend auf (Scheibe vom Handy, auf Wunsch dazu die iPad-Kamera) und gibt die letzten 30 bis 60 Sekunden heraus.
'use strict';
class Clip {
  constructor(flaeche, text) {
    this.c = flaeche; this.c.width = 1280; this.c.height = 720; this.g = flaeche.getContext('2d'); this.text = text;
    this.scheibe = this.film(); this.ich = this.film(); this.ichStrom = null; this.mitte = null; this.rec = []; this.typ = '';
    if (window.MediaRecorder) this.typ = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    let n = 0; const bild = () => { if (n++ % 2 === 0 || this.langsam) this.malen(); requestAnimationFrame(bild); }; bild();
    setInterval(() => this.wechseln(), 1000);
  }
  film() { const v = document.createElement('video'); v.muted = v.playsInline = v.autoplay = true; v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none;left:0;bottom:0'; document.body.append(v); return v; }
  get bereit() { return !!this.typ && this.scheibe.videoWidth > 0; }
  setzeScheibe(s) { this.scheibe.srcObject = s; this.scheibe.play().catch(() => {}); }
  async michFilmen(an) {
    if (this.ichStrom) { this.ichStrom.getTracks().forEach(t => t.stop()); this.ichStrom = null; this.ich.srcObject = null; }
    if (an) {
      this.ichStrom = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true });
      this.ich.srcObject = this.ichStrom; this.ich.play().catch(() => {});
    }
    this.verwerfen();
  }
  // Ausschnitt füllt das Ziel, mittig um (mx, my)
  fuellen(v, x, y, b, h, mx, my, hoehe) {
    const vb = v.videoWidth, vh = v.videoHeight; let ah = Math.min(vh, hoehe || vh), ab = ah * b / h;
    if (ab > vb) { ab = vb; ah = ab * h / b; }
    const ax = Math.min(vb - ab, Math.max(0, (mx === undefined ? vb / 2 : mx) - ab / 2)), ay = Math.min(vh - ah, Math.max(0, (my === undefined ? vh / 2 : my) - ah / 2));
    this.g.drawImage(v, ax, ay, ab, ah, x, y, b, h);
  }
  malen() {
    const g = this.g, m = this.mitte, zwei = this.ichStrom && this.ich.videoWidth;
    g.fillStyle = '#242424'; g.fillRect(0, 0, 1280, 720);
    if (!this.scheibe.videoWidth) { g.fillStyle = '#8d8d8d'; g.font = '64px Bebas'; g.textAlign = 'center'; g.fillText('KEIN BILD VOM HANDY', 640, 380); return; }
    const k = m ? this.scheibe.videoWidth / m.b : 1;
    if (zwei) {
      this.fuellen(this.scheibe, 0, 0, 640, 720, m && m.x * k, m && (m.y + m.r * .17) * k, m && m.r * 2.7 * k);
      this.fuellen(this.ich, 644, 0, 636, 720);
    } else this.fuellen(this.scheibe, 0, 0, 1280, 720);
    const t = this.text();
    if (!t) return;
    g.fillStyle = '#bd302f'; g.fillRect(0, 628, 1280, 92); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    g.font = '58px Bebas'; g.textAlign = 'left'; g.fillText(t.name, 32, 678, 380);
    g.textAlign = 'center'; g.fillText(t.darts, 640, 678, 440);
    g.font = '84px Bebas'; g.textAlign = 'right'; g.fillText(t.punkte, 1248, 680, 330); g.textBaseline = 'alphabetic';
  }
  neu() {
    const s = this.c.captureStream(30);
    if (this.ichStrom) this.ichStrom.getAudioTracks().forEach(t => s.addTrack(t));
    const r = new MediaRecorder(s, { mimeType: this.typ, videoBitsPerSecond: 7e6 }), teile = [];
    r.ondataavailable = e => { if (e.data.size) teile.push(e.data); };
    const o = { r, teile, seit: performance.now() }; r.start(1000); return o;
  }
  alter(o) { return (performance.now() - o.seit) / 1000; }
  // Zwei Aufnahmen laufen versetzt. Die ältere endet erst, wenn die jüngere 30 Sekunden hat.
  wechseln() {
    if (!this.bereit) { if (this.rec.length) this.verwerfen(); return; }
    try {
      this.rec = this.rec.filter(o => o.r.state === 'recording');
      if (!this.rec.length) this.rec.push(this.neu());
      else if (this.rec.length === 1 && this.alter(this.rec[0]) >= 30) this.rec.push(this.neu());
      else if (this.rec.length === 2 && this.alter(this.rec[1]) >= 30) { this.ende(this.rec.shift()); this.rec.push(this.neu()); }
    } catch (e) { console.error(e); this.typ = ''; }
  }
  ende(o) { return new Promise(f => { o.r.onstop = () => f(o.teile); try { o.r.stop(); } catch (e) { f(o.teile); } }); }
  verwerfen() { this.rec.splice(0).forEach(o => this.ende(o)); }
  async holen() {
    const o = this.rec.shift();
    if (!o) return null;
    const dauer = this.alter(o), teile = await this.ende(o), typ = this.typ.split(';')[0];
    return { dauer, datei: new File([new Blob(teile, { type: typ })], 'Dart ' + new Date().toLocaleString('de-DE').replace(/[.:,]+/g, '-') + (typ === 'video/mp4' ? '.mp4' : '.webm'), { type: typ }) };
  }
}
