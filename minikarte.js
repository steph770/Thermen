// Kleine Routenkarte: Straßenverlauf, nummerierte Halte und die Fahrzeit jeder Etappe
const HAUS = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 9.5 10 4l6.5 5.5M5.5 8.5V16h9V8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const pin = (text) => `<span class="nr ${text === "" ? "start" : ""}">${text === "" ? HAUS : text}</span>`;
export const kurz = (m) => { const x = Math.round(m / 5) * 5, h = Math.floor(x / 60), r = x % 60; return h ? `${h}${r ? `:${String(r).padStart(2, "0")}` : ""} Std.` : `${x} Min.`; };

const paar = (a, b) => `${a.join()}|${b.join()}`;
const km = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos(((a[0] + b[0]) * Math.PI) / 360), b[0] - a[0]) * 111.2;

// Den Verlauf der ganzen Runde an den Halten in Etappen schneiden
export function schneide(linie, halte, laengen) {
  const s = [0]; for (let i = 1; i < linie.length; i++) s.push(s[i - 1] + km(linie[i - 1], linie[i]));
  const ganz = s[s.length - 1], summe = laengen.reduce((a, b) => a + b, 0) || 1, schnitt = [0]; let bisher = 0;
  for (let h = 1; h < halte.length - 1; h++) {
    bisher += laengen[h - 1]; const ziel = (bisher / summe) * ganz; let best = -1, wert = Infinity;
    for (let i = schnitt[h - 1]; i < linie.length; i++) { const ab = Math.abs(s[i] - ziel); if (ab > ganz * 0.08 && best >= 0) continue; const w = km(linie[i], halte[h]) + ab * 0.05 + (ab > ganz * 0.08 ? 1e4 : 0); if (w < wert) { wert = w; best = i; } }
    schnitt.push(best);
  }
  schnitt.push(linie.length - 1);
  return halte.slice(1).map((_, i) => linie.slice(schnitt[i], schnitt[i + 1] + 1));
}

export function minikarten(merk) {
  const strassen = new Map(Object.entries(merk.lies("strassen", {}))); let offen = [], beob = null, schlange = Promise.resolve();

  const bekannt = (p) => { const w = p.slice(1).map((b, i) => strassen.get(paar(p[i], b))); return w.every(Boolean) ? w : null; };
  async function hole(p) {
    const a = await fetch(`https://router.project-osrm.org/route/v1/driving/${p.map((x) => `${x[1]},${x[0]}`).join(";")}?overview=simplified&geometries=geojson`), j = a.ok ? await a.json() : null, r = j && j.routes && j.routes[0];
    if (!r) return;
    const linie = r.geometry.coordinates.map(([x, y]) => [+y.toFixed(4), +x.toFixed(4)]);
    schneide(linie, j.waypoints.map((w) => [w.location[1], w.location[0]]), r.legs.map((l) => l.distance)).forEach((w, i) => { if (w.length > 1) strassen.set(paar(p[i], p[i + 1]), w); });
    while (strassen.size > 80) strassen.delete(strassen.keys().next().value);
    merk.setz("strassen", Object.fromEntries(strassen));
  }
  // Der freie Routendienst erlaubt eine Anfrage pro Sekunde, daher der Reihe nach
  function lade(p, gilt) {
    let gefragt = false;
    const lauf = schlange.then(() => { if (gilt() && !bekannt(p)) { gefragt = true; return hole(p); } });
    schlange = lauf.catch(() => {}).then(() => (gefragt ? new Promise((f) => setTimeout(f, 1000)) : null));
    return lauf;
  }

  // Halte, die auf der kleinen Karte übereinander lägen, ein Stück auseinanderrücken
  function ruecke(m, punkte) {
    const q = punkte.map((x) => { const a = m.latLngToContainerPoint(x); return [a.x, a.y]; }), MIN = 25;
    for (let n = 0; n < 40; n++) for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) {
      let dx = q[j][0] - q[i][0], dy = q[j][1] - q[i][1], d = Math.hypot(dx, dy); if (d >= MIN) continue;
      if (d < 0.5) { dx = 1; dy = 0; d = 1; } const s = (MIN - d) / 2 + 0.1; q[i][0] -= (dx / d) * s; q[i][1] -= (dy / d) * s; q[j][0] += (dx / d) * s; q[j][1] += (dy / d) * s;
    }
    return q.map((x) => m.containerPointToLatLng(x));
  }

  // Fahrzeiten so setzen, dass sie weder Halte noch einander verdecken
  function schilder(m, wege, zeiten, punkte, ebene) {
    const g = m.getSize(), px = (x) => { const q = m.latLngToContainerPoint(x); return [q.x, q.y]; };
    const belegt = punkte.map((x) => { const [a, b] = px(x); return [a - 15, b - 15, a + 15, b + 15]; }); belegt.push([g.x - 112, g.y - 17, g.x, g.y]);
    const deckt = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const spuren = wege.map((w) => {
      const l = w.map(px), s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
      const an = (t) => { const z = t * s[s.length - 1]; let i = 1; while (i < l.length - 1 && s[i] < z) i++; const d = s[i] - s[i - 1], f = d ? (z - s[i - 1]) / d : 0; return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * f, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * f]; };
      return { an, lang: s[s.length - 1], proben: Array.from({ length: 41 }, (_, i) => an(i / 40)) };
    });
    spuren.map((_, i) => i).sort((a, b) => spuren[a].lang - spuren[b].lang).forEach((i) => {
      const text = kurz(zeiten[i]), b = text.length * 6.3 + 14, h = 20; let best = null;
      for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]) {
        const [x, y] = spuren[i].an(t);
        for (const [dx, dy] of [[0, 0], [0, -15], [0, 15], [b / 2 + 5, 0], [-b / 2 - 5, 0], [0, -27], [0, 27], [b / 2 + 17, -12], [-b / 2 - 17, -12], [b / 2 + 17, 12], [-b / 2 - 17, 12]]) {
          const k = [x + dx - b / 2, y + dy - h / 2, x + dx + b / 2, y + dy + h / 2], zu = belegt.reduce((s, z) => s + deckt(k, z), 0) + (b * h - deckt(k, [4, 4, g.x - 4, g.y - 4]));
          const fremd = spuren.reduce((s, q, j) => s + (j === i ? 0 : q.proben.filter(([u, v]) => u > k[0] && u < k[2] && v > k[1] && v < k[3]).length), 0);
          const w = zu * 3 + fremd * 22 + Math.abs(t - 0.5) * 50 + Math.hypot(dx, dy) * 1.6;
          if (!best || w < best.w) best = { w, zu, k };
        }
      }
      if (best.zu > b * h * 0.2) return; // kein Platz: die Zeit steht ohnehin in der Liste
      belegt.push(best.k); const mitte = m.containerPointToLatLng([(best.k[0] + best.k[2]) / 2, (best.k[1] + best.k[3]) / 2]);
      L.marker(mitte, { interactive: false, keyboard: false, zIndexOffset: 500, icon: L.divIcon({ className: "", html: `<div class="fahrzeit ${i === wege.length - 1 ? "zurueck" : ""}">${text}</div>`, iconSize: [b, h], iconAnchor: [b / 2, h / 2] }) }).addTo(ebene);
    });
  }

  function zeichne(el, { punkte, zeiten }) {
    const m = L.map(el, { zoomControl: false, attributionControl: false, scrollWheelZoom: false, dragging: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, zoomSnap: 0.25, zoomAnimation: false, fadeAnimation: false });
    offen.push(m); L.control.attribution({ prefix: false }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(m);
    const ebene = L.layerGroup().addTo(m);
    const male = (wege) => {
      const echt = !!wege; wege = wege || punkte.slice(1).map((b, i) => [punkte[i], b]); ebene.clearLayers();
      m.fitBounds(L.latLngBounds(wege.flat()), { animate: false, paddingTopLeft: [26, 24], paddingBottomRight: [26, 26], maxZoom: 12 });
      const strich = (w, o) => L.polyline(w, { interactive: false, lineCap: "round", lineJoin: "round", ...o }).addTo(ebene), letzte = wege.length - 1;
      wege.forEach((w) => strich(w, { color: "#fff", weight: 7, opacity: echt ? 0.85 : 0.5 }));
      strich(wege[letzte], { color: "#54706D", weight: 3.5, dashArray: "1 7", opacity: echt ? 1 : 0.5 });
      wege.slice(0, letzte).forEach((w) => strich(w, { color: "#1F6F6B", weight: 4, opacity: echt ? 1 : 0.5 }));
      const halte = ruecke(m, punkte.slice(0, -1));
      halte.forEach((x, i) => L.marker(x, { interactive: false, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: "", html: pin(i || ""), iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(ebene));
      schilder(m, wege, zeiten, halte, ebene);
    };
    const w = bekannt(punkte); male(w);
    if (!w) lade(punkte, () => offen.includes(m)).then(() => { const n = bekannt(punkte); if (n && offen.includes(m)) male(n); }).catch(() => {});
  }

  return {
    zu() { if (beob) { beob.disconnect(); beob = null; } offen.forEach((m) => m.remove()); offen = []; },
    // liste: [[Element, { punkte, zeiten }]], gezeichnet wird erst kurz vor dem Hinscrollen
    auf(liste) {
      if (!window.L) return liste.forEach(([el]) => el.remove());
      if (!window.IntersectionObserver) return liste.forEach(([el, d]) => zeichne(el, d));
      const daten = new Map(liste); beob = new IntersectionObserver((e, b) => e.forEach((x) => { if (x.isIntersecting) { b.unobserve(x.target); zeichne(x.target, daten.get(x.target)); } }), { rootMargin: "250px 0px" });
      liste.forEach(([el]) => beob.observe(el));
    },
  };
}
