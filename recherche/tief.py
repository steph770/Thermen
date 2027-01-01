import sys, json, re, os, csv
sys.path.insert(0, "recherche")
from lesen import *
from playwright.sync_api import sync_playwright
H = re.compile(r"^h[1-6]$|^strong$|^b$")
def kern(html):
    so = BeautifulSoup(html, "lxml")
    for t in so(["script", "style", "noscript", "svg", "iframe", "nav", "header", "footer"]): t.decompose()
    for h in so.find_all(H): h.insert_before("\n"); h.insert(0, "#"); h.append("\n")
    for tr in so.find_all("tr"):
        z = " | ".join(" ".join(c.get_text(" ").split()) for c in tr.find_all(["td", "th"])); tr.replace_with("\n" + z + "\n")
    ls = [" ".join(l.split()) for l in so.get_text("\n").split("\n")]
    out, seen = [], set()
    for l in ls:
        if not l or l in seen or l == "#": continue
        keep = (l.startswith("#") and len(l) < 90) or TEMP.search(l) or (GELD.search(l) and ZAHL.search(l)) or SAUWORT.search(l) or (re.search(r"\d", l) and len(l) < 40) or len(l) < 28 or re.search("NÖ-CARD|CARD Leistung|inkl|Aufpreis", l)
        if keep: seen.add(l); out.append(l[:210])
    return out
def main(datei, ziel):
    res = {}
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        for line in open(datei, encoding="utf-8"):
            id_, rest = line.rstrip("\n").split("\t"); us = rest.split(); folge = "*" in us; us = [u for u in us if u != "*"]
            r = {"seiten": {}, "fehler": [], "links": {}, "bilder": []}
            pg = b.new_page(user_agent=UA, locale="de-AT", ignore_https_errors=True)
            pg.route(re.compile(r"\.(mp4|webm|woff2?)(\?|$)"), lambda x: x.abort())
            done = set()
            def lade(u):
                if u in done or len(done) > 12: return
                done.add(u)
                if not erlaubt(u): r["fehler"].append(u + " robots"); return
                try:
                    a = pg.goto(u, timeout=25000, wait_until="domcontentloaded"); pg.wait_for_timeout(1800)
                    if a and a.status >= 400: r["fehler"].append(f"{u} {a.status}"); return
                    h = pg.content()
                except Exception as e: r["fehler"].append(f"{u} {type(e).__name__}"); return
                so = BeautifulSoup(h, "lxml"); L = links(pg.url, so)
                r["bilder"] += [(x, y, "sauna" if SAUNA2.search(pg.url + (so.title.get_text() if so.title else "")) else "home") for x, y in bilder(pg.url, so)][:45]
                r["seiten"][pg.url] = kern(h)[:150]
                for l, t in L.items():
                    if SAUNA2.search(l + t) or PREIS.search(l + t): r["links"].setdefault(l, t)
            for u in us: lade(u)
            if folge:
                ls = sorted(r["links"], key=lambda l: (0 if SAUNA2.search(l + r["links"][l]) else 1, 0 if re.search(r"/(de|en)/", l) else 1, len(l)))
                sa = [l for l in ls if SAUNA2.search(l + r["links"][l])][:4]; pr = [l for l in ls if l not in sa][:4]
                for l in sa + pr: lade(l)
            pg.close()
            seen, bl = set(), []
            for u, a, w in r["bilder"]:
                if u in seen or len(seen) > 45: continue
                seen.add(u); g = pruefe_bild(u)
                if g and g[0] >= 480 and g[1] >= 250: bl.append({"u": u, "a": a, "w": w, "g": g})
            r["bilder"] = bl; r["links"] = dict(list(r["links"].items())[:40])
            json.dump(r, open(f"{ziel}/{id_}.json", "w"), ensure_ascii=False, indent=0)
            print(id_, len(r["seiten"]), len(bl), r["fehler"][:3], flush=True)
        b.close()
os.makedirs(sys.argv[2], exist_ok=True); main(sys.argv[1], sys.argv[2])
