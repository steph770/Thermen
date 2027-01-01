"""Fahrzeiten zwischen allen Thermen (OSRM), Öffnungszeiten (Betreiberseiten, OSM) und Stell-/Campingplätze in der Nähe (OSM)."""
import sys, json, re, os, time, requests
sys.path.insert(0, "recherche")
from multiprocessing import Pool
H = {"User-Agent": "ThermenApp/1.0 (https://github.com/steph770/Thermen)"}
Z = json.load(open("recherche/ziele.json", encoding="utf-8"))
ZEIT = re.compile(r"\d{1,2}[:.]\d{2}|\d{1,2}\s*(-|–|bis|to|do|až|ig)\s*\d{1,2}|\bUhr\b|\d\s*h\b")
LINK = re.compile(r"öffnung|oeffnung|ffnungsz|opening|hours|nyitva|otev[rř]|otv[aá]r|odpir|odprt|delovni|urnik|provozn|prevádz|prevadz", re.I)
STARK = LINK
def text(html):
    from bs4 import BeautifulSoup
    so = BeautifulSoup(html, "lxml")
    for t in so(["script", "style", "noscript", "svg", "iframe"]): t.decompose()
    for tr in so.find_all("tr"):
        tr.replace_with("\n" + " | ".join(" ".join(c.get_text(" ").split()) for c in tr.find_all(["td", "th"])) + "\n")
    ls = [" ".join(l.split()) for l in so.get_text("\n").split("\n")]
    ls = [l for l in ls if l]
    keep = set()
    for k, l in enumerate(ls):
        if ZEIT.search(l) or STARK.search(l): keep.update(range(k - 3, k + 4))
    return [ls[k][:240] for k in sorted(keep) if 0 <= k < len(ls)][:170]
def eine(z):
    from playwright.sync_api import sync_playwright
    from lesen import erlaubt, UA
    from bs4 import BeautifulSoup
    from urllib.parse import urljoin, urldefrag, urlparse
    r = {"id": z["id"], "seiten": {}, "fehler": []}
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(channel="chrome"); pg = b.new_page(user_agent=UA, locale="de-AT", ignore_https_errors=True)
            pg.route(re.compile(r"\.(mp4|webm|woff2?|jpe?g|png|webp)(\?|$)"), lambda x: x.abort())
            done, cand = set(), {}
            def lade(u, sammeln=True):
                if not u or u in done: return
                done.add(u)
                if not erlaubt(u): r["fehler"].append(u + " robots"); return
                try:
                    a = pg.goto(u, timeout=25000, wait_until="domcontentloaded"); pg.wait_for_timeout(1700)
                    if a and a.status >= 400: r["fehler"].append(f"{u} {a.status}"); return
                    h = pg.content()
                except Exception as e: r["fehler"].append(f"{u} {type(e).__name__}"); return
                r["seiten"][pg.url] = text(h)
                if sammeln:
                    for x in BeautifulSoup(h, "lxml").find_all("a", href=True):
                        l = urldefrag(urljoin(pg.url, x["href"]))[0]; t = " ".join(x.get_text(" ").split())[:60]
                        if l.startswith("http") and urlparse(l).netloc.split(".")[-2:] == urlparse(pg.url).netloc.split(".")[-2:] and not re.search(r"\.(pdf|jpg|png)$", l, re.I) and LINK.search(l + " " + t): cand.setdefault(l, t)
            lade(z["url"]); lade(z["su"]); lade(z["pu"])
            if z["nk"]: lade("https://niederoesterreich-card.at/ausflugsziel/" + z["nk"], False)
            for l in sorted(cand, key=lambda l: (0 if re.search(r"/(de|en)/", l) else 1, len(l)))[:5]: lade(l, False)
            b.close()
    except Exception as e: r["fehler"].append(repr(e)[:120])
    print(z["id"], len(r["seiten"]), sum(map(len, r["seiten"].values())), r["fehler"][:2], flush=True)
    return r
def matrix():
    P = [["wien", [48.2083, 16.3725]]] + [[z["id"], z["p"]] for z in Z]; n = len(P); B = 45
    D = [[None] * n for _ in P]; K = [[None] * n for _ in P]
    for a in range(0, n, B):
        for c in range(0, n, B):
            s, t = list(range(a, min(a + B, n))), list(range(c, min(c + B, n)))
            ko = ";".join(f"{P[i][1][1]},{P[i][1][0]}" for i in s + t)
            for v in range(5):
                try:
                    j = requests.get(f"https://router.project-osrm.org/table/v1/driving/{ko}?annotations=duration,distance&sources={';'.join(map(str, range(len(s))))}&destinations={';'.join(str(len(s) + k) for k in range(len(t)))}", headers=H, timeout=90).json()
                    for x, i in enumerate(s):
                        for y, k in enumerate(t):
                            d, e = j["durations"][x][y], j["distances"][x][y]
                            D[i][k] = None if d is None else round(d / 60); K[i][k] = None if e is None else round(e / 1000)
                    break
                except Exception as ex: print("osrm", a, c, repr(ex)[:90], flush=True); time.sleep(8)
            time.sleep(1.5)
    return {"ids": [p[0] for p in P], "min": D, "km": K}
def overpass(q):
    for v in range(4):
        for s in ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
            try:
                a = requests.post(s, data={"data": q}, headers=H, timeout=200)
                if a.ok: return a.json()["elements"]
                print("overpass", s, a.status_code, flush=True)
            except Exception as e: print("overpass", s, repr(e)[:90], flush=True)
            time.sleep(12)
    return []
def osm():
    out = {}
    for a in range(0, len(Z), 10):
        for z in Z[a:a + 10]: out[z["id"]] = {"oh": [], "platz": []}
        nah = "".join(f'nwr(around:400,{z["p"][0]},{z["p"][1]})["opening_hours"][~"^(leisure|amenity|tourism)$"~"water_park|sauna|swimming_pool|sports_centre|public_bath|spa|resort|swimming_area|hotel"];' for z in Z[a:a + 10])
        weit = "".join(f'nwr(around:9000,{z["p"][0]},{z["p"][1]})["tourism"~"^(caravan_site|camp_site)$"];' for z in Z[a:a + 10])
        for art, q in (("oh", nah), ("platz", weit)):
            for e in overpass(f"[out:json][timeout:180];({q});out center tags;"):
                la, lo = e.get("lat") or e["center"]["lat"], e.get("lon") or e["center"]["lon"]; t = e.get("tags", {})
                for z in Z[a:a + 10]:
                    dx = ((la - z["p"][0]) * 111.2, (lo - z["p"][1]) * 111.2 * 0.67); km = (dx[0] ** 2 + dx[1] ** 2) ** .5
                    if km <= (0.45 if art == "oh" else 9):
                        w = {k: t[k] for k in ("name", "opening_hours", "opening_hours:sauna", "tourism", "leisure", "amenity", "fee", "charge", "website", "contact:website", "access", "motorhome", "caravans", "tents", "backcountry", "capacity", "power_supply", "nudism", "seasonal") if k in t}
                        out[z["id"]][art].append({**w, "km": round(km, 2), "p": [round(la, 5), round(lo, 5)]})
            time.sleep(4)
        print("osm", a, flush=True)
    return out
if __name__ == "__main__":
    os.makedirs("recherche/zeiten", exist_ok=True)
    json.dump(matrix(), open("recherche/matrix.json", "w")); print("matrix fertig", flush=True)
    with Pool(6) as po:
        for r in po.imap_unordered(eine, Z): json.dump(r, open(f"recherche/zeiten/{r['id']}.json", "w"), ensure_ascii=False, indent=0)
    json.dump(osm(), open("recherche/osm.json", "w"), ensure_ascii=False, indent=0)
