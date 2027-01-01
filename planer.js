// Rechenkern des Routenplaners, ohne Oberfläche. Alle Zeiten sind Minuten ab Mitternacht des Abfahrtstags.
import { IDS, MIN, VELM } from "./wege.js?v=4";
import { ZEITEN } from "./zeiten.js?v=4";

const N = IDS.length, NR = new Map(IDS.map((id, i) => [id, i]));
export const TAG = 1440, WECHSEL = 30;
const FRUEH = 480, PUFFER = 15, LANGSAM = 1.1; // morgens frühestens 8 Uhr los, 15 Min. zum Umziehen, Wohnmobil 10 % langsamer
const auf5 = (m) => Math.ceil(m / 5 - 1e-9) * 5;
const klemme = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const minuten = (a, b) => parseInt(MIN.substr((NR.get(a) * N + NR.get(b)) * 2, 2), 36);

// ---------- Datum ----------
const zwei = (n) => String(n).padStart(2, "0");
export const isoTag = (d) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
export const ausTag = (s) => { const [j, m, t] = s.slice(0, 10).split("-").map(Number); return new Date(j, m - 1, t); };
export const plusTage = (s, n) => { const d = ausTag(s); d.setDate(d.getDate() + n); return isoTag(d); };
const tageZwischen = (a, b) => Math.round((Date.UTC(...teile(b)) - Date.UTC(...teile(a))) / 864e5);
const teile = (s) => { const [j, m, t] = s.slice(0, 10).split("-").map(Number); return [j, m - 1, t]; };
const uhr = (s) => +s.slice(11, 13) * 60 + +s.slice(14, 16);
function ostern(j) { const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return new Date(j, Math.floor(n / 31) - 1, (n % 31) + 1); }
const FEST = { AT: "01-01 01-06 05-01 08-15 10-26 11-01 12-08 12-25 12-26", DE: "01-01 01-06 05-01 08-15 10-03 11-01 12-25 12-26", HU: "01-01 03-15 05-01 08-20 10-23 11-01 12-25 12-26", SI: "01-01 01-02 02-08 04-27 05-01 05-02 06-25 08-15 10-31 11-01 12-25 12-26", CZ: "01-01 05-01 05-08 07-05 07-06 09-28 10-28 11-17 12-24 12-25 12-26", SK: "01-01 01-06 05-01 05-08 07-05 08-29 11-01 12-24 12-25 12-26" };
const BEWEGT = { AT: [1, 39, 50, 60], DE: [-2, 1, 39, 50, 60], HU: [-2, 1, 50], SI: [1], CZ: [-2, 1], SK: [-2, 1] };
export function feiertag(land, tag) {
  if (FEST[land].split(" ").includes(tag.slice(5))) return true;
  const o = isoTag(ostern(+tag.slice(0, 4))), d = tageZwischen(o, tag);
  return BEWEGT[land].includes(d);
}
const wochentag = (tag) => (ausTag(tag).getDay() + 6) % 7;
export const IDLISTE = IDS.slice(1);
export const kenntZeiten = (id) => !!ZEITEN[id];
export const zeitenVon = (id) => ZEITEN[id] || null;
// Öffnung am Tag: { o, c, zu, unbekannt, fest }
export function oeffnung(t, tag) {
  const z = ZEITEN[t.id], fest = feiertag(t.l, tag), sonder = ["12-24", "12-25", "12-31", "01-01"].includes(tag.slice(5));
  if (!z) return { o: 600, c: 1200, unbekannt: true, fest };
  if ((z.zu || []).some(([a, b]) => tag >= a && tag <= b)) return { zu: true, sperre: true, fest };
  const w = (fest && z.w[6]) || z.w[wochentag(tag)];
  return w ? { o: w[0], c: w[1], fest: fest || sonder } : { zu: true, fest };
}

// ---------- Orte ----------
export const WIEN = { n: "Wien", p: [48.2083, 16.3725] }, VELM_ORT = { n: "Velm", p: [48.0453, 16.4362] };
const schluessel = (o) => `${o.p[0].toFixed(3)},${o.p[1].toFixed(3)}`;
const tabellen = new Map([[schluessel(WIEN), IDS.slice(1).map((id) => minuten("wien", id))], [schluessel(VELM_ORT), VELM]]);
const paare = new Map([[`${schluessel(WIEN)}|${schluessel(VELM_ORT)}`, 39]]);
export const kenntOrt = (o) => tabellen.has(schluessel(o));
export const merkeOrt = (o, liste) => tabellen.set(schluessel(o), liste);
export const merkePaar = (a, b, m) => paare.set(`${schluessel(a)}|${schluessel(b)}`, m);
function schaetze(a, b) {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), y = (b[0] - a[0]) * r, km = Math.hypot(x, y) * 6371;
  return km < 1 ? 0 : 8 + ((km * 1.3) / (km < 30 ? 55 : 85)) * 60;
}
const abOrt = (o, t) => { const l = tabellen.get(schluessel(o)); return l ? l[NR.get(t.id) - 1] : schaetze(o.p, t.p); };
const zwischenOrten = (a, b) => paare.get(`${schluessel(a)}|${schluessel(b)}`) ?? paare.get(`${schluessel(b)}|${schluessel(a)}`) ?? schaetze(a.p, b.p);

// ---------- Rahmen der Reise ----------
export function rahmen(plan) {
  const n = Math.max(0, tageZwischen(plan.ab, plan.zu)), ab = uhr(plan.ab), ende = n * TAG + uhr(plan.zu);
  const womo = n > 0 && plan.mitWomo !== false, basis = womo ? plan.womo : plan.heim;
  const weg = womo ? auf5(zwischenOrten(plan.heim, plan.womo)) : 0, zubringer = womo ? weg + WECHSEL : 0, start = ab + zubringer;
  // Abfahrt bis 16 Uhr (ab Wohnmobil): noch am selben Tag in die Therme, sonst am Abend hinfahren und am nächsten Morgen hinein
  const erster = n === 0 ? 0 : Math.floor(start / TAG) + (start % TAG <= 960 ? 0 : 1);
  const letzter = n === 0 ? 0 : uhr(plan.zu) >= 840 ? n : n - 1; // Rückkehr vor 14 Uhr: am letzten Tag keine Therme mehr
  return { datum0: plan.ab.slice(0, 10), n, ab, ende, womo, basis, weg, zubringer, start, erster, letzter, faktor: womo ? LANGSAM : 1, heim: plan.heim, mem: new Map() };
}
const merke = (r, k, f) => { let v = r.mem.get(k); if (v === undefined) r.mem.set(k, (v = f())); return v; };
export const heimweg = (r, t) => merke(r, `h${t.id}`, () => auf5(abOrt(r.basis, t) * r.faktor) + r.zubringer);

// Ein Tag in einer Therme: Anfahrt, mögliche Saunazeit, Grenzen. vorher = Therme davor oder null
export function fenster(r, ctx, t, tag, vorher, w = {}) {
  const datum = merke(r, tag, () => plusTage(r.datum0, tag)), m0 = tag * TAG, z = merke(r, `o${tag}${t.id}`, () => oeffnung(t, datum));
  const fahrt = auf5((vorher ? minuten(vorher.id, t.id) : abOrt(r.basis, t)) * r.faktor);
  const o = m0 + (z.zu ? 600 : z.o), c = m0 + (z.zu ? 600 : z.c);
  let los, art;
  if (!vorher) { los = r.start; art = Math.floor(los / TAG) < tag ? "vorabend" : "direkt"; }
  else if (w.leer) { los = m0 - TAG + 600; art = "leertag"; }
  else if (w.abend && w.bis != null) { los = w.bis + PUFFER; art = "vorabend"; }
  else { los = Math.max(m0 + FRUEH, Math.floor((o - fahrt) / 5) * 5); art = "morgens"; }
  const an = los + fahrt, von = Math.max(o, an), noe = merke(r, `n${tag}${t.id}`, () => ctx.noeGilt(t, datum)), heim = heimweg(r, t), letzter = tag === r.n;
  let bis = c, begrenzt = false, heimzu = false;
  if (t.nl && noe && !z.zu) { const g = von + t.nl * 60; if (g < bis) bis = g; begrenzt = true; }
  if (letzter) { const g = r.ende - heim - PUFFER; if (g < bis) { bis = g; heimzu = true; } }
  const dauer = z.zu ? 0 : Math.max(0, bis - von);
  return { t, tag, datum, zu: !!z.zu, sperre: !!z.sperre, unbekannt: !!z.unbekannt, fest: z.fest, o, c, fahrt, los, an, art, von, bis: Math.max(von, bis), dauer, noe, begrenzt, heimzu, letzter, heim, verlust: z.zu ? 0 : Math.max(0, von - o) };
}

// Die ganze Route durchrechnen
export function rechne(plan, ctx) {
  const r = rahmen(plan), tage = []; let vorher = null, bis = null, leer = false, tag = r.erster;
  for (const s of plan.stopps) {
    const t = s.id && ctx.nach[s.id];
    if (!t) { tage.push({ tag, datum: plusTage(r.datum0, tag), leer: true, drueber: tag > r.letzter }); leer = true; tag++; continue; }
    const f = fenster(r, ctx, t, tag, vorher, { abend: s.abend, leer, bis });
    f.drueber = tag > r.letzter; tage.push(f); vorher = t; bis = f.bis; leer = false; tag++;
  }
  const th = tage.filter((x) => x.t), l = th[th.length - 1];
  let heim = null;
  if (l) {
    const amTag = l.tag >= r.n, los = amTag ? l.bis + PUFFER : Math.max(l.bis + PUFFER, r.ende - l.heim);
    heim = { los, fahrt: l.heim - r.zubringer, velm: los + l.heim - r.zubringer, an: los + l.heim, spaetestens: !amTag, zuSpaet: los + l.heim > r.ende };
  }
  const fahrtGesamt = th.reduce((s, f) => s + f.fahrt, 0) + (l ? heim.fahrt + 2 * r.weg : 0);
  return { r, tage, heim, frei: Math.max(0, r.letzter - tag + 1), naechster: tag, letzteTherme: vorher, leer, fahrtGesamt, sauna: th.reduce((s, f) => s + f.dauer, 0), noe: th.filter((f) => f.noe).length, kosten: kostenSumme(th) };
}
export function kosten(f) {
  const t = f.t;
  if (f.noe) { if (t.noe[0] === "inkl") return 0; const m = t.noe[2].match(/(\d+(?:,\d+)?) €/); return m ? +m[1].replace(",", ".") : null; }
  const we = [5, 6].includes(wochentag(f.datum)) || feiertag(t.l, f.datum), v = we ? t.we ?? t.wt : t.wt;
  return v ?? null;
}
function kostenSumme(l) { const k = l.map(kosten); return { summe: k.reduce((a, b) => a + (b ?? 0), 0), offen: k.filter((x) => x == null).length }; }

// ---------- Bewertung ----------
// gew: { noe, zeit, weg } je 0 oder 1.
// Kurze Besuche (Zeitlimit der NÖ-Card oder unter 6,5 Stunden offen) zählen am Abreisetag mehr, an vollen Tagen kaum.
// Auf mehrtägigen Touren kommen Thermen vor der Haustür (unter 50 Min.) nur für den Abreisetag in Frage.
export const NAH = 50;
export function punkte(f, r, ctx, gew) {
  const t = f.t, kurz = f.begrenzt || f.c - f.o < 390, moeglich = f.begrenzt ? t.nl * 60 : f.c - f.o;
  if (f.zu || f.unbekannt || f.dauer < (f.letzter ? (kurz ? Math.min(150, moeglich * 0.8) : 150) : 180)) return -Infinity;
  let noe = f.noe ? (t.noe[0] === "inkl" ? 1 : 0.6) : 0;
  if (kurz) noe *= f.letzter ? 1.35 : 0.25;
  const zeit = kurz && f.letzter ? 0.8 * klemme(f.dauer / moeglich) : klemme((f.dauer / 60 - 3) / 8);
  const weg = Math.max(-1.6, 1 - f.fahrt / 95) - (f.letzter ? f.heim / 260 : 0);
  const gross = klemme(((t.sn || 2) - 2) / 10) * (f.letzter ? 0.35 : 0.9) + (ctx.warm(t) ? 0.15 : 0);
  const nah = r.n > 0 && !f.letzter && abOrt(r.heim, t) < NAH ? 1.3 : 0;
  return gew.noe * noe * 1.1 + gew.zeit * zeit + gew.weg * weg * 0.9 + gross + (ctx.favorit(t) ? 0.5 : 0) - nah;
}
const ALLE = { noe: 1, zeit: 1, weg: 1 };

// Gute Anschlüsse für den nächsten freien Tag der eigenen Route
export function anschluesse(plan, ctx, gew = ALLE) {
  const e = rechne(plan, ctx), r = e.r, tag = e.naechster;
  if (tag > r.letzter) return { e, tag, liste: [] };
  const drin = new Set(plan.stopps.map((s) => s.id)), liste = [];
  const l = e.tage.filter((x) => x.t).pop();
  for (const t of ctx.thermen) {
    if (drin.has(t.id)) continue;
    const f = fenster(r, ctx, t, tag, e.letzteTherme, { leer: e.leer, bis: l && l.bis }), p = punkte(f, r, ctx, gew);
    if (p > -Infinity) liste.push({ f, p: p - (f.letzter ? 0 : (gew.weg * f.heim) / 520) });
  }
  return { e, tag, liste: liste.sort((a, b) => b.p - a.p) };
}

// Fertige Routen: Strahlsuche über alle Tage. Schon vorgeschlagene Thermen verlieren je Durchgang an Gewicht, so unterscheiden sich die Routen.
export function vorschlaege(plan, ctx, gew = ALLE, wahl = {}) {
  const r = rahmen(plan), n = r.letzter - r.erster + 1, aus = [], schon = new Map(), gesehen = new Set(); if (n < 1) return [];
  const K = ctx.thermen.filter((t) => kenntZeiten(t.id) && (!wahl.laender || !wahl.laender.length || wahl.laender.includes(t.l)));
  const nah = new Set(K.filter((t) => r.n > 0 && abOrt(r.heim, t) < NAH));
  for (let lauf = 0; lauf < (wahl.anzahl || 6) + 3 && aus.length < (wahl.anzahl || 6); lauf++) {
    let strahl = [{ l: [], p: 0, roh: 0 }];
    for (let i = 0; i < n; i++) {
      const neu = new Map(), tag = r.erster + i;
      for (const s of strahl) {
        const vorher = s.l[i - 1] || null;
        for (const t of K) {
          if (s.l.includes(t) || (tag < r.n && nah.has(t)) || (vorher && wahl.etappe && minuten(vorher.id, t.id) * r.faktor > wahl.etappe)) continue;
          let q = punkte(fenster(r, ctx, t, tag, vorher), r, ctx, gew); if (q === -Infinity) continue;
          if (i === n - 1 && tag < r.n) q -= (gew.weg * heimweg(r, t)) / 260;
          const p = s.p + q - Math.min(1.8, 0.9 * (schon.get(t.id) || 0)), k = [...s.l.map((x) => x.id).sort(), t.id].join(), a = neu.get(k);
          if (!a || a.p < p) neu.set(k, { l: [...s.l, t], p, roh: s.roh + q });
        }
      }
      strahl = [...neu.values()].sort((a, b) => b.p - a.p).slice(0, 110);
    }
    const s = strahl.find((x) => !gesehen.has(x.l.map((t) => t.id).sort().join())); if (!s) break;
    gesehen.add(s.l.map((t) => t.id).sort().join()); s.l.forEach((t) => schon.set(t.id, (schon.get(t.id) || 0) + 1)); aus.push(s);
  }
  return aus.sort((a, b) => b.roh - a.roh).map((s) => { const p = { ...plan, stopps: s.l.map((t) => ({ id: t.id })) }; return { plan: p, e: rechne(p, ctx), p: s.roh }; });
}

// Bessere Reihenfolge der gewählten Thermen (bis sieben), null wenn die jetzige schon passt
export function besteReihenfolge(plan, ctx) {
  const th = plan.stopps.map((s) => s.id && ctx.nach[s.id]); if (th.length < 2 || th.length > 7 || th.some((t) => !t)) return null;
  const r = rahmen(plan), wert = (l) => l.reduce((s, t, i) => { const f = fenster(r, ctx, t, r.erster + i, l[i - 1] || null), p = f.unbekannt ? 0 : punkte(f, r, ctx, ALLE); return s + (p === -Infinity ? -6 : p) - (i === l.length - 1 && !f.letzter ? f.heim / 260 : 0); }, 0);
  let best = null, bw = wert(th) + 0.08;
  (function tausch(l, k) { if (k === l.length) { const w = wert(l); if (w > bw) { bw = w; best = [...l]; } return; } for (let i = k; i < l.length; i++) { [l[k], l[i]] = [l[i], l[k]]; tausch(l, k + 1); [l[k], l[i]] = [l[i], l[k]]; } })([...th], 0);
  return best && best.map((t) => ({ id: t.id }));
}
