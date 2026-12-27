// Künstliche Dartscheibe zum Testen ohne echte Kamera (kamera.html?demo=1 und test.html).
'use strict';
class Szene {
  constructor({ ort = [-620, 250, 1000], f = 1050, breite = 1280, hoehe = 720, rauschen = 4, ziel = [0, 0, 0], kram = false, spitze = '#b9bcc2' } = {}) {
    Object.assign(this, { ort, f, breite, hoehe, rauschen, kram, spitze, darts: [], licht: 1 });
    const norm = v => { const l = Math.hypot(...v); return v.map(k => k / l); };
    const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    // Welt: x rechts, y unten, z von der Scheibe weg zum Werfer
    this.vor = norm(ort.map((k, i) => ziel[i] - k));
    this.rechts = norm(kreuz(this.vor, [0, 1, 0]));
    this.unten = kreuz(this.vor, this.rechts).map(k => -k);
    this.canvas = document.createElement('canvas');
    this.canvas.width = breite; this.canvas.height = hoehe;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.grund = this.scheibe();
    this.zeichnen();
  }
  projekt(x, y, z) {
    const d = [x - this.ort[0], y - this.ort[1], z - this.ort[2]], dot = v => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
    const t = dot(this.vor);
    return { x: this.f * dot(this.rechts) / t + this.breite / 2, y: this.f * dot(this.unten) / t + this.hoehe / 2, t };
  }
  scheibe() {
    const bild = this.ctx.createImageData(this.breite, this.hoehe);
    for (let py = 0; py < this.hoehe; py++) for (let px = 0; px < this.breite; px++) {
      const u = (px - this.breite / 2) / this.f, v = (py - this.hoehe / 2) / this.f;
      const r = [0, 1, 2].map(i => this.vor[i] + u * this.rechts[i] + v * this.unten[i]);
      const t = -this.ort[2] / r[2], x = this.ort[0] + t * r[0], y = this.ort[1] + t * r[1], a = Math.hypot(x, y);
      let c = [196, 186, 170];
      if (this.kram && a > 260 && x > 0) c = [[180, 40, 40], [30, 110, 60], [90, 60, 40]][(Math.floor(x / 23) + Math.floor(y / 31) * 2 + 999) % 3]; // rot-grünes Zeug daneben
      if (a < 225) {
        const s = feld(x, y), hell = REIHE.indexOf(s.zahl) % 2;
        if (s.name === 'Bull') c = [190, 40, 38];
        else if (s.name === '25') c = [30, 120, 70];
        else if (a > R.d2) c = [24, 24, 26];
        else if (s.mal > 1) c = hell ? [30, 120, 70] : [190, 40, 38];
        else c = hell ? [222, 205, 170] : [32, 30, 30];
        if (s.rand < 0.7 && a < 172) c = [170, 172, 176];
      }
      const i = (py * this.breite + px) * 4;
      bild.data.set([...c, 255], i);
    }
    return bild;
  }
  zeichnen() {
    const g = this.ctx;
    g.putImageData(this.grund, 0, 0);
    for (const d of this.darts) {
      const p = z => this.projekt(d.x + d.kx * z, d.y + d.ky * z, z);
      const mm = this.f / this.projekt(d.x, d.y, 0).t;
      const strich = (a, b, dicke, farbe) => {
        const u = p(a), v = p(b);
        g.strokeStyle = farbe; g.lineWidth = Math.max(1, dicke * mm); g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(v.x, v.y); g.stroke();
      };
      const s1 = this.projekt(d.x, d.y, 0), s2 = this.projekt(d.x + 45, d.y + 80, 0); // Schatten
      g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 7 * mm; g.beginPath(); g.moveTo(s1.x, s1.y); g.lineTo(s2.x, s2.y); g.stroke();
      strich(0, 30, 2.3, this.spitze); strich(30, 80, 7, d.farbe[0]); strich(80, 118, 5, '#26262b');
      g.fillStyle = d.farbe[1];
      for (const [qx, qy] of [[1, 0], [0, 1]]) {
        g.beginPath();
        [[118, 3], [130, 18], [155, 18], [155, -18], [130, -18], [118, -3]].forEach(([z, q], i) => {
          const e = this.projekt(d.x + d.kx * z + qx * q, d.y + d.ky * z + qy * q, z);
          i ? g.lineTo(e.x, e.y) : g.moveTo(e.x, e.y);
        });
        g.fill();
      }
    }
    if (this.hand) { g.fillStyle = '#c99776'; g.fillRect(this.breite * .3, this.hoehe * .1, this.breite * .4, this.hoehe * .9); }
    const b = g.getImageData(0, 0, this.breite, this.hoehe), D = b.data;
    for (let i = 0; i < D.length; i += 4) {
      const n = (Math.random() + Math.random() - 1) * this.rauschen * 2;
      D[i] = D[i] * this.licht + n; D[i + 1] = D[i + 1] * this.licht + n; D[i + 2] = D[i + 2] * this.licht + n;
    }
    g.putImageData(b, 0, 0);
    return b;
  }
  wurf(x, y) {
    const farben = [['#8d8f96', '#2f6fd0'], ['#b08d3c', '#e8e3d6'], ['#3a3b40', '#d33b2c']];
    this.darts.push({ x, y, kx: (Math.random() - .5) * .35, ky: -Math.random() * .7, farbe: farben[this.darts.length % 3] });
  }
  eichung(fehler = 0) {
    return EICHPUNKTE.map(e => {
      const p = this.projekt(e.x, e.y, 0);
      return { x: p.x + (Math.random() - .5) * 2 * fehler, y: p.y + (Math.random() - .5) * 2 * fehler };
    });
  }
}
