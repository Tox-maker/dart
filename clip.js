// Nimmt auf dem iPad auf (Scheibe vom Handy, auf Wunsch dazu die iPad-Kamera) und schneidet daraus einen Clip pro Spielzug. Die letzten 3 bleiben im Speicher.
'use strict';
const VOR = 4, NACH = 1.5; // Sekunden vor dem ersten und nach dem letzten gezählten Dart
class Clip {
  constructor(flaeche, text) {
    this.c = flaeche; this.c.width = 1280; this.c.height = 720; this.g = flaeche.getContext('2d'); this.text = text;
    this.scheibe = this.film(); this.ich = this.film(); this.ichStrom = null; this.mitte = null; this.auf = null; this.einfach = false; this.fehler = ''; this.laufend = null; this.fertige = []; this.typ = '';
    if (window.MediaRecorder) this.typ = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    this.einfach = !window.VideoEncoder; this.ton = null; this.pannen = 0;
    let n = 0; const bild = t => { requestAnimationFrame(bild); if (t - n < 30) return; n = t; this.malen(); this.kodieren(); }; requestAnimationFrame(bild);
    this.pulsS = new Puls(this.scheibe); this.pulsI = new Puls(this.ich); this.hilfe = { s: 0, i: 0, sw: 0, iw: 0 }; this.beiStillstand = null;
    setInterval(() => { this.wechseln(); this.wache(); }, 1000);
  }
  film() { const v = document.createElement('video'); v.muted = v.playsInline = v.autoplay = true; v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none;left:0;bottom:0'; document.body.append(v); return v; }
  get bereit() { return (!this.einfach || !!this.typ) && (this.scheibe.videoWidth > 0 || !!(this.gast && this.gast())); }
  setzeScheibe(s) { this.pulsS.neu(); this.scheibe.srcObject = s; this.scheibe.play().catch(() => {}); }
  async michFilmen(an) {
    if (this.ichStrom) { this.ichStrom.getTracks().forEach(t => t.stop()); this.ichStrom = null; this.ich.srcObject = null; }
    if (an) {
      this.ichStrom = await this.holeMich();
      this.pulsI.neu(); this.ich.srcObject = this.ichStrom; this.ich.play().catch(() => {});
    }
    this.verwerfen();
  }
  // Ohne die Telefon-Filter: Sonst schneidet iOS alles weg, was keine Stimme ist, auch die Darts.
  holeMich() { return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  // Bleibt ein Bild stehen, Stufe für Stufe wieder anstoßen: abspielen, neu einhängen, Quelle neu holen.
  async wache() {
    if (document.hidden) { this.pulsS.neu(); this.pulsI.neu(); return; }
    const jetzt = performance.now(), h = this.hilfe, wecken = (v, p) => {
      if (p.still > 1.5 && v.paused) v.play().catch(() => {});
      if (p.still < 1) p.gehaengt = false; else if (p.still > 3 && !p.gehaengt) { p.gehaengt = true; const s = v.srcObject; v.srcObject = null; v.srcObject = s; v.play().catch(() => {}); }
    };
    if (this.scheibe.srcObject) {
      wecken(this.scheibe, this.pulsS);
      if (this.pulsS.still > 4.5 && jetzt - h.sw > 7000 && this.beiStillstand) { h.sw = jetzt; h.s++; this.beiStillstand(); }
    }
    const spur = this.ichStrom && this.ichStrom.getVideoTracks()[0]; if (!spur) return;
    wecken(this.ich, this.pulsI);
    if ((this.pulsI.still > 4.5 || spur.readyState !== 'live') && jetzt - h.iw > 7000) {
      h.iw = jetzt; h.i++; const alt = this.ichStrom;
      try {
        alt.getTracks().forEach(t => t.stop()); const s = await this.holeMich();
        if (this.ichStrom !== alt) { s.getTracks().forEach(t => t.stop()); return; } // inzwischen ausgeschaltet
        this.ichStrom = s; this.pulsI.neu(); this.ich.srcObject = s; this.ich.play().catch(() => {}); this.tonWeg();
      } catch (e) { this.fehler = 'iPad-Kamera: ' + e.name; }
    }
  }  // Ausschnitt füllt das Ziel, mittig um (mx, my)
  fuellen(v, x, y, b, h, mx, my, hoehe) {
    const vb = v.videoWidth, vh = v.videoHeight; let ah = Math.min(vh, hoehe || vh), ab = ah * b / h;
    if (ab > vb) { ab = vb; ah = ab * h / b; }
    const ax = Math.min(vb - ab, Math.max(0, (mx === undefined ? vb / 2 : mx) - ab / 2)), ay = Math.min(vh - ah, Math.max(0, (my === undefined ? vh / 2 : my) - ah / 2));
    this.g.drawImage(v, ax, ay, ab, ah, x, y, b, h);
  }
  malen() {
    const gast = this.gast && this.gast(), v = gast || this.scheibe, g = this.g, m = gast ? null : this.mitte, zwei = this.ichStrom && this.ich.videoWidth && this.pulsI.still < 2.5; // steht die iPad-Kamera, lieber die Scheibe groß als ein schwarzes Bild
    g.fillStyle = '#242424'; g.fillRect(0, 0, 1280, 720);
    if (!v.videoWidth) { g.fillStyle = '#8d8d8d'; g.font = '64px Bebas'; g.textAlign = 'center'; g.fillText('KEIN BILD VOM HANDY', 640, 380); return; }
    const k = m ? v.videoWidth / m.b : 1;
    if (zwei) {
      if (gast) this.fuellen(v, 6, 0, 628, 628); else this.fuellen(v, 0, 0, 640, 720, m && m.x * k, m && (m.y + m.r * .17) * k, m && m.r * 2.7 * k);
      this.fuellen(this.ich, 644, 0, 636, 720);
    } else if (gast) this.fuellen(v, 326, 0, 628, 628); else this.fuellen(v, 0, 0, 1280, 720);
    const t = this.text();
    if (!t) return;
    g.fillStyle = '#bd302f'; g.fillRect(0, 628, 1280, 92); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    g.font = '58px Bebas'; g.textAlign = 'left'; g.fillText(t.name, 32, 678, 380);
    g.textAlign = 'center'; g.fillText(t.darts, 640, 678, 440);
    g.font = '84px Bebas'; g.textAlign = 'right'; g.fillText(t.punkte, 1248, 680, 330); g.textBaseline = 'alphabetic';
  }
  // Bilder direkt kodieren, mit eigener Uhr. Safari hängt die Bildzeiten einer normalen Aufnahme ans Mikrofon:
  // Setzt das aus, wird das Video zum Zeitraffer oder bleibt stehen. Deshalb laufen Bild und Ton getrennt.
  async neu() {
    const o = { schnitt: new Schnitt(90), seit: performance.now(), letztes: 0, schluessel: 0, bilder: 0, k: null }; this.auf = o;
    try {
      let konfig = null;
      for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) for (const latencyMode of ['realtime', 'quality']) {
        const x = { codec, width: 1280, height: 720, bitrate: 5e6, framerate: 30, latencyMode, avc: { format: 'avc' } };
        if (!konfig && (await VideoEncoder.isConfigSupported(x).catch(() => ({}))).supported) konfig = x;
      }
      if (!konfig) throw new Error('kein Kodierer');
      const k = new VideoEncoder({
        output: (b, m) => {
          const d = m && m.decoderConfig && m.decoderConfig.description;
          if (d && !o.schnitt.spuren) o.schnitt.film(1280, 720, new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)));
          if (!o.schnitt.spuren) return;
          const u = new Uint8Array(b.byteLength); b.copyTo(u); o.schnitt.dazuBild(b.timestamp / 1e6, b.type === 'key', u); o.bilder++; o.letztes = performance.now();
        },
        error: e => { this.panne(o, e.message); }
      });
      k.configure(konfig); o.codec = konfig.codec + ' ' + konfig.latencyMode; o.k = k;
    } catch (e) { this.panne(o, e.message); }
  }
  panne(o, text) { this.fehler = 'Bild: ' + text; if (this.auf !== o) return; this.auf = null; try { o.k.close(); } catch (e) {} if (o.bilder > 300) this.pannen = 0; if (++this.pannen >= 4 && this.typ) this.einfach = true; }
  kodieren() {
    const o = this.auf; if (!o || o.einfach || !o.k || !this.bereit || o.k.encodeQueueSize > 4) return;
    const t = performance.now(), voll = t - o.schluessel >= 1000; if (voll) o.schluessel = t;
    try { const f = new VideoFrame(this.c, { timestamp: Math.round(t * 1000), alpha: 'discard' }); try { o.k.encode(f, { keyFrame: voll }); } finally { f.close(); } } catch (e) { this.panne(o, e.message); }
  }
  // Ton als eigene Aufnahme. Klappt er nicht, gibt es den Clip eben ohne Ton.
  tonNeu() {
    const typ = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)), spur = this.ichStrom && this.ichStrom.getAudioTracks()[0];
    if (!typ || !spur || spur.readyState !== 'live') return;
    const o = { schnitt: new Schnitt(90), seit: performance.now(), letztes: performance.now(), abstand: [], kette: Promise.resolve() }; this.ton = o;
    try {
      o.r = new MediaRecorder(new MediaStream([spur]), { mimeType: typ });
      o.r.ondataavailable = e => {
        if (!e.data.size) return; const da = o.letztes = performance.now();
        o.kette = o.kette.then(async () => {
          o.schnitt.dazu(new Uint8Array(await e.data.arrayBuffer()));
          const s = this.tonSpur(o); if (!s) return;
          if (o.erstes === undefined) o.erstes = s.proben[0].t / s.takt;
          o.abstand.push(da / 1000 - s.ende / s.takt); if (o.abstand.length > 3) o.abstand.shift();
        }).catch(f => { this.fehler = 'Ton: ' + f.message; });
      };
      o.r.start(1000);
    } catch (e) { this.fehler = 'Ton: ' + e.message; }
  }
  tonSpur(o) { return o && o.schnitt.spuren && o.schnitt.spuren.find(s => s.art === 'soun' && s.proben.length); }
  // Uhrzeit (Sekunden) minus Zeit in der Tonaufnahme
  versatz(o) {
    const frueh = Math.min(...o.abstand), start = o.seit / 1000 - o.erstes;
    return start <= frueh + .3 && frueh - start < .8 ? start : frueh;
  }
  tonWeg() { const o = this.ton; this.ton = null; if (o && o.r && o.r.state !== 'inactive') try { o.r.stop(); } catch (e) {} }
  // Notlösung für alte Geräte: normale Aufnahme, eine je Spielzug
  neuEinfach() {
    const s = this.c.captureStream(30);
    const o = { einfach: true, bild: s.getVideoTracks(), seit: performance.now(), teile: [] };
    o.r = new MediaRecorder(s, { mimeType: this.typ, videoBitsPerSecond: 6e6 });
    o.r.ondataavailable = e => { if (e.data.size) o.teile.push(e.data); };
    o.r.onerror = e => { this.fehler = 'Aufnahme: ' + (e.error && e.error.name); };
    o.r.start(1000); return o;
  }
  // Jede Sekunde: läuft noch alles? Sonst neu starten.
  wechseln() {
    if (!this.bereit) return;
    const jetzt = performance.now(), o = this.auf;
    if (o && o.einfach) { if (o.r.state !== 'recording') this.auf = null; }
    else if (o && this.einfach) this.auf = null;
    else if (o && !document.hidden && jetzt - Math.max(o.seit, o.letztes, this.sichtbar || 0) > 5000) this.panne(o, 'keine Bilder mehr');
    if (!this.auf) { if (this.einfach) try { this.auf = this.neuEinfach(); } catch (e) { this.fehler = e.message; } else this.neu(); }
    if (this.einfach) return;
    if (this.ton && (!this.ichStrom || !this.ton.r || this.ton.r.state !== 'recording' || jetzt - this.ton.letztes > 6000)) this.tonWeg();
    if (!this.ton && this.ichStrom) this.tonNeu();
  }
  stopp() { const o = this.auf; this.auf = null; if (!o || !o.einfach) return Promise.resolve(null); return new Promise(f => { const weg = () => { o.bild.forEach(t => t.stop()); f(o); }; o.r.onstop = weg; try { o.r.stop(); } catch (e) { weg(); } }); }
  // Stand vom Spielzug: { id, titel, darts: Anzahl, fertig, neu: gerade kam ein Dart dazu }. null: Spiel verlassen.
  zug(z) {
    const l = this.laufend, jetzt = performance.now() / 1000;
    if (l && (!z || l.id !== z.id)) this.abschliessen(jetzt);
    else if (l && !z.darts) { clearTimeout(l.uhr); this.laufend = null; }
    if (!z) return;
    const da = this.fertige.find(c => c.id === z.id); if (da) da.titel = z.titel;
    if (this.einfach && !this.laufend && !da && !z.darts && this.zugId !== z.id) { this.zugId = z.id; this.stopp(); this.wechseln(); } // Notlösung: eine Aufnahme je Spielzug
    if (!this.laufend && !da && z.neu && this.auf) this.laufend = { id: z.id, von: Math.max(jetzt - VOR, this.letztes || 0), uhr: 0 };
    if (!this.laufend) return;
    this.laufend.titel = z.titel;
    if (z.fertig && !this.laufend.uhr) this.laufend.uhr = setTimeout(() => this.abschliessen(jetzt + NACH), NACH * 1000);
    if (!z.fertig) { clearTimeout(this.laufend.uhr); this.laufend.uhr = 0; }
  }
  // Spielzug ist vorbei: Clip herausschneiden, nur die letzten 3 bleiben
  abschliessen(bis) {
    const l = this.laufend; if (!l) return; this.laufend = null; clearTimeout(l.uhr);
    const c = { id: l.id, titel: l.titel, datei: null }; this.letztes = bis;
    c.bereit = this.ausschnitt(l.von, bis).then(b => {
      if (!b || !b.size) return;
      const typ = b.type;
      c.datei = new File([b], 'Dart ' + new Date().toLocaleString('de-DE').replace(/[.:,]+/g, '-') + (typ === 'video/mp4' ? '.mp4' : '.webm'), { type: typ });
    }).catch(e => { this.fehler = 'Clip: ' + e.message; });
    this.fertige.unshift(c); this.fertige.length = Math.min(3, this.fertige.length);
  }
  async ausschnitt(von, bis) {
    const o = this.auf; if (!o) return null;
    if (o.einfach) { const x = await this.stopp(); this.wechseln(); return new Blob(x.teile, { type: this.typ.split(';')[0] }); }
    for (let i = 0; i < 20 && o.schnitt.ende < bis; i++) await new Promise(f => setTimeout(f, 100));
    let ton = null; const t = this.ton;
    if (this.tonSpur(t)) { // der Ton kommt in Stücken von etwa einer Sekunde
      for (let i = 0; i < 12; i++) { await t.kette; const s = this.tonSpur(t); if (s.ende / s.takt + this.versatz(t) >= bis) break; await new Promise(f => setTimeout(f, 150)); }
      ton = this.tonSpur(t); ton.versatz = this.versatz(t);
      if (ton.ende / ton.takt + ton.versatz < von + 1) ton = null;
    }
    const b = o.schnitt.schneiden(von, bis, ton); if (!b) this.fehler = 'Clip leer: ' + von.toFixed(1) + '-' + bis.toFixed(1) + ' von ' + o.schnitt.anfang.toFixed(1) + '-' + o.schnitt.ende.toFixed(1); return b;
  }
  verwerfen() { if (this.laufend) { clearTimeout(this.laufend.uhr); this.laufend = null; } this.stopp(); this.tonWeg(); this.wechseln(); }  // Die letzten 3 Spielzüge, neuester zuerst. Ist einer gerade zu Ende, kurz auf den Nachlauf warten.
  async holen() {
    while (this.laufend && this.laufend.uhr) await new Promise(f => setTimeout(f, 100));
    const l = [...this.fertige]; await Promise.all(l.map(c => c.bereit)); return l.filter(c => c.datei);
  }
  // Für den Bericht
  get stand() {
    const o = this.auf, b = o && !o.einfach && o.schnitt.bild, s = this.tonSpur(this.ton);
    return `Clip v19 ${this.einfach ? 'einfach ' + this.typ : o && o.codec || 'startet'}, ${b ? b.proben.length + ' Bilder in ' + (o.schnitt.ende - o.schnitt.anfang).toFixed(1) + ' s' : 'keine Bilder'}, Ton ${s ? this.versatz(this.ton).toFixed(1) : 'nein'}, Clips ${this.fertige.length}, Pannen ${this.pannen}, Handybild ${this.pulsS.rate}/s neu ${this.hilfe.s}, iPad-Kamera ${this.ichStrom ? this.pulsI.rate + '/s' : 'aus'} neu ${this.hilfe.i} ${this.fehler}`;
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) clip.sichtbar = performance.now(); });