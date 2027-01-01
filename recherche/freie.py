"""Lädt ausgewählte Fotos mit freier Lizenz von Wikimedia Commons (für die App, mit Nachweis)."""
import io, json, re, time, os, requests
from PIL import Image
H = {"User-Agent": "ThermenApp/1.0 (https://github.com/steph770/Thermen; kontakt ueber GitHub)"}
K = json.load(open("recherche/kandidaten.json"))
W = """gmuend 0|roemertherme 0|stmartins 0|sonnentherme 0|avita 0 1 2|blumau 2 3 4 7|loipersdorf 0 4 2 3 1|koeflach 0 1 3|aussee 0 1|fohnsdorf 0 1 2 3|leoben 0 1 2|schallerbach 0 1 2|hall 0|geinberg 1 2 0|amade 0 1|felsentherme 0 7 1 3|alpentherme 0 1|kaprun 0|warmbad 1 6|kathrein 0 1|aquadome 0 1|atoll 0|ehrenberg 0 1|aquacity 0 1 4|aquanova 0 1 2|perchtoldsdorf 1 2 3|raabs 0|wuerflach 3|thermeeins 0 1 3 4|europatherme 0 2 3|birnbach 4|erding 6 7 0|rupertus 0 1|endorf 0 1|aibling 0 1 4|goegging 0 4 1 5|abbach 0|watzmann 0|passau 0 3|prien 0|heviz 0 7|gyor 0 1 2|papa 0|szechenyi 1 3 6|rudas 0 3|lukacs 0 1|aquaworld 0 3|harkany 1 4 6|eger 0 1|miskolctapolca 0 3 5|napfeny 0 1|catez 0 1|olimia 0|rimske 0 1 3|vivat 0|lasko 0|dobrna 0|topolsica 0 1|snovik 0|dolenjske 0|radenci 0 2 7|aqualand 1 2|aquapalace 0 2|losiny 0 1|maximus 0 1 3|trebon 0 1|velkymeder 0 1|kesov 0 3|tatralandia 0 2 4|poprad 0 1|rajecke 0 3 6 8|trencianske 0 5|turcianske 5|besenova 0|kehida 3 5 8"""
os.makedirs("frei", exist_ok=True); out = {}
for z in W.split("|"):
    i, *ks = z.split(); out[i] = []
    for k in map(int, ks):
        if k >= len(K[i]["C"]): continue
        f = K[i]["C"][k]; u = re.sub(r"/\d+px-", "/960px-", f["u"].split("?")[0]); im = None
        for v in range(4):
            r = requests.get(u, headers=H, timeout=40)
            if r.ok:
                im = Image.open(io.BytesIO(r.content)).convert("RGB"); break
            time.sleep(6 * (v + 1))
            if r.status_code in (400, 404): u = f["u"]
        if im is None: print("fehlt", i, k, r.status_code); continue
        im.thumbnail((900, 900)); fn = f"frei/{i}-{k}.jpg"; im.save(fn, quality=74, optimize=True, progressive=True)
        out[i].append({"f": fn, "k": k, **{x: f[x] for x in "tsla"}}); time.sleep(1.0)
    print(i, len(out[i]), flush=True)
json.dump(out, open("recherche/freie.json", "w"), ensure_ascii=False, indent=0)
