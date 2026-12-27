// Findet die Dartscheibe an ihren rot-grünen Ringen und sagt, wie das Handy besser steht.
'use strict';
function mal3(a, b) { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]); return r; }
function invers3(m) {
  const [a, b, c, d, e, f, g, h, i] = m, det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map(k => k / det);
}
const drehung = g => { const c = Math.cos(g * Math.PI / 180), s = Math.sin(g * Math.PI / 180); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const aufScheibe = (r, g) => [r * Math.sin(g * Math.PI / 180), -r * Math.cos(g * Math.PI / 180)];
const mittel = l => l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : 0;

// Homographie Scheibe -> Bild aus vielen Punktpaaren (kleinste Quadrate)
function ausgleich(paare, W) {
  const n = 8, A = Array.from({ length: n }, () => Array(n).fill(0)), b = Array(n).fill(0);
  const dazu = (z, q) => { for (let i = 0; i < n; i++) { b[i] += z[i] * q; for (let j = 0; j < n; j++) A[i][j] += z[i] * z[j]; } };
  for (const p of paare) {
    const x = p.x / 170, y = p.y / 170, u = p.u / W, v = p.v / W;
    dazu([x, y, 1, 0, 0, 0, -u * x, -u * y], u); dazu([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const h = loese(A, b);
  return h && [h[0] * W / 170, h[1] * W / 170, h[2] * W, h[3] * W / 170, h[4] * W / 170, h[5] * W, h[6] / 170, h[7] / 170, 1];
}

function findeScheibe(img) {
  const W = img.width, H = img.height, D = img.data, n = W * H, art = new Uint8Array(n), dick = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = D[p], g = D[p + 1], b = D[p + 2];
    if (r > 55 && r > 1.6 * g && r > 1.45 * b) art[i] = 1;
    else if (g > 40 && g > 1.25 * r && g > 1.04 * b) art[i] = 2;
  }
  // Farbflächen etwas verdicken, damit der Ring über die Drähte hinweg zusammenhängt
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x;
    if (art[i]) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) dick[i + dy * W + dx] = 1;
  }
  const nr = new Int32Array(n), stapel = new Int32Array(n), teile = [];
  for (let s = 0; s < n; s++) {
    if (!dick[s] || nr[s]) continue;
    const t = { id: teile.length + 1, x0: W, x1: 0, y0: H, y1: 0, rot: 0, gruen: 0 };
    let h = 0; stapel[h++] = s; nr[s] = t.id;
    while (h) {
      const i = stapel[--h], x = i % W, y = (i - x) / W;
      if (x < t.x0) t.x0 = x; if (x > t.x1) t.x1 = x; if (y < t.y0) t.y0 = y; if (y > t.y1) t.y1 = y;
      if (art[i] === 1) t.rot++; else if (art[i] === 2) t.gruen++;
      if (x && dick[i - 1] && !nr[i - 1]) { nr[i - 1] = t.id; stapel[h++] = i - 1; }
      if (x < W - 1 && dick[i + 1] && !nr[i + 1]) { nr[i + 1] = t.id; stapel[h++] = i + 1; }
      if (y && dick[i - W] && !nr[i - W]) { nr[i - W] = t.id; stapel[h++] = i - W; }
      if (y < H - 1 && dick[i + W] && !nr[i + W]) { nr[i + W] = t.id; stapel[h++] = i + W; }
    }
    teile.push(t);
  }
  const ringe = teile.filter(t => {
    const s = t.rot + t.gruen, b = t.x1 - t.x0, h = t.y1 - t.y0;
    return t.rot > .2 * s && t.gruen > .2 * s && b > .05 * W && h > .1 * H && s < .5 * b * h;
  }).sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
  let halb = null; // angeschnittene Scheibe nur melden, wenn keine ganze zu sehen ist
  for (const t of ringe.slice(0, 6)) {
    const e = ringPruefen(img, art, nr, t);
    if (e && e.punkte) return e;
    halb = halb || e;
  }
  return halb;
}

function ringPruefen(img, art, nr, t) {
  const W = img.width, H = img.height, cx = (t.x0 + t.x1) / 2, cy = (t.y0 + t.y1) / 2, s = Math.max(t.x1 - t.x0, t.y1 - t.y0) / 2;
  const rand = { links: t.x0 < 3, rechts: t.x1 > W - 4, oben: t.y0 < 3, unten: t.y1 > H - 4 };
  const ab = Object.keys(rand).filter(k => rand[k]);
  let pkt = [];
  for (let g = 0; g < 360; g += 3) {
    const c = Math.cos(g * Math.PI / 180), q = Math.sin(g * Math.PI / 180);
    for (let r = 1.5 * s; r > .1 * s; r -= .7) {
      const x = Math.round(cx + r * c), y = Math.round(cy + r * q);
      if (x < 3 || y < 3 || x > W - 4 || y > H - 4) continue;
      const i = y * W + x;
      if (art[i] && nr[i] === t.id) { pkt.push([(x - cx) / s, (y - cy) / s]); break; }
    }
  }
  const alle = pkt.length;
  if (alle < 50) return null;
  let k, mitte, fehler;
  for (let runde = 0; runde < 3; runde++) {
    const A = Array.from({ length: 5 }, () => Array(5).fill(0)), b = Array(5).fill(0);
    for (const [x, y] of pkt) { const z = [x * x, x * y, y * y, x, y]; for (let i = 0; i < 5; i++) { b[i] += z[i]; for (let j = 0; j < 5; j++) A[i][j] += z[i] * z[j]; } }
    k = loese(A, b);
    if (!k || 4 * k[0] * k[2] - k[1] * k[1] <= 0 || k[0] <= 0) return null;
    const d = 4 * k[0] * k[2] - k[1] * k[1];
    mitte = [(k[1] * k[4] - 2 * k[2] * k[3]) / d, (k[1] * k[3] - 2 * k[0] * k[4]) / d];
    const wert = (x, y) => k[0] * x * x + k[1] * x * y + k[2] * y * y + k[3] * x + k[4] * y - 1, v0 = wert(...mitte);
    if (v0 >= 0) return null;
    const res = pkt.map(([x, y]) => Math.abs(Math.sqrt(Math.max(0, 1 - wert(x, y) / v0)) - 1));
    fehler = mittel(res);
    if (runde < 2) pkt = pkt.filter((_, i) => res[i] < Math.max(.02, 3 * fehler));
    if (pkt.length < 40) return null;
  }
  if (ab.length) return fehler < .03 ? { abgeschnitten: ab, hoch: (t.y1 - t.y0) / H } : null;
  if (fehler > .02 || pkt.length < .6 * alle) return null;

  // Mitte (Bull) als Farbfleck suchen
  const C = [k[0], k[1] / 2, k[3] / 2, k[1] / 2, k[2], k[4] / 2, k[3] / 2, k[4] / 2, -1];
  const innen = (x, y) => { const dx = x - mitte[0], dy = y - mitte[1], v0 = k[0] * mitte[0] ** 2 + k[1] * mitte[0] * mitte[1] + k[2] * mitte[1] ** 2 + 1; return Math.sqrt((k[0] * dx * dx + k[1] * dx * dy + k[2] * dy * dy) / v0); };
  let sx = 0, sy = 0, m = 0;
  for (let y = t.y0; y <= t.y1; y++) for (let x = t.x0; x <= t.x1; x++) {
    const u = (x - cx) / s, v = (y - cy) / s;
    if (art[y * W + x] && innen(u, v) < .25) { sx += u; sy += v; m++; }
  }
  if (m < 5) return null;
  const c = [sx / m, sy / m, 1];
  let l = [0, 1, 2].map(i => C[i * 3] * c[0] + C[i * 3 + 1] * c[1] + C[i * 3 + 2]);
  const q = l[0] * c[0] + l[1] * c[1] + l[2]; l = l.map(z => z / q);
  const P = [1, 0, 0, 0, 1, 0, ...l], Pi = invers3(P), T = [Pi[0], Pi[3], Pi[6], Pi[1], Pi[4], Pi[7], Pi[2], Pi[5], Pi[8]];
  const E = mal3(T, mal3(C, Pi)), det = E[0] * E[4] - E[1] * E[1];
  if (!(det > 0)) return null;
  const mx = (E[1] * E[5] - E[4] * E[2]) / det, my = (E[1] * E[2] - E[0] * E[5]) / det;
  const v = -(E[2] * mx + E[5] * my + E[8]), a = E[0] / v, b = E[1] / v, d = E[4] / v;
  if (!(a > 0) || !(d - b * b / a > 0)) return null;
  const l1 = Math.sqrt(a), l2 = b / l1, l3 = Math.sqrt(d - l2 * l2);
  const kreis = mal3([170 * l1, 170 * l2, -170 * (l1 * mx + l2 * my), 0, 170 * l3, -170 * l3 * my, 0, 0, 1], P);
  const roh = invers3(mal3(kreis, [1 / s, 0, -cx / s, 0, 1 / s, -cy / s, 0, 0, 1])); // Scheibe (noch verdreht) -> Bild

  // Drehung: Rot und Grün wechseln alle 18 Grad, die 20 ist rot und oben
  const farbe = [];
  for (let g = 0; g < 360; g++) {
    const p = abbilden(roh, ...aufScheibe(166, g)), x = Math.round(p.x), y = Math.round(p.y);
    farbe.push(x < 0 || y < 0 || x >= W || y >= H ? 0 : [0, 1, -1][art[y * W + x]]);
  }
  let best = null;
  for (let f = 0; f < 36; f++) {
    let w = 0;
    for (let g = 0; g < 360; g++) w += farbe[(g + f) % 360] * (Math.floor(((g + 9) % 360) / 18) % 2 ? -1 : 1);
    if (!best || w > best.w) best = { w, f };
  }
  if (best.w < 130) return null;
  const mb = abbilden(roh, 0, 0);
  let dreh = null;
  for (let i = 0; i < 10; i++) {
    const f = best.f + 36 * i, o = abbilden(roh, ...aufScheibe(166, f)), schief = Math.abs(Math.atan2(o.x - mb.x, mb.y - o.y));
    if (!dreh || schief < dreh.schief) dreh = { schief, f };
  }
  return verfeinern(img, mal3(roh, drehung(dreh.f)));
}

// Sucht die echten Farbkanten der Ringe und Felder und passt das Gitter genau darauf an
function verfeinern(img, h) {
  const W = img.width, H = img.height, D = img.data;
  const rg = (x, y) => { // Rot minus Grün, zwischen den Pixeln gemittelt
    if (x < 1 || y < 1 || x > W - 2 || y > H - 2) return NaN;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, w = (i) => D[i] - D[i + 1], i = (y0 * W + x0) * 4;
    return (w(i) * (1 - fx) + w(i + 4) * fx) * (1 - fy) + (w(i + W * 4) * (1 - fx) + w(i + W * 4 + 4) * fx) * fy;
  };
  let paare = [], moeglich = 0, rest = 99;
  for (let runde = 0; runde < 5; runde++) {
    const weite = runde ? 5 : 8;
    paare = []; moeglich = 0;
    const suche = (ort, soll, wert, grenze) => { // ort(d): Punkt auf der Scheibe im Abstand d von der erwarteten Kante
      moeglich++;
      const l = [];
      for (let d = -weite; d <= weite; d += .5) { const p = abbilden(h, ...ort(d)); l.push({ d, p, v: wert(rg(p.x, p.y)) }); }
      if (l.some(z => Number.isNaN(z.v))) return;
      const hoch = Math.max(...l.map(z => z.v)), tief = Math.min(...l.map(z => z.v));
      if (hoch - tief < 30) return;
      const g = grenze === null ? (hoch + tief) / 2 : grenze;
      let treffer = null;
      for (let i = 1; i < l.length; i++) if (l[i - 1].v < g && l[i].v >= g) {
        const f = (g - l[i - 1].v) / (l[i].v - l[i - 1].v), d = l[i - 1].d + f * .5;
        if (!treffer || Math.abs(d) < Math.abs(treffer.d)) treffer = { d, u: l[i - 1].p.x + f * (l[i].p.x - l[i - 1].p.x), v: l[i - 1].p.y + f * (l[i].p.y - l[i - 1].p.y) };
      }
      if (treffer) { const [x, y] = soll; paare.push({ x, y, u: treffer.u, v: treffer.v }); }
    };
    for (let i = 0; i < 20; i++) {
      const vz = i % 2 ? -1 : 1;
      for (const dg of [-5, 0, 5]) {
        const g = i * 18 + dg;
        for (const [r, nachInnen] of [[R.d2, 1], [R.d1, 0], [R.t2, 1], [R.t1, 0]])
          suche(d => aufScheibe(r + (nachInnen ? -d : d), g), aufScheibe(r, g), v => vz * v, null);
      }
      for (const r of [166, 103]) { // Grenze zwischen zwei Feldern: Rot wechselt zu Grün
        const mmGrad = 180 / Math.PI / r;
        suche(d => aufScheibe(r, i * 18 + 9 + d * mmGrad), aufScheibe(r, i * 18 + 9), v => -vz * v, 0);
      }
    }
    if (paare.length < 90) return null;
    const abst = p => { const q = abbilden(h, p.x, p.y); return Math.hypot(q.x - p.u, q.y - p.v); };
    for (let k = 0; k < 2; k++) {
      const neu = ausgleich(paare, W);
      if (!neu) return null;
      h = neu;
      rest = mittel(paare.map(abst));
      if (!k) paare = paare.filter(p => abst(p) < Math.max(1.2, 3 * rest));
    }
  }
  return { h, anteil: paare.length / moeglich, rest, punkte: EICHPUNKTE.map(e => abbilden(h, e.x, e.y)) };
}

// ---------- Ansagen ----------
const GUT = { seite: [30, 55], zielSeite: 42, hoehe: 15, groesse: [.47, .74], zielGroesse: .6 };
// Liefert { art, text, pfeil } und art 'gut', wenn alles passt. locker: etwas mehr Spielraum, damit die Ansage nicht flackert.
function anweisung(f, W, H, locker = false) {
  const extra = locker ? 1 : 0;
  if (!f) return { art: 'suchen', text: 'Ich sehe die Scheibe noch nicht. Richte das Handy auf die Scheibe.', pfeil: '' };
  if (f.abgeschnitten) {
    const a = f.abgeschnitten;
    if (a.length > 2 || f.hoch > .78 || (a.includes('links') && a.includes('rechts')) || (a.includes('oben') && a.includes('unten'))) return { art: 'weg', text: 'Zu nah dran. Geh etwa 20 Zentimeter weiter weg.', pfeil: '↙' };
    return drehen(a[0]);
  }
  let lage = new Lage(f.punkte, W, H);
  if (lage.winkel < 28 || lage.f < .6 * W || lage.f > 1.2 * W) lage = new Lage(f.punkte, W, H, .8 * W);
  const p = v => -(v[0] * lage.t[0] + v[1] * lage.t[1] + v[2] * lage.t[2]);
  const ort = { x: p(lage.r1), y: p(lage.r2), z: p(lage.r3) }, d = Math.hypot(ort.x, ort.y, ort.z), rad = 180 / Math.PI;
  const seite = Math.atan2(ort.x, ort.z) * rad, hoehe = Math.asin(-ort.y / d) * rad;
  const kreis = []; for (let g = 0; g < 360; g += 10) kreis.push(abbilden(f.h, ...aufScheibe(170, g)));
  const xs = kreis.map(k => k.x), ys = kreis.map(k => k.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const groesse = (y1 - y0) / H, mx = (x0 + x1) / 2 / W - .5, my = (y0 + y1) / 2 / H - .5;
  const info = { seite, hoehe, groesse, cm: d / 10, mx, my };
  if (groesse > .85) return { art: 'weg', text: 'Zu nah dran. Geh etwa 20 Zentimeter weiter weg.', pfeil: '⇩', info };
  if (Math.abs(mx) > .17 + .04 * extra) return { ...drehen(mx < 0 ? 'links' : 'rechts'), info };
  if (Math.abs(my) > .13 + .04 * extra) return { ...drehen(my < 0 ? 'oben' : 'unten'), info };

  let zs = seite, zh = hoehe, zd = d;
  const as = Math.abs(seite);
  if (as < GUT.seite[0] - 3 * extra || as > GUT.seite[1] + 3 * extra) zs = (seite > 0 ? 1 : -1) * GUT.zielSeite;
  if (Math.abs(hoehe) > GUT.hoehe + 3 * extra) zh = 0;
  if (groesse < GUT.groesse[0] - .03 * extra || groesse > GUT.groesse[1] + .03 * extra) zd = d * groesse / GUT.zielGroesse;
  if (zs === seite && zh === hoehe && zd === d) return { art: 'gut', text: 'Perfekt! So stehen lassen.', pfeil: '✓', info };
  const ziel = { x: zd * Math.sin(zs / rad) * Math.cos(zh / rad), y: -zd * Math.sin(zh / rad), z: zd * Math.cos(zs / rad) * Math.cos(zh / rad) };
  const weg = ['x', 'y', 'z'].map(a => ({ a, w: ziel[a] - ort[a] })).sort((a, b) => Math.abs(b.w) - Math.abs(a.w))[0];
  const cm = Math.max(5, Math.min(60, Math.round(Math.abs(weg.w) / 50) * 5)), um = 'etwa ' + cm + ' Zentimeter ';
  const [text, pfeil, art] = {
    x: weg.w < 0 ? ['Stell das Stativ ' + um + 'nach links.', '←', 'links'] : ['Stell das Stativ ' + um + 'nach rechts.', '→', 'rechts'],
    y: weg.w < 0 ? ['Stell das Stativ ' + um + 'höher.', '↑', 'hoeher'] : ['Stell das Stativ ' + um + 'tiefer.', '↓', 'tiefer'],
    z: weg.w < 0 ? ['Geh ' + um + 'näher an die Wand.', '⇧', 'naeher'] : ['Geh ' + um + 'weiter weg von der Wand.', '⇩', 'weiter']
  }[weg.a];
  return { art, text, pfeil, cm, info };
}
function drehen(wohin) {
  return {
    links: { art: 'dreh-links', text: 'Dreh das Handy etwas nach links.', pfeil: '↶' }, rechts: { art: 'dreh-rechts', text: 'Dreh das Handy etwas nach rechts.', pfeil: '↷' },
    oben: { art: 'dreh-oben', text: 'Neige das Handy etwas nach oben.', pfeil: '⤴' }, unten: { art: 'dreh-unten', text: 'Neige das Handy etwas nach unten.', pfeil: '⤵' }
  }[wohin];
}
