"""Liest die offiziellen Seiten der Thermen und sammelt kurze Faktenzeilen (Temperaturen, Preise, Saunabar) und Bildadressen.
Seitentexte oder Bilder werden nicht gespeichert."""
import csv, json, re, sys, time, io, os
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin, urlparse, urldefrag
from urllib.robotparser import RobotFileParser
import requests
from bs4 import BeautifulSoup
requests.packages.urllib3.disable_warnings()

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
LANG = {"AT": "de", "DE": "de", "HU": "de,en;q=0.8,hu;q=0.6", "SI": "de,en;q=0.8,sl;q=0.6", "CZ": "de,en;q=0.8,cs;q=0.6", "SK": "de,en;q=0.8,sk;q=0.6"}
SAUNA = re.compile(r"saun|szaun|savn|nackt|textilfrei|nudist|hammam|hamam|wellness", re.I)
SAUNA2 = re.compile(r"saun|szaun|savn", re.I)
PREIS = re.compile(r"preis|tarif|eintritt|price|prices|cenik|cen[yií]k|/cen|vstupn|árak|arak|jegy|belep|belép|ticket|oeffnungszeit|öffnungszeit|opening|admission", re.I)
TEMP = re.compile(r"\d{2}\s*(?:[-–—]|bis|to|až|do)?\s*\d{0,3}\s*°|\d{2}\s*Grad|°\s*C", re.I)
SAUWORT = re.compile(r"saun|szaun|savn|dampf|steam|gőz|parn|para |pára|whirl|jacuzzi|tauchbeck|plunge|merül|becken|pool|bazén|bazen|medence|saunabar|sauna-bar|bar\b|textilfrei|nackt|naked|nude|ruha nélk|brez kopalk|bez plav|aufguss", re.I)
GELD = re.compile(r"(€|eur\b|ft\b|huf|kč|czk)", re.I)
ZAHL = re.compile(r"\d")

def sess():
    s = requests.Session(); s.headers["User-Agent"] = UA; return s

robots = {}
def erlaubt(url):
    p = urlparse(url); base = f"{p.scheme}://{p.netloc}"
    if base not in robots:
        rp = RobotFileParser()
        try:
            r = requests.get(base + "/robots.txt", headers={"User-Agent": UA}, timeout=10, verify=False)
            rp.parse(r.text.splitlines() if r.status_code == 200 and "<html" not in r.text[:300].lower() else [])
        except Exception:
            rp.parse([])
        robots[base] = rp
    return robots[base].can_fetch("*", url)

_browser = None
def hole(s, url, lang):
    if not erlaubt(url): return None, "robots"
    try:
        r = s.get(url, timeout=20, headers={"Accept-Language": lang}, verify=False, allow_redirects=True)
        if r.status_code >= 400: return None, f"HTTP {r.status_code}"
        if "html" not in r.headers.get("content-type", "html"): return None, r.headers.get("content-type")
        r.encoding = r.apparent_encoding if "charset" not in r.headers.get("content-type", "").lower() else r.encoding
        return (r.url, r.text), None
    except Exception as e:
        return None, type(e).__name__

def links(base, soup):
    host = ".".join(urlparse(base).netloc.split(".")[-2:])
    out = {}
    for a in soup.find_all("a", href=True):
        u = urldefrag(urljoin(base, a["href"]))[0]
        if not u.startswith("http") or ".".join(urlparse(u).netloc.split(".")[-2:]) != host: continue
        if re.search(r"\.(pdf|jpe?g|png|zip|webp)$", u, re.I) or "onepagebooking" in u: continue
        t = " ".join(a.get_text(" ").split())[:80]
        out.setdefault(u, t)
    return out

def zeilen(soup):
    for t in soup(["script", "style", "noscript", "svg", "nav", "iframe"]): t.decompose()
    res = []
    for tr in soup.find_all("tr"):
        z = " | ".join(" ".join(c.get_text(" ").split()) for c in tr.find_all(["td", "th"]))
        if z.strip(" |"): res.append(z)
        tr.decompose()
    txt = soup.get_text("\n")
    prev = ""
    for l in txt.split("\n"):
        l = " ".join(l.split())
        if l: res.append(l)
    return res

def fakten(zs, art):
    out = []
    for i, z in enumerate(zs):
        if len(z) > 260:
            teile = re.split(r"(?<=[.!?;])\s+", z)
        else: teile = [z]
        for t in teile:
            if art == "s":
                ok = TEMP.search(t) or (SAUWORT.search(t) and (len(t) < 160))
            else:
                ok = (GELD.search(t) and ZAHL.search(t)) or SAUNA2.search(t)
            if ok:
                ctx = ""
                if art == "s" and TEMP.search(t) and len(t) < 40 and i: ctx = zs[i-1][:70] + " >> "
                if art == "p" and GELD.search(t) and len(t) < 40 and i: ctx = " / ".join(zs[max(0, i-3):i])[:110] + " >> "
                out.append((ctx + t)[:230])
    seen, r = set(), []
    for x in out:
        if x not in seen: seen.add(x); r.append(x)
    return r

def bilder(base, soup):
    r = []
    for m in soup.find_all("meta", property="og:image"):
        if m.get("content"): r.append((urljoin(base, m["content"]), "og"))
    for im in soup.find_all(["img", "source"]):
        c = []
        for k in ("srcset", "data-srcset", "data-lazy-srcset"):
            if im.get(k):
                ps = [p.strip().split(" ") for p in im[k].split(", ") if p.strip()]
                ps = [(p[0], int(re.sub(r"\D", "", p[1]) or 0) if len(p) > 1 else 0) for p in ps]
                ps = [p for p in ps if p[1] <= 2000] or ps
                if ps: c.append(max(ps, key=lambda p: p[1])[0])
        for k in ("data-src", "data-lazy-src", "data-original", "src"):
            if im.get(k) and not im[k].startswith("data:"): c.append(im[k])
        if c: r.append((urljoin(base, c[0]), (im.get("alt") or im.get("title") or "")[:90]))
    for el in soup.find_all(style=re.compile("url\\(")):
        for u in re.findall(r"url\(['\"]?([^'\")]+)", el["style"]):
            if not u.startswith("data:"): r.append((urljoin(base, u), "bg"))
    for a in soup.find_all("a", href=re.compile(r"\.(jpe?g|webp)(\?|$)", re.I)):
        r.append((urljoin(base, a["href"]), ("gal " + (a.get("title") or ""))[:90]))
    seen, o = set(), []
    for u, a in r:
        if re.search(r"\.svg|logo|icon|favicon|flag|sprite|payment|\.gif", u, re.I) or u in seen: continue
        seen.add(u); o.append((u, a))
    return o

def pruefe_bild(u):
    from PIL import Image
    try:
        r = requests.get(u, timeout=15, headers={"User-Agent": UA, "Referer": "https://steph770.github.io/"}, verify=False)
        if r.status_code != 200 or "image" not in r.headers.get("content-type", ""): return None
        im = Image.open(io.BytesIO(r.content)); return im.size + (len(r.content)//1024,)
    except Exception: return None

def eine(row):
    id_, name, ort, land, lat, lng, urls = row
    s = sess(); lang = LANG[land]
    out = {"id": id_, "fehler": [], "seiten": {}}
    home = None
    for u in urls.split():
        h, err = hole(s, u, lang)
        if h: home = h; break
        out["fehler"].append(f"{u}: {err}")
    if not home: return out
    out["home"] = home[0]
    soup = BeautifulSoup(home[1], "lxml")
    out["titel"] = (soup.title.get_text(" ") if soup.title else "").strip()[:100]
    ls = links(home[0], soup)
    alts = [l.get("href") for l in soup.find_all("link", hreflang=True) if l.get("hreflang", "")[:2] in ("de", "en")]
    extra = []
    if land not in ("AT", "DE"):
        de = [a for a in alts if a] + [u for u, t in ls.items() if re.search(r"/(de|en)(/|$)", urlparse(u).path) ]
        for a in de[:2]:
            h, e = hole(s, urljoin(home[0], a), lang)
            if h: extra.append(h); ls.update(links(h[0], BeautifulSoup(h[1], "lxml")))
    def score(u, t, rx, strong=None):
        sc = 0
        p = urlparse(u).path
        if rx.search(t): sc += 3
        if rx.search(p): sc += 2
        if strong and strong.search(t + " " + p): sc += 4
        if re.search(r"/(de|en)/", p) and land not in ("AT", "DE"): sc += 3
        if re.search(r"news|blog|aktuell|event|veranstalt|job|karriere|agb|datenschutz|impressum|gutschein|privacy|novice|hotel", u, re.I): sc -= 2
        return sc if (rx.search(t) or rx.search(p)) else 0
    sa = sorted(ls, key=lambda u: -score(u, ls[u], SAUNA, SAUNA2))
    sa = [u for u in sa if score(u, ls[u], SAUNA, SAUNA2) > 2][:5]
    pr = sorted(ls, key=lambda u: -score(u, ls[u], PREIS))
    pr = [u for u in pr if score(u, ls[u], PREIS) > 1 and u not in sa][:4]
    out["bilder"] = [(u, a, "home") for u, a in bilder(home[0], soup)][:14]
    hz = zeilen(BeautifulSoup(home[1], "lxml"))
    out["seiten"]["HOME " + home[0]] = [z for z in fakten(hz, "s")][:12]
    tiefer = {}
    for u in sa:
        h, e = hole(s, u, lang)
        if not h: out["fehler"].append(f"{u}: {e}"); continue
        so = BeautifulSoup(h[1], "lxml")
        for l, t in links(h[0], so).items():
            if SAUNA2.search(l + t) and l not in sa: tiefer.setdefault(l, t)
        out["bilder"] += [(b, a, "sauna") for b, a in bilder(h[0], so)]
        out["seiten"]["SAUNA " + h[0]] = fakten(zeilen(so), "s")[:45]
    for u in list(tiefer)[:4]:
        h, e = hole(s, u, lang)
        if not h: continue
        so = BeautifulSoup(h[1], "lxml")
        out["bilder"] += [(b, a, "sauna") for b, a in bilder(h[0], so)]
        out["seiten"]["SAUNA2 " + h[0]] = fakten(zeilen(so), "s")[:35]
    for u in pr:
        h, e = hole(s, u, lang)
        if not h: out["fehler"].append(f"{u}: {e}"); continue
        out["seiten"]["PREIS " + h[0]] = fakten(zeilen(BeautifulSoup(h[1], "lxml")), "p")[:45]
    # Bilder prüfen (Größe, von fremder Seite ladbar)
    seen, bl = set(), []
    home_b = [b for b in out["bilder"] if b[2] == "home"][:10]; sb = [b for b in out["bilder"] if b[2] == "sauna"]
    for u, a, w in home_b + sb[:40]:
        if u in seen: continue
        seen.add(u); g = pruefe_bild(u)
        if g and g[0] >= 480 and g[1] >= 250: bl.append({"u": u, "a": a, "w": w, "g": g})
    out["bilder"] = bl
    return out

if __name__ == "__main__":
    rows = list(csv.reader(open("recherche/liste.tsv", encoding="utf-8"), delimiter="\t"))
    nur = set(sys.argv[1].split(",")) if len(sys.argv) > 1 and sys.argv[1] else None
    if nur: rows = [r for r in rows if r[0] in nur]
    os.makedirs("recherche/roh", exist_ok=True)
    def lauf(r):
        try: o = eine(r)
        except Exception as e: o = {"id": r[0], "fehler": [repr(e)[:200]], "seiten": {}}
        json.dump(o, open(f"recherche/roh/{r[0]}.json", "w"), ensure_ascii=False, indent=0)
        print(r[0], len(o.get("seiten", {})), len(o.get("bilder", [])), o["fehler"][:2], flush=True)
    with ThreadPoolExecutor(12) as ex: list(ex.map(lauf, rows))
