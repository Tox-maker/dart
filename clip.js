// Nimmt auf dem iPad auf (Scheibe vom Handy, auf Wunsch dazu die iPad-Kamera) und schneidet daraus einen Clip pro Spielzug. Die letzten 3 bleiben im Speicher.
'use strict';
const VOR = 4, NACH = 1.5; // Sekunden vor dem ersten und nach dem letzten gezählten Dart
// Zieht die schräg gefilmte Scheibe gerade: rechnet jeden Bildpunkt über das Gitter vom Handy um, auf der Grafikkarte.
class Gerade {
  constructor() {
    const c = this.c = document.createElement('canvas'), g = this.g = c.getContext('webgl', { alpha: false, preserveDrawingBuffer: true }); if (!g) return;
    c.addEventListener('webglcontextlost', () => { this.p = null; });
    const p = g.createProgram(), teil = (art, text) => { const s = g.createShader(art); g.shaderSource(s, text); g.compileShader(s); g.attachShader(p, s); };
    teil(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 u;uniform vec2 halb;void main(){u=a*halb*vec2(1.,-1.);gl_Position=vec4(a,0.,1.);}');
    teil(g.FRAGMENT_SHADER, 'precision highp float;varying vec2 u;uniform mat3 m;uniform sampler2D b;void main(){vec3 q=m*vec3(u,1.);vec2 t=q.xy/q.z;gl_FragColor=q.z>0.&&t.x>=0.&&t.x<=1.&&t.y>=0.&&t.y<=1.?texture2D(b,t):vec4(.09,.1,.13,1.);}');
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return; g.useProgram(p); this.p = p;
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const a = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
    g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [n, w] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, n, w);
  }
  // m: Gitter vom Handy, mm: Millimeter pro Bildpunkt. Liefert die fertige Fläche oder null.
  bild(v, m, b, h, mm) {
    const g = this.g; if (!this.p || !m || !m.p || !m.h) return null;
    const q = homographie(EICHPUNKTE, m.p); if (!q) return null;
    if (this.c.width !== b || this.c.height !== h) { this.c.width = b; this.c.height = h; g.viewport(0, 0, b, h); }
    try {
      g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, v);
      const [x, y, z] = [0, 1, 2].map(i => [q[i] / m.b, q[3 + i] / m.h, q[6 + i]]), f = z[2] < 0 ? -1 : 1;
      g.uniformMatrix3fv(g.getUniformLocation(this.p, 'm'), false, [...x, ...y, ...z].map(n => n * f));
      g.uniform2f(g.getUniformLocation(this.p, 'halb'), b * mm / 2, h * mm / 2); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); return this.c;
    } catch (e) { this.p = null; return null; }
  }
}
class Clip {
  constructor(flaeche, text) {
    this.c = flaeche; this.c.width = 1280; this.c.height = 720; this.g = flaeche.getContext('2d'); this.text = text; this.hoch = false; this.gerade = null;
    this.scheibe = this.film(); this.ich = this.film(); this.ichStrom = null; this.will = { kamera: false, mikro: false }; this.klang = null; this.pegel = 0; this.laut = 0; this.mitFilter = false; this.tonFehl = 0; this.mitte = null; this.auf = null; this.einfach = false; this.fehler = ''; this.laufend = null; this.fertige = []; this.typ = '';
    if (window.MediaRecorder) this.typ = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    this.einfach = !window.VideoEncoder; this.ton = null; this.pannen = 0;
    let n = 0; const bild = t => { requestAnimationFrame(bild); if (t - n < 30) return; n = t; this.malen(); this.kodieren(); }; requestAnimationFrame(bild);
    this.pulsS = new Puls(this.scheibe); this.pulsI = new Puls(this.ich); this.hilfe = { s: 0, i: 0, sw: 0, iw: 0 }; this.beiStillstand = null;
    setInterval(() => { this.wechseln(); this.wache(); this.mikroWache(); }, 1000); setInterval(() => this.messen(), 100);
    document.addEventListener('pointerdown', () => { if (this.will.mikro && this.klang && this.klang.x.state !== 'running') this.klang.x.resume().catch(() => {}); });
  }
  film() { const v = document.createElement('video'); v.muted = v.playsInline = v.autoplay = true; v.style.cssText = 'position:fixed;width:2px;height:2px;opacity:.01;pointer-events:none;left:0;bottom:0'; document.body.append(v); return v; }
  get bereit() { return (!this.einfach || !!this.typ) && (this.scheibe.videoWidth > 0 || !!(this.gast && this.gast())); }
  setzeScheibe(s) { this.pulsS.neu(); this.scheibe.srcObject = s; this.scheibe.play().catch(() => {}); }
  // Kamera und Mikrofon vom iPad, beides einzeln schaltbar. Immer in einer Anfrage: Zwei getrennte schalten sich auf iOS gegenseitig stumm.
  async quelle(will) {
    const alt = this.ichStrom, vorher = this.will; this.will = will; this.klangStart();
    try {
      if (alt) alt.getTracks().forEach(t => t.stop());
      this.ichStrom = null; this.ich.srcObject = null;
      if (will.kamera || will.mikro) {
        const s = await this.holeMich(); if (this.will !== will) { s.getTracks().forEach(t => t.stop()); return; }
        this.einhaengen(s);
      } else this.klangQuelle(null);
    } catch (e) {
      if (this.will === will) { this.will = { kamera: false, mikro: false }; this.klangQuelle(null); if (vorher.kamera || vorher.mikro) { this.will = vorher; try { this.einhaengen(await this.holeMich()); } catch (f) { this.will = { kamera: false, mikro: false }; } } }
      throw e;
    }
  }
  einhaengen(s) {
    this.ichStrom = s; this.pulsI.neu(); this.klangQuelle(s);
    if (s.getVideoTracks().length) { this.ich.srcObject = s; this.ich.play().catch(() => {}); }
  }
  // Ohne die Telefon-Filter: Sonst schneidet iOS alles weg, was keine Stimme ist, auch die Darts. Bleibt es damit stumm, geht es mit Filter weiter.
  holeMich() {
    const w = this.will, f = !!this.mitFilter;
    return navigator.mediaDevices.getUserMedia({ video: w.kamera ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } : false, audio: w.mikro ? { echoCancellation: f, noiseSuppression: f, autoGainControl: f } : false });
  }
  // Das Mikrofon läuft durch einen eigenen Mischer: lauter, gleichmäßig, und die Tonaufnahme reißt nicht ab, wenn iOS das Mikrofon kurz wegnimmt.
  klangStart() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = this.will.mikro ? 'play-and-record' : 'auto';
    } catch (e) {}
    if (!this.will.mikro) return;
    try {
      if (!this.klang) {
        const x = new (window.AudioContext || window.webkitAudioContext)(), laut = x.createGain(), grenze = x.createDynamicsCompressor(), messer = x.createAnalyser(), ziel = x.createMediaStreamDestination();
        grenze.threshold.value = -18; grenze.ratio.value = 12; grenze.attack.value = .003; grenze.release.value = .2; messer.fftSize = 2048;
        messer.connect(laut); laut.connect(grenze); grenze.connect(ziel); this.klang = { x, laut, messer, ziel, quelle: null, puffer: new Float32Array(2048) };
      }
      if (this.klang.x.state !== 'running') this.klang.x.resume().catch(() => {});
    } catch (e) { this.fehler = 'Klang: ' + e.message; }
  }
  klangQuelle(s) {
    const k = this.klang; this.laut = performance.now(); this.pegel = 0;
    if (!k || !k.x) return; if (k.quelle) { k.quelle.disconnect(); k.quelle = null; }
    if (s && s.getAudioTracks().length) { k.laut.gain.value = this.mitFilter ? 1.5 : 4; k.quelle = k.x.createMediaStreamSource(new MediaStream(s.getAudioTracks())); k.quelle.connect(k.messer); }
    if (this.ton && !this.ton.mischer) this.tonWeg();
  }
  // Wie laut ist es gerade (0 bis 1)? Ein echtes Mikrofon rauscht immer, glatte Null heißt: iOS liefert nichts.
  messen() {
    const k = this.klang; if (!k || !k.quelle || k.x.state !== 'running') { this.pegel = 0; return; }
    k.messer.getFloatTimeDomainData(k.puffer); let m = 0; for (const x of k.puffer) m = Math.max(m, Math.abs(x));
    if (m > 2e-5) this.laut = performance.now();
    this.pegel = Math.max(m, this.pegel * .8);
  }
  get mikroStumm() { return this.will.mikro && performance.now() - this.laut > 2500; }
  async mikroWache() {
    const spur = this.ichStrom && this.ichStrom.getAudioTracks()[0], jetzt = performance.now(); if (!this.will.mikro || !this.ichStrom || document.hidden) return;
    if (this.klang && this.klang.x.state !== 'running') { this.klang.x.resume().catch(() => {}); if (spur && spur.readyState === 'live') { this.laut = Math.max(this.laut, jetzt - 3000); return; } }
    if (!(jetzt - this.laut > 4000 || !spur || spur.readyState !== 'live') || jetzt - (this.mikroNeu || 0) < 8000) return;
    this.mikroNeu = jetzt; this.hilfe.m = (this.hilfe.m || 0) + 1; if (spur && spur.readyState === 'live') this.mitFilter = !this.mitFilter; // andere Betriebsart versuchen
    const alt = this.ichStrom, will = this.will; alt.getTracks().forEach(t => t.stop());
    try { const s = await this.holeMich(); if (this.will !== will || this.ichStrom !== alt) { s.getTracks().forEach(t => t.stop()); return; } this.einhaengen(s); } catch (e) { this.fehler = 'Mikrofon: ' + e.name; }
  }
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
        this.einhaengen(s);
      } catch (e) { this.fehler = 'iPad-Kamera: ' + e.name; }
    }
  }  // Ausschnitt füllt das Ziel, mittig um (mx, my)
  fuellen(v, x, y, b, h, mx, my, hoehe) {
    const vb = v.videoWidth, vh = v.videoHeight; let ah = Math.min(vh, hoehe || vh), ab = ah * b / h;
    if (ab > vb) { ab = vb; ah = ab * h / b; }
    const ax = Math.min(vb - ab, Math.max(0, (mx === undefined ? vb / 2 : mx) - ab / 2)), ay = Math.min(vh - ah, Math.max(0, (my === undefined ? vh / 2 : my) - ah / 2));
    this.g.drawImage(v, ax, ay, ab, ah, x, y, b, h);
  }
  // Quer- oder Hochformat. Die Aufnahme beginnt neu, fertige Clips bleiben liegen.
  format(hoch) {
    if (hoch === this.hoch) return; this.hoch = hoch; const o = this.auf;
    if (this.laufend) { clearTimeout(this.laufend.uhr); this.laufend = null; }
    if (o && o.einfach) this.stopp(); else if (o) { this.auf = null; try { o.k.close(); } catch (e) {} }
    this.c.width = hoch ? 720 : 1280; this.c.height = hoch ? 1280 : 720;
  }
  // Hochformat: oben der Werfer, an der Kante das Ergebnis, unten die ganze Scheibe
  malenHoch(v, gast, m, zwei, t) {
    const g = this.g, o = zwei ? 534 : 0, leiste = t ? 86 : 0, b = 720, y = zwei ? o + leiste : 0, h = 1280 - o - leiste;
    if (zwei) { const i = this.ich; this.fuellen(i, 0, 0, b, o, i.videoWidth * .525, i.videoHeight * .41, i.videoHeight * .62); }
    if (gast) { const s = Math.min(b, h); g.drawImage(v, (b - s) / 2, y + (h - s) / 2, s, s); }
    else {
      const f = m && (this.gerade = this.gerade || new Gerade()).bild(v, m, b, h, zwei ? .69 : .65);
      if (f) g.drawImage(f, 0, y); else { const k = m ? v.videoWidth / m.b : 1; this.fuellen(v, 0, y, b, h, m && m.x * k, m && m.y * k, m && m.r * 2.75 * k * (zwei ? 1 : h / b)); }
    }
    if (!t) return; const u = zwei ? o : 1280 - leiste, z = u + 47;
    g.fillStyle = '#bd302f'; g.fillRect(0, u, b, leiste); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    g.font = '56px Bebas'; g.textAlign = 'left'; g.fillText(t.name, 26, z, 215); g.textAlign = 'center'; g.fillText(t.darts, 385, z, 270);
    g.font = '78px Bebas'; g.textAlign = 'right'; g.fillText(t.punkte, 694, z + 1, 160); g.textBaseline = 'alphabetic';
  }
  malen() {
    const gast = this.gast && this.gast(), v = gast || this.scheibe, g = this.g, m = gast ? null : this.mitte, zwei = this.ichStrom && this.ich.videoWidth && this.pulsI.still < 2.5; // steht die iPad-Kamera, lieber die Scheibe groß als ein schwarzes Bild
    g.fillStyle = '#242424'; g.fillRect(0, 0, this.c.width, this.c.height);
    if (!v.videoWidth) { g.fillStyle = '#8d8d8d'; g.font = '64px Bebas'; g.textAlign = 'center'; g.fillText('KEIN BILD VOM HANDY', this.c.width / 2, this.c.height / 2 + 20); return; }
    if (this.hoch) { this.malenHoch(v, gast, m, zwei, this.text()); return; }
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
    const o = { schnitt: new Schnitt(90), seit: performance.now(), letztes: 0, schluessel: 0, bilder: 0, k: null, b: this.c.width, h: this.c.height }; this.auf = o;
    try {
      let konfig = null;
      for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) for (const latencyMode of ['realtime', 'quality']) {
        const x = { codec, width: o.b, height: o.h, bitrate: 5e6, framerate: 30, latencyMode, avc: { format: 'avc' } };
        if (!konfig && (await VideoEncoder.isConfigSupported(x).catch(() => ({}))).supported) konfig = x;
      }
      if (!konfig) throw new Error('kein Kodierer');
      const k = new VideoEncoder({
        output: (b, m) => {
          const d = m && m.decoderConfig && m.decoderConfig.description;
          if (d && !o.schnitt.spuren) o.schnitt.film(o.b, o.h, new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)));
          if (!o.schnitt.spuren) return;
          const u = new Uint8Array(b.byteLength); b.copyTo(u); o.schnitt.dazuBild(b.timestamp / 1e6, b.type === 'key', u); o.bilder++; o.letztes = performance.now();
        },
        error: e => { this.panne(o, e.message); }
      });
      if (this.auf !== o) { k.close(); return; } // Format inzwischen gewechselt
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
    const typ = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)), mischer = !!this.klang && this.klang.x.state === 'running' && this.tonFehl < 2, spur = mischer ? this.klang.ziel.stream.getAudioTracks()[0] : this.ichStrom && this.ichStrom.getAudioTracks()[0];
    if (!this.will.mikro || !typ || !spur || spur.readyState !== 'live') return;
    const o = { mischer, schnitt: new Schnitt(90), seit: performance.now(), letztes: performance.now(), abstand: [], kette: Promise.resolve() }; this.ton = o;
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
    if (this.ton && this.ton.mischer && jetzt - this.ton.seit > 6000 && !this.tonSpur(this.ton)) { this.tonFehl++; this.tonWeg(); }
    if (this.ton && !this.ton.mischer && this.klang && this.klang.x.state === 'running' && this.tonFehl < 2) this.tonWeg();
    if (this.ton && (!this.will.mikro || !this.ton.r || this.ton.r.state !== 'recording' || jetzt - this.ton.letztes > 6000)) this.tonWeg();
    if (!this.ton && this.will.mikro) this.tonNeu();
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
    c.bereit = this.ausschnitt(l.von, bis, c).then(b => {
      if (!b || !b.size) return;
      const typ = b.type;
      c.datei = new File([b], 'Dart ' + new Date().toLocaleString('de-DE').replace(/[.:,]+/g, '-') + (typ === 'video/mp4' ? '.mp4' : '.webm'), { type: typ });
    }).catch(e => { this.fehler = 'Clip: ' + e.message; });
    this.fertige.unshift(c); this.fertige.length = Math.min(3, this.fertige.length);
  }
  async ausschnitt(von, bis, c = {}) {
    const o = this.auf; if (!o) return null;
    if (o.einfach) { const x = await this.stopp(); this.wechseln(); return new Blob(x.teile, { type: this.typ.split(';')[0] }); }
    for (let i = 0; i < 20 && o.schnitt.ende < bis; i++) await new Promise(f => setTimeout(f, 100));
    let ton = null; const t = this.ton;
    if (this.tonSpur(t)) { // der Ton kommt in Stücken von etwa einer Sekunde
      for (let i = 0; i < 12; i++) { await t.kette; const s = this.tonSpur(t); if (s.ende / s.takt + this.versatz(t) >= bis) break; await new Promise(f => setTimeout(f, 150)); }
      ton = this.tonSpur(t); ton.versatz = this.versatz(t);
      if (ton.ende / ton.takt + ton.versatz < von + 1) ton = null;
    }
    c.ton = !!ton;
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
    return `Clip v21 ${this.hoch ? 'hoch' + (this.gerade && this.gerade.p && this.mitte && this.mitte.p ? ' gerade' : ' schräg') : 'quer'} ${this.einfach ? 'einfach ' + this.typ : o && o.codec || 'startet'}, ${b ? b.proben.length + ' Bilder in ' + (o.schnitt.ende - o.schnitt.anfang).toFixed(1) + ' s' : 'keine Bilder'}, Ton ${s ? this.versatz(this.ton).toFixed(1) : 'nein'} Mikro ${this.will.mikro ? (this.klang ? this.klang.x.state : 'ohne Mischer') + ' ' + this.pegel.toFixed(4) + (this.mitFilter ? ' Filter' : '') + ' neu ' + (this.hilfe.m || 0) : 'aus'}, Clips ${this.fertige.length}, Pannen ${this.pannen}, Handybild ${this.pulsS.rate}/s neu ${this.hilfe.s}, iPad-Kamera ${this.will.kamera ? this.pulsI.rate + '/s' : 'aus'} neu ${this.hilfe.i} ${this.fehler}`;
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) clip.sichtbar = performance.now(); });