// Spielregeln. Der ganze Spielstand wird aus der Liste der Ereignisse berechnet, dadurch sind Rückgängig und Korrigieren einfach.
'use strict';
const RUNDE_ZIELE = [...Array(20).keys()].map(i => i + 1).concat(25);
const CRICKET = [20, 19, 18, 17, 16, 15, 25];

// ---------- Training: feste Folge von Aufnahmen mit je 3 Darts, immer allein ----------
// z: Zahl, m: 2 nur Doppel, 3 nur Triple, 0 egal wo im Feld
const _auf = (m, ...l) => l.flatMap(z => [{ z, m }, { z, m }]);
const UEBUNGEN = {
  warm: { name: 'Warm-up', kurz: 'Locker einwerfen, dann Triple, Bull und Doppel', text: '60 Darts, etwa 10 Minuten: erst locker auf 20, 19 und 18, dann die Triple, dann Bull und zum Schluss die Doppel 20, 16 und 10. Auf jedes Ziel 6 Darts.', runden: [..._auf(0, 20, 19, 18), ..._auf(3, 20, 19, 18), ..._auf(0, 25), ..._auf(2, 20, 16, 10)] },
  bob: { name: 'Bob’s 27', kurz: 'Doppel unter Druck, von D1 bis Bull', text: 'Du startest mit 27 Punkten und wirfst 3 Darts auf jedes Doppel, von D1 bis D20 und dann Bull. Jeder Treffer bringt den Wert vom Doppel dazu. Triffst du mit keinem der 3 Darts, geht er einmal ab. Bei 0 oder weniger ist Schluss.', runden: [...Array(20).keys()].map(i => ({ z: i + 1, m: 2 })).concat({ z: 25, m: 2 }) },
  punkte: { name: 'Punkte sammeln', kurz: '10 Aufnahmen, so viele Punkte wie möglich', text: '10 Aufnahmen, also 30 Darts. Hol so viele Punkte wie möglich, am besten auf die Triple 20. Gut für den Average.', runden: Array(10).fill(null) },
  hundert: { name: '100 auf X', kurz: 'Ein Ziel, 100 Darts, danach siehst du, wo alle gelandet sind', text: 'Such dir ein Ziel aus und wirf 100 Darts darauf. Am Ende zeigt dir eine Scheibe, wo sie gelandet sind und ob du in eine Richtung ziehst. Zwischendurch tippst du oben auf deinen Namen, dann siehst du den Stand.', runden: Array(34).fill(null) } // 33 Aufnahmen und ein letzter Dart
};
const zielName = r => r.z === 25 ? 'Bull' : (r.m === 3 ? 'T' : r.m === 2 ? 'D' : '') + r.z;
const uebungName = sp => sp.ziel ? '100 auf ' + zielName(sp.ziel) : UEBUNGEN[sp.modus].name;
const trifft = (r, f) => f.zahl === r.z && (!r.m || f.mal === r.m);
function berechneUebung(spiel) {
  const art = spiel.modus, hundert = art === 'hundert', runden = hundert ? Array(34).fill(spiel.ziel) : UEBUNGEN[art].runden, bob = art === 'bob', frei = hundert || art === 'punkte', ziele = frei ? [] : [...new Set(runden.map(zielName))];
  const s = { name: spiel.namen[0], rest: bob ? 27 : 0, legs: 0, saetze: 0, punkte: 0, darts: 0, treffer: 0, beste: 0, hoch: [0, 0, 0], finish: 0, marken: {}, letzte: [], stufen: [0, 0, 0, 0], aufAus: 0, aus: 0, quote: ziele.map(() => ({ wurf: 0, treffer: 0 })), genau: 0, orte: [] };
  s.vor = stand(s);
  let nr = 0, gezaehlt = false; const neu = () => ({ start: s.rest, darts: [], fertig: false, bust: false, sieg: false, summe: 0 });
  let zug = neu();
  const anzahl = () => hundert && nr === 33 ? 1 : 3;
  const q = () => s.quote[ziele.indexOf(zielName(runden[nr]))];
  const schluss = () => { // Aufnahme ist komplett
    zug.fertig = true;
    if (bob && !zug.summe) { zug.summe = -2 * runden[nr].z; s.rest += zug.summe; }
    zug.tot = bob && s.rest < 1;
    if (zug.tot || nr === runden.length - 1) zug.sieg = zug.satzsieg = zug.spielsieg = true;
  };
  spiel.ereignisse.forEach((e, i) => {
    if (e.art === 'dart') {
      if (zug.fertig) return;
      zug.darts.push({ ...e, nr: i });
      if (art === 'punkte') { zug.summe += e.feld.wert; s.rest += e.feld.wert; }
      else if (hundert) { // jeder Dart in der Zahl zählt, genau: davon im gewählten Ring
        const r = runden[nr], f = e.feld;
        if (f.zahl === r.z) { s.treffer++; s.rest++; zug.summe++; if (f.mal === (r.z === 25 ? 2 : r.m)) s.genau++; }
        if (f.x !== undefined) s.orte.push([Math.round(f.x * 10) / 10, Math.round(f.y * 10) / 10]);
      } else { q().wurf++; if (trifft(runden[nr], e.feld)) { q().treffer++; s.treffer++; if (bob) { zug.summe += 2 * runden[nr].z; s.rest += 2 * runden[nr].z; } } }
      if (zug.darts.length === anzahl()) schluss();
      return;
    }
    if (zug.spielsieg) return;
    if (!zug.fertig) { if (!frei) q().wurf += 3 - zug.darts.length; schluss(); } // nicht erkannte Darts zählen als daneben
    zaehlen(anzahl()); if (zug.spielsieg) { gezaehlt = true; return; }
    s.letzte = [{ darts: zug.darts.map(d => d.feld.name), summe: zug.summe, bust: false }, ...s.letzte].slice(0, 3);
    nr++; zug = neu();
  });
  function zaehlen(n) {
    s.darts += n; s.punkte += zug.summe; s.beste = Math.max(s.beste, zug.summe);
    if (art === 'punkte' && zug.summe >= 60) s.stufen[zug.summe === 180 ? 3 : zug.summe >= 140 ? 2 : zug.summe >= 100 ? 1 : 0]++;
  }
  if (zug.darts.length && !gezaehlt) zaehlen(zug.darts.length);
  return { spieler: [s], dran: 0, zug, uhr: false, cricket: false, uebung: art, proZug: anzahl(), ziel: runden[nr], ziele, runde: nr + 1, runden: runden.length, leg: 1, satz: 1, legZiel: 1, satzZiel: 1, verlauf: [], folge: [] };
}

// spiel: { modus: 301|501|701|'uhr'|'cricket', doppel: bool, legs: Legs pro Satz, saetze: Sätze, namen: [], ereignisse: [{art:'dart',feld:{...}}, {art:'weiter'}] }
function berechnen(spiel) {
  if (UEBUNGEN[spiel.modus]) return berechneUebung(spiel);
  const uhr = spiel.modus === 'uhr', cricket = spiel.modus === 'cricket', startwert = uhr || cricket ? 0 : spiel.modus;
  const spieler = spiel.namen.map(name => ({ name, rest: startwert, legs: 0, punkte: 0, darts: 0, beste: 0, hoch: [0, 0, 0], finish: 0, treffer: 0, marken: {}, quote: uhr ? RUNDE_ZIELE.map(() => ({ wurf: 0, treffer: 0 })) : [], saetze: 0, letzte: [], stufen: [0, 0, 0, 0], aufAus: 0, aus: 0 }));
  spieler.forEach(x => x.vor = stand(x));
  // spiel.bis: legs und saetze sind die Zahl, die man gewinnen muss. Ältere Spiele ohne bis: von 3 Legs braucht man zu zweit 2.
  const noetig = n => !n ? Infinity : spieler.length > 1 && !spiel.bis ? Math.ceil(n / 2) : n, legZiel = noetig(spiel.legs), satzZiel = noetig(spiel.saetze), verlauf = [];
  let runde = 1, leg = 1, satz = 1, satzAnfang = 0;
  let dran = 0, anfang = 0;
  const folge = []; // wer nach jedem Weiter dran war
  const neu = () => ({ start: spieler[dran].rest, darts: [], fertig: false, bust: false, sieg: false, summe: 0 });
  let zug = neu();
  spiel.ereignisse.forEach((e, nr) => {
    const s = spieler[dran];
    if (e.art === 'dart') {
      if (zug.fertig) return;
      zug.darts.push({ ...e, nr });
      if (uhr) {
        const q = s.quote[s.rest]; q.wurf++;
        if (e.feld.zahl === RUNDE_ZIELE[s.rest]) { s.rest++; s.treffer++; zug.summe++; q.treffer++; }
        if (s.rest >= RUNDE_ZIELE.length) zug.sieg = zug.fertig = true;
      } else if (cricket) { // rest = Punkte, marken = Treffer je Zahl
        const z = e.feld.zahl;
        if (CRICKET.includes(z)) {
          const vor = s.marken[z] || 0, neuM = Math.min(3, vor + e.feld.mal), ueber = vor + e.feld.mal - neuM;
          s.marken[z] = neuM; s.treffer += neuM - vor;
          if (ueber && spieler.some(x => x !== s && (x.marken[z] || 0) < 3)) { s.rest += ueber * z; s.treffer += ueber; zug.summe += ueber * z; }
        }
        if (CRICKET.every(x => s.marken[x] === 3) && spieler.every(x => x.rest <= s.rest)) zug.sieg = zug.fertig = true;
      } else {
        const rest = s.rest - e.feld.wert;
        if (ausChance(s.rest, spiel.doppel, zug.darts.length === 3, e.feld)) s.aufAus++;
        if (rest < 0 || (spiel.doppel && (rest === 1 || (rest === 0 && e.feld.mal !== 2)))) { zug.bust = zug.fertig = true; s.rest = zug.start; zug.summe = 0; }
        else { s.rest = rest; zug.summe += e.feld.wert; if (!rest) { zug.sieg = zug.fertig = true; s.aus++; } }
      }
      if (zug.darts.length === 3) zug.fertig = true;
      zug.satzsieg = zug.sieg && s.legs + 1 >= legZiel; zug.spielsieg = zug.satzsieg && s.saetze + 1 >= satzZiel;
    } else {
      if (uhr && !zug.sieg) s.quote[s.rest].wurf += 3 - zug.darts.length; // nicht erkannte Darts zählen als daneben
      if (!uhr && !cricket) {
        if (!zug.fertig) for (let i = zug.darts.length; i < 3; i++) if (ausChance(s.rest, spiel.doppel, i === 2)) s.aufAus++; // auch hier: nicht erkannt heißt daneben
        if (zug.summe >= 60) s.stufen[zug.summe === 180 ? 3 : zug.summe >= 140 ? 2 : zug.summe >= 100 ? 1 : 0]++;
      }
      s.punkte += zug.summe; s.darts += zug.sieg ? zug.darts.length : 3;
      s.letzte = [{ darts: zug.darts.map(d => d.feld.name), summe: zug.summe, bust: zug.bust }, ...s.letzte].slice(0, 3);
      s.beste = Math.max(s.beste, zug.summe);
      if (!uhr && !cricket) { if (zug.summe >= 100) s.hoch[zug.summe === 180 ? 2 : zug.summe >= 140 ? 1 : 0]++; if (zug.sieg) s.finish = Math.max(s.finish, zug.summe); }
      if (zug.sieg) {
        s.legs++; verlauf.push({ satz, leg, sieger: dran, finish: uhr || cricket ? 0 : zug.summe, werte: spieler.map(imLeg) });
        spieler.forEach(x => { x.rest = startwert; x.marken = {}; x.vor = stand(x); }); runde = 1; leg++;
        if (s.legs >= legZiel) { s.saetze++; spieler.forEach(x => x.legs = 0); satz++; leg = 1; anfang = satzAnfang = (satzAnfang + 1) % spieler.length; }
        else anfang = (anfang + 1) % spieler.length;
        dran = anfang;
        if (e.dran !== undefined) { dran = anfang = e.dran; if (leg === 1) satzAnfang = dran; }
      } else { dran = e.dran !== undefined ? e.dran : (dran + 1) % spieler.length; if (dran === anfang) runde++; }
      folge.push(dran);
      zug = neu();
    }
  });
  // Laufende Aufnahme für die Anzeige schon mitzählen
  if (zug.darts.length) { const s = spieler[dran]; s.punkte += zug.summe; s.darts += zug.bust ? 3 : zug.darts.length; if (zug.sieg) s.legs++; if (zug.satzsieg) s.saetze++; }
  return { spieler, dran, zug, uhr, cricket, runde, leg, satz, legZiel, satzZiel, verlauf, folge };
}
// Legs und Sätze mitten im Spiel ändern. Wer welche Aufnahme geworfen hat, wird festgeschrieben, sonst würden sich Würfe vertauschen.
// Hat das neue Leg noch keiner begonnen, fängt an, wer nach der neuen Einteilung dran ist. null = das Spiel wäre damit längst vorbei.
function umstellen(spiel, legs, saetze) {
  const s = berechnen(spiel), l = spiel.ereignisse, letztes = l.length - 1; let k = 0;
  const legVorbei = letztes >= 0 && s.verlauf.length > berechnen({ ...spiel, ereignisse: l.slice(0, -1) }).verlauf.length;
  const neu = { ...spiel, legs, saetze, bis: true, ereignisse: l.map((e, i) => {
    if (e.art !== 'weiter') return e;
    const { dran, ...rest } = e, d = s.folge[k++];
    return i === letztes && legVorbei ? rest : { ...rest, dran: d };
  }) };
  const n = berechnen(neu), hoch = Math.max(...n.spieler.map(x => x.saetze));
  return hoch > n.satzZiel || (hoch === n.satzZiel && !n.zug.spielsieg) ? null : neu;
}
// Werte für die Zusammenfassungen. stufen: Aufnahmen ab 60, ab 100, ab 140 und 180, jede zählt nur in der höchsten Stufe.
// aufAus: Darts, mit denen man ausmachen konnte, aus: davon getroffen.
const rechne = (a, b, f) => ({ ...Object.fromEntries(['punkte', 'darts', 'treffer', 'aufAus', 'aus'].map(k => [k, f(a[k], b[k])])), stufen: a.stufen.map((n, i) => f(n, b.stufen[i])), quote: a.quote.map((q, i) => ({ wurf: f(q.wurf, b.quote[i].wurf), treffer: f(q.treffer, b.quote[i].treffer) })) });
const stand = x => rechne(x, x, a => a), imLeg = x => rechne(x, x.vor, (a, b) => a - b);
// Bei 50 stellt man sich oft erst ein Doppel, deshalb zählt sie nur mit dem letzten Dart oder wenn er im Bull-Bereich landet.
function ausChance(rest, doppel, letzter, f) {
  if (doppel) return (rest <= 40 && rest % 2 === 0) || (rest === 50 && (letzter || (!!f && f.zahl === 25)));
  return rest <= 20 || (!!f && f.wert === rest) || (letzter && _alle.some(x => x.wert === rest));
}
// Alle Legs mit Werten, auch das laufende, wenn schon jemand geworfen hat
function auswertung(spiel) {
  const jetzt = berechnen(spiel), s = jetzt.zug.fertig ? berechnen({ ...spiel, ereignisse: [...spiel.ereignisse, { art: 'weiter' }] }) : jetzt;
  const legs = [...s.verlauf], werte = s.spieler.map(imLeg);
  if (!legs.length || (werte.some(x => x.darts) && !jetzt.zug.sieg)) legs.push({ satz: s.satz, leg: s.leg, sieger: -1, finish: 0, werte });
  return { s, legs, vorbei: !!jetzt.zug.spielsieg };
}
const summe = legs => legs.map(l => l.werte).reduce((a, b) => a.map((x, i) => rechne(x, b[i], (p, q) => p + q)));

const _alle = (() => {
  const l = [];
  for (const m of [3, 2, 1]) for (let z = 20; z >= 1; z--) l.push({ name: 'SDT'[m - 1].replace('S', '') + z, zahl: z, mal: m, wert: z * m });
  l.push({ name: 'Bull', zahl: 25, mal: 2, wert: 50 }, { name: '25', zahl: 25, mal: 1, wert: 25 });
  return l;
})();
const _lieblinge = [20, 16, 8, 12, 18, 10, 4, 14, 6, 2].map(z => 'D' + z);
// Vorschlag zum Ausmachen mit möglichst wenigen Darts, sonst null
function ausmachen(rest, darts, doppel) {
  if (rest < 1 || rest > 60 * darts || (doppel && rest < 2)) return null;
  const letzte = _alle.filter(f => doppel ? f.mal === 2 : true);
  const note = f => (doppel ? (_lieblinge.includes(f.name) ? _lieblinge.indexOf(f.name) : f.name === 'Bull' ? 25 : 14) : [0, 8, 6][f.mal - 1]);
  const vor = f => f.mal === 1 ? (f.wert === 25 ? 5 : 0) : f.mal === 3 ? (f.zahl >= 17 ? 3 + (20 - f.zahl) * .5 : 6 + (20 - f.zahl) * .4) : 9;
  for (let n = 1; n <= darts; n++) {
    let best = null;
    const suche = (r, k, weg, kosten) => {
      if (k === 1) {
        for (const f of letzte) if (f.wert === r && (!best || kosten + note(f) < best.kosten)) best = { kosten: kosten + note(f), weg: [...weg, f.name] };
        return;
      }
      for (const f of _alle) if (r - f.wert > 0 && r - f.wert <= 60 * (k - 1)) suche(r - f.wert, k - 1, [...weg, f], kosten + vor(f));
    };
    suche(rest, n, [], 0);
    if (best) return best.weg.map(w => w.name || w);
  }
  return null;
}
