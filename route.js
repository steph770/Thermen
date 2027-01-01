// Ansicht „Route“: eigene Route mit Anschluss-Vorschlägen und fertige Routen
import * as P from "./planer.js?v=5";

const REGELN = [["noe", "NÖ-Card einlösen"], ["zeit", "Lange Saunatage"], ["weg", "Wenig Fahrzeit"]];
const ETAPPEN = [[60, "1 Std."], [90, "1,5 Std."], [150, "2,5 Std."], [240, "4 Std."], [0, "egal"]];
const PFEIL = { hoch: "M10 16V4M5 9l5-5 5 5", runter: "M10 4v12M5 11l5 5 5-5", weg: "M5 5l10 10M15 5L5 15", plus: "M10 4v12M4 10h12" };
const svg = (k) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${PFEIL[k]}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function route(k) {
  const { $, esc, fahrt, merk, THERMEN, NACH, LAND } = k;
  let modus = merk.lies("rmodus", "eigen"), gew = merk.lies("rgew", { noe: 1, zeit: 1, weg: 1 }), wahl = { laender: [], etappe: 150, ...merk.lies("rwahl", {}) };
  let mehr = 5, karte = null, linie = null, zuvor = null, wartend = new Set(), speicher = { k: "", v: [] }, strassen = new Map(), sucht = false, rsuche = "";

  // ---------- Plan ----------
  function neuerPlan(stopps = []) {
    const h = new Date(); let d = (4 - h.getDay() + 7) % 7; if (d === 0 && h.getHours() >= 17) d = 7;
    const a = P.plusTage(P.isoTag(h), d);
    return { ab: `${a}T18:00`, zu: `${P.plusTage(a, 3)}T20:00`, heim: P.WIEN, womo: P.VELM_ORT, mitWomo: true, stopps };
  }
  function plan() {
    let p = null; try { p = JSON.parse((k.besuche()._route || {}).plan || "null"); } catch (e) { /* unlesbar */ }
    if (!p || !p.ab || !p.zu || !Array.isArray(p.stopps)) return neuerPlan();
    if (!p.stopps.length && p.zu.slice(0, 10) < P.isoTag(new Date())) return { ...p, ab: neuerPlan().ab, zu: neuerPlan().zu };
    return { ...neuerPlan(), ...p };
  }
  const sichere = (p) => k.setze("_route", "plan", JSON.stringify(p));
  const ctx = { thermen: THERMEN, nach: NACH, warm: k.hatWarm, favorit: k.istFavorit, noeGilt: k.noeGilt };

  // ---------- Texte ----------
  const uhrzeit = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`; };
  const tagName = (s, lang = true) => P.ausTag(s).toLocaleDateString("de-AT", lang ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short" });
  const wtag = (s) => P.ausTag(s).toLocaleDateString("de-AT", { weekday: "long" });
  const dauer = (m) => fahrt(Math.round(m / 5) * 5).replace(/ /g, "\u00a0");
  const geld = (s) => (!s.summe && !s.offen ? "Eintritt gratis" : s.summe ? `ca. ${Math.round(s.summe)} € pro Person${s.offen ? `, ${s.offen === 1 ? "ein Preis" : `${s.offen} Preise`} unbekannt` : ""}` : "");
  const summe = (e) => [`${dauer(e.sauna)} Sauna`, `${dauer(e.fahrtGesamt)} Fahrt`, e.noe ? `<span class="nb">${e.noe}-mal NÖ-Card</span>` : "", geld(e.kosten)].filter(Boolean).join(", ");
  const spanne = (f) => `${uhrzeit(f.von)} bis ${uhrzeit(f.bis)}`;

  // ---------- Bausteine ----------
  function reisezeit(p) {
    const r = P.rahmen(p), orte = r.womo ? `Ab ${esc(p.heim.n)}, Umsteigen ins Wohnmobil in ${esc(p.womo.n)}` : `Ab ${esc(p.heim.n)}${r.n ? ", ohne Wohnmobil" : " mit dem Auto"}`;
    return `<div class="reise"><label>Abfahrt<input type="datetime-local" id="r-ab" value="${p.ab}"></label><label>Rückkehr<input type="datetime-local" id="r-zu" value="${p.zu}" min="${p.ab}"></label>
      <button type="button" class="orte" data-r="orte"><span>${orte}</span><b>Ändern</b></button></div>`;
  }
  const regelChips = () => `<div class="auswahl regeln" role="group" aria-label="Was zählt">${REGELN.map(([x, n]) => `<button type="button" class="chip" data-r="gew" data-k="${x}" aria-pressed="${!!gew[x]}">${n}</button>`).join("")}</div>`;
  function band(f) {
    const x = (m) => Math.min(100, Math.max(0, ((m - f.tag * 1440 - 360) / 1140) * 100)), teil = (a, b, c) => (b > a ? `<i class="${c}" style="left:${x(a)}%;width:${Math.max(0, x(b) - x(a))}%"></i>` : "");
    return `<div class="band" role="img" aria-label="Sauna ${spanne(f)}">${f.zu ? "" : teil(f.o, f.c, "offen")}${f.art === "morgens" || f.art === "direkt" ? teil(f.los, f.an, "weg") : ""}${f.zu ? "" : teil(f.von, f.bis, "heiss")}${[8, 12, 16, 20, 24].map((h) => `<b style="left:${((h * 60 - 360) / 1140) * 100}%">${h}</b>`).join("")}</div>`;
  }
  function kartenmarken(f) {
    const t = f.t, m = [];
    if (k.istFavorit(t)) m.push('<span class="marke herz">Favorit</span>');
    if (f.noe) m.push(`<span class="marke noe">NÖ-Card, ${t.noe[0] === "inkl" ? "Sauna gratis" : "Sauna mit Aufpreis"}${f.begrenzt ? `, ${t.nl} Std.` : ""}</span>`);
    if (t.wc[0] !== "nein") m.push('<span class="marke">WellCard</span>');
    if (t.vc) m.push('<span class="marke">Vitality Club</span>');
    return m.length ? `<div class="marken">${m.join("")}</div>` : "";
  }
  function anfahrt(f, i, p) {
    const z = dauer(f.fahrt);
    if (f.art === "morgens") { const spaet = f.verlust >= 30 && i > 0; return `<p class="hin">${z} Fahrt, um ${uhrzeit(f.los)} losfahren${f.an > f.o ? `, Ankunft ${uhrzeit(f.an)}` : ""}.${spaet ? ` <button type="button" class="link" data-r="abend" data-i="${i}">Schon am Vorabend fahren</button>` : ""}</p>`; }
    if (f.art === "vorabend" && p.stopps[i].abend) return `<p class="hin">${z} Fahrt am Vorabend, los um ${uhrzeit(f.los)}, Ankunft ${uhrzeit(f.an)}. <button type="button" class="link" data-r="abend" data-i="${i}">Doch erst am Morgen</button></p>`;
    if (f.art === "leertag") return `<p class="hin">${z} Fahrt, am Tag davor.</p>`;
    return f.art === "direkt" ? `<p class="hin">${z} Fahrt, Ankunft ${uhrzeit(f.an)}.</p>` : "";
  }
  function halt(f, i, p, e) {
    const n = p.stopps.length, tun = `<div class="tun"><button type="button" data-r="hoch" data-i="${i}" ${i ? "" : "disabled"} aria-label="Einen Tag früher">${svg("hoch")}</button><button type="button" data-r="runter" data-i="${i}" ${i < n - 1 ? "" : "disabled"} aria-label="Einen Tag später">${svg("runter")}</button><button type="button" data-r="weg" data-i="${i}" aria-label="Entfernen">${svg("weg")}</button></div>`;
    if (f.leer) return `<li class="tagpunkt leerpunkt"><h3>${tagName(f.datum)}</h3><div class="halt"><div class="obenauf"><p>Tag ohne Therme</p>${tun}</div></div></li>`;
    const t = f.t, warn = [], z = P.zeitenVon(t.id);
    if (f.drueber) warn.push("Passt nicht mehr vor eure Rückkehr. Rückkehr verschieben oder einen Halt entfernen.");
    if (f.sperre) warn.push("An diesem Tag geschlossen.");
    else if (f.zu) warn.push(`${wtag(f.datum)}: geschlossen oder keine gemischte Sauna. Einen anderen Tag wählen.`);
    else if (f.dauer < (f.begrenzt ? 90 : 150)) warn.push(f.dauer ? `Hier bleiben nur ${dauer(f.dauer)} Sauna.` : "Hier bleibt keine Zeit für die Sauna.");
    if (f.unbekannt) warn.push("Öffnungszeiten unbekannt, gerechnet mit 10 bis 20 Uhr. Bitte prüfen.");
    if (f.begrenzt && !f.letzter && !f.drueber && e.r.n > 0 && e.r.letzter === e.r.n) warn.push(`Mit der NÖ-Card nur ${t.nl} Stunden. Das passt besser auf den Abreisetag.`);
    const hin = [];
    if (f.fest && !f.zu) hin.push("Feiertag, Zeiten können abweichen.");
    if (z && z.h) hin.push(z.h); else if (z && z.q !== "s" && !f.zu) hin.push(z.q === "t" ? "Zeiten der Therme, die Sauna kann kürzer offen sein." : "Zeiten nicht vom Betreiber, bitte prüfen.");
    if (f.noe && k.saison(f.datum) !== k.saison()) hin.push("Dafür braucht ihr die neue NÖ-Card ab 1. April.");
    return `<li class="tagpunkt ${f.drueber ? "drueber" : ""}"><h3>${tagName(f.datum)}</h3><div class="halt">
      <div class="obenauf"><button type="button" class="zeile" data-auf="${t.id}"><strong>${esc(t.n)}</strong><span>${esc(t.o)}${t.l === "AT" ? "" : `, ${LAND[t.l]}`}</span></button>${tun}</div>
      ${anfahrt(f, i, p)}${f.zu || !f.dauer ? "" : `${band(f)}<p class="sauna"><b>Sauna ${spanne(f)} Uhr</b>, ${dauer(f.dauer)}${f.heimzu ? ", dann Heimfahrt" : ""}</p>`}
      ${kartenmarken(f)}${warn.map((x) => `<p class="warnung">${x}</p>`).join("")}${hin.length ? `<p class="klein">${hin.join(" ")}</p>` : ""}</div></li>`;
  }
  function aufbruch(e, p) {
    const r = e.r, f = e.tage.find((x) => x.t), teile = [`${uhrzeit(r.ab)} ab ${esc(p.heim.n)}`];
    if (r.womo) teile.push(`${uhrzeit(r.ab + r.weg)} ${esc(p.womo.n)}, ${P.WECHSEL} Min. zum Umsteigen`, `${uhrzeit(r.start)} weiter mit dem Wohnmobil`);
    if (f && f.art === "vorabend" && f === e.tage[0]) teile.push(`${uhrzeit(f.an)} Ankunft bei ${esc(f.t.n)} nach ${dauer(f.fahrt)}, dort übernachten`);
    return `<li class="tagpunkt start"><h3>${tagName(p.ab)}</h3><ul class="ablauf">${teile.map((x) => `<li>${x}</li>`).join("")}</ul></li>`;
  }
  function heimfahrt(e, p) {
    const h = e.heim, r = e.r; if (!h) return "";
    const datum = P.plusTage(r.datum0, Math.floor(h.an / 1440)), teile = [`${h.spaetestens ? "Spätestens " : ""}${uhrzeit(h.los)} losfahren, ${dauer(h.fahrt)} Fahrt`];
    if (r.womo) teile.push(`${uhrzeit(h.velm)} ${esc(p.womo.n)}, Umsteigen ins Auto`);
    teile.push(`${uhrzeit(h.an)} zurück in ${esc(p.heim.n)}`);
    return `<li class="tagpunkt heimpunkt"><h3>${tagName(datum)}, Heimfahrt</h3><ul class="ablauf">${teile.map((x) => `<li>${x}</li>`).join("")}</ul>${h.zuSpaet ? `<p class="warnung">Das ist später als eure Rückkehr um ${uhrzeit(r.ende)}.</p>` : ""}</li>`;
  }
  function tipp(x) {
    const f = x.f;
    return `<div class="ziel"><button type="button" class="zeile" data-auf="${f.t.id}"><h3>${esc(f.t.n)}</h3><p>${dauer(f.fahrt)} Fahrt. Sauna ${spanne(f)}, ${dauer(f.dauer)}</p>${kartenmarken(f)}</button><button type="button" class="hin" data-r="dazu" data-id="${f.t.id}" aria-label="${esc(f.t.n)} einplanen">${svg("plus")}</button></div>`;
  }

  // ---------- Eigene Route ----------
  function eigene(p) {
    const a = P.anschluesse(p, ctx, gew), e = a.e, r = e.r, n = p.stopps.length, voll = a.tag > r.letzter;
    const vorbei = p.zu.slice(0, 10) < P.isoTag(new Date()), besser = n > 1 && n < 8 && P.besteReihenfolge(p, ctx);
    let weiter = "";
    if (r.letzter < r.erster) weiter = '<div class="leer"><p>In diesem Zeitraum geht sich keine Therme aus. Früher abfahren oder später zurückkommen.</p></div>';
    else if (!voll) {
      const datum = P.plusTage(r.datum0, a.tag), letzterTag = a.tag === r.n && r.n > 0;
      weiter = `<section class="weiter"><h2>${n ? (letzterTag ? `Guter Abschluss am ${wtag(datum)}` : `Gute Anschlüsse für ${wtag(datum)}`) : `Wohin am ${wtag(datum)}?`}</h2>
        <p class="unter">${letzterTag ? "Abreisetag: NÖ-Card-Eintritte mit Zeitlimit stehen hier weiter vorne." : n ? `Gereiht ab ${esc(e.letzteTherme ? e.letzteTherme.n : p.heim.n)}.` : `Gereiht ab ${esc(r.basis.n)}.`}</p>${regelChips()}
        ${a.liste.length ? `<div class="ziele">${a.liste.slice(0, mehr).map(tipp).join("")}</div>` : `<div class="leer"><p>Für ${wtag(datum)} finde ich nichts Passendes.</p></div>`}
        <div class="knopfreihe">${a.liste.length > mehr ? '<button type="button" class="knopf" data-r="mehr">Mehr zeigen</button>' : ""}<button type="button" class="knopf" data-r="suchen">Selbst aussuchen</button>${n ? '<button type="button" class="knopf" data-r="leertag">Tag ohne Therme</button>' : ""}</div></section>`;
    } else if (n) weiter = '<p class="unter voll">Jeder Tag bis zur Rückkehr ist verplant. Für mehr Thermen die Rückkehr nach hinten schieben.</p>';
    return `${vorbei && n ? '<p class="warnung">Diese Reise liegt in der Vergangenheit. <button type="button" class="link" data-r="neuzeit">Auf das nächste Wochenende legen</button></p>' : ""}
      ${n ? `<p class="summe">${summe(e)}</p><div id="rkarte" class="rkarte"></div>` : ""}
      ${besser ? `<div class="hinweisbox"><p>In anderer Reihenfolge geht es besser: ${besser.map((s) => esc(NACH[s.id].n)).join(", dann ")}.</p><button type="button" class="knopf" data-r="ordnen">So umreihen</button></div>` : ""}
      ${n ? `<ol class="tour">${aufbruch(e, p)}${e.tage.map((f, i) => halt(f, i, p, e)).join("")}${heimfahrt(e, p)}</ol>` : ""}
      ${weiter}
      ${n ? `<div class="knopfreihe"><a class="knopf haupt" href="${maps(p, e)}" target="_blank" rel="noopener">In Google Maps öffnen</a><button type="button" class="knopf" data-r="leeren">Route leeren</button></div>` : ""}
      ${zuvor ? '<div class="knopfreihe"><button type="button" class="knopf" data-r="zuvor">Vorige Route zurückholen</button></div>' : ""}
      <p class="fuss">Fahrzeiten ohne Verkehr, mit dem Wohnmobil 10 % Zuschlag. Morgens geht es frühestens um 8 Uhr los, nach der Sauna sind 15 Minuten zum Umziehen eingerechnet. Hell im Tagesbalken: geöffnet, kräftig: eure Zeit, blau: Fahrt. Öffnungszeiten Stand Jänner 2027, vor der Fahrt kurz prüfen.</p>`;
  }
  function maps(p, e) {
    const o = encodeURIComponent, s = p.stopps.map((x) => NACH[x.id]).filter(Boolean).map((t) => `${t.n}, ${t.o}`), basis = `${p.womo.p.join(",")}`;
    return `https://www.google.com/maps/dir/?api=1&origin=${o(p.heim.p.join(","))}&destination=${o(p.heim.p.join(","))}&waypoints=${[...(e.r.womo ? [basis] : []), ...s, ...(e.r.womo ? [basis] : [])].map(o).join("%7C")}`;
  }

  // ---------- Fertige Routen ----------
  function fertige(p) {
    const key = JSON.stringify([p.ab, p.zu, p.heim, p.womo, p.mitWomo, gew, wahl, k.stempel()]);
    if (speicher.k !== key) speicher = { k: key, v: P.vorschlaege({ ...p, stopps: [] }, ctx, gew, { ...wahl, anzahl: 6 }) };
    const r = P.rahmen(p), v = speicher.v, n = r.letzter - r.erster + 1;
    return `<section class="weiter"><h2>${n > 0 ? `${n} ${n === 1 ? "Thermentag" : "Thermentage"}, ${r.n} ${r.n === 1 ? "Nacht" : "Nächte"}` : "Zu kurz"}</h2>${regelChips()}
      <div class="auswahl laender" role="group" aria-label="Länder">${Object.entries(LAND).map(([x, name]) => `<button type="button" class="chip" data-r="land" data-k="${x}" aria-pressed="${wahl.laender.includes(x)}">${name}</button>`).join("")}</div>
      <label class="etappe">Höchstens zwischen zwei Thermen<select id="r-etappe">${ETAPPEN.map(([m, t]) => `<option value="${m}" ${m === wahl.etappe ? "selected" : ""}>${t}</option>`).join("")}</select></label></section>
      ${v.length ? v.map((x, i) => `<article class="tourtipp"><p class="summe">${summe(x.e)}</p><ol>${x.e.tage.map((f) => `<li><b>${tagName(f.datum, false)}</b><button type="button" class="zeile" data-auf="${f.t.id}"><strong>${esc(f.t.n)}</strong><span>${f.art === "vorabend" ? `${dauer(f.fahrt)} Fahrt am Vorabend` : `${dauer(f.fahrt)} Fahrt`}. Sauna ${spanne(f)}${f.noe ? `. NÖ-Card${f.begrenzt ? ` ${f.t.nl} Std.` : ""}` : ""}</span></button></li>`).join("")}</ol>
        <p class="klein">${uhrzeit(x.e.heim.an)} zurück in ${esc(p.heim.n)}${x.e.heim.spaetestens ? ", spätestens" : ""}</p><button type="button" class="knopf haupt" data-r="nimm" data-i="${i}">Diese Route übernehmen</button></article>`).join("") : '<div class="leer"><p>Mit diesen Vorgaben gibt es keine Route. Mehr Länder, längere Etappen oder ein längerer Zeitraum helfen.</p></div>'}
      <p class="fuss">Eine Therme pro Tag, möglichst vom Aufsperren bis zum Schluss. NÖ-Card-Eintritte mit Zeitlimit und Bäder mit kurzen Öffnungszeiten kommen bevorzugt auf den Abreisetag. Thermen unter 50 Minuten von zu Hause schlage ich nur für den Abreisetag vor. Favoriten zählen etwas mehr. ${THERMEN.filter((t) => !P.kenntZeiten(t.id)).length} Thermen ohne bekannte Öffnungszeiten fehlen hier, in der eigenen Route gehen sie trotzdem.</p>`;
  }

  // ---------- Zeichnen ----------
  function zeige() {
    const p = plan(); ortePruefen(p);
    if (karte) { karte.remove(); karte = null; }
    $("#inhalt").innerHTML = `<div class="umschalter" role="group" aria-label="Art der Planung"><button type="button" data-r="modus" data-k="eigen" aria-pressed="${modus === "eigen"}">Meine Route</button><button type="button" data-r="modus" data-k="fertig" aria-pressed="${modus === "fertig"}">Vorschläge</button></div>
      ${reisezeit(p)}${modus === "eigen" ? eigene(p) : fertige(p)}`;
    if (modus === "eigen" && p.stopps.some((s) => s.id)) zeichneKarte(p);
  }
  function zeichneKarte(p) {
    const el = $("#rkarte"); if (!el || !window.L) { if (el) el.remove(); return; }
    const r = P.rahmen(p), th = p.stopps.map((s) => NACH[s.id]).filter(Boolean), punkte = [r.basis.p, ...th.map((t) => t.p), r.basis.p];
    karte = L.map(el, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, dragging: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.25, zoomAnimation: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(karte);
    const pin = (x, text, kl) => L.marker(x, { interactive: false, keyboard: false, icon: L.divIcon({ className: "", html: `<div class="nr ${kl}">${text}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(karte);
    linie = L.polyline(strassen.get(punkte.join()) || punkte, { color: "#1F6F6B", weight: 4, opacity: 0.85 }).addTo(karte);
    pin(r.basis.p, "", "start"); let i = 0; p.stopps.forEach((s, j) => { if (NACH[s.id]) pin(NACH[s.id].p, j + 1, ""); i++; });
    karte.fitBounds(L.latLngBounds(punkte).pad(0.14), { animate: false });
    const key = punkte.join(), hier = linie;
    if (!strassen.has(key)) fetch(`https://router.project-osrm.org/route/v1/driving/${punkte.map((x) => `${x[1]},${x[0]}`).join(";")}?overview=simplified&geometries=geojson`).then((a) => (a.ok ? a.json() : null)).then((j) => {
      if (!j || !j.routes || !j.routes[0]) return; const l = j.routes[0].geometry.coordinates.map(([a, b]) => [b, a]); strassen.set(key, l); if (linie === hier && karte) hier.setLatLngs(l);
    }).catch(() => {});
  }

  // ---------- Eigene Orte: suchen und Fahrzeiten laden ----------
  async function sucheOrt(text) {
    const n = text.trim().toLowerCase(); if (n === "wien") return P.WIEN; if (n === "velm") return P.VELM_ORT;
    const a = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=de&countrycodes=at,de,hu,si,cz,sk&q=${encodeURIComponent(text)}`), j = await a.json();
    return j[0] ? { n: text.trim(), p: [+(+j[0].lat).toFixed(4), +(+j[0].lon).toFixed(4)] } : null;
  }
  async function ladeOrt(o) {
    const liste = [];
    for (let i = 0; i < THERMEN.length; i += 60) {
      const s = THERMEN.slice(i, i + 60), a = await fetch(`https://router.project-osrm.org/table/v1/driving/${[o.p, ...s.map((t) => t.p)].map((x) => `${x[1]},${x[0]}`).join(";")}?sources=0&annotations=duration`), j = await a.json();
      if (j.code !== "Ok") throw new Error("osrm"); j.durations[0].slice(1).forEach((d, m) => liste.push([s[m].id, Math.round(d / 60)]));
    }
    return liste;
  }
  const inReihe = (paare) => { const m = new Map(paare); return P.IDLISTE.map((id) => m.get(id)); };
  function ortePruefen(p) {
    const orte = merk.lies("orte", {});
    for (const o of [p.heim, p.womo]) {
      const key = o.p.join(); if (P.kenntOrt(o)) continue;
      if (orte[key]) { P.merkeOrt(o, inReihe(orte[key])); continue; }
      if (wartend.has(key)) continue; wartend.add(key);
      ladeOrt(o).then((l) => { merk.setz("orte", { ...merk.lies("orte", {}), [key]: l }); P.merkeOrt(o, inReihe(l)); k.zeichne(); }).catch(() => {});
    }
  }
  function orteBlatt() {
    const p = plan();
    k.oeffneBlatt(`<h2>Start und Wohnmobil</h2><label class="eingabe">Abfahrtsort<input id="r-heim" value="${esc(p.heim.n)}" autocomplete="off"></label>
      <label class="haken2"><input type="checkbox" id="r-mit" ${p.mitWomo !== false ? "checked" : ""}> Mehrtägige Touren mit dem Wohnmobil</label>
      <label class="eingabe">Wohnmobil steht in<input id="r-womo" value="${esc(p.womo.n)}" autocomplete="off"></label>
      <p>Bei Touren mit Übernachtung geht es zuerst dorthin und am Ende wieder dorthin zurück, je mit ${P.WECHSEL} Minuten zum Umsteigen.</p>
      <div class="reihe"><button type="button" class="knopf" data-blattzu>Abbrechen</button><button type="button" class="knopf haupt" data-r="ortefertig">Übernehmen</button></div>`);
  }
  async function orteFertig(b) {
    const p = plan(), h = $("#r-heim").value, w = $("#r-womo").value, mit = $("#r-mit").checked; if (sucht) return; sucht = true; b.textContent = "Suche";
    try {
      const heim = h.trim() === p.heim.n ? p.heim : await sucheOrt(h), womo = w.trim() === p.womo.n ? p.womo : await sucheOrt(w);
      if (!heim || !womo) { k.melde(`${esc(!heim ? h : w)} nicht gefunden`); b.textContent = "Übernehmen"; } else { k.blatt.close(); sichere({ ...p, heim, womo, mitWomo: mit }); }
    } catch (x) { k.melde("Ortssuche braucht eine Verbindung"); b.textContent = "Übernehmen"; }
    sucht = false;
  }
  function suchBlatt() { rsuche = ""; k.oeffneBlatt('<h2>Therme aussuchen</h2><input id="r-suche" class="suchfeld" type="search" placeholder="Therme oder Ort" aria-label="Therme suchen" autocomplete="off"><div id="r-liste" class="ziele suchliste"></div>'); suchListe(); }
  function suchListe() {
    const p = plan(), e = P.rechne(p, ctx), w = rsuche.toLowerCase().split(/\s+/).filter(Boolean), drin = new Set(p.stopps.map((s) => s.id)), l = e.tage.filter((x) => x.t).pop();
    const z = THERMEN.filter((t) => !drin.has(t.id) && w.every((x) => `${t.n} ${t.o} ${LAND[t.l]}`.toLowerCase().includes(x))).map((t) => P.fenster(e.r, ctx, t, e.naechster, e.letzteTherme, { leer: e.leer, bis: l && l.bis })).sort((a, b) => k.istFavorit(b.t) - k.istFavorit(a.t) || a.fahrt - b.fahrt);
    $("#r-liste").innerHTML = z.slice(0, 40).map((f) => `<button type="button" class="ziel such" data-r="dazu" data-id="${f.t.id}"><span class="zeile"><h3>${esc(f.t.n)}</h3><p>${dauer(f.fahrt)} Fahrt. ${f.zu ? `${wtag(f.datum)} geschlossen` : f.unbekannt ? "Öffnungszeiten unbekannt" : `${wtag(f.datum)} ${uhrzeit(f.o)} bis ${uhrzeit(f.c)}`}</p></span></button>`).join("") || '<div class="leer"><p>Nichts gefunden.</p></div>';
  }

  // ---------- Bedienung ----------
  function dazu(id) {
    const p = plan(), e = P.rechne(p, ctx); if (p.stopps.some((s) => s.id === id)) return k.melde(`${NACH[id].n} ist schon eingeplant`);
    const voll = e.naechster > e.r.letzter; sichere({ ...p, stopps: [...p.stopps, { id }] }); mehr = 5;
    k.melde(voll ? `${NACH[id].n} ist drin, aber der Zeitraum ist schon voll` : `${NACH[id].n} am ${wtag(P.plusTage(e.r.datum0, e.naechster))} eingeplant`);
  }
  async function klick(b) {
    const p = plan(), i = +b.dataset.i, s = [...p.stopps], x = b.dataset.r;
    if (x === "modus") { modus = b.dataset.k; merk.setz("rmodus", modus); return k.zeichne(); }
    if (x === "gew") { gew = { ...gew, [b.dataset.k]: gew[b.dataset.k] ? 0 : 1 }; merk.setz("rgew", gew); return k.zeichne(); }
    if (x === "land") { const l = b.dataset.k; wahl.laender = wahl.laender.includes(l) ? wahl.laender.filter((y) => y !== l) : [...wahl.laender, l]; merk.setz("rwahl", wahl); return k.zeichne(); }
    if (x === "mehr") { mehr += 10; return k.zeichne(); }
    if (x === "orte") return orteBlatt();
    if (x === "ortefertig") return orteFertig(b);
    if (x === "suchen") return suchBlatt();
    if (x === "dazu") { if (k.blatt.open) k.blatt.close(); return dazu(b.dataset.id); }
    if (x === "leertag") return sichere({ ...p, stopps: [...s, { id: null }] });
    if (x === "weg") { s.splice(i, 1); return sichere({ ...p, stopps: s }); }
    if (x === "hoch" || x === "runter") { const j = x === "hoch" ? i - 1 : i + 1; [s[i], s[j]] = [s[j], s[i]]; return sichere({ ...p, stopps: s.map(({ id }) => ({ id })) }); }
    if (x === "abend") { s[i] = { ...s[i], abend: !s[i].abend }; return sichere({ ...p, stopps: s }); }
    if (x === "ordnen") { const o = P.besteReihenfolge(p, ctx); if (o) sichere({ ...p, stopps: o }); return; }
    if (x === "leeren") { zuvor = p; return sichere({ ...p, stopps: [] }); }
    if (x === "zuvor") { const z = zuvor; zuvor = null; return sichere(z); }
    if (x === "neuzeit") { const n = neuerPlan(); return sichere({ ...p, ab: n.ab, zu: `${P.plusTage(n.ab, P.rahmen(p).n)}${p.zu.slice(10)}` }); }
    if (x === "nimm") { const v = speicher.v[i]; zuvor = s.length ? p : null; modus = "eigen"; merk.setz("rmodus", modus); sichere({ ...p, stopps: v.plan.stopps }); scrollTo(0, 0); return k.melde("Route übernommen"); }
  }
  function geaendert(t) {
    const p = plan();
    if (t.id === "r-ab" && t.value) { const n = P.rahmen(p).n; let zu = p.zu; if (zu <= t.value) zu = `${P.plusTage(t.value, n || 1)}${p.zu.slice(10)}`; else if (t.value.slice(0, 10) !== p.ab.slice(0, 10)) zu = `${P.plusTage(t.value, n)}${p.zu.slice(10)}`; sichere({ ...p, ab: t.value, zu }); }
    if (t.id === "r-zu" && t.value) { if (t.value <= p.ab) { k.melde("Die Rückkehr muss nach der Abfahrt liegen"); return k.zeichne(); } sichere({ ...p, zu: t.value }); }
    if (t.id === "r-etappe") { wahl.etappe = +t.value; merk.setz("rwahl", wahl); k.zeichne(); }
  }
  return { zeige, klick, geaendert, dazu, eingabe(t) { if (t.id === "r-suche") { rsuche = t.value; suchListe(); } }, zu() { if (karte) { karte.remove(); karte = null; } }, drin: (id) => plan().stopps.some((s) => s.id === id) };
}
