// Nimmt auf dem iPad auf (Scheibe vom Handy, auf Wunsch dazu die iPad-Kamera) und schneidet daraus einen Clip pro Spielzug. Die letzten 3 bleiben im Speicher.
'use strict';
const VOR = 4, NACH = 1.5; // Sekunden vor dem ersten und nach dem letzten gezählten Dart
class Clip {
  constructor(flaeche, text) {
    this.c = flaeche; this.c.width = 1280; this.c.height = 720; this.g = flaeche.getContext('2d'); this.text = text;
    this.scheibe = this.film(); this.ich = this.film(); this.ichStrom = null; this.mitte = null; this.auf = null; this.einfach = false; this.fehler = ''; this.laufend = null; this.fertige = []; this.typ = '';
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
  // Eine einzige Aufnahme läuft durch. Der Schnitt liest mit und vergisst alles, was älter als gut eine Minute ist.
  neu() {
    const s = this.c.captureStream(30);
    if (this.ichStrom) this.ichStrom.getAudioTracks().forEach(t => s.addTrack(t));
    const o = { bild: s.getVideoTracks(), seit: performance.now(), schnitt: new Schnitt(), teile: [], kette: Promise.resolve(), abstand: [], stuecke: 0 };
    o.r = new MediaRecorder(s, { mimeType: this.typ, videoBitsPerSecond: 6e6, videoKeyFrameIntervalDuration: 1000 });
    o.r.ondataavailable = e => {
      if (!e.data.size) return;
      const da = performance.now(); o.stuecke++;
      if (this.einfach) { o.teile.push(e.data); return; }
      o.kette = o.kette.then(async () => {
        o.schnitt.dazu(new Uint8Array(await e.data.arrayBuffer()));
        if (o.schnitt.bild) { o.erstes = o.erstes === undefined ? o.schnitt.anfang : o.erstes; o.abstand.push(da / 1000 - o.schnitt.ende); if (o.abstand.length > 20) o.abstand.shift(); }
      }).catch(f => { this.fehler = 'Schnitt: ' + f.message; this.einfach = true; });
    };
    o.r.onerror = e => { this.fehler = 'Aufnahme: ' + (e.error && e.error.name); };
    o.r.start(1000); return o;
  }
  // Uhrzeit (Sekunden) minus Zeit in der Aufnahme
  versatz(o) {
    const frueh = Math.min(...o.abstand), start = o.seit / 1000 - o.erstes;
    return start <= frueh + .3 && frueh - start < 3 ? start : frueh;
  }
  wechseln() {
    if (!this.bereit) return;
    if (this.auf && this.auf.r.state !== 'recording') this.auf = null; // z. B. nach einem Anruf
    if (this.auf && !this.einfach && !this.auf.schnitt.bild && performance.now() - this.auf.seit > 15000) { this.fehler = this.auf.schnitt.fehler || 'Aufnahme nicht lesbar'; this.einfach = true; }
    if (this.einfach && this.auf && !this.auf.einfach) this.stopp();
    if (!this.auf) try { this.auf = this.neu(); this.auf.einfach = this.einfach; } catch (e) { this.fehler = e.message; this.typ = ''; }
  }
  stopp() { const o = this.auf; this.auf = null; if (!o) return Promise.resolve(null); return new Promise(f => { const weg = () => { o.bild.forEach(t => t.stop()); f(o); }; o.r.onstop = weg; try { o.r.stop(); } catch (e) { weg(); } }); }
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
      const typ = this.typ.split(';')[0];
      c.datei = new File([b], 'Dart ' + new Date().toLocaleString('de-DE').replace(/[.:,]+/g, '-') + (typ === 'video/mp4' ? '.mp4' : '.webm'), { type: typ });
    }).catch(e => { this.fehler = 'Clip: ' + e.message; });
    this.fertige.unshift(c); this.fertige.length = Math.min(3, this.fertige.length);
  }
  async ausschnitt(von, bis) {
    const o = this.auf; if (!o) return null;
    if (o.einfach) { const x = await this.stopp(); this.wechseln(); return new Blob(x.teile, { type: this.typ.split(';')[0] }); }
    // Die Aufnahme kommt in Stücken von etwa einer Sekunde: warten, bis das Ende da ist.
    for (let i = 0; i < 40; i++) {
      await o.kette;
      if (o.schnitt.bild && o.schnitt.ende + this.versatz(o) >= bis) break;
      if (i % 5 === 4 && o.r.state === 'recording') try { o.r.requestData(); } catch (e) {}
      await new Promise(f => setTimeout(f, 150));
    }
    if (!o.schnitt.bild) return null;
    const v = this.versatz(o); return o.schnitt.schneiden(von - v, bis - v);
  }
  verwerfen() { if (this.laufend) { clearTimeout(this.laufend.uhr); this.laufend = null; } this.stopp(); }
  // Die letzten 3 Spielzüge, neuester zuerst. Ist einer gerade zu Ende, kurz auf den Nachlauf warten.
  async holen() {
    while (this.laufend && this.laufend.uhr) await new Promise(f => setTimeout(f, 100));
    const l = [...this.fertige]; await Promise.all(l.map(c => c.bereit)); return l.filter(c => c.datei);
  }
  // Für den Bericht
  get stand() { const o = this.auf, b = o && o.schnitt.bild; return `Clip ${this.typ} ${this.einfach ? 'einfach' : 'Schnitt'} Stücke ${o ? o.stuecke : '-'} Bilder ${b ? b.proben.length : 0} volle ${b ? b.proben.filter(p => p.voll).length : 0} in ${b ? (o.schnitt.ende - o.schnitt.anfang).toFixed(1) : 0} s ${this.fehler}`; }
}