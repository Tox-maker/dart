// Liest die laufende MP4-Aufnahme des Browsers (Stücke ohne feste Länge) mit und schneidet daraus normale MP4-Dateien mit fester Länge.
'use strict';
class Schnitt {
  constructor(behalten = 80) { this.behalten = behalten; this.rest = new Uint8Array(0); this.pos = 0; this.spuren = null; this.moof = null; this.fehler = ''; }

  static *kisten(u, a, e) {
    const d = new DataView(u.buffer, u.byteOffset);
    while (a + 8 <= e) {
      let l = d.getUint32(a), k = 8;
      if (l === 1) { if (a + 16 > e) return; l = d.getUint32(a + 8) * 4294967296 + d.getUint32(a + 12); k = 16; }
      if (l === 0) l = e - a;
      if (l < 8) return;
      yield { typ: String.fromCharCode(u[a + 4], u[a + 5], u[a + 6], u[a + 7]), a, innen: a + k, e: a + l, ganz: a + l <= e };
      a += l;
    }
  }
  static finde(u, k, ...weg) {
    for (const t of weg) { k = [...Schnitt.kisten(u, k.innen, k.e)].find(x => x.typ === t); if (!k) return null; }
    return k;
  }

  // Nächstes Stück der Aufnahme anhängen
  dazu(stueck) {
    const u = new Uint8Array(this.rest.length + stueck.length); u.set(this.rest); u.set(stueck, this.rest.length);
    let fertig = 0;
    for (const k of Schnitt.kisten(u, 0, u.length)) {
      if (!k.ganz) break;
      if (k.typ === 'moov') this.kopf(u, k);
      if (k.typ === 'moof') { this.moof = { start: this.pos + k.a, u: u.slice(k.a, k.e) }; }
      if (k.typ === 'mdat' && this.moof && this.spuren) { this.teil(this.moof, u, k); this.moof = null; }
      fertig = k.e;
    }
    this.rest = u.slice(fertig); this.pos += fertig; this.kuerzen();
  }
  // Eigene Bildspur ohne Aufnahme-Datei: die Bilder kommen fertig kodiert einzeln dazu. avcC beschreibt den Kodierer.
  film(b, h, avcC) {
    const k = (typ, l) => { const r = new Uint8Array(l.length + 8); new DataView(r.buffer).setUint32(0, r.length); r.set([...typ].map(x => x.charCodeAt(0)), 4); r.set(l, 8); return r; };
    const a = k('avcC', avcC), e = new Uint8Array(78 + a.length), d = new DataView(e.buffer);
    d.setUint16(6, 1); d.setUint16(24, b); d.setUint16(26, h); d.setUint32(28, 0x480000); d.setUint32(32, 0x480000); d.setUint16(40, 1); d.setUint16(74, 24); d.setInt16(76, -1); e.set(a, 78);
    const v = k('avc1', e), i = new Uint8Array(8 + v.length); i[7] = 1; i.set(v, 8);
    const t = new Uint8Array(52), td = new DataView(t.buffer); [[8, 0x10000], [24, 0x10000], [40, 0x40000000], [44, b * 65536], [48, h * 65536]].forEach(([o, x]) => td.setUint32(o, x));
    this.spuren = [{ nr: 1, takt: 90000, art: 'vide', stsd: k('stsd', i), tkhd: t, proben: [], ende: 0 }];
  }
  dazuBild(sekunde, voll, u) {
    const s = this.spuren[0], t = Math.round(sekunde * s.takt); if (t <= s.ende - 3000 && s.proben.length) return;
    s.proben.push({ t, da: 3000, ct: 0, voll, u }); s.ende = t + 3000; if (voll) this.kuerzen();
  }
  kuerzen() {
    for (const s of this.spuren || []) { // Altes vergessen, aber immer ab einem vollen Bild
      const n = s.proben.length; if (!n) continue;
      const alt = s.proben[n - 1].t - this.behalten * s.takt; let i = 0, letzt = 0;
      while (i < n && s.proben[i].t < alt) { if (s.proben[i].voll) letzt = i; i++; }
      if (letzt > 200) s.proben.splice(0, letzt);
    }
  }
  kopf(u, moov) {
    const d = new DataView(u.buffer, u.byteOffset);
    this.spuren = [...Schnitt.kisten(u, moov.innen, moov.e)].filter(k => k.typ === 'trak').map(k => {
      const tkhd = Schnitt.finde(u, k, 'tkhd'), mdhd = Schnitt.finde(u, k, 'mdia', 'mdhd'), hdlr = Schnitt.finde(u, k, 'mdia', 'hdlr'), stsd = Schnitt.finde(u, k, 'mdia', 'minf', 'stbl', 'stsd');
      return {
        nr: d.getUint32(tkhd.innen + (u[tkhd.innen] ? 20 : 12)), takt: d.getUint32(mdhd.innen + (u[mdhd.innen] ? 20 : 12)),
        art: String.fromCharCode(...u.slice(hdlr.innen + 8, hdlr.innen + 12)), stsd: u.slice(stsd.a, stsd.e), tkhd: u.slice(tkhd.e - 52, tkhd.e), proben: [], ende: 0, dauer: 0, groesse: 0, marken: 0
      };
    }).filter(s => s.art === 'vide' || s.art === 'soun');
    const mvex = Schnitt.finde(u, moov, 'mvex');
    if (mvex) for (const k of Schnitt.kisten(u, mvex.innen, mvex.e)) if (k.typ === 'trex') {
      const s = this.spuren.find(x => x.nr === d.getUint32(k.innen + 4));
      if (s) { s.dauer = d.getUint32(k.innen + 12); s.groesse = d.getUint32(k.innen + 16); s.marken = d.getUint32(k.innen + 20); }
    }
  }
  teil(moof, u, mdat) {
    const m = moof.u, d = new DataView(m.buffer), versatz = moof.start - this.pos; // Stelle im Puffer = Abstand zum Kopf + versatz
    let weiter = versatz;
    for (const traf of Schnitt.kisten(m, 8, m.length)) {
      if (traf.typ !== 'traf') continue;
      const kinder = [...Schnitt.kisten(m, traf.innen, traf.e)], tfhd = kinder.find(k => k.typ === 'tfhd'), tfdt = kinder.find(k => k.typ === 'tfdt');
      let p = tfhd.innen; const f = d.getUint32(p) & 0xffffff, s = this.spuren.find(x => x.nr === d.getUint32(p + 4)); p += 8;
      let basis = f & 0x20000 ? versatz : weiter;
      if (f & 1) { basis = d.getUint32(p) * 4294967296 + d.getUint32(p + 4) - this.pos; p += 8; }
      if (f & 2) p += 4;
      let dauer = s ? s.dauer : 0, groesse = s ? s.groesse : 0, marken = s ? s.marken : 0;
      if (f & 8) { dauer = d.getUint32(p); p += 4; } if (f & 16) { groesse = d.getUint32(p); p += 4; } if (f & 32) { marken = d.getUint32(p); p += 4; }
      let t = s ? s.ende : 0, ort = basis;
      if (tfdt) t = m[tfdt.innen] ? d.getUint32(tfdt.innen + 4) * 4294967296 + d.getUint32(tfdt.innen + 8) : d.getUint32(tfdt.innen + 4);
      for (const trun of kinder) {
        if (trun.typ !== 'trun') continue;
        let q = trun.innen; const v = m[q], g = d.getUint32(q) & 0xffffff, n = d.getUint32(q + 4); q += 8;
        if (g & 1) { ort = basis + d.getInt32(q); q += 4; }
        let erste = -1; if (g & 4) { erste = d.getUint32(q); q += 4; }
        for (let i = 0; i < n; i++) {
          let da = dauer, gr = groesse, ma = i === 0 && erste >= 0 ? erste : marken, ct = 0;
          if (g & 0x100) { da = d.getUint32(q); q += 4; } if (g & 0x200) { gr = d.getUint32(q); q += 4; } if (g & 0x400) { ma = d.getUint32(q); q += 4; }
          if (g & 0x800) { ct = v ? d.getInt32(q) : d.getUint32(q); q += 4; }
          if (s) {
            if (ort < mdat.innen || ort + gr > mdat.e) { this.fehler = 'Daten außerhalb'; return; }
            s.proben.push({ t, da, ct, voll: s.art === 'soun' || !(ma & 0x10000), u: u.slice(ort, ort + gr) });
          }
          ort += gr; t += da;
        }
      }
      if (s) s.ende = t;
      weiter = ort;
    }
  }
  get bild() { return this.spuren && this.spuren.find(s => s.art === 'vide' && s.proben.length); }
  get anfang() { const b = this.bild; return b ? b.proben[0].t / b.takt : 0; }
  get ende() { const b = this.bild; return b ? b.ende / b.takt : 0; }

  // Fertige MP4-Datei von..bis (Sekunden der Aufnahme). Der Anfang sitzt genau, auch wenn das nächste volle Bild früher liegt.
  // ton: Spur aus einer zweiten Aufnahme, ton.versatz = Unterschied der beiden Uhren in Sekunden.
  schneiden(von, bis, ton) {
    const b = this.bild; if (!b) return null;
    von = Math.max(von, b.proben.find(p => p.voll) ? b.proben.find(p => p.voll).t / b.takt : 0); bis = Math.min(bis, this.ende);
    if (bis - von < .5) return null;
    const teile = [];
    for (const s of ton ? [...this.spuren, ton] : this.spuren) { const v = s.versatz || 0;
      if (!s.proben.length) continue;
      let i0 = -1, i1 = 0;
      s.proben.forEach((p, i) => { if (p.voll && (p.t <= (von - v) * s.takt || i0 < 0)) i0 = i; if (p.t < (bis - v) * s.takt) i1 = i + 1; });
      if (i0 < 0 || i1 <= i0) continue;
      teile.push({ s, p: s.proben.slice(i0, i1) });
    }
    const u8 = (...l) => { const n = l.reduce((a, x) => a + x.length, 0), r = new Uint8Array(n); let o = 0; for (const x of l) { r.set(x, o); o += x.length; } return r; };
    const z32 = (...l) => { const r = new Uint8Array(l.length * 4), d = new DataView(r.buffer); l.forEach((x, i) => x < 0 ? d.setInt32(i * 4, x) : d.setUint32(i * 4, x)); return r; };
    const k = (typ, ...l) => { const c = u8(...l); return u8(z32(c.length + 8), new Uint8Array([...typ].map(x => x.charCodeAt(0))), c); };
    const matrix = z32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), lang = Math.round((bis - von) * 1000);
    const spur = (x, nr, ort) => {
      const { s, p } = x, n = p.length, dauern = p.map((q, i) => i + 1 < n ? Math.max(1, p[i + 1].t - q.t) : q.da || Math.round(s.takt / 30)), summe = dauern.reduce((a, q) => a + q, 0);
      const lauf = l => { const r = []; for (const w of l) { if (r.length && r[r.length - 1] === w) r[r.length - 2]++; else r.push(1, w); } return z32(r.length / 2, ...r); };
      const start = Math.round((von - (s.versatz || 0)) * s.takt) - p[0].t, schnitte = start >= 0 ? [lang, start + p[0].ct, 0x10000] : [Math.round(-start / s.takt * 1000), -1, 0x10000, Math.max(1, lang - Math.round(-start / s.takt * 1000)), p[0].ct, 0x10000];
      const tab = [s.stsd, k('stts', z32(0), lauf(dauern))];
      if (p.some(q => q.ct)) tab.push(k('ctts', z32(0x1000000), lauf(p.map(q => q.ct))));
      if (s.art === 'vide') { const v = []; p.forEach((q, i) => { if (q.voll) v.push(i + 1); }); tab.push(k('stss', z32(0, v.length, ...v))); }
      tab.push(k('stsz', z32(0, 0, n, ...p.map(q => q.u.length))), k('stsc', z32(0, 1, 1, n, 1)), k('stco', z32(0, 1, ort)));
      return k('trak', k('tkhd', z32(3, 0, 0, nr, 0, lang), new Uint8Array(8), s.tkhd), k('edts', k('elst', z32(0, schnitte.length / 3, ...schnitte))),
        k('mdia', k('mdhd', z32(0, 0, 0, s.takt, summe, 0x55c40000)), k('hdlr', z32(0, 0), new Uint8Array([...s.art].map(q => q.charCodeAt(0))), new Uint8Array(13)),
          k('minf', s.art === 'vide' ? k('vmhd', z32(1, 0, 0)) : k('smhd', z32(0, 0)), k('dinf', k('dref', z32(0, 1), k('url ', z32(1)))), k('stbl', ...tab))));
    };
    const kopf = ab => {
      let o = ab;
      return k('moov', k('mvhd', z32(0, 0, 0, 1000, lang, 0x10000, 0x1000000, 0, 0), matrix, new Uint8Array(24), z32(teile.length + 1)),
        ...teile.map((x, i) => { const t = spur(x, i + 1, o); o += x.p.reduce((a, q) => a + q.u.length, 0); return t; }));
    };
    const vorn = u8(z32(28), new Uint8Array([...'ftypisom'].map(x => x.charCodeAt(0))), z32(0x200), new Uint8Array([...'isomiso2mp41'].map(x => x.charCodeAt(0)))).slice(0, 28);
    const daten = teile.flatMap(x => x.p.map(q => q.u)), n = daten.reduce((a, q) => a + q.length, 0);
    return new Blob([vorn, kopf(vorn.length + kopf(0).length + 8), z32(n + 8), 'mdat', ...daten], { type: 'video/mp4' });
  }
}
