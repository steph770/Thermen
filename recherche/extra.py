"""Vergleichswerte (Textilregel, Tageskarte mit Sauna) und Bibliotheken für die App."""
import re, json, os, sys
sys.path.insert(0, "recherche")
from lesen import *
s = sess(); B = "https://saunologist.com"
start = [f"{B}/thermal-baths/{c}/" for c in ("at","hu","si","sk","cz","de")] + [f"{B}/de/thermal-baths/{c}/" for c in ("at","hu","si","sk","cz")] + [f"{B}/thermal-baths/hu/zala/", f"{B}/region/si/", f"{B}/region/sk/", f"{B}/region/cz/", f"{B}/region/hu/", f"{B}/region/at/", f"{B}/thermal-baths/de/by/", f"{B}/thermal-baths/"]
est, seen, todo = {}, set(), list(start)
while todo and len(seen) < 160:
    u = todo.pop(0)
    if u in seen: continue
    seen.add(u); h, e = hole(s, u, "en")
    if not h: print(u, e); continue
    for l, t in links(h[0], BeautifulSoup(h[1], "lxml")).items():
        if "/establishments/" in l and "/de/" not in l: est.setdefault(l.split("?")[0], t)
        elif re.search(r"/(thermal-baths|region)/(at|hu|si|sk|cz)/[a-z-]+/$", l) and "/de/" not in l: todo.append(l)
print(len(est), "Einträge")
K = re.compile(r"therm|terme|spa|bad|furdo|fuerd|lazn|kupel|aqua|park|sauna|resort|wellness|solebad|dom|kehida|buk|sarvar|heviz|infinit|donau|happy|wann", re.I)
def d(u):
    h, e = hole(s, u, "en")
    if not h: return None
    so = BeautifulSoup(h[1], "lxml"); [t.decompose() for t in so(["script","style","nav","footer"])]
    ls = [" ".join(x.split()) for x in so.get_text("\n").split("\n") if x.strip()]
    keep = [l[:230] for l in ls if re.search(r"Day entry|swimwear|textile|°C|pool|plunge|whirl|EUR|HUF|CZK|sauna", l, re.I)][:34]
    return keep
us = [u for u in est if K.search(u + est[u])][:420]
with ThreadPoolExecutor(6) as ex: rs = list(ex.map(d, us))
json.dump({u: {"n": est[u], "f": r} for u, r in zip(us, rs) if r}, open("recherche/vergleich.json", "w"), ensure_ascii=False, indent=0)
json.dump(est, open("recherche/vergleich_urls.json", "w"), ensure_ascii=False, indent=0)
# Bibliotheken
os.makedirs("vendor/images", exist_ok=True); os.makedirs("fonts", exist_ok=True)
L = "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/"
for f in ("dist/leaflet.js", "dist/leaflet.css", "LICENSE"):
    open("vendor/" + ("leaflet-LICENSE" if f == "LICENSE" else os.path.basename(f)), "wb").write(requests.get(L + f, timeout=30).content)
css = requests.get("https://fonts.googleapis.com/css2?family=Mona+Sans:wdth,wght@75..125,300..800&display=swap", headers={"User-Agent": UA}, timeout=30).text
print(css[:300]); out = []
for m in re.finditer(r"/\* ([a-z-]+) \*/\s*@font-face\s*{(.*?)}", css, re.S):
    if m[1] not in ("latin", "latin-ext"): continue
    u = re.search(r"url\((https:[^)]+)\)", m[2])[1]; fn = f"mona-{m[1]}.woff2"
    open("fonts/" + fn, "wb").write(requests.get(u, timeout=30).content); out.append("@font-face{" + m[2].replace(u, fn).replace("\n", " ") + "}")
open("fonts/fonts.css", "w").write("\n".join(out))
