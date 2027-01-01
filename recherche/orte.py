"""Fahrzeit ab Wien (OSRM), Koordinaten (Nominatim), freie Außenfotos (Wikimedia Commons)."""
import csv, json, time, requests, re
H = {"User-Agent": "ThermenApp/1.0 (https://github.com/steph770/Thermen)"}
rows = list(csv.reader(open("recherche/liste.tsv", encoding="utf-8"), delimiter="\t"))
res = {}
for r in rows:
    id_, name, ort, land, lat, lng = r[:6]
    o = {"lat": float(lat), "lng": float(lng)}
    for q in (f"{name}, {ort}", f"{name}"):
        try:
            j = requests.get("https://nominatim.openstreetmap.org/search", params={"q": q, "format": "json", "limit": 1, "countrycodes": land.lower()}, headers=H, timeout=20).json()
            time.sleep(1.1)
            if j: o["nom"] = [float(j[0]["lat"]), float(j[0]["lon"]), j[0]["type"], j[0]["display_name"][:110]]; break
        except Exception as e: o["nomerr"] = repr(e)[:80]
    la, lo = (o["nom"][:2] if "nom" in o and abs(o["nom"][0]-o["lat"]) < .12 and abs(o["nom"][1]-o["lng"]) < .15 else (o["lat"], o["lng"]))
    o["pos"] = [la, lo]
    try:
        j = requests.get(f"https://router.project-osrm.org/route/v1/driving/16.3725,48.2083;{lo},{la}?overview=false", headers=H, timeout=25).json()
        o["min"] = round(j["routes"][0]["duration"]/60); o["km"] = round(j["routes"][0]["distance"]/1000)
    except Exception as e: o["osrmerr"] = repr(e)[:80]
    fotos = []
    def commons(params):
        p = {"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url|extmetadata|size|mime", "iiurlwidth": 1000, **params}
        try: j = requests.get("https://commons.wikimedia.org/w/api.php", params=p, headers=H, timeout=25).json()
        except Exception: return
        for pg in (j.get("query", {}).get("pages", {}) or {}).values():
            ii = (pg.get("imageinfo") or [{}])[0]; em = ii.get("extmetadata", {})
            if "jpeg" not in ii.get("mime", ""): continue
            fotos.append({"t": pg["title"], "u": ii.get("thumburl"), "s": ii.get("descriptionurl"), "l": em.get("LicenseShortName", {}).get("value"), "a": re.sub("<[^>]+>", "", em.get("Artist", {}).get("value", ""))[:60].strip(), "w": ii.get("width"), "h": ii.get("height")})
    commons({"generator": "search", "gsrsearch": f"{name} {ort}", "gsrnamespace": 6, "gsrlimit": 10})
    commons({"generator": "geosearch", "ggscoord": f"{la}|{lo}", "ggsradius": 350, "ggsnamespace": 6, "ggslimit": 15})
    seen = set(); o["fotos"] = [f for f in fotos if not (f["t"] in seen or seen.add(f["t"]))]
    res[id_] = o; print(id_, o.get("min"), len(o["fotos"]), flush=True)
json.dump(res, open("recherche/orte.json", "w"), ensure_ascii=False, indent=0)
