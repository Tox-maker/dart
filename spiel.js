// Spielregeln. Der ganze Spielstand wird aus der Liste der Ereignisse berechnet, dadurch sind Rückgängig und Korrigieren einfach.
'use strict';
const RUNDE_ZIELE = [...Array(20).keys()].map(i => i + 1).concat(25);
const CRICKET = [20, 19, 18, 17, 16, 15, 25];

// spiel: { modus: 301|501|701|'uhr'|'cricket', doppel: bool, legs: Legs pro Satz, saetze: Sätze, namen: [], ereignisse: [{art:'dart',feld:{...}}, {art:'weiter'}] }
function berechnen(spiel) {
  const uhr = spiel.modus === 'uhr', cricket = spiel.modus === 'cricket', startwert = uhr || cricket ? 0 : spiel.modus;
  const spieler = spiel.namen.map(name => ({ name, rest: startwert, legs: 0, punkte: 0, darts: 0, beste: 0, hoch: [0, 0, 0], finish: 0, treffer: 0, marken: {}, quote: uhr ? RUNDE_ZIELE.map(() => ({ wurf: 0, treffer: 0 })) : [], saetze: 0, letzte: [], vor: { punkte: 0, darts: 0, treffer: 0 } }));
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
        if (rest < 0 || (spiel.doppel && (rest === 1 || (rest === 0 && e.feld.mal !== 2)))) { zug.bust = zug.fertig = true; s.rest = zug.start; zug.summe = 0; }
        else { s.rest = rest; zug.summe += e.feld.wert; if (!rest) zug.sieg = zug.fertig = true; }
      }
      if (zug.darts.length === 3) zug.fertig = true;
      zug.satzsieg = zug.sieg && s.legs + 1 >= legZiel; zug.spielsieg = zug.satzsieg && s.saetze + 1 >= satzZiel;
    } else {
      if (uhr && !zug.sieg) s.quote[s.rest].wurf += 3 - zug.darts.length; // nicht erkannte Darts zählen als daneben
      s.punkte += zug.summe; s.darts += zug.sieg ? zug.darts.length : 3;
      s.letzte = [{ darts: zug.darts.map(d => d.feld.name), summe: zug.summe, bust: zug.bust }, ...s.letzte].slice(0, 3);
      s.beste = Math.max(s.beste, zug.summe);
      if (!uhr && !cricket) { if (zug.summe >= 100) s.hoch[zug.summe === 180 ? 2 : zug.summe >= 140 ? 1 : 0]++; if (zug.sieg) s.finish = Math.max(s.finish, zug.summe); }
      if (zug.sieg) {
        s.legs++; verlauf.push({ satz, leg, sieger: dran, werte: spieler.map(imLeg) });
        spieler.forEach(x => { x.rest = startwert; x.marken = {}; x.vor = { punkte: x.punkte, darts: x.darts, treffer: x.treffer }; }); runde = 1; leg++;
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
const imLeg = x => ({ punkte: x.punkte - x.vor.punkte, darts: x.darts - x.vor.darts, treffer: x.treffer - x.vor.treffer });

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
