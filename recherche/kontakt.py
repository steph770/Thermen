"""Bildauswahl: kleine Kontaktbögen zur Sichtung (nur als kurzlebiges Workflow-Artefakt, nicht im Repo)."""
import csv, io, json, os, re, requests
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageDraw
H = {"User-Agent": "ThermenApp/1.0 (https://github.com/steph770/Thermen)"}
B = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36", "Accept": "image/webp,image/*,*/*"}
WEG = "sibyllenbad mosonmagyarovar lipot komarom saliris demjen hungarospa mjus lednice luhacovice piestany podhajska vyhne oravice".split()
L = [r for r in csv.reader(open("recherche/liste.tsv", encoding="utf-8"), delimiter="\t") if r[0] not in WEG]
O = json.load(open("recherche/orte.json"))
Q = {"linsberg":"Linsberg Asia Therme","laa":"Therme Laa an der Thaya","stegersbach":"Therme Stegersbach","waltersdorf":"Heiltherme Bad Waltersdorf","h2o":"Sebersdorf Therme","gleichenberg":"Bad Gleichenberg Therme","radkersburg":"Parktherme Bad Radkersburg","grimming":"Grimming Therme","leoben":"Asia Spa Leoben","ischl":"Kaisertherme Bad Ischl","hall":"Therme Bad Hall","aquasalza":"Aqua Salza Golling","vigaun":"Bad Vigaun Therme","warmbad":"Kärnten Therme Warmbad","roemerbad":"Römerbad Kleinkirchheim","zillertal":"Erlebnistherme Zillertal Fügen","atoll":"Atoll Achensee Maurach","ehrenberg":"Alpentherme Ehrenberg Reutte","aquacity":"Aquacity St. Pölten","donausplash":"Tulln Hallenbad","happyland":"Happyland Klosterneuburg","raabs":"Raabs Hallenbad","litschau":"Litschau Hallenbad","yspertal":"Yspertal Hallenbad","scheibbs":"Scheibbs Allwetterbad","gaming":"Gaming Hallenbad","zwettl":"Zwettlbad","weitra":"Weitra Hallenbad","wuerflach":"Würflach Johannesbachklamm","europatherme":"Europa Therme Bad Füssing","johannesbad":"Johannesbad Bad Füssing","griesbach":"Bad Griesbach Therme","birnbach":"Rottal Terme","rupertus":"Rupertustherme Bad Reichenhall","endorf":"Chiemgau Thermen Bad Endorf","prien":"Prienavera","donautherme":"Donautherme Ingolstadt","passau":"Passau Erlebnisbad peb","sarvar":"Sárvár gyógyfürdő","buek":"Bükfürdő","zalakaros":"Zalakaros fürdő","kehida":"Kehidakustány termálfürdő","lenti":"Lenti termálfürdő","papa":"Várkertfürdő Pápa","celldomolk":"Vulkán fürdő Celldömölk","harkany":"Harkány gyógyfürdő","eger":"Eger termálfürdő","miskolctapolca":"Miskolctapolca Barlangfürdő","napfeny":"Napfényfürdő Aquapolis Szeged","catez":"Terme Čatež","olimia":"Terme Olimia","rimske":"Rimske Toplice terme","lasko":"Thermana Laško","ptuj":"Terme Ptuj","terme3000":"Moravske Toplice Terme 3000","vivat":"Moravske Toplice Vivat","radenci":"Zdravilišče Radenci","bioterme":"Mala Nedelja terme","zrece":"Terme Zreče","dobrna":"Terme Dobrna","snovik":"Terme Snovik","topolsica":"Topolšica terme","paradiso":"Dobova Terme Paradiso","dolenjske":"Dolenjske Toplice terme","banovci":"Terme Banovci","lendava":"Terme Lendava","aqualand":"Aqualand Moravia Pasohlávky","aquapalace":"Aquapalace Praha Čestlice","losiny":"Velké Losiny termály","maximus":"Maximus Resort Brno","trebon":"Třeboň lázně Aurora","dunstreda":"Dunajská Streda termál","velkymeder":"Veľký Meder termálne kúpalisko","senec":"Aquapark Senec","rajecke":"Rajecké Teplice Aphrodite","trencianske":"Trenčianske Teplice kúpele","turcianske":"Turčianske Teplice kúpele","besenova":"Bešeňová kúpalisko","tatralandia":"Tatralandia","poprad":"AquaCity Poprad","kesov":"Poľný Kesov"}
POS = re.compile(r"sauna|savn|szauna|aufguss|dampf|infra|ruhe|relax|whirl|becken|panorama|banja|hamam|hammam|steam|parn|wellness|spa", re.I)
NEG = re.compile(r"logo|icon|gutschein|voucher|plakat|plan|karte|angebot|team|speise|zimmer|room|kinder|kids|rutsch|slide|banner|award|siegel|qr|map|menu|news|flyer|poukaz|massage|kosmetik|beauty|hochzeit|job", re.I)
AUS = re.compile(r"au(ss|ß)en|outside|exterior|luft|drohn|drone|aerial|geb(ä|ae|a)ud|ansicht|nacht|night|abend|fassad|eingang|winter|sommer|therme|resort|header|start|hero|slider|zvenku|letec|kulso|epulet", re.I)
S = requests.Session()
def commons(q, n):
    p = {"action":"query","format":"json","prop":"imageinfo","iiprop":"url|extmetadata|size|mime","iiurlwidth":1000,"generator":"search","gsrsearch":q,"gsrnamespace":6,"gsrlimit":n}
    out = []
    try: j = S.get("https://commons.wikimedia.org/w/api.php", params=p, headers=H, timeout=25).json()
    except Exception as e: print(q, e); return out
    for pg in sorted((j.get("query", {}).get("pages", {}) or {}).values(), key=lambda x: x.get("index", 9)):
        ii = (pg.get("imageinfo") or [{}])[0]; em = ii.get("extmetadata", {})
        if "jpeg" in ii.get("mime", ""): out.append({"t": pg["title"], "u": ii.get("thumburl"), "s": ii.get("descriptionurl"), "l": em.get("LicenseShortName", {}).get("value"), "a": re.sub("<[^>]+>", "", em.get("Artist", {}).get("value", ""))[:60].strip(), "w": ii.get("width"), "h": ii.get("height")})
    return out
def lade(a):
    art, u = a
    try:
        u2 = re.sub(r"/\d+px-", "/250px-", u.split("?")[0]) if art == "C" else u
        r = S.get(u2, headers=H if art == "C" else B, timeout=25)
        im = Image.open(io.BytesIO(r.content)).convert("RGB"); g = im.size; im.thumbnail((134, 92)); return im, g
    except Exception: return None, None
K = {}
for r in L:
    i = r[0]; c = []
    if i in Q: c += commons(Q[i], 7)
    tok = [t for t in re.split(r"\W+", (r[1] + " " + Q.get(i, "")).lower()) if len(t) > 3]
    alt = sorted(O[i]["fotos"], key=lambda f: -sum(t in f["t"].lower() for t in tok))[:10]
    seen = set(); c = [f for f in c + alt if not (f["t"] in seen or seen.add(f["t"]))][:14]
    b = []
    for o in ("roh", "tief"):
        p = f"recherche/{o}/{i}.json"
        if os.path.exists(p): b += json.load(open(p)).get("bilder", [])
    seen = set(); b = [x for x in b if x.get("g") and x["g"][0] >= 560 and .55 < x["g"][0] / max(1, x["g"][1]) < 3 and not (x["u"] in seen or seen.add(x["u"]))]
    def sc(x, rx):
        t = x["u"].split("/", 3)[-1] + " " + (x.get("a") or ""); return 2 * bool(rx.search(t)) - 3 * bool(NEG.search(t))
    s = sorted(b, key=lambda x: -(sc(x, POS) + 2 * (x["w"] == "sauna")))[:16]
    a = [x for x in sorted(b, key=lambda x: -(sc(x, AUS) + (x["w"] == "home"))) if x not in s][:12]
    K[i] = {"C": c, "A": a, "S": s}
json.dump(K, open("recherche/kandidaten.json", "w"), ensure_ascii=False, indent=0)
os.makedirs("/tmp/bogen", exist_ok=True)
ids = [r[0] for r in L]; W = 14
for n in range(0, len(ids), 5):
    im = Image.new("RGB", (W * 136, 5 * 306), "white"); d = ImageDraw.Draw(im)
    jobs = [(i, a, k, x["u"]) for i in ids[n:n+5] for a in "CAS" for k, x in enumerate(K[i][a])]
    with ThreadPoolExecutor(16) as ex: rs = list(ex.map(lambda j: lade((j[1], j[3])), jobs))
    for z, i in enumerate(ids[n:n+5]):
        y = z * 306; d.rectangle([0, y, W * 136, y + 13], fill="#103"); d.text((4, y + 1), i, fill="yellow")
        pos = 0
        for (j, (t, g)) in zip(jobs, rs):
            if j[0] != i or t is None: continue
            x0 = (pos % W) * 136; y0 = y + 14 + (pos // W) * 97
            if pos >= 3 * W: break
            im.paste(t, (x0, y0)); d.rectangle([x0, y0, x0 + 25, y0 + 11], fill={"C":"#060","A":"#048","S":"#800"}[j[1]]); d.text((x0 + 2, y0), f"{j[1]}{j[2]}", fill="white"); pos += 1
    im.save(f"/tmp/bogen/{n//5:02d}.jpg", quality=80); print(n, flush=True)
