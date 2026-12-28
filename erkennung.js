// Wurf-Erkennung: vergleicht das Bild vor und nach dem Wurf und sucht die Dartspitze.
// Scheiben-Koordinaten in mm: Mitte = 0/0, x nach rechts, y nach unten.
'use strict';
const REIHE = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// Ringmaße, gemessen an einer Winmau Blade 6 (schmale Drähte, deshalb etwas breitere Ringe als nach Norm)
const R = { bull: 6.35, halb: 15.9, t1: 98, t2: 107.8, d1: 161.3, d2: 171.2 };
// Diese vier Punkte tippt man beim Einrichten an: Außenkante Doppelring, jeweils auf dem Draht zwischen zwei Zahlen.
const EICHPUNKTE = [[9, '20 | 1'], [99, '6 | 10'], [189, '3 | 19'], [279, '11 | 14']].map(([g, name]) => {
  const a = g * Math.PI / 180;
  return { name, x: R.d2 * Math.sin(a), y: -R.d2 * Math.cos(a) };
});

function feld(x, y) {
  const r = Math.hypot(x, y);
  const grad = (Math.atan2(x, -y) * 180 / Math.PI + 369) % 360;
  const zahl = REIHE[Math.floor(grad / 18) % 20];
  const imFeld = grad % 18;
  const ringe = [R.bull, R.halb, R.t1, R.t2, R.d1, R.d2];
  let rand = Math.min(...ringe.map(k => Math.abs(r - k)));
  if (r > R.halb && r < R.d2) rand = Math.min(rand, r * Math.sin(Math.min(imFeld, 18 - imFeld) * Math.PI / 180));
  const f = (name, zahl, mal) => ({ name, zahl, mal, wert: zahl * mal, rand });
  if (r <= R.bull) return f('Bull', 25, 2);
  if (r <= R.halb) return f('25', 25, 1);
  if (r > R.d2) return f('0', 0, 0);
  if (r >= R.d1) return f('D' + zahl, zahl, 2);
  if (r >= R.t1 && r <= R.t2) return f('T' + zahl, zahl, 3);
  return f('' + zahl, zahl, 1);
}

// ---------- Geometrie ----------
function loese(a, b) {
  const n = b.length, m = a.map((z, i) => [...z, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j;
    if (Math.abs(m[p][i]) < 1e-12) return null;
    [m[i], m[p]] = [m[p], m[i]];
    for (let j = 0; j < n; j++) if (j !== i) {
      const f = m[j][i] / m[i][i];
      for (let k = i; k <= n; k++) m[j][k] -= f * m[i][k];
    }
  }
  return m.map((z, i) => z[n] / z[i]);
}
function homographie(von, nach) {
  const a = [], b = [];
  von.forEach((p, i) => {
    const q = nach[i];
    a.push([p.x, p.y, 1, 0, 0, 0, -q.x * p.x, -q.x * p.y]); b.push(q.x);
    a.push([0, 0, 0, p.x, p.y, 1, -q.y * p.x, -q.y * p.y]); b.push(q.y);
  });
  const h = loese(a, b);
  return h && [...h, 1];
}
function abbilden(h, x, y) {
  const w = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
}

// Aus den vier Punkten folgt auch, wo das Handy steht und in welche Richtung ein steckender Dart im Bild zeigt.
class Lage {
  constructor(punkte, breite, hoehe, brennweite) {
    this.hin = homographie(EICHPUNKTE, punkte);
    this.her = homographie(punkte, EICHPUNKTE);
    if (!this.hin || !this.her) throw new Error('Die vier Punkte passen nicht zusammen.');
    const cx = breite / 2, cy = hoehe / 2, h = this.hin;
    const s = [0, 1, 2].map(i => [h[i] - cx * h[6 + i], h[3 + i] - cy * h[6 + i], h[6 + i]]);
    const a1 = s[0][0] * s[1][0] + s[0][1] * s[1][1], b1 = s[0][2] * s[1][2];
    const a2 = s[0][0] ** 2 + s[0][1] ** 2 - s[1][0] ** 2 - s[1][1] ** 2, b2 = s[0][2] ** 2 - s[1][2] ** 2;
    const w = -(a1 * b1 + a2 * b2) / (a1 * a1 + a2 * a2), gross = Math.max(breite, hoehe);
    let f = w > 0 ? 1 / Math.sqrt(w) : 0.85 * gross;
    f = brennweite || Math.min(2.5 * gross, Math.max(0.5 * gross, f));
    const n = s.map(v => [v[0] / f, v[1] / f, v[2]]);
    const mass = 2 / (Math.hypot(...n[0]) + Math.hypot(...n[1]));
    const [r1, r2, t] = n.map(v => v.map(k => k * mass));
    let r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
    if (r3[0] * t[0] + r3[1] * t[1] + r3[2] * t[2] > 0) r3 = r3.map(k => -k);
    Object.assign(this, { r1, r2, r3, t, f, cx, cy, breite, hoehe });
    const abstand = Math.hypot(...t);
    this.winkel = Math.acos(Math.min(1, Math.abs(r3[0] * t[0] + r3[1] * t[1] + r3[2] * t[2]) / abstand)) * 180 / Math.PI;
  }
  bild(x, y, z) {
    const p = [0, 1, 2].map(i => this.r1[i] * x + this.r2[i] * y + this.r3[i] * z + this.t[i]);
    return { x: this.f * p[0] / p[2] + this.cx, y: this.f * p[1] / p[2] + this.cy };
  }
  scheibe(px, py) { return abbilden(this.her, px, py); }
  pxProMm(x, y) {
    const a = abbilden(this.hin, x, y), b = abbilden(this.hin, x + 5, y), c = abbilden(this.hin, x, y + 5);
    return (Math.hypot(a.x - b.x, a.y - b.y) + Math.hypot(a.x - c.x, a.y - c.y)) / 10;
  }
  bereich() {
    const xs = [], ys = [];
    for (let g = 0; g < 360; g += 15) for (const [r, z] of [[225, 0], [180, 170]]) {
      const p = this.bild(r * Math.sin(g * Math.PI / 180), r * Math.cos(g * Math.PI / 180), z);
      xs.push(p.x); ys.push(p.y);
    }
    return {
      x0: Math.max(1, Math.floor(Math.min(...xs))), x1: Math.min(this.breite - 2, Math.ceil(Math.max(...xs))),
      y0: Math.max(1, Math.floor(Math.min(...ys))), y1: Math.min(this.hoehe - 2, Math.ceil(Math.max(...ys)))
    };
  }
}

// Umriss der Fläche, in der Scheibe und Darts zu sehen sind: je Bildzeile von/bis. Lampen und Wand daneben zählen nicht.
function umriss(lage) {
  const p = [];
  for (let g = 0; g < 360; g += 10) for (const [r, z, hoch] of [[182, 0, 0], [172, 150, 0], [172, 140, 70]]) p.push(lage.bild(r * Math.sin(g * Math.PI / 180), r * Math.cos(g * Math.PI / 180) - hoch, z));
  p.sort((a, b) => a.x - b.x || a.y - b.y);
  const halb = l => { const h = []; for (const q of l) { while (h.length > 1 && (h[h.length - 1].x - h[h.length - 2].x) * (q.y - h[h.length - 2].y) - (h[h.length - 1].y - h[h.length - 2].y) * (q.x - h[h.length - 2].x) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  const hull = [...halb(p), ...halb([...p].reverse())], von = new Float32Array(lage.hoehe).fill(1e9), bis = new Float32Array(lage.hoehe).fill(-1e9);
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length], y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y))), y1 = Math.min(lage.hoehe - 1, Math.floor(Math.max(a.y, b.y)));
    for (let y = y0; y <= y1; y++) { const x = a.y === b.y ? a.x : a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y); von[y] = Math.min(von[y], x); bis[y] = Math.max(bis[y], x); }
  });
  return { von, bis };
}

// Verschiebt das neue Bild so, dass die Scheibe genau auf dem Einricht-Gitter h liegt (Stativ wackelt, Bildstabilisator).
function ausrichten(neu, h, hNeu, b) {
  const m = mal3(hNeu, invers3(h)), W = neu.width, H = neu.height, D = neu.data;
  let versatz = 0;
  for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) { const p = abbilden(m, x, y); versatz = Math.max(versatz, Math.hypot(p.x - x, p.y - y)); }
  if (versatz < .2) return { bild: neu, versatz };
  const aus = new ImageData(W, H), A = aus.data;
  for (let y = b.y0 - 1; y <= b.y1 + 1; y++) for (let x = b.x0 - 1; x <= b.x1 + 1; x++) {
    const w = m[6] * x + m[7] * y + m[8], u = (m[0] * x + m[1] * y + m[2]) / w, v = (m[3] * x + m[4] * y + m[5]) / w;
    const x0 = Math.min(W - 2, Math.max(0, Math.floor(u))), y0 = Math.min(H - 2, Math.max(0, Math.floor(v)));
    const fx = Math.min(1, Math.max(0, u - x0)), fy = Math.min(1, Math.max(0, v - y0)), i = (y0 * W + x0) * 4, j = i + W * 4, o = (y * W + x) * 4;
    const a = (1 - fx) * (1 - fy), c = fx * (1 - fy), d = (1 - fx) * fy, e = fx * fy;
    A[o] = D[i] * a + D[i + 4] * c + D[j] * d + D[j + 4] * e;
    A[o + 1] = D[i + 1] * a + D[i + 5] * c + D[j + 1] * d + D[j + 5] * e;
    A[o + 2] = D[i + 2] * a + D[i + 6] * c + D[j + 2] * d + D[j + 6] * e;
    A[o + 3] = 255;
  }
  return { bild: aus, versatz };
}

// ---------- Bildvergleich ----------
function vergleich(neu, alt, breite, b, rand, schwelle = 26) {
  const N = neu.data, A = alt.data, faktor = [1, 1, 1];
  // Helligkeit angleichen (Belichtungsautomatik, Licht)
  for (let c = 0; c < 3; c++) {
    const q = [];
    for (let y = b.y0; y < b.y1; y += 9) for (let x = b.x0; x < b.x1; x += 9) {
      const i = (y * breite + x) * 4 + c;
      if (A[i] > 40 && A[i] < 235 && N[i] < 250) q.push(N[i] / A[i]);
    }
    if (q.length > 50) faktor[c] = q.sort((x, y) => x - y)[q.length >> 1];
  }
  const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1, maske = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, i = ((y + b.y0) * breite + b.x0) * 4; x < w; x++, i += 4) {
    const d = Math.max(Math.abs(N[i] - Math.min(255, A[i] * faktor[0])), Math.abs(N[i + 1] - Math.min(255, A[i + 1] * faktor[1])),
      Math.abs(N[i + 2] - Math.min(255, A[i + 2] * faktor[2])));
    if (d <= schwelle || (rand && (x + b.x0 < rand.von[y + b.y0] || x + b.x0 > rand.bis[y + b.y0]))) continue;
    // Kanten dürfen um einen Pixel wackeln: Passt der Wert zur Umgebung im alten Bild, ist nichts Neues da.
    let raus = 0;
    for (let c = 0; c < 3; c++) {
      let lo = 255, hi = 0;
      for (let dy = -breite * 4; dy <= breite * 4; dy += breite * 4) for (let dx = -4; dx <= 4; dx += 4) { const a = Math.min(255, A[i + c + dy + dx] * faktor[c]); if (a < lo) lo = a; if (a > hi) hi = a; }
      raus = Math.max(raus, lo - N[i + c], N[i + c] - hi);
    }
    if (raus < schwelle * .6) continue;
    // Schatten macht alle Farben gleichmäßig dunkler. Er gehört nicht zum Dart.
    const v0 = N[i] / Math.max(1, A[i] * faktor[0]), v1 = N[i + 1] / Math.max(1, A[i + 1] * faktor[1]), v2 = N[i + 2] / Math.max(1, A[i + 2] * faktor[2]);
    const lo = Math.min(v0, v1, v2), hi = Math.max(v0, v1, v2);
    if (lo > 0.55 && hi < 0.97 && hi - lo < 0.09) continue;
    maske[y * w + x] = Math.min(255, d);
  }
  return { maske, w, h, b, kern: kernVon(maske, w, h), neu, alt, breite, faktor };
}
// Kern = flächige Änderungen. Dünne Linien (Draht wackelt leicht) zählen hier nicht.
// Zusammenhängende Flecken bilden und nur die kompakten behalten.
function kernVon(maske, w, h) {
  let kern = 0;
  const gesehen = new Uint8Array(w * h), stapel = new Int32Array(w * h);
  for (let s = w + 1; s < w * (h - 1) - 1; s++) {
    if (!maske[s] || gesehen[s]) continue;
    let n = 1, k = 0;
    stapel[0] = s; gesehen[s] = 1;
    for (let j = 0; j < n; j++) {
      const i = stapel[j];
      if (i < w + 1 || i >= w * (h - 1) - 1) continue;
      if (maske[i - 1] && maske[i + 1] && maske[i - w] && maske[i + w]) k++;
      for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (maske[i + d] && !gesehen[i + d]) { gesehen[i + d] = 1; stapel[n++] = i + d; }
    }
    if (k >= 25 && k > .22 * n) kern += k;
    else for (let j = 0; j < n; j++) maske[stapel[j]] = 0;
  }
  return kern;
}

function findeSpitze(v, lage) {
  const px = [];
  let sx = 0, sy = 0, sg = 0;
  for (let y = 1; y < v.h - 1; y++) for (let x = 1; x < v.w - 1; x++) {
    const i = y * v.w + x, g = v.maske[i];
    if (!g) continue;
    let nachbarn = 0;
    for (const d of [-v.w - 1, -v.w, -v.w + 1, -1, 1, v.w - 1, v.w, v.w + 1]) if (v.maske[i + d]) nachbarn++;
    if (nachbarn < 2) continue;
    const gew = Math.min(g, 90);
    px.push([x + v.b.x0, y + v.b.y0, gew]);
    if (nachbarn === 8) { sx += x * gew; sy += y * gew; sg += gew; }
  }
  if (px.length < 20 || !sg) return null;
  const mitte = lage.scheibe(sx / sg + v.b.x0, sy / sg + v.b.y0);
  const lim = Math.min(1, 170 / Math.max(1, Math.hypot(mitte.x, mitte.y)));
  const mx = mitte.x * lim, my = mitte.y * lim;
  const a = lage.bild(mx, my, 0), o = lage.bild(mx, my - 42, 115), mm = lage.pxProMm(mx, my);
  // Echte Darts stecken meist mit dem Flight nach oben
  const basis = Math.atan2(a.y - o.y, a.x - o.x); // Richtung vom Flight zur Spitze
  const ox = a.x, oy = a.y, tiefe = Math.hypot(a.x - o.x, a.y - o.y) / 120; // Pixel je mm Dartlänge

  // Beste Linie in der erwarteten Richtung (+/- 36 Grad)
  const breite = Math.max(2, 1.6 * mm);
  const suche = (von, bis, schritt) => {
    let best = null;
    for (let w = von; w <= bis; w += schritt) {
      // Es zählt, wie LANG die Linie belegt ist, nicht wie viel Fläche sie trifft. Sonst gewinnt das breite Flight.
      const c = Math.cos(w), s = Math.sin(w), belegt = new Map();
      for (const p of px) {
        const k = Math.round((-(p[0] - ox) * s + (p[1] - oy) * c) / breite), t = Math.round(((p[0] - ox) * c + (p[1] - oy) * s) / 2);
        let m = belegt.get(k);
        if (!m) belegt.set(k, m = new Set());
        m.add(t);
      }
      const n = k => { const m = belegt.get(k); return m ? m.size : 0; };
      for (const k of belegt.keys()) {
        const summe = n(k) + 0.7 * (n(k - 1) + n(k + 1));
        if (!best || summe > best.summe) best = { summe, w, quer: k * breite };
      }
    }
    return best;
  };
  const rad = Math.PI / 180;
  let l = suche(basis - 36 * rad, basis + 36 * rad, 2 * rad);
  l = suche(l.w - 2 * rad, l.w + 2 * rad, 0.5 * rad);
  let c = Math.cos(l.w), s = Math.sin(l.w), quer = l.quer, steigung = 0;

  // Entlang der Linie bis zum letzten zusammenhängenden Stück Richtung Spitze gehen
  const ende = halb => {
    const hist = new Map();
    let tMin = Infinity, tMax = -Infinity;
    for (const p of px) {
      const t = (p[0] - ox) * c + (p[1] - oy) * s, q = -(p[0] - ox) * s + (p[1] - oy) * c;
      if (Math.abs(q - quer - steigung * t) > halb) continue;
      const k = Math.round(t);
      hist.set(k, (hist.get(k) || 0) + 1);
      tMin = Math.min(tMin, k); tMax = Math.max(tMax, k);
    }
    // Zusammenhängende Stücke bilden. Ein dunkler Schaft vor schwarzem Feld darf dazwischen fehlen.
    const teile = [];
    for (let k = tMin; k <= tMax; k++) {
      const n = hist.get(k) || 0;
      if (!n) continue;
      const l = teile[teile.length - 1];
      if (l && k - l.bis <= 3) { l.bis = k; l.n += n; } else teile.push({ von: k, bis: k, n });
    }
    let i = teile.reduce((b, x, j) => x.n > teile[b].n ? j : b, 0);
    if (!teile.length) return 0;
    const anfang = teile[i].von;
    let letzt = teile[i].bis;
    for (i++; i < teile.length; i++) {
      const x = teile[i];
      if (x.von - letzt > 65 * tiefe || x.bis - anfang > 200 * tiefe) break;
      if (x.n >= Math.max(5, 4 * tiefe)) letzt = x.bis;
    }
    return letzt;
  };
  let t = ende(Math.max(2.5, 4 * mm));
  for (let runde = 0, vorher = -1e9; runde < 8 && Math.abs(t - vorher) > .5; runde++) {
    vorher = t;
    let n = 0, st = 0, sq = 0, stt = 0, stq = 0;
    for (const p of px) {
      const pt = (p[0] - ox) * c + (p[1] - oy) * s, pq = -(p[0] - ox) * s + (p[1] - oy) * c;
      if (pt > t + 14 * tiefe || pt < t - 60 * tiefe || Math.abs(pq - quer - steigung * pt) > Math.max(2.5, 5 * mm)) continue;
      n += p[2]; st += p[2] * pt; sq += p[2] * pq; stt += p[2] * pt * pt; stq += p[2] * pt * pq;
    }
    const nenner = n * stt - st * st;
    if (nenner > 1e-6) { steigung = (n * stq - st * sq) / nenner; quer = (sq - steigung * st) / n; }
    t = ende(Math.max(2, 2.5 * mm));
  }
  // Schwarze Spitze vor schwarzem Feld: ab dem sichtbaren Ende mit feinerem Maßstab weitersuchen.
  // Gemessen wird nur, was außerhalb der alten Nachbarpixel liegt, damit Drähte und Sisal-Muster nicht stören.
  const N = v.neu.data, A = v.alt.data, W = v.breite * 4;
  const neues = (x, y) => {
    if (x < 1 || y < 1 || x > v.breite - 2 || y > v.neu.height - 2) return 0;
    const i = (y * v.breite + x) * 4;
    const v0 = N[i] / Math.max(1, A[i] * v.faktor[0]), v1 = N[i + 1] / Math.max(1, A[i + 1] * v.faktor[1]), v2 = N[i + 2] / Math.max(1, A[i + 2] * v.faktor[2]), vl = Math.min(v0, v1, v2), vh = Math.max(v0, v1, v2);
    if (vl > .55 && vh < 1 && vh - vl < .15) return 0; // Schatten
    let summe = 0;
    for (let k = 0; k < 3; k++) {
      let lo = 255, hi = 0;
      for (let dy = -W; dy <= W; dy += W) for (let dx = -4; dx <= 4; dx += 4) { const a = Math.min(255, A[i + k + dy + dx] * v.faktor[k]); if (a < lo) lo = a; if (a > hi) hi = a; }
      summe += N[i + k] < lo ? N[i + k] - lo : N[i + k] > hi ? N[i + k] - hi : 0;
    }
    return summe / 3;
  };
  const streifen = (k, seite) => {
    let summe = 0;
    for (let e = -1; e <= 1; e++) for (let dt = -2; dt <= 2; dt++) {
      const tt = k + dt, qq = quer + steigung * tt + seite + e;
      summe += neues(Math.round(ox + tt * c - qq * s), Math.round(oy + tt * s + qq * c));
    }
    return Math.abs(summe / 15);
  };
  const weit = 45 * tiefe, spiel = Math.max(2, 2.5 * mm), t0 = Math.round(t), lauf = [];
  const ruhe = []; // so stark rauscht es neben dem Dart
  for (let k = t0 + 1; k <= t0 + weit; k++) for (const sg of [-1, 1]) ruhe.push(streifen(k, sg * 8 * mm));
  const grenze = Math.max(7, 1.3 * ruhe.sort((a, b) => a - b)[Math.floor(ruhe.length * .9)]);
  let versatz = 0;
  for (let k = t0 + 1, von = 0, still = 0; k <= t0 + weit; k++) {
    let m = 0, wo = 0;
    for (let q = -spiel; q <= spiel; q++) { const w = streifen(k, q); if (w > m) { m = w; wo = q; } }
    lauf.push([k - t0, +m.toFixed(1), +wo.toFixed(1)]);
    if (m > grenze) { if (!von || still > 2) von = k; still = 0; if (k - von >= Math.max(4, 3 * mm)) { t = k - 1; versatz = wo; } } else still++;
  }
  findeSpitze.spur = { grenze, lauf };
  quer += versatz;
  const q = quer + steigung * t;
  const grob = { x: ox + t * c - q * s, y: oy + t * s + q * c };
  const wg = Math.atan2(s + steigung * c, c - steigung * s), fein = feinmessen(v, grob, wg, mm, tiefe);
  return { ...(fein || { ...grob, n: -99, w: wg }), mm, tiefe };
}

// Gewichte der Feinmessung, abgestimmt an echten Würfen
const FEIN = { ab: 10.3, bis: 7.9, weit: 4.9, innen: 12.2, vorn: 33.9, seite: 17, koerper: 8.5, mitte: 17.5, weg: .55, mindest: 0 };
// Feinmessung: Im geglätteten Unterschied sieht man auch dunkles Metall vor schwarzem Feld.
// Aus linkem und rechtem Rand des Darts folgt seine Mittellinie, und auf ihr das genaue Ende der Spitze.
function feinmessen(v, grob, w, mm, tiefe) {
  const N = v.neu.data, A = v.alt.data, F = v.faktor, c = Math.cos(w), s = Math.sin(w);
  const wert = (x, y) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 2 || y < 2 || x > v.breite - 3 || y > v.neu.height - 3) return 0;
    let n = 0, a = 0;
    for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) {
      const i = ((y + e) * v.breite + x + f) * 4;
      n += N[i] + N[i + 1] + N[i + 2]; a += A[i] * F[0] + A[i + 1] * F[1] + A[i + 2] * F[2];
    }
    n /= 27; a /= 27;
    if (a > 90 && n / a > .6 && n / a < 1) return 0; // Schatten auf hellem Feld
    return Math.abs(n - a);
  };
  const weit = Math.ceil(7 * mm), GR = 12, mitten = [];
  // k zählt von der groben Spitze rückwärts Richtung Flight
  for (let k = Math.round(3 * tiefe); k <= 62 * tiefe; k++) {
    let best = null, von = null;
    for (let q = -weit; q <= weit + 1; q++) {
      const da = q <= weit && wert(grob.x - k * c - q * s, grob.y - k * s + q * c) > GR;
      if (da && von === null) von = q;
      if (!da && von !== null) { const b = q - von; if (!best || b > best.b) best = { b, m: (von + q - 1) / 2, rand: von === -weit || q > weit }; von = null; }
    }
    if (best && !best.rand && best.b >= 1.2 * mm && best.b <= 9 * mm) mitten.push([k, best.m, best.b]);
  }
  // Ausschnitt rund um die Spitze einmal ausrechnen, damit das Durchprobieren schnell geht
  const rad = Math.ceil(48 * tiefe), X0 = Math.round(grob.x) - rad, Y0 = Math.round(grob.y) - rad, B = 2 * rad + 1, S = new Float32Array(B * B);
  for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) S[y * B + x] = Math.min(1, Math.max(0, (wert(X0 + x, Y0 + y) - FEIN.ab) / FEIN.bis));
  const an = (x, y) => { x = Math.round(x) - X0; y = Math.round(y) - Y0; return x < 0 || y < 0 || x >= B || y >= B ? 0 : S[y * B + x]; };
  // Spitze an ihrer Form suchen: hinter dem Punkt dünn und deutlich, davor und daneben nichts Neues,
  // und weiter hinten muss die Linie durch den Dart laufen.
  const note = (l, q, dw) => {
    const m = Math.tan(dw), cc = Math.cos(w + dw), ss = Math.sin(w + dw), x = grob.x - l * c - q * s, y = grob.y - l * s + q * c;
    let innen = 0, vorn = 0, seite = 0, koerper = 0, i = 0;
    for (let k = 0; k <= 7 * tiefe; k++, i++) innen += an(x - k * cc, y - k * ss);
    innen /= i; i = 0;
    if (innen < .3) return -99;
    for (let k = 2; k <= 2 + FEIN.weit * tiefe; k++, i++) vorn += an(x + k * cc, y + k * ss);
    vorn /= i; i = 0;
    for (let k = 1; k <= 5 * tiefe; k++, i++) for (const z of [-3 * mm, 3 * mm]) seite += an(x - k * cc - z * ss, y - k * ss + z * cc);
    seite /= 2 * i; i = 0;
    for (let k = Math.round(8 * tiefe); k < 38 * tiefe; k += 2, i++) koerper += an(x - k * cc, y - k * ss);
    koerper /= i;
    let n = 0; // liegt die Linie auf der Mitte von Barrel und Schaft?
    for (const p of mitten) { const e = Math.abs(p[1] - q + m * (p[0] - l)); if (e < 2.5) n += 1 - e / 2.5; }
    return FEIN.innen * innen - FEIN.vorn * vorn - FEIN.seite * seite + FEIN.koerper * koerper + (mitten.length ? FEIN.mitte * n / mitten.length : 0) - FEIN.weg * Math.hypot(l, q) / mm;
  };
  let best = null;
  const probe = (l, q, dw) => { const n = note(l, q, dw); if (!best || n > best.n) best = { n, l, q, dw }; };
  const lang = Math.round(10 * tiefe), quer = Math.round(6 * mm);
  for (let dw = -.21; dw <= .211; dw += .07) for (let l = -lang; l <= lang; l += 2) for (let q = -quer; q <= quer; q += 2) probe(l, q, dw);
  if (!best || best.n < FEIN.mindest) return null;
  for (const [sl, sq, sw] of [[1, 1, .035], [.5, .5, .0175]]) {
    const z = best;
    for (let dw = -1; dw <= 1; dw++) for (let l = -2; l <= 2; l++) for (let q = -2; q <= 2; q++) probe(z.l + l * sl, z.q + q * sq, z.dw + dw * sw);
  }
  return { x: grob.x - best.l * c - best.q * s, y: grob.y - best.l * s + best.q * c, n: best.n, w: w + best.dw };
}

// Stecken seit dem letzten Bild mehrere neue Darts, werden sie einzeln herausgelöst: Spitze suchen, diesen Dart wegnehmen, im Rest weitersuchen.
function findeSpitzen(v, lage, min, hoechstens) {
  const funde = [], maske = v.maske;
  let kern = v.kern, m = maske;
  for (let nr = 0; nr < 6 && funde.length < hoechstens && (!nr || kern >= min); nr++) {
    const p = findeSpitze({ ...v, maske: m }, lage);
    if (!p) break;
    const c = Math.cos(p.w), s = Math.sin(p.w), rest = new Uint8Array(m), stelle = [];
    for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
      const i = y * v.w + x; if (!m[i]) continue;
      const dx = x + v.b.x0 - p.x, dy = y + v.b.y0 - p.y, t = -(dx * c + dy * s) / p.tiefe, q = Math.abs(-dx * s + dy * c) / p.mm;
      if (t > -8 && t < 200 && q < (t < 30 ? 7 : t < 75 ? 11 : 27)) { rest[i] = 0; stelle.push(i); }
    }
    const k = kernVon(rest, v.w, v.h);
    // Liegt das Stück auf einem schon gefundenen Dart und ist viel kleiner, ist es ein Rest davon (Spitze, Schaft) und kein eigener Dart.
    const teil = funde.find(f => {
      const a = Math.cos(f.p.w), b = Math.sin(f.p.w), dx = p.x - f.p.x, dy = p.y - f.p.y, t = -(dx * a + dy * b) / p.tiefe, q = Math.abs(-dx * b + dy * a) / p.mm;
      return kern - k < .5 * f.kern && t > -15 && t < 200 && q < 16;
    });
    if (teil) { teil.kern += kern - k; for (const i of stelle) teil.stelle.push(i); }
    else funde.push({ p, kern: kern - k, stelle });
    kern = k; m = rest;
  }
  return { funde, rest: kern };
}
// ---------- Ablauf ----------
const DART = 4.6; // so viel größer als die Meldeschwelle ist ein ganzer Dart mindestens (gemessen an echten Würfen: 5 bis 17)
class Erkenner {
  constructor(melden) { this.melden = melden; this.lage = null; }
  einrichten(punkte, breite, hoehe) {
    this.lage = new Lage(punkte, breite, hoehe);
    this.b = this.lage.bereich(); this.rand = umriss(this.lage);
    this.h = this.hLetzt = homographie(EICHPUNKTE, punkte);
    this.verlauf = []; this.ohneRinge = false; this.fehl = 0; this.info = {};
    const m = this.lage.pxProMm(0, 0);
    // sichtbare Fläche eines Darts hängt davon ab, wie schräg das Handy steht
    this.flaeche = Math.PI * R.d2 * R.d2 * m * m * Math.max(0.3, Math.cos(this.lage.winkel * Math.PI / 180));
    this.breite = breite; this.hoehe = hoehe; this.stellen = []; this.klemmt = 0; this.gesucht = 0; this.korrektur = null;
    this.leer = null; this.letzt = null; this.klein = null; this.kleinStand = null; this.fremd = false; this.unruhe = 0;
    this.anzahl = 0; this.ziehen = false; this.offen = true; this.ruheSeit = null; this.kandidat = null;
  }
  // Aktuelles Bild gilt als leere Scheibe
  zuruecksetzen() { this.fremd = false; this.stellen = []; this.klemmt = 0; this.leer = this.letzt = this.kandidat = null; this.anzahl = 0; this.ziehen = false; this.offen = true; }

  // Von Hand weitergeschaltet: Stecken noch Darts, erst warten, bis sie gezogen sind.
  // Ist sie schon leer, bleibt das Vergleichsbild. Ein neues würde den nächsten Dart verschlucken, wenn er schon steckt.
  neueRunde() { if (this.anzahl) this.ziehen = true; this.offen = true; }

  // klein: verkleinertes Bild für die Bewegungsprüfung, voll(): liefert das ganze Bild
  bild(zeit, klein, voll) {
    if (!this.lage) return;
    const f = klein.width / this.lage.breite, b = this.b, alt = this.klein;
    this.klein = klein;
    if (!alt || alt.width !== klein.width) { this.ruheSeit = zeit; return; }
    // Regelt die Kamera die Helligkeit nach, ist das keine Bewegung.
    const hell = q => { let s = 0; for (let y = Math.ceil(b.y0 * f); y < b.y1 * f; y += 2) for (let x = Math.ceil(b.x0 * f); x < b.x1 * f; x += 2) s += q.data[(y * klein.width + x) * 4 + 1]; return Math.max(1, s); };
    const gleich = (p, q) => { const k = p / q; return k > .8 && k < 1.25 ? k : 1; }, hn = hell(klein), stand = this.kleinStand;
    const fa = gleich(hn, hell(alt)), fs = stand ? gleich(hn, hell(stand)) : 1;
    let anders = 0, alle = 0, neues = 0;    for (let y = Math.ceil(b.y0 * f); y < b.y1 * f; y++) {
      const z = Math.min(this.lage.hoehe - 1, Math.round(y / f)), bis = Math.min(klein.width - 1, this.rand.bis[z] * f);
      for (let x = Math.max(0, Math.ceil(this.rand.von[z] * f)); x <= bis; x++) {
        const i = (y * klein.width + x) * 4;
        alle++;
        if (Math.abs(klein.data[i + 1] - alt.data[i + 1] * fa) > 22) anders++;
        if (stand && Math.abs(klein.data[i + 1] - stand.data[i + 1] * fs) > 22) neues++;
      }
    }
    // Was dauernd ein bisschen flackert (LED, Rauschen, Wackeln), gilt als Ruhe. Nur deutlich mehr ist Bewegung.
    const teil = anders / Math.max(1, alle), v = this.verlauf;
    v.push(teil); if (v.length > 30) v.shift();
    const grund = [...v].sort((p, q) => p - q)[Math.floor(v.length * .3)], grenze = Math.max(.004, Math.min(.05, 2.5 * grund));
    this.info.bewegung = +(100 * teil).toFixed(2); this.info.grund = +(100 * grund).toFixed(2);
    const bewegt = teil > grenze;
    if (bewegt) { this.ruheSeit = zeit; this.offen = true; }
    const zappelt = bewegt && v.length >= 5 && v.slice(-5).every(k => k < Math.max(.06, 2 * grund)) && zeit - (this.geprueft || 0) > 600;
    if (!zappelt) {
      if (zeit - this.ruheSeit < 110) return;
      if (this.nochmal && zeit - this.geprueft < 100) return; // Abstand zwischen den zwei Vergleichsbildern
      if (!this.offen && zeit - (this.geprueft || 0) < (neues > .002 * alle ? 500 : 2000)) return; // sieht es anders aus als beim letzten Stand, früher nachsehen
    }
    this.geprueft = zeit; this.offen = false; this.nochmal = false;
    this.pruefen(voll());
    if (!this.offen) this.kleinStand = klein;
  }

  // Bild an den Ringen ausrichten. null = Scheibe gerade nicht frei zu sehen.
  geradeziehen(neu) {
    if (this.ohneRinge) return neu;
    let r = this.einrasten(neu, this.hLetzt) || this.einrasten(neu, this.h);
    if (r && r.anteil < .92) r = this.besser(neu, r);
    if (r && r.anteil < .4) r = null;
    if (!r && this.leer && ++this.fehl >= 3) r = this.wiederfinden(neu);
    if (!r) {
      if (!this.leer && ++this.fehl >= 4) { this.ohneRinge = true; return neu; } // Scheibe ohne rot-grüne Ringe
      return null;
    }
    this.fehl = 0; this.hLetzt = r.h; this.anteil = r.anteil; // so viel von den Ringen ist frei zu sehen
    this.info.ringe = Math.round(100 * r.anteil);
    // Von Hand gesetzte Punkte liegen oft einen Hauch neben der Automatik. Diesen Unterschied beim Neu-Einmessen behalten.
    if (!this.korrektur) { const k = mal3(this.h, invers3(r.h)), z = abbilden(this.h, 0, 0), q = abbilden(k, z.x, z.y); this.korrektur = Math.hypot(q.x - z.x, q.y - z.y) < 3 ? k : [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
    const a = ausrichten(neu, this.h, r.h, this.b);
    this.info.versatz = +a.versatz.toFixed(1);
    return a.bild;
  }
  // So lange nachstellen, bis sich nichts mehr verschiebt. Halb ausgerichtet sehen alle Drähte wie Änderungen aus.
  einrasten(neu, h) {
    let r = verfeinern(neu, h);
    for (let i = 0; r && i < 12; i++) {
      const n = verfeinern(neu, r.h);
      if (!n) return null;
      const weg = Math.max(...n.punkte.map((p, k) => Math.hypot(p.x - r.punkte[k].x, p.y - r.punkte[k].y)));
      r = n;
      if (weg < .12) break;
    }
    return r;
  }
  // Nach einem Ruckler kann das Gitter schief einrasten und bliebe dann dort hängen. Zu sehen ist das an fehlenden Ringstücken.
  // Dann von leicht gedrehten Stellungen aus neu suchen und nehmen, was am besten passt.
  besser(neu, r) {
    const h0 = r.h, m = abbilden(h0, 0, 0); let best = r;
    for (const grad of [-2.5, 2.5, -5, 5]) {
      const a = grad * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), d = [c, -s, m.x - c * m.x + s * m.y, s, c, m.y - s * m.x - c * m.y, 0, 0, 1], n = this.einrasten(neu, mal3(d, h0));
      if (n && n.anteil > best.anteil + .02) best = n;
      if (best.anteil >= .95) break;
    }
    if (best.anteil < .92) { const n = this.wiederfinden(neu); if (n && n.anteil > best.anteil + .02) best = n; }
    if (best !== r) this.info.schief = (this.info.schief || 0) + 1;
    return best;
  }
  // Stativ stark verrutscht: Scheibe im ganzen Bild neu suchen, höchstens alle 2 Sekunden.
  wiederfinden(neu) {
    const t = performance.now();
    if (typeof findeScheibe !== 'function' || t - this.gesucht < 2000) return null;
    this.gesucht = t;
    const s = Math.max(1, neu.width / 960), k = new ImageData(Math.round(neu.width / s), Math.round(neu.height / s)), Q = new Uint32Array(neu.data.buffer), Z = new Uint32Array(k.data.buffer);
    for (let y = 0; y < k.height; y++) for (let x = 0, o = Math.floor(y * s) * neu.width; x < k.width; x++) Z[y * k.width + x] = Q[o + Math.floor(x * s)];
    const f = findeScheibe(k);
    if (!f || !f.h) return null;
    const r = this.einrasten(neu, f.h.map((q, i) => i < 6 ? q * s : q));
    if (!r || r.anteil < .4) return null;
    const dreh = h => { const m = abbilden(h, 0, 0), o = abbilden(h, 0, -100); return Math.atan2(o.y - m.y, o.x - m.x); };
    let d = Math.abs(dreh(r.h) - dreh(this.h)); d = Math.min(d, 2 * Math.PI - d);
    if (d > .25) return null; // um ein Feld verdreht erkannt
    this.info.gesucht = (this.info.gesucht || 0) + 1;
    return r;
  }
  // Scheibe ist leer und das Bild hat sich verschoben: gleich neu einmessen, damit sich über den Abend nichts aufsummiert.
  frisch(roh, neu) {
    this.stellen = []; this.klemmt = 0; this.fremd = false;
    if (!this.ohneRinge && this.info.versatz > 4) {
      const k = this.korrektur, h = mal3(k, this.hLetzt), { verlauf, info, klein } = this, punkte = EICHPUNKTE.map(e => abbilden(h, e.x, e.y));
      try {
        this.einrichten(punkte, this.breite, this.hoehe);
        Object.assign(this, { korrektur: k, verlauf, info, klein });
        this.offen = false; neu = this.geradeziehen(roh) || roh; info.neu = (info.neu || 0) + 1;
        this.melden({ art: 'verschoben', punkte });
      } catch (e) { console.error(e); }
    }
    this.leer = this.letzt = neu; this.anzahl = 0; this.ziehen = false;
  }
  // Sind alle gezählten Darts weg, auch wenn sich sonst etwas am Bild geändert hat (Licht, Schatten)?
  dartsWeg(neu, faktor, anteil = 1) {
    const N = neu.data, L = this.leer.data;
    return this.stellen.length > 0 && this.stellen.filter(s => {
      let jetzt = 0;
      for (const i of s.pixel) for (let c = 0; c < 3; c++) jetzt += Math.abs(N[i + c] - L[i + c] * faktor[c]);
      return jetzt < .35 * s.summe;
    }).length >= anteil * this.stellen.length;
  }
  // true, wenn derselbe unklare Zustand schon ms lang anhält
  haengt(ms) { const t = this.geprueft || 0; if (!this.klemmt) this.klemmt = t || 1; return t - this.klemmt >= ms; }
  // Zählt erst, wenn zwei Bilder kurz nacheinander gleich aussehen. Sonst fliegt der Dart noch, wackelt nach, oder eine Hand ist im Bild.
  // Verglichen werden die rohen Bilder, gerechnet wird danach nur einmal. So bleibt es auch auf einem warmen Handy schnell.
  ruhig(roh, min) {
    const alt = this.kandidat, k = alt ? vergleich(roh, alt, this.lage.breite, this.b, this.rand).kern : 0;
    // Flackert das Licht dauernd ein wenig, reicht nach drei Versuchen auch fast gleich.
    if (alt && (k < min * .5 || (k < min && ++this.unruhe >= 3))) { this.kandidat = null; this.unruhe = 0; return true; }
    this.kandidat = roh; this.offen = true; this.nochmal = true;
    if (alt) this.klemmt = 0; // es bewegt sich noch
    return false;
  }
  pruefen(roh) {
    const min = this.flaeche * 0.0012;
    if (!this.ruhig(roh, min)) return;
    const neu = this.geradeziehen(roh);
    if (!neu) { this.offen = true; this.war = true; this.klemmt = 0; this.melden({ art: 'verdeckt' }); return; }
    const br = this.lage.breite, max = this.flaeche * 0.045 * Math.max(1, .9 / Math.cos(this.lage.winkel * Math.PI / 180));
    const frei = !this.ohneRinge && this.anteil >= .92; // nichts verdeckt die Ringe, also keine Hand im Bild
    if (!this.leer) { this.leer = this.letzt = neu; this.anzahl = 0; this.melden({ art: 'bereit' }); return; }
    if (this.anzahl > 0 || this.fremd) {
      const l = vergleich(neu, this.leer, br, this.b, this.rand);
      let leer = l.kern < min;
      // Schon gezogen und gleich weitergeworfen, bevor die leere Scheibe zu sehen war: Runde abschließen und die neuen Darts zählen.
      if (!leer && l.kern >= DART * min && this.dartsWeg(neu, l.faktor, .6)) {
        const z = this.auswerten(l, min, 3);
        if (z.sauber && z.gut.every(d => !d.weg && !this.stellen.some(s => Math.hypot(s.x - d.s.x, s.y - d.s.y) < 15))) {
          this.stellen = []; this.klemmt = 0; this.anzahl = 0; this.ziehen = this.war = this.fremd = false; this.info.nachgeholt = (this.info.nachgeholt || 0) + 1;
          this.melden({ art: 'geleert' }); this.eintragen(l, z.gut, neu); return;
        }
      }
      if (!leer && this.dartsWeg(neu, l.faktor)) { // Darts sind weg, aber ein Rest ist anders
        if (l.kern < 2.5 * min || this.haengt(frei ? 500 : 3500)) leer = true;
        else { this.offen = true; return; }
      } else if (leer || this.ziehen) this.klemmt = 0;
      if (leer) {
        const gezaehlt = this.anzahl > 0; this.frisch(roh, neu); this.war = false;
        this.melden({ art: gezaehlt ? 'geleert' : 'bereit' });
        return;
      }
    }
    if (this.ziehen) { if (this.war) { this.war = false; this.melden({ art: 'ziehen' }); } return; }
    const v = vergleich(neu, this.letzt, br, this.b, this.rand);
    if (v.kern < min) {
      this.klemmt = 0; this.letzt = neu;
      if (!this.anzahl && !this.fremd) { if (this.info.versatz > 4) this.frisch(roh, neu); else this.leer = neu; }
      if (this.war) { this.war = false; this.melden({ art: 'bereit' }); }
      return;
    }
    const offen = 3 - this.anzahl, gezogen = this.anzahl > 0 && (offen <= 0 || this.entfernt(neu, v));
    const z = !gezogen && v.kern <= Math.max(max, (frei ? 26 : 20) * min * offen) ? this.auswerten(v, min, offen, frei ? .35 : .2) : null;
    if (v.kern > max && !(z && z.sauber && z.gut.length > 1)) { // Hand im Bild, oder das Licht hat sich geändert. Bleibt es ruhig stehen, gilt es als neuer Stand.
      if (!this.haengt(frei ? 1500 : 5000)) { this.offen = true; this.war = true; this.melden({ art: 'verdeckt' }); return; }
      if (frei && z && z.gut.length) { this.klemmt = 0; this.war = false; this.eintragen(v, z.gut, neu); return; }
      this.klemmt = 0; this.letzt = neu; this.info.licht = (this.info.licht || 0) + 1;
      if (!this.anzahl) { this.war = false; this.frisch(roh, neu); this.melden({ art: 'bereit' }); }
      return;
    }
    this.klemmt = 0; this.war = false;
    if (gezogen) { this.ziehen = true; this.melden({ art: 'ziehen' }); return; }
    if (z.gut.length && z.gut.every(d => d.weg)) { // der steckte schon beim Start
      if (this.anzahl) { this.ziehen = true; this.melden({ art: 'ziehen' }); } else { this.frisch(roh, neu); this.melden({ art: 'bereit' }); }
      return;
    }
    z.gut = z.gut.filter(d => !d.weg);
    if (!z.gut.length) { this.letzt = neu; if (!this.anzahl) this.fremd = true; return; }
    this.eintragen(v, z.gut, neu);
  }
  // Welche Darts stecken in diesem Unterschied? Der erste zählt immer, weitere nur, wenn sie groß genug für einen ganzen Dart sind.
  auswerten(v, min, hoechstens, erlaubt = .2) {
    const { funde, rest } = findeSpitzen(v, this.lage, DART * min, hoechstens);
    funde.forEach(d => { d.s = this.lage.scheibe(d.p.x, d.p.y); d.weg = this.verschwunden(v, d.stelle); });
    const da = funde.filter(d => Math.hypot(d.s.x, d.s.y) <= 260), gross = Math.max(...da.map(d => d.kern)), ganz = da.filter(d => d.kern >= Math.max(DART * min, .25 * gross) && d.p.n > 5);
    return { gut: ganz.length ? ganz : da.slice(0, 1), sauber: ganz.length > 0 && rest < erlaubt * v.kern };
  }
  // Ist hier ein Dart dazugekommen oder einer verschwunden, der schon im Vergleichsbild steckte?
  // Die Stelle ist auf dem Bild frei, das besser zu den Farben der Felder passt.
  verschwunden(v, stelle) {
    const N = v.neu.data, A = v.alt.data, art = (x, y) => { const s = this.lage.scheibe(x, y), f = feld(s.x, s.y); return !f.mal || f.zahl === 25 ? -1 : (f.mal > 1 ? 2 : 0) + REIHE.indexOf(f.zahl) % 2; };
    const farben = [0, 1, 2, 3].map(() => [[], [], []]);
    for (let y = v.b.y0; y < v.b.y1; y += 7) for (let x = v.b.x0; x < v.b.x1; x += 7) { const k = art(x, y), i = (y * v.breite + x) * 4; if (k >= 0) for (let c = 0; c < 3; c++) farben[k][c].push(A[i + c] * v.faktor[c]); }
    const soll = farben.map(f => f.map(l => l.sort((p, q) => p - q)[l.length >> 1] || 0));
    let jetzt = 0, vorher = 0;
    for (let j = 0; j < stelle.length; j += 3) {
      const x = stelle[j] % v.w + v.b.x0, y = Math.floor(stelle[j] / v.w) + v.b.y0, k = art(x, y), i = (y * v.breite + x) * 4; if (k < 0) continue;
      for (let c = 0; c < 3; c++) { jetzt += Math.abs(N[i + c] - soll[k][c]); vorher += Math.abs(A[i + c] * v.faktor[c] - soll[k][c]); }
    }
    return this.probe = [jetzt, vorher], jetzt < .6 * vorher;
  }
  eintragen(v, gut, neu) {
    if (gut.length > 1) this.info.mehrere = (this.info.mehrere || 0) + 1;
    for (const { p, s, stelle } of gut) {
      const pixel = []; let summe = 0; // merken, wo der Dart im Bild steckt
      for (const k of stelle) { const x = k % v.w, y = (k - x) / v.w; if (y & 1) continue; const i = ((y + v.b.y0) * v.breite + x + v.b.x0) * 4; pixel.push(i); for (let c = 0; c < 3; c++) summe += Math.abs(neu.data[i + c] - this.leer.data[i + c]); }
      this.stellen.push({ pixel, summe, x: s.x, y: s.y }); this.anzahl++;
      this.melden({ art: 'dart', x: s.x, y: s.y, bild: p, feld: feld(s.x, s.y) });
    }
    this.letzt = neu;
  }
  // Wurde ein steckender Dart gezogen? Dann sieht die geänderte Stelle wieder aus wie die leere Scheibe.
  entfernt(neu, v) {
    const br = this.lage.breite;
    let jetzt = 0, vorher = 0;
    for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.maske[y * v.w + x]) {
      const i = ((y + v.b.y0) * br + x + v.b.x0) * 4;
      for (let c = 0; c < 3; c++) {
        jetzt += Math.abs(neu.data[i + c] - this.leer.data[i + c]);
        vorher += Math.abs(this.letzt.data[i + c] - this.leer.data[i + c]);
      }
    }
    return jetzt < vorher * 0.5;
  }
}
