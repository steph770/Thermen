import sys, re, json, time
sys.path.insert(0,"recherche")
from lesen import *
s=sess(); urls=set()
def sm(u,t=0):
    try: x=s.get(u,timeout=30).text
    except Exception as e: print(u,e); return
    for l in re.findall(r"<loc>\s*([^<\s]+)",x):
        if l.endswith(".xml") and t<2: sm(l,t+1)
        elif "/de/establishments/" in l: urls.add(l)
for l in ("https://saunologist.com/sitemap.xml","https://saunologist.com/sitemap_index.xml","https://saunologist.com/sitemap-index.xml"): sm(l)
json.dump(sorted(urls),open("recherche/saunologist_urls.json","w"),indent=0)
print(len(urls))
