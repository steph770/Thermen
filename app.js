import { THERMEN, STAND } from "./daten.js?v=8";
import { verbinde } from "./sync.js?v=8";
import config from "./firebase-config.js?v=8";
import { route as routenplaner } from "./route.js?v=8";
import { zeitenVon } from "./planer.js?v=8";

const $ = (s, w = document) => w.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const merk = { lies(k, d) { try { return JSON.parse(localStorage.getItem("thermen." + k)) ?? d; } catch (e) { return d; } }, setz(k, v) { try { localStorage.setItem("thermen." + k, JSON.stringify(v)); } catch (e) { /* egal */ } } };
const LAND = { AT: "Österreich", DE: "Bayern", HU: "Ungarn", SI: "Slowenien", CZ: "Tschechien", SK: "Slowakei" };
const NACH = Object.fromEntries(THERMEN.map((t) => [t.id, t]));
const HAKEN = '<span><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9.5 7.2 13.5 15 5" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

// ---------- NÖ-Card: Eintrag im Web, auf Android direkt in der App (ohne App öffnet sich die Webseite) ----------
const ANDROID = /Android/i.test(navigator.userAgent);
const noeWeb = (t) => `https://niederoesterreich-card.at/ausflugsziel/${t.nk}`;
const noeApp = (t) => `intent://niederoesterreich-card.at/ausflugsziel/${t.nk}#Intent;scheme=https;package=com.brainbehind.NOECard;S.browser_fallback_url=${encodeURIComponent(noeWeb(t))};end`;
const noeZiel = (t) => (ANDROID ? `href="${noeApp(t)}"` : `href="${noeWeb(t)}" target="_blank" rel="noopener"`);

// ---------- Zeit: NÖ-Card-Saison läuft vom 1. April bis 31. März ----------
const heute = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ausIso = (s) => { const [j, m, t] = s.split("-").map(Number); return new Date(j, m - 1, t); };
const schoen = (s) => ausIso(s).toLocaleDateString("de-AT", { day: "numeric", month: "long", year: "numeric" });
const tagMonat = (s) => ausIso(s).toLocaleDateString("de-AT", { day: "numeric", month: "long" });
const saisonJahr = (d = heute()) => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);
const feldVon = () => `n${saisonJahr()}`;
const zeitraum = () => [`${saisonJahr()}-04-01`, `${saisonJahr() + 1}-03-31`];
// Abgehakt wird nur die NÖ-Card: ein Eintritt pro Ziel und Saison
const warDort = (t) => (t.noe && (besuche[t.id] || {})[feldVon()]) || null;
const istFavorit = (t) => !!(besuche[t.id] || {}).fav;
const notizen = (t) => Object.entries(besuche[t.id] || {}).filter(([f, w]) => f.startsWith("k_") && w && w.t).map(([f, w]) => ({ f, ...w })).sort((a, b) => (a.z || 0) - (b.z || 0));
// Manche NÖ-Card-Leistungen gelten nur in einem Teil der Saison (Monat-Tag von/bis)
const pausiert = (t, d = iso(heute())) => { if (!t.noe || !t.noe[3]) return false; const h = d.slice(5); return h < t.noe[3].slice(5) || h > t.noe[4].slice(5); };
// Ganz gedeckt: Sauna inklusive und ohne Stundenlimit (dunkelgelb). Sonst Aufpreis oder Zeitlimit (hellgelb)
const noeVoll = (t) => !!t.noe && t.noe[0] === "inkl" && !t.nl;
const noeKl = (t) => (noeVoll(t) ? "ganz" : "teil");
const noeText = (t) => `NÖ-Card, ${t.noe[0] === "inkl" ? "Sauna gratis" : "Sauna mit Aufpreis"}${t.nl ? `, ${t.nl} Std.` : ""}`;
const noeGilt = (t, d) => !!t.noe && !pausiert(t, d) && !(besuche[t.id] || {})[`n${saisonJahr(ausIso(d))}`];

// ---------- Zustand ----------
const LEER = { laender: [], max: 400, preis: 90, saunen: 0, nackt: false, sort: "zeit" };
let besuche = merk.lies("besuche", {});
let filter = { ...LEER, ...merk.lies("filter", {}) };
let chips = new Set(merk.lies("chips", []).filter((c) => c !== "offen"));
let ansicht = merk.lies("ansicht", "liste");
let suche = "", code = merk.lies("code", null), leitung = null, stand = code ? "verbinde" : "lokal", karte = null, marker = null, scrollY0 = 0;

// ---------- Werte aufbereiten ----------
const warm = (b) => /whirl|jacuzzi|thermal|sole|sprudel|warm|entspann|massage|lagune|relax|ruhepool|grotte|lotus|rosenquarz|schaffel|atrium|nacktschwimm|gardenpool|infinity|medusa/i.test(b[0]) && !/kalt|tauch|kühl/i.test(b[0]) && !(b[2] && b[2][1] < 27) || (b[2] && b[2][1] >= 30 && !/kneipp/i.test(b[0]));
const hatWarm = (t) => t.t !== "badekleidung" && (t.b || []).some(warm);
const euro = (v) => (Number.isInteger(v) ? `${v} €` : `${v.toFixed(2).replace(".", ",")} €`);
const fremd = (t) => t.l === "HU" || t.l === "CZ";
const rund = (t, v) => (fremd(t) ? `ca. ${Math.round(v)} €` : euro(v));
const fahrt = (m) => (m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ""}`);
const grad = (x) => (x[1] ? `${x[1].replace(/(\d)-(?=\d)/g, "$1 bis ").replace(/bis -/, "bis -")} °C` : "");
function glut(v) { // 35 Grad gelb bis 100 Grad rot
  const s = [[242, 198, 91], [233, 131, 47], [214, 69, 43]], p = Math.min(1, Math.max(0, (v - 35) / 60)) * 2, i = Math.min(1, Math.floor(p)), f = p - i;
  return `rgb(${s[i].map((a, k) => Math.round(a + (s[i + 1][k] - a) * f)).join(",")})`;
}
const auf = (v) => Math.min(100, Math.max(0, v));
function leiter(t) {
  const s = t.s.filter((x) => x[2]), b = (t.b || []).filter((x) => x[2]);
  if (!s.length && !b.length) return "";
  const bar = (x, k) => { const a = auf(x[2][0]), e = auf(x[2][1]); return `<i class="${k}" style="left:${a === e ? a - 0.8 : a}%;width:${Math.max(1.6, e - a)}%;${k === "s" ? `background:${glut((a + e) / 2)}` : ""}"></i>`; };
  return `<div class="leiter" role="img" aria-label="Temperaturen: ${s.length} Saunen, ${b.length} Becken">${s.map((x) => bar(x, "s")).join("")}${b.map((x) => bar(x, "b")).join("")}<b style="left:0">0 °C</b><b style="left:50%">50</b><b style="left:100%">100</b></div>`;
}
const saunaText = (t) => (t.sn ? `${t.sn} ${t.sn === 1 ? "Sauna" : "Saunen und Dampfbäder"}` : "Saunen: keine Angabe");
function beckenText(t) {
  if (t.t === "badekleidung") return "Becken nur mit Badekleidung";
  if (!t.b) return "Becken im Nacktbereich: keine Angabe";
  return `${t.b.length} ${t.b.length === 1 ? "Becken" : "Becken"} im Saunabereich${hatWarm(t) ? ", auch warm" : ""}`;
}
function preisText(t) {
  if (t.wt == null) return "";
  return t.we != null && Math.round(t.we * 100) !== Math.round(t.wt * 100) ? `${rund(t, t.wt)}<span class="we"> / ${fremd(t) ? Math.round(t.we) + " €" : euro(t.we)}</span>` : rund(t, t.wt);
}
function marken(t) {
  const m = [], d = warDort(t);
  if (d) m.push(`<span class="marke war">Eingelöst ${ausIso(d).toLocaleDateString("de-AT", { day: "numeric", month: "numeric", year: "numeric" })}</span>`);
  if (t.noe) m.push(`<span class="marke noe ${noeKl(t)}">${noeText(t)}</span>`);
  if (t.wc[0] !== "nein") m.push(`<span class="marke">WellCard${t.wc[0] === "teil" ? " mit Einschränkung" : ""}</span>`);
  if (t.vc) m.push('<span class="marke">Vitality Club</span>');
  if (t.bar === "ja") m.push('<span class="marke">Saunabar</span>');
  const k = notizen(t).length; if (k) m.push(`<span class="marke notiz">${k} ${k === 1 ? "Kommentar" : "Kommentare"}</span>`);
  if (t.id === "abbach") m.push('<span class="marke warn">Schließt am 1. Februar</span>');
  return m.length ? `<div class="marken">${m.join("")}</div>` : "";
}
const WAS = { a: "Außenansicht", s: "Saunabereich", b: "Badebereich" };
const bild = (b, t, extra = "") => `<img src="${esc(b.u)}" alt="${esc(`${t.n}, ${WAS[b.w]}`)}" loading="lazy" decoding="async" ${b.u.startsWith("bilder/") ? "" : 'referrerpolicy="no-referrer"'} ${extra}>`;
// Fotos in der Reihenfolge der Galerie. Für die Karte zählt das gewählte, sonst das erste
const galerie = (t) => [...t.bi.filter((b) => b.w === "a"), ...t.bi.filter((b) => b.w !== "a")];
const gewaehlt = (t) => t.bi.find((b) => b.u === (besuche[t.id] || {}).kb) || null;
const kartenbilder = (t) => { const g = gewaehlt(t); return g ? [g, ...galerie(t).filter((b) => b !== g)] : galerie(t); };
const host = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch (e) { return u; } };
const suchText = new Map(THERMEN.map((t) => [t.id, [t.n, t.o, LAND[t.l], ...t.s.map((x) => x[0]), ...(t.b || []).map((x) => x[0]), t.x].join(" ").toLowerCase()]));

// ---------- Filter ----------
const CHIPS = [
  ["fav", "Favoriten", istFavorit],
  ["noe", "NÖ-Card", (t) => !!t.noe],
  ["noesauna", "NÖ-Card, Sauna gratis", (t) => t.noe && t.noe[0] === "inkl"],
  ["noeoffen", "NÖ-Card noch offen", (t) => t.noe && !warDort(t)],
  ["wc", "WellCard", (t) => t.wc[0] !== "nein"],
  ["vc", "Vitality Club", (t) => !!t.vc],
  ["warm", "Whirlpool oder Warmbecken", hatWarm],
  ["bar", "Saunabar", (t) => t.bar === "ja"],
];
const filterZahl = () => (filter.laender.length ? 1 : 0) + (filter.max < 400) + (filter.preis < 90) + (filter.saunen > 0) + (filter.nackt ? 1 : 0);
function treffer() {
  const w = suche.toLowerCase().split(/\s+/).filter(Boolean);
  const l = THERMEN.filter((t) =>
    CHIPS.every(([k, , f]) => !chips.has(k) || f(t)) &&
    (!filter.laender.length || filter.laender.includes(t.l)) &&
    (filter.max >= 400 || t.m <= filter.max) &&
    (filter.preis >= 90 || (t.wt != null && t.wt <= filter.preis)) &&
    (!filter.saunen || (t.sn || 0) >= filter.saunen) &&
    (!filter.nackt || t.t === "nackt") &&
    w.every((x) => suchText.get(t.id).includes(x)));
  const nr = (v) => (v == null ? 1e9 : v);
  const S = { zeit: (a, b) => a.m - b.m, preis: (a, b) => nr(a.wt) - nr(b.wt) || a.m - b.m, saunen: (a, b) => (b.sn || 0) - (a.sn || 0) || a.m - b.m, name: (a, b) => a.n.localeCompare(b.n, "de") };
  return l.sort(S[filter.sort] || S.zeit);
}

// ---------- Ansichten ----------
function zeichne() {
  document.querySelectorAll(".leiste button").forEach((b) => (b.dataset.ansicht === ansicht ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  $("#suchzeile").hidden = $("#chips").hidden = ansicht === "noe" || ansicht === "route";
  $("#chips").innerHTML = CHIPS.map(([k, n]) => `<button type="button" class="chip ${k.startsWith("noe") ? "noe" : ""}" data-chip="${k}" aria-pressed="${chips.has(k)}">${n}</button>`).join("");
  const z = filterZahl(); $("#filterZahl").hidden = !z; $("#filterZahl").textContent = z;
  if (ansicht !== "karte" && karte) { karte.remove(); karte = null; }
  if (ansicht !== "route") planer.zu();
  ({ liste: zeigeListe, noe: zeigeNoe, karte: zeigeKarte, route: planer.zeige }[ansicht] || zeigeListe)();
}
const herz = (t) => `<button type="button" class="herzknopf" data-fav="${t.id}" aria-pressed="${istFavorit(t)}" aria-label="${esc(t.n)} ist Favorit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3 4.3 12.8a4.9 4.9 0 0 1 0-7 5 5 0 0 1 7 0l.7.7.7-.7a5 5 0 0 1 7 0 4.9 4.9 0 0 1 0 7Z"/></svg></button>`;
function karteHtml(t) {
  const a = t.bi.filter((b) => b.w === "a"), s = t.bi.filter((b) => b.w !== "a");
  const b = [...a.slice(0, 1), ...s.slice(0, a.length ? 2 : 3)]; if (b.length < 3) b.push(...a.slice(1, 4 - b.length));
  return `<article class="karte"><button type="button" class="oeffnen" data-auf="${t.id}">
    <div class="mosaik n${Math.min(3, b.length)}">${b.length ? b.slice(0, 3).map((x) => bild(x, t)).join("") : "Kein Foto verfügbar"}</div>
    <div class="text"><div class="titel"><h2>${esc(t.n)}</h2><span class="preis">${preisText(t)}</span></div>
    <p class="ort">${esc(t.o)}${t.l === "AT" ? "" : ", " + LAND[t.l]}, ${fahrt(t.m)} ab Wien</p>
    ${leiter(t)}<p class="fakten">${saunaText(t)}<br>${beckenText(t)}</p>${marken(t)}</div></button>${herz(t)}</article>`;
}
function zeigeListe() {
  const l = treffer();
  const ohne = filter.preis < 90 ? THERMEN.filter((t) => t.wt == null).length : 0;
  $("#inhalt").innerHTML = `<div class="ergebnis"><span>${l.length} von ${THERMEN.length}${ohne ? `, ${ohne} ohne Preisangabe ausgeblendet` : ""}</span>
    <select id="sort" aria-label="Sortieren"><option value="zeit">Fahrzeit</option><option value="preis">Preis</option><option value="saunen">Anzahl Saunen</option><option value="name">Name</option></select></div>
    ${l.length ? `<div class="raster">${l.map(karteHtml).join("")}</div>` : '<div class="leer"><p>Mit diesen Filtern bleibt keine Therme übrig.</p><button type="button" class="knopf" data-leeren>Alle Filter zurücksetzen</button></div>'}
    <p class="fuss">Stand ${STAND}. Preis = Erwachsene, längste Karte mit Sauna, unter der Woche / am Wochenende. Fahrzeit ab Wien Zentrum ohne Verkehr. Die Skala zeigt Saunen in Glutfarben und Becken in Blau. Wo ein Betreiber nichts angibt, steht „keine Angabe“.</p>`;
  $("#sort").value = filter.sort;
}
function zeigeNoe() {
  const alle = THERMEN.filter((t) => t.noe).sort((a, b) => a.m - b.m), da = alle.filter(warDort).length, j = saisonJahr();
  const rest = Math.round((new Date(j + 1, 2, 31) - heute()) / 864e5);
  const zeile = (t) => {
    const d = warDort(t), p = pausiert(t);
    return `<div class="ziel"><button type="button" class="haken" role="checkbox" aria-checked="${!!d}" aria-label="${esc(t.n)}: NÖ-Card eingelöst" data-haken="${t.id}">${HAKEN}</button>
      <button type="button" class="zeile" data-auf="${t.id}"><h3>${esc(t.n)}</h3><p>${esc(t.o)}, ${fahrt(t.m)}</p><p>${esc(t.noe[1])}${t.noe[0] === "auf" ? `. ${esc(t.noe[2].split(". ")[0].replace(/\.$/, ""))}` : ""}</p>
      ${d ? `<p class="da">Eingelöst am ${schoen(d)}</p>` : p ? `<p class="pause">Derzeit nicht gültig, nur ${tagMonat(t.noe[3])} bis ${tagMonat(t.noe[4])}</p>` : ""}</button>
      <a class="hin" ${noeZiel(t)} aria-label="${esc(t.n)} ${ANDROID ? "in der NÖ-Card-App" : "auf niederoesterreich-card.at"} öffnen"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4H4v12h12v-4M11.5 3.5h5v5M16 4l-7 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></a></div>`;
  };
  const gruppe = (k, n, u) => { const l = alle.filter((t) => noeKl(t) === k); return `<h2 class="gruppe ${k}">${n}</h2><p>${u}</p><div class="ziele noe ${k}">${l.map(zeile).join("")}</div>`; };
  $("#inhalt").innerHTML = `<div class="saison"><p class="gross">${da} von ${alle.length} eingelöst</p><p>Saison ${j}/${String(j + 1).slice(2)}, ${rest === 0 ? "heute ist der letzte Tag" : `noch ${rest} ${rest === 1 ? "Tag" : "Tage"} bis 31. März`}</p><div class="balken"><i style="width:${(da / alle.length) * 100}%"></i></div></div>
    ${gruppe("ganz", "Sauna inklusive, den ganzen Tag", "Hier zahlt ihr mit der Karte nichts dazu.")}${gruppe("teil", "Mit Aufpreis oder Zeitlimit", "Die Sauna kostet extra oder die Karte gilt nur ein paar Stunden.")}
    <p class="fuss">Hier stehen nur Ziele, bei denen die Sauna gratis ist oder gegen Aufpreis dazukommt. Der Pfeil rechts öffnet den Eintrag ${ANDROID ? "in der NÖ-Card-App" : "auf niederoesterreich-card.at"}. Jedes Ziel gilt einmal pro Saison. Am 1. April beginnt die neue Saison, dann sind alle Häkchen wieder offen. Die Einträge der alten Saison bleiben gespeichert. Angaben laut niederoesterreich-card.at, Stand ${STAND}.${j > 2026 ? " Die Leistungen stammen noch aus der Saison 2026/27." : ""}</p>`;
}
let kartenstand = null;
const FARBE = (t) => (t.noe ? (noeVoll(t) ? "#D39600" : "#FFE15C") : t.wc[0] !== "nein" ? "#1F6F6B" : "#3E8FB0");
function zeigeKarte() {
  const l = treffer();
  if (!karte || !$("#karte")) {
    $("#inhalt").innerHTML = `<div class="kartenfeld"><div id="karte"></div></div><div class="legende"><span><i style="--c:#D39600"></i>NÖ-Card, Sauna gratis</span><span><i style="--c:#FFE15C"></i>NÖ-Card, Aufpreis oder Zeitlimit</span><span><i style="--c:#1F6F6B"></i>WellCard</span><span><i style="--c:#3E8FB0"></i>Ohne Karte</span><span><i class="favpunkt"></i>Favorit</span><span id="kartenzahl"></span></div>`;
    if (!window.L) { $("#karte").innerHTML = '<div class="leer">Die Karte konnte nicht geladen werden.</div>'; return; }
    karte = L.map("karte", { zoomControl: false, zoomSnap: 0.25, attributionControl: true }).setView([47.9, 15.6], 7);
    L.control.zoom({ position: "bottomright" }).addTo(karte);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(karte);
    marker = L.layerGroup().addTo(karte); kartenstand = null;
  }
  const offen = kartenstand && kartenstand.offen, gleich = kartenstand && kartenstand.ids === l.map((t) => t.id).join(); let wieder = null;
  marker.clearLayers(); kartenstand = { ids: l.map((t) => t.id).join(), offen: null };
  l.forEach((t) => { const m = L.marker(t.p, { title: t.n, alt: t.n, icon: L.divIcon({ className: "", html: `<div class="nadel${warDort(t) ? " war" : ""}${istFavorit(t) ? " fav" : ""}" style="--c:${FARBE(t)}"></div>`, iconSize: [22, 22], iconAnchor: [11, 24], popupAnchor: [0, -22] }) })
    .bindPopup(() => `${t.bi.length ? `<button type="button" class="kartenbild" data-auf="${t.id}" tabindex="-1" aria-hidden="true">${bild(kartenbilder(t)[0], t, 'data-nr="0"').replace('loading="lazy"', "")}</button>` : ""}<h3>${esc(t.n)}</h3><div>${esc(t.o)}, ${fahrt(t.m)}</div><div>${saunaText(t)}${t.wt != null ? `, ${preisText(t)}` : ""}</div><button type="button" class="knopf haupt" data-auf="${t.id}">Ansehen</button>`, { minWidth: 214, maxWidth: 240 })
    .on("popupopen", () => { kartenstand.offen = t.id; }).on("popupclose", () => { if (kartenstand.offen === t.id) kartenstand.offen = null; }).addTo(marker); if (t.id === offen) wieder = m; });
  $("#kartenzahl").textContent = `${l.length} auf der Karte`;
  if (wieder) wieder.openPopup();
  if (l.length && !gleich) karte.fitBounds(L.latLngBounds(l.map((t) => t.p)).pad(0.03), { maxZoom: 11, animate: false });
}

// ---------- Detailseite ----------
function abhakenHtml(t) {
  if (!t.noe) return "";
  const d = warDort(t), [von, bis] = zeitraum(t), j = saisonJahr();
  const titel = "NÖ-Card eingelöst";
  const unter = d ? schoen(d) : `Saison ${j}/${String(j + 1).slice(2)}, noch offen`;
  const max = iso(heute()) < bis ? iso(heute()) : bis;
  return `<button type="button" class="abhaken noe ${noeKl(t)}" role="checkbox" aria-checked="${!!d}" data-haken="${t.id}"><span class="haken" aria-checked="${!!d}">${HAKEN}</span><span><strong>${titel}</strong><small>${unter}</small></span></button>
    ${d ? `<label class="datum">Anderer Tag <input type="date" value="${d}" min="${von}" max="${max}" data-datum="${t.id}"></label>` : ""}`;
}
function sprosse(x, blau) {
  const g = grad(x);
  return `<li class="sprosse"><span>${esc(x[0])}</span><span class="g ${g ? "" : "kg"}">${g || "keine Angabe"}</span>${x[2] ? `<span class="strich"><i style="left:${Math.min(97, auf(x[2][0]))}%;width:${Math.max(0, auf(x[2][1]) - auf(x[2][0]))}%;background:${blau ? "var(--sole)" : glut((x[2][0] + x[2][1]) / 2)}"></i></span>` : ""}</li>`;
}
const kartenknopf = (t, b, an) => `<button type="button" class="fuerkarte" data-kartenbild="${t.id}" data-u="${esc(b.u)}" aria-pressed="${an}"><span>${an ? "Auf der Karte" : "Für die Karte"}</span></button>`;
function detailHtml(t) {
  const a = t.bi.filter((b) => b.w === "a"), kb = kartenbilder(t)[0], frei = t.bi.filter((b) => b.q), betr = t.bi.length > frei.length;
  const TEXT = { nackt: ["Textilfrei", ""], gemischt: ["Teils textilfrei", "Zonen oder Tage mit Badekleidung"], badekleidung: ["Mit Badekleidung", ""], "?": ["Keine Angabe", t.l === "AT" || t.l === "DE" ? "In Österreich und Bayern meist textilfrei" : ""] }[t.t];
  const orte = encodeURIComponent(`${t.n}, ${t.o}`);
  const becken = t.t === "badekleidung" ? '<p class="unter">In diesem Bad gilt überall Badekleidung, es gibt keinen Nacktbereich mit Becken.</p>'
    : !t.b ? '<p class="unter">Der Betreiber nennt keine Becken im Saunabereich.</p>'
    : `<p class="unter">${t.b.length} ${t.b.length === 1 ? "Becken" : "Beckenarten"}${t.t === "?" ? ". Ob hier Badekleidung gilt, steht nicht auf der Webseite" : ""}</p><ul class="sprossen">${t.b.map((x) => sprosse(x, true)).join("")}</ul>`;
  const wc = { ja: "WellCard gilt", teil: "WellCard mit Einschränkung", nein: "Keine WellCard" }[t.wc[0]];
  return `<div class="innen"><div class="zurueck"><button type="button" data-zu><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Zurück</button>${herz(t)}</div>
    ${t.bi.length ? `<div class="galerie">${galerie(t).map((b) => `<figure>${bild(b, t)}<figcaption>${b.w === "a" ? "Außen" : WAS[b.w]}</figcaption>${t.bi.length > 1 ? kartenknopf(t, b, b === kb) : ""}</figure>`).join("")}</div>
    <p class="nachweis">${frei.map((b) => `Außenfoto: <a href="${esc(b.l)}" target="_blank" rel="noopener">${esc(b.q)}</a>`).join("<br>")}${frei.length && betr ? "<br>" : ""}${betr ? `${frei.length ? "Übrige Fotos" : "Fotos"}: ${esc(host(t.url))}, direkt von der Webseite des Betreibers geladen` : ""}</p>` : ""}
    <div class="kopfteil"><h2>${esc(t.n)}</h2><p class="ort">${esc(t.o)}, ${LAND[t.l]}</p>${t.x ? `<p class="x">${esc(t.x)}</p>` : ""}${abhakenHtml(t)}<button type="button" class="knopf zurroute" data-zurroute="${t.id}">${planer.drin(t.id) ? "In eurer Route, ansehen" : "In die Route einplanen"}</button></div>
    ${t.h ? `<p class="hinweis">${esc(t.h)}</p>` : ""}
    <dl class="werte"><div><dt>Eintritt mit Sauna</dt><dd>${t.wt != null ? preisText(t) : "Keine Angabe"}${t.tk ? `<small>${esc(t.tk)}</small>` : ""}</dd></div>
      <div><dt>Ab Wien</dt><dd>${fahrt(t.m)}<small>${t.km} km, ohne Verkehr</small></dd></div>
      <div><dt>Saunabar</dt><dd>${t.bar === "ja" ? "Ja" : t.bar === "nein" ? "Nein" : "Keine Angabe"}</dd></div>
      <div><dt>Kleidung</dt><dd>${TEXT[0]}${TEXT[1] || t.ab ? `<small>${[TEXT[1], t.ab ? `Zutritt ${esc(t.ab)}${/Jahre|begleitet/.test(t.ab) ? "" : " Jahren"}` : ""].filter(Boolean).join(". ")}</small>` : ""}</dd></div></dl>
    ${offenHtml(t)}
    <section><h3>Saunen</h3><p class="unter">${t.sn ? `${t.sn}${t.sg ? " laut Betreiber" : ""}, samt Dampfbädern und Infrarot${t.sg && t.s.length < t.sn ? ". Nicht alle sind einzeln angeführt" : ""}` : "Der Betreiber nennt keine genaue Anzahl"}</p>${t.s.length ? `<ul class="sprossen">${t.s.map((x) => sprosse(x)).join("")}</ul>` : ""}</section>
    <section><h3>Becken im Saunabereich</h3>${becken}</section>
    <section><h3>Eure Karten</h3>
      ${t.noe ? `<div class="kasten noe ${noeKl(t)}"><h4>NÖ-Card: ${esc(t.noe[1])}</h4><p>${esc(t.noe[2] || "Einmal pro Saison.")}</p><div class="links"><a class="knopf" ${noeZiel(t)}>${ANDROID ? "In der NÖ-Card-App öffnen" : "NÖ-Card-Eintrag öffnen"}</a>${ANDROID ? `<a class="knopf" href="${noeWeb(t)}" target="_blank" rel="noopener">Eintrag auf der Webseite</a>` : ""}</div></div>` : t.l === "AT" ? '<div class="kasten"><h4>Keine NÖ-Card</h4><p>Nicht im Programm der Niederösterreich-Card.</p></div>' : ""}
      <div class="kasten"><h4>${wc}</h4><p>${esc(t.wc[1] || "Steht nicht auf der Partnerliste der WellCard.")}</p></div>
      ${t.vc ? `<div class="kasten"><h4>Vitality Club gilt</h4><p>Therme der VAMED Vitality World: mit der VitalityClub-App Punkte sammeln und Gutscheine einlösen, die Mitgliedschaft ist kostenlos.${t.id === "laa" ? " Viele Gutscheine gelten in den Schulferien nicht, zuletzt von 24. Dezember bis 6. Jänner." : " Gutscheine können in den Ferien gesperrt sein, vorher nachfragen."}</p></div>` : ""}</section>
    ${notizHtml(t)}
    <section><h3>Weiter</h3><div class="links"><a class="knopf haupt" href="https://www.google.com/maps/dir/?api=1&destination=${orte}" target="_blank" rel="noopener">Route starten</a>
      <a class="knopf" href="${esc(t.url)}" target="_blank" rel="noopener">Webseite</a>${t.su ? `<a class="knopf" href="${esc(t.su)}" target="_blank" rel="noopener">Saunabereich</a>` : ""}${t.pu ? `<a class="knopf" href="${esc(t.pu)}" target="_blank" rel="noopener">Preise</a>` : ""}
      <a class="knopf" href="https://www.google.com/maps/search/?api=1&query=${orte}" target="_blank" rel="noopener">${a.length ? "Mehr Fotos" : "Fotos auf Google Maps"}</a></div>
      <p class="fuss">Angaben von den Webseiten der Betreiber, Stand ${STAND}. Preise und Sperrtage vor der Fahrt kurz prüfen.${fremd(t) ? " Umgerechnet zum EZB-Kurs vom 30. Dezember 2026." : ""}</p></section></div>`;
}
// Öffnungszeiten der Sauna, gleiche Tage zusammengefasst
function offenHtml(t) {
  const z = zeitenVon(t.id), T = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], h = (m) => `${Math.floor(m / 60) % 24 || (m >= 1440 ? "0" : 0)}:${String(m % 60).padStart(2, "0")}`.replace(/^0:00$/, "24:00");
  if (!z) return '<section><h3>Öffnungszeiten</h3><p class="unter">Der Betreiber nennt online keine eindeutigen Zeiten für die Sauna.</p></section>';
  const text = z.w.map((w) => (w ? `${h(w[0])} bis ${h(w[1])}` : "zu")), gr = [];
  text.forEach((x, i) => { const g = gr[gr.length - 1]; if (g && g.x === x) g.b = i; else gr.push({ a: i, b: i, x }); });
  const heuteIdx = (heute().getDay() + 6) % 7, zu = (z.zu || []).filter(([, b]) => b >= iso(heute()));
  return `<section><h3>${z.q === "t" ? "Öffnungszeiten" : "Öffnungszeiten der Sauna"}</h3><ul class="offenzeiten">${gr.map((g) => `<li class="${heuteIdx >= g.a && heuteIdx <= g.b ? "heute" : ""}"><span>${g.a === 0 && g.b === 6 ? "Täglich" : g.a === g.b ? T[g.a] : g.b === g.a + 1 ? `${T[g.a]} und ${T[g.b]}` : `${T[g.a]} bis ${T[g.b]}`}</span><b>${g.x}</b></li>`).join("")}</ul>
    <p class="unter">${[z.h, zu.map(([a, b]) => (b > "2090" ? `Ab ${schoen(a)} geschlossen.` : `Geschlossen von ${tagMonat(a)} bis ${schoen(b)}.`)).join(" "), { s: "", t: "Zeiten der Therme, die Sauna kann kürzer offen sein.", o: "Nicht vom Betreiber bestätigt, bitte prüfen." }[z.q]].filter(Boolean).map(esc).join(" ")}</p></section>`;
}
// Kommentare: je Eintrag ein eigenes Feld, damit sich zwei Handys nicht überschreiben
let entwurf = {};
function notizHtml(t) {
  const l = notizen(t);
  return `<section class="notizen"><h3>Kommentare</h3>${l.length ? `<ul>${l.map((n) => `<li><p>${esc(n.t)}</p><small>${[n.v, n.z ? new Date(n.z).toLocaleDateString("de-AT", { day: "numeric", month: "long", year: "numeric" }) : ""].filter(Boolean).map(esc).join(", ")}</small><button type="button" data-notizweg="${n.f}" data-id="${t.id}" aria-label="Kommentar löschen"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></li>`).join("")}</ul>` : `<p class="unter">${code ? "Noch nichts notiert. Ihr seht die Kommentare beide." : "Noch nichts notiert."}</p>`}
    <textarea id="n-text" rows="3" maxlength="1000" placeholder="Zum Beispiel: Aufguss um 18 Uhr war super, Liegen früh reservieren" aria-label="Neuer Kommentar">${esc(entwurf[t.id] || "")}</textarea>
    <div class="notizfuss"><input id="n-name" value="${esc(merk.lies("name", ""))}" placeholder="Dein Name" aria-label="Dein Name" maxlength="30" autocomplete="off"><button type="button" class="knopf haupt" data-notizneu="${t.id}">Speichern</button></div></section>`;
}
function notizNeu(id) {
  const text = $("#n-text").value.trim(), name = $("#n-name").value.trim(); if (!text) { $("#n-text").focus(); return; }
  merk.setz("name", name); delete entwurf[id]; const z = Date.now(); document.activeElement?.blur();
  setze(id, `k_${z.toString(36)}${Math.random().toString(36).slice(2, 5)}`, { t: text, v: name, z }); melde("Kommentar gespeichert");
}
function zeigeDetail(id) {
  const t = NACH[id], d = $("#detail");
  if (!t) { d.hidden = true; d.innerHTML = ""; document.body.style.overflow = ""; $("#app").inert = false; return; }
  const neu = d.dataset.id !== id || d.hidden, y = d.scrollTop, g = $(".galerie", d)?.scrollLeft || 0;
  const fx = neu ? null : document.activeElement, tippt = fx && (fx.id === "n-text" || fx.id === "n-name") ? [fx.id, fx.value, fx.selectionStart, fx.selectionEnd] : null;
  d.innerHTML = detailHtml(t); d.dataset.id = id; d.hidden = false; document.body.style.overflow = "hidden"; $("#app").inert = true;
  if (neu) { d.scrollTop = 0; $("[data-zu]", d).focus({ preventScroll: true }); } else { d.scrollTop = y; if ($(".galerie", d)) $(".galerie", d).scrollLeft = g; }
  if (tippt) { const e = $(`#${tippt[0]}`); e.value = tippt[1]; e.focus({ preventScroll: true }); e.setSelectionRange(tippt[2], tippt[3]); }
}
const route = () => { const m = location.hash.match(/^#t=([\w-]+)/); zeigeDetail(m ? m[1] : null); };

// ---------- Häkchen und gemeinsamer Stand ----------
let melder;
function melde(text) { const m = $("#meldung"); m.textContent = text; m.classList.add("da"); clearTimeout(melder); melder = setTimeout(() => m.classList.remove("da"), 2600); }
function allesNeu() { zeichne(); if (!$("#detail").hidden) zeigeDetail($("#detail").dataset.id); }
function setze(id, feld, wert) {
  besuche = { ...besuche, [id]: { ...(besuche[id] || {}), [feld]: wert } };
  merk.setz("besuche", besuche);
  if (leitung) leitung.setze(id, feld, wert).catch(syncFehler);
  else if (code) merk.setz("wartet", [...merk.lies("wartet", []).filter((w) => w[0] !== id || w[1] !== feld), [id, feld, wert]]);
  allesNeu();
}
function umschalten(id) {
  const t = NACH[id], d = warDort(t);
  setze(id, feldVon(), d ? null : iso(heute()));
  melde(d ? `Häkchen bei ${t.n} entfernt` : `NÖ-Card bei ${t.n} eingelöst`);
}
function zeigeStand() {
  const [k, t] = { lokal: ["", "Nur auf diesem Gerät"], verbinde: ["", "Verbinde"], an: ["an", "Gemeinsam"], offline: ["", "Offline, wird nachgeholt"], regel: ["fehler", "Nicht freigeschaltet"] }[stand];
  $("#standPunkt").className = `punkt ${k}`; $("#standText").textContent = t;
}
function syncFehler(e) { stand = /permission/.test(e && (e.code || e.message)) ? "regel" : "offline"; zeigeStand(); }
async function verbinden() {
  if (!code) { stand = "lokal"; zeigeStand(); return; }
  stand = "verbinde"; zeigeStand();
  let erstes = true;
  try {
    const l = await verbinde({
      code, config,
      aenderung(fern, vomServer) {
        const wartet = merk.lies("wartet", []);
        const neu = {};
        for (const id of new Set([...Object.keys(fern), ...(erstes ? Object.keys(besuche) : [])])) neu[id] = { ...(erstes ? besuche[id] : {}), ...(fern[id] || {}) };
        if (erstes) for (const [id, f, w] of wartet) neu[id] = { ...(neu[id] || {}), [f]: w };
        if (vomServer && erstes) {
          // Beim ersten Kontakt: was nur auf diesem Gerät abgehakt war, kommt in den gemeinsamen Stand
          erstes = false;
          const hoch = new Map(wartet.map(([id, f, w]) => [`${id}|${f}`, w]));
          for (const id in besuche) for (const f in besuche[id]) if (besuche[id][f] && !(fern[id] && f in fern[id])) hoch.set(`${id}|${f}`, besuche[id][f]);
          setTimeout(() => { hoch.forEach((w, k) => { const [id, f] = k.split("|"); leitung.setze(id, f, w).catch(syncFehler); }); merk.setz("wartet", []); }, 0);
        }
        if (JSON.stringify(neu) !== JSON.stringify(besuche)) { besuche = neu; merk.setz("besuche", besuche); allesNeu(); }
      },
      online(ja) { stand = ja ? "an" : navigator.onLine ? "verbinde" : "offline"; zeigeStand(); },
      fehler: syncFehler,
    });
    leitung = l;
  } catch (e) { syncFehler(e); }
}
const einladung = () => `${location.origin}${location.pathname}#gruppe=${code}`;

// ---------- Blätter ----------
const blatt = $("#blatt");
function oeffneBlatt(html) { blatt.innerHTML = `<div class="b-innen">${html}</div>`; if (!blatt.open) blatt.showModal(); }
function filterBlatt() {
  oeffneBlatt(`<h2>Filter</h2>
    <fieldset><legend>Land</legend><div class="auswahl">${Object.entries(LAND).map(([k, n]) => `<button type="button" class="chip" data-land="${k}" aria-pressed="${filter.laender.includes(k)}">${n}</button>`).join("")}</div></fieldset>
    <div><label class="feld" for="f-max">Fahrzeit ab Wien <output id="o-max"></output></label><input type="range" id="f-max" min="30" max="400" step="10" value="${filter.max}"></div>
    <div><label class="feld" for="f-preis">Eintritt mit Sauna <output id="o-preis"></output></label><input type="range" id="f-preis" min="10" max="90" step="5" value="${filter.preis}"></div>
    <div><label class="feld" for="f-saunen">Saunen und Dampfbäder <output id="o-saunen"></output></label><input type="range" id="f-saunen" min="0" max="14" step="1" value="${filter.saunen}"></div>
    <div class="auswahl"><button type="button" class="chip" data-nackt aria-pressed="${filter.nackt}">Nur sicher textilfrei</button></div>
    <div class="reihe"><button type="button" class="knopf" data-leeren>Zurücksetzen</button><button type="button" class="knopf haupt" data-blattzu id="f-fertig"></button></div>`);
  filterWerte();
}
function filterWerte() {
  if (!$("#f-max", blatt)) return;
  $("#o-max").textContent = filter.max >= 400 ? "egal" : `bis ${fahrt(filter.max)}`;
  $("#o-preis").textContent = filter.preis >= 90 ? "egal" : `bis ${filter.preis} €`;
  $("#o-saunen").textContent = filter.saunen ? `mindestens ${filter.saunen}` : "egal";
  const n = treffer().length; $("#f-fertig").textContent = n === 1 ? "1 Therme zeigen" : `${n} Thermen zeigen`;
}
function standBlatt() {
  if (!code) {
    oeffneBlatt(`<h2>Gemeinsamer Stand</h2><p>Die Häkchen liegen im Moment nur auf diesem Gerät. Öffne den Einladungslink, dann seht ihr beide denselben Stand. Was hier schon abgehakt ist, wird dabei übernommen.</p><button type="button" class="knopf haupt" data-blattzu>Schließen</button>`);
  } else if (stand === "regel") {
    oeffneBlatt(`<h2>Noch nicht freigeschaltet</h2><p>In der Firebase-Konsole fehlt noch die Freigabe für diese App. Unter Firestore, Regeln diesen Block neben die vorhandenen setzen und veröffentlichen:</p><pre>match /thermen/{code}/besuche/{id} {
  allow read, write:
    if code == "${esc(code)}";
}</pre><p>Häkchen bleiben bis dahin auf diesem Gerät und werden danach übertragen.</p><div class="reihe"><button type="button" class="knopf" data-regel>Regel kopieren</button><button type="button" class="knopf haupt" data-neu>Erneut versuchen</button></div>`);
  } else {
    oeffneBlatt(`<h2>Gemeinsamer Stand</h2><p>${stand === "an" ? "Verbunden. Wer etwas abhakt, sieht es am anderen Handy sofort." : "Gerade keine Verbindung. Häkchen werden nachgeholt, sobald das Handy wieder online ist."}</p><p>Mit dem Einladungslink kommt ein weiteres Gerät dazu. Nur an Leute schicken, die mitabhaken sollen.</p><div class="reihe"><button type="button" class="knopf" data-blattzu>Schließen</button><button type="button" class="knopf haupt" data-teilen>Link teilen</button></div>`);
  }
}
async function kopiere(text, ok) { try { await navigator.clipboard.writeText(text); melde(ok); } catch (e) { prompt("Zum Kopieren:", text); } }

// ---------- Bedienung ----------
let intern = false;
document.addEventListener("click", async (e) => {
  const z = (s) => e.target.closest(s); let b;
  if ((b = z("[data-haken]"))) return umschalten(b.dataset.haken);
  if ((b = z("[data-fav]"))) { const i = b.dataset.fav, an = !istFavorit(NACH[i]); setze(i, "fav", an || null); return melde(an ? `${NACH[i].n} ist jetzt Favorit` : `${NACH[i].n} ist kein Favorit mehr`); }
  if ((b = z("[data-kartenbild]"))) { if (b.getAttribute("aria-pressed") === "true") return; setze(b.dataset.kartenbild, "kb", b.dataset.u); return melde("Dieses Foto erscheint jetzt auf der Karte"); }
  if ((b = z("[data-notizneu]"))) return notizNeu(b.dataset.notizneu);
  if ((b = z("[data-notizweg]"))) { if (b.dataset.sicher) { setze(b.dataset.id, b.dataset.notizweg, null); return melde("Kommentar gelöscht"); } b.dataset.sicher = "1"; b.textContent = "Löschen?"; return; }
  if ((b = z("[data-zurroute]"))) { const i = b.dataset.zurroute; if (planer.drin(i)) { ansicht = "route"; merk.setz("ansicht", ansicht); history.replaceState(null, "", location.pathname); intern = false; route(); zeichne(); scrollTo(0, 0); return; } return planer.dazu(i); }
  if ((b = z("[data-r]"))) return planer.klick(b);
  if ((b = z("[data-auf]"))) { intern = true; location.hash = `t=${b.dataset.auf}`; return; }
  if (z("[data-zu]")) { if (intern) history.back(); else { history.replaceState(null, "", location.pathname); route(); } return; }
  if ((b = z("[data-ansicht]"))) { ansicht = b.dataset.ansicht; merk.setz("ansicht", ansicht); zeichne(); scrollTo(0, 0); return; }
  if ((b = z("[data-chip]"))) { const k = b.dataset.chip; chips.has(k) ? chips.delete(k) : chips.add(k); merk.setz("chips", [...chips]); const x = $("#chips").scrollLeft; zeichne(); $("#chips").scrollLeft = x; return; }
  if (z("#filterBtn")) return filterBlatt();
  if (z("#standBtn")) return standBlatt();
  if ((b = z("[data-land]"))) { const k = b.dataset.land; filter.laender = filter.laender.includes(k) ? filter.laender.filter((x) => x !== k) : [...filter.laender, k]; b.setAttribute("aria-pressed", filter.laender.includes(k)); return geaendert(); }
  if ((b = z("[data-nackt]"))) { filter.nackt = !filter.nackt; b.setAttribute("aria-pressed", filter.nackt); return geaendert(); }
  if (z("[data-leeren]")) { filter = { ...LEER, sort: filter.sort }; chips.clear(); merk.setz("chips", []); suche = ""; $("#suche").value = ""; if (blatt.open) filterBlatt(); return geaendert(); }
  if (z("[data-blattzu]") || e.target === blatt) return blatt.close();
  if (z("[data-regel]")) return kopiere(`match /thermen/{code}/besuche/{id} {\n  allow read, write: if code == "${code}";\n}`, "Regel kopiert");
  if (z("[data-neu]")) { blatt.close(); location.reload(); return; }
  if (z("[data-teilen]")) { try { await navigator.share({ title: "Thermen", text: "Unsere Thermen-App", url: einladung() }); } catch (f) { if (f.name !== "AbortError") kopiere(einladung(), "Link kopiert"); } }
});
function geaendert() { merk.setz("filter", filter); filterWerte(); zeichne(); }
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "suche") { suche = t.value; zeichne(); }
  if (t.id === "n-text") entwurf[$("#detail").dataset.id] = t.value;
  if (t.id === "n-name") merk.setz("name", t.value.trim());
  planer.eingabe(t);
  if (t.id === "f-max") { filter.max = +t.value; filterWerte(); }
  if (t.id === "f-preis") { filter.preis = +t.value; filterWerte(); }
  if (t.id === "f-saunen") { filter.saunen = +t.value; filterWerte(); }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "sort") { filter.sort = t.value; geaendert(); }
  if (/^f-/.test(t.id)) geaendert();
  if (/^r-/.test(t.id)) planer.geaendert(t);
  if (t.dataset.datum && t.value && t.checkValidity()) setze(t.dataset.datum, feldVon(), t.value);
});
// Fotos, die sich nicht laden lassen, verschwinden samt Rahmen
document.addEventListener("error", (e) => {
  const i = e.target; if (i.tagName !== "IMG") return;
  const kb = i.closest(".kartenbild");
  if (kb) { const l = kartenbilder(NACH[kb.dataset.auf]), n = +i.dataset.nr + 1; if (l[n]) { i.dataset.nr = n; i.src = l[n].u; } else kb.remove(); return; }
  if (i.closest(".leaflet-container")) return;
  const m = i.closest(".mosaik"), f = i.closest("figure");
  if (f) { const g = f.parentElement; f.remove(); const k = g && !$('[aria-pressed="true"]', g) && $(".fuerkarte", g); if (k) { k.setAttribute("aria-pressed", "true"); k.firstElementChild.textContent = "Auf der Karte"; } }
  if (m) { i.remove(); const n = m.children.length; m.className = `mosaik n${n}`; if (!n) m.textContent = "Kein Foto verfügbar"; }
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !blatt.open && !$("#detail").hidden) $("[data-zu]").click(); });
addEventListener("hashchange", () => { if (einladungPruefen()) return; route(); });
addEventListener("online", () => { if (code && !leitung) verbinden(); });
addEventListener("offline", () => { if (code) { stand = "offline"; zeigeStand(); } });
// Über Nacht offen geblieben: Saison und Datum neu berechnen
let tag = iso(heute()); document.addEventListener("visibilitychange", () => { if (!document.hidden && iso(heute()) !== tag) { tag = iso(heute()); allesNeu(); } });

function einladungPruefen() {
  const m = location.hash.match(/^#gruppe=([\w-]{4,60})$/); if (!m) return false;
  history.replaceState(null, "", location.pathname);
  if (m[1] === code) return false; // schon eingerichtet: normal weiter und verbinden
  if (code) { besuche = {}; merk.setz("besuche", {}); merk.setz("wartet", []); } // nichts aus einer anderen Gruppe mitnehmen
  code = m[1]; merk.setz("code", code); if (leitung) { location.reload(); return true; }
  melde("Gemeinsamer Stand ist eingerichtet"); verbinden(); zeichne();
  return true;
}
const planer = routenplaner({ $, esc, fahrt, merk, melde, setze, zeichne, oeffneBlatt, blatt, hatWarm, istFavorit, noeGilt, noeKl, THERMEN, NACH, LAND,
  besuche: () => besuche, saison: (d) => saisonJahr(d ? ausIso(d) : heute()), stempel: () => JSON.stringify(Object.entries(besuche).filter(([i]) => i !== "_route").map(([i, b]) => [i, b.fav, Object.keys(b).filter((f) => /^n\d/.test(f) && b[f])])) });
zeichne();
if (!einladungPruefen()) { route(); verbinden(); }
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
