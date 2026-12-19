#!/usr/bin/env python3
"""Rebuild the offline application data, property overlays and evidence spreadsheet."""
import csv
import html
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
EDITION = '2026-12-19'
TYPE = {
    'P': 'Property rights', 'I': 'Investment', 'O': 'Operation or occupation',
    'G': 'Group structure', 'D': 'Development', 'A': 'Proposed investment',
}
# Each code belongs to a specific country in the same order as the register.
# This keeps a US shareholder or parent from becoming a UK freeholder in a filter.
ROLES = {
    'dev': ['PO','I/G','PO','P','P','P/I/I','P','P','P','P','O','D'],
    'port': ['PO/G/I/I/I/I','PO/I','P','PD/I','PO','PO','P','PO/G/G','P','P/G',
             'P','P','P'],
    'abps': ['I','I','I','I','I','A/A'],
    'herit': ['P','P','P','P','P','P/I/I'],
    'civil': ['O','PO/I','PO','OI','PO','O','P','O','O','PO'],
    'ten': ['O/G','O/O','O'],
}


def strip(markup):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', markup)).split())


def tag_value(row, pattern):
    match = re.search(pattern, row, re.S)
    if not match:
        raise ValueError(pattern)
    return strip(match.group(1))


def extract_register():
    text = (ROOT / 'Plymouth_Dockyard_Ownership.html').read_text()
    records = []
    for area, body in re.findall(r'<section[^>]*\bid="([^"]+)"[^>]*>(.*?)</section>', text, re.S):
        if area not in ROLES:
            continue
        group = tag_value(body, r'<h2[^>]*>(.*?)</h2>')
        rows = re.findall(r'<tr\s+data-countries="([^"]+)"[^>]*>(.*?)</tr>', body, re.S)
        assert len(rows) == len(ROLES[area]), area
        for index, (country_attr, row) in enumerate(rows):
            key = f'{area}-{index + 1:02d}'
            countries = html.unescape(country_attr).split('|')
            roles = ROLES[area][index].split('/')
            assert len(countries) == len(roles), key
            links = [{'label': strip(name), 'url': html.unescape(url)}
                     for url, name in re.findall(r'<a\s+href="([^"]+)"[^>]*>(.*?)</a>', row, re.S)]
            for item in links:
                assert item['url'].startswith(('https://', 'http://')), item
            records.append(dict(id=key, group=group, name=tag_value(row,r'class="entry-name">(.*?)</span>'),
                                title=tag_value(row,r'class="type">(.*?)</span>'),
                                holder=tag_value(row,r'<strong>(.*?)</strong>'),
                                description=tag_value(row,r'class="place">(.*?)</span>'),
                                evidence=tag_value(row,r'<td data-col="Evidence and qualifications">(.*?)</td>'),
                                interests={c:[TYPE[t] for t in codes] for c,codes in zip(countries,roles)},
                                sources=links))
    return records


def json_write(path, obj):
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + '\n')


def kml_export(features, by_id):
    ns = 'http://www.opengis.net/kml/2.2'
    ET.register_namespace('', ns)
    def node(parent, tag, value=None, **attrs):
        el = ET.SubElement(parent, '{%s}%s' % (ns, tag), attrs)
        if value is not None:
            el.text = str(value)
        return el
    top=ET.Element('{%s}kml'%ns)
    doc=node(top,'Document')
    node(doc,'name','Plymouth Dockyards · waterfront ownership')
    node(doc,'description','Locations associated with the 19 December 2026 ownership register. Points represent buildings, sites or neighbourhoods. See each location method.')
    palette={'Ports & wharves':'ff5671ad','Marinas & boatyards':'ff7b7360','Historic estate':'ff4564a8',
             'Workshops & offices':'ff637c43','District':'ff887564'}
    for i,(category,color) in enumerate(palette.items()):
        style=node(doc,'Style',id='site'+str(i))
        icon=node(style,'IconStyle');node(icon,'color',color);node(icon,'scale','0.9')
    folders={}
    for f in features:
        prop=f['properties']; area=prop['area']
        if area not in folders:
            folders[area]=node(doc,'Folder');node(folders[area],'name',area)
        mark=node(folders[area],'Placemark',id=prop['id'])
        node(mark,'name',prop['name'])
        node(mark,'styleUrl','#site'+str(list(palette).index(prop['kind'])))
        info=[prop['precision']+' · '+prop['area'],prop['method'],'']
        for rid in prop['records']:
            r=by_id[rid]
            info.extend([r['name']+' — '+r['title'],r['holder'],r['description'],''])
        info.append('Open atlas: https://marslauncher.github.io/Plymouth_Dockyards/?place='+prop['id'])
        info.extend(s['url'] for s in prop['sources'])
        node(mark,'description','\n'.join(info))
        ex=node(mark,'ExtendedData')
        for k in ['precision','method','countries','record_ids']:
            val=prop['records'] if k=='record_ids' else prop[k]
            data=node(ex,'Data',name=k);node(data,'value',' | '.join(val) if isinstance(val,list) else val)
        point=node(mark,'Point');node(point,'coordinates',','.join(str(x) for x in f['geometry']['coordinates'])+',0')
    ET.indent(top, space='  ')
    ET.ElementTree(top).write(DATA / 'Plymouth_Dockyards.kml', encoding='utf-8', xml_declaration=True)


def main():
    collection=json.loads((DATA / 'places.geojson').read_text())
    features=collection['features']; records=extract_register(); by_id={r['id']:r for r in records}
    ids=[f['properties']['id'] for f in features]
    assert len(ids)==len(set(ids))
    linked={rid for f in features for rid in f['properties']['records']}
    assert set(by_id)==linked and len(by_id)==50
    for f in features:
        p=f['properties']
        lon,lat=f['geometry']['coordinates']
        assert -4.21<lon<-4.08 and 50.34<lat<50.39
        assert p['sources'] and p['precision'] in {'Building','Site','Approximate','District'}
        p['countries']=sorted({c for rid in p['records'] for c in by_id[rid]['interests']})
        p['interest_types']=sorted({v for rid in p['records'] for vs in by_id[rid]['interests'].values() for v in vs})
        for rid in p['records']:
            by_id[rid].setdefault('places', []).append(p['id'])
    json_write(DATA / 'places.geojson',collection)
    json_write(DATA / 'ownership.json',records)
    with (DATA / 'ownership.csv').open('w',newline='',encoding='utf-8-sig') as out:
        w=csv.writer(out)
        w.writerow(['ID','Register entry','Interest','Holder','Country / relationship','Evidence','Atlas location IDs','Sources'])
        for r in records:
            w.writerow([r['id'],r['name'],r['title'],r['holder'],
                        ' | '.join(f"{c}: {', '.join(v)}" for c,v in r['interests'].items()),r['evidence'],
                        ' | '.join(r['places']),' | '.join(s['url'] for s in r['sources'])])
    labels={'Stonehouse':[50.3680,-4.1600],'Plymouth':[50.373,-4.141],'Stoke':[50.3808,-4.1640],
            'West Hoe':[50.3623,-4.1475],'Mount Batten':[50.3553,-4.1292],'Oreston':[50.3588,-4.1045],
            'Hamoaze':[50.3662,-4.1835],'Plymouth Sound':[50.3508,-4.1495],
            'Cattewater':[50.3614,-4.1188],'River Plym':[50.3748,-4.1032],'Cremyll':[50.3602,-4.1813],
            'River Tamar':[50.3817,-4.198],'Barbican':[50.3699,-4.1365]}
    payload=dict(edition=EDITION,types=list(TYPE.values()),features=features,records=records,labels=labels)
    (ROOT/'assets'/'catalog.js').write_text('window.PLY_ATLAS='+json.dumps(payload,ensure_ascii=False,separators=(',',':'))+';\n')
    kml_export(features,by_id)
    print(f'{len(records)} records, {len(features)} locations, {sum(len(r["places"]) for r in records)} links')


if __name__=='__main__':
    main()
