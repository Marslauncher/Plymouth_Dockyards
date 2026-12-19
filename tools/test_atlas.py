#!/usr/bin/env python3
"""Browser and export checks. Requires Playwright for Python and a Chromium installation."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlsplit
import argparse,csv,json,xml.etree.ElementTree as ET,os,threading,http.server
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--chromium',help='Optional path to a Chromium or Chrome for Testing executable')
args=parser.parse_args()
root=Path(__file__).resolve().parents[1]
os.chdir(root)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=srv.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(srv.server_port)+'/'
rows=json.loads(Path('data/ownership.json').read_text());places=json.loads(Path('data/places.geojson').read_text())['features']
ns={'k':'http://www.opengis.net/kml/2.2'}
marks=ET.parse('data/Plymouth_Dockyards.kml').findall('.//k:Placemark',ns)
assert {m.get('id') for m in marks}=={p['id'] for p in places} and len(rows)==50 and len(marks)==41
for p in places:
 m=next(o for o in marks if o.get('id')==p['id']);assert list(map(float,m.findtext('k:Point/k:coordinates',namespaces=ns).split(',')[:2]))==p['geometry']['coordinates']
 assert all(p['id'] in next(r for r in rows if r['id']==rid)['places'] for rid in p['properties']['records'])
assert len(list(csv.DictReader(Path('data/ownership.csv').open(encoding='utf-8-sig'))))==50
print('GIS exports verified across all records, location links and coordinates.',flush=True)
errors=[]; external=set()
def connect(p):
 p.on('pageerror',lambda err:errors.append(str(err)))
 p.on('request',lambda req: external.add(req.url) if urlsplit(req.url).scheme in ('http','https') and urlsplit(req.url).hostname!='127.0.0.1' else None)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 c=b.new_context(viewport={'width':1340,'height':870},color_scheme='light')
 p=c.new_page();connect(p);p.goto(base);p.evaluate('document.fonts.ready.then(()=>true)')
 assert p.locator('.place-row').count()==41 and 1<p.locator('.place-icon').count()<41
 assert p.locator('html').get_attribute('data-effective')=='light'
 assert p.evaluate("document.fonts.check('20px Newsreader') && document.fonts.check('16px \"DM Sans\"')")
 p.locator('#theme-open').click();p.locator('button[data-mode=dark]').click();p.reload()
 assert p.locator('html').get_attribute('data-effective')=='dark'
 p.locator('#theme-open').click();p.locator('button[data-mode=light]').click()
 p.keyboard.press('/');assert p.locator('#search').evaluate("e=>e===document.activeElement")
 p.locator('#search').fill('zzzzz');assert p.locator('.place-row').count()==0 and p.get_by_text('No matching locations').is_visible()
 p.locator('#clear').click()
 p.locator('#country').select_option('Kuwait');assert p.locator('.place-row').count()==1
 p.locator('#interest').select_option('Property rights');assert p.locator('.place-row').count()==0
 p.locator('#interest').select_option('Investment');assert p.locator('.place-row').count()==1
 p.locator('[data-pick=millbay]').first.click();assert p.locator('.detail-head h2').inner_text().startswith('Millbay') and len(p.locator('.detail-body .record').all())==2
 p.locator('#clear').click();p.locator('#area').select_option('Royal William Yard');assert p.locator('.place-row').count()==7
 p.locator('[data-pick=melville]').first.click();assert 'Melville' in p.locator('.detail-head h2').inner_text()
 p.locator('#clear').click();p.locator('#layers-open').click();p.locator('#colour-by').select_option('country')
 assert p.locator('.country-symbol').count()>0 and p.locator('.country-legend button').count()==11
 p.locator('#toggle-markers').uncheck();assert p.locator('.place-icon').count()==0
 p.locator('#toggle-markers').check();p.locator('#toggle-labels').uncheck();assert p.locator('.label-icon').count()==0
 p.locator('#toggle-labels').check();p.locator('#toggle-roads').uncheck();p.locator('#toggle-roads').check()
 p.keyboard.press('Escape');p.locator('#expand').click();assert p.locator('.map-panel.expanded').count()==1
 p.keyboard.press('Escape');assert p.locator('.map-panel.expanded').count()==0
 p.locator('nav [data-nav=countries]').click();assert p.locator('.country-card').count()==11
 p.locator('.country-card[data-country=Australia]').click();p.locator('#interest').select_option('Proposed investment');assert p.locator('.place-row').count()==1
 p.locator('nav [data-nav=register]').click();assert p.locator('#register-view tbody tr').count()==1 and 'IFM' in p.locator('#register-view tbody').inner_text()
 p.locator('#clear').click();assert p.locator('#register-view tbody tr').count()==50
 p.locator('#register-view [data-record=herit-05][data-pick=brewhouse]').click();assert p.locator('details[open] summary').first.inner_text().startswith('Clarence')
 p.go_back();assert p.locator('#register-view').is_visible()
 p.locator('nav [data-nav=sources]').click();assert len(p.locator('#sources-view a[download]').all())==4
 for a in p.locator('#sources-view a[download]').all():assert p.request.get(base+a.get_attribute('href')).status==200
 for x in places:
  p.goto(base+'?place='+x['id']);assert p.locator('.detail-head h2').inner_text()==x['properties']['name']
 p.goto(base+'?view=toString&place=invalid');assert p.locator('.place-row').count()==41
 p.goto((root/'index.html').as_uri());assert p.locator('.place-row').count()==41 and p.locator('.place-icon').count()>0
 assert all(x=='loaded' for x in p.evaluate("document.fonts.ready.then(()=>[...document.fonts].map(f=>f.status))"))
 c.close()
 mob=b.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,color_scheme='dark')
 m=mob.new_page();connect(m);m.goto(base);m.evaluate('document.fonts.ready.then(()=>true)')
 assert m.locator('html').get_attribute('data-effective')=='dark' and m.evaluate('document.documentElement.scrollWidth <= innerWidth')
 m.locator('#search').fill('Mayflower');assert m.locator('.place-row').count()>=1
 m.locator('.place-row[data-pick=mayflower]').click();assert m.locator('#map-picked').is_visible()
 m.locator('#map-picked').click();assert m.locator('.detail-head h2').inner_text()=='Mayflower Marina'
 m.locator('#theme-open').click();m.locator('button[data-mode=light]').click();assert m.locator('html').get_attribute('data-effective')=='light'
 m.locator('nav [data-nav=register]').click();assert m.evaluate('document.documentElement.scrollWidth <= innerWidth')
 mob.close();b.close()
srv.shutdown()
assert not errors,errors
assert not external,external
print('Browser: desktop and mobile, dark/light/device, all place deep links, intersecting filters, layers, history, register, downloads and offline file passed. Zero external asset requests.',flush=True)
