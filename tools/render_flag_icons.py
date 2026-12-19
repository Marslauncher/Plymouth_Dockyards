#!/usr/bin/env python3
"""Regenerate the small PNG markers for Google Earth. Requires Inkscape."""
from pathlib import Path
import json
import re
import subprocess
import tempfile
from html import escape
from build_atlas import DATA, ROOT, COUNTRY_CODES, add_ownership, extract_register, ownership_icon, percent

ART = ROOT / 'assets' / 'vendor' / 'circle-flags'
DEST = DATA / 'marker-icons'


def flag(code, x, y, diameter, index):
    content = (ART / (code + '.svg')).read_text()
    inner = re.search(r'<svg\b[^>]*>(.*)</svg>', content, re.S).group(1)
    for ident in set(re.findall(r'\bid="([^"]+)"', inner)):
        new_id = f'flag{index}-{ident}'
        inner = inner.replace(f'id="{ident}"', f'id="{new_id}"').replace(f'#{ident})', f'#{new_id})')
    radius = diameter / 2
    return (f'<circle cx="{x+radius}" cy="{y+radius}" r="{radius+2}" fill="white" stroke="#29424a"/>'
            f'<svg x="{x}" y="{y}" width="{diameter}" height="{diameter}" viewBox="0 0 512 512">{inner}</svg>')


def draw(links, profile):
    codes = [COUNTRY_CODES[c] for c in links if c in COUNTRY_CODES]
    if profile:
        for part in profile['portions']:
            code = COUNTRY_CODES.get(part['country'])
            if code and code not in codes:
                codes.append(code)
    # The main title or business holder takes the first position in the symbol.
    if 'gb' in codes:
        codes = ['gb'] + [c for c in codes if c != 'gb']
    count = len(codes)
    diameter = min(75, 106 / (1 + max(0, count-1) * .62))
    step = diameter * .62
    x = (116 - diameter - max(0, count - 1) * step) / 2
    y = (69 if profile else 95) / 2 - diameter / 2
    artwork = ''
    for i, code in enumerate(codes):
        artwork += flag(code, x + i*step, y, diameter, i)
    if not codes:
        artwork = '<circle cx="58" cy="47" r="29" fill="#f5f2e9" stroke="#596a6c" stroke-width="3" stroke-dasharray="5 4"/><text x="58" y="59" font-size="38" fill="#36494c">?</text>'
    if profile:
        part = profile['portions'][0]
        label = COUNTRY_CODES[part['country']].upper() + ' ' + percent(part['bps'])
        artwork += '<rect x="2" y="62" width="112" height="31" rx="12" fill="#193942" stroke="white" stroke-width="2"/>'
        artwork += f'<text x="58" y="84" font-size="19" fill="white">{escape(label)}</text>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 116 96" font-family="DejaVu Sans, sans-serif" font-weight="bold" text-anchor="middle">{artwork}</svg>'


def main():
    profiles = json.loads((DATA / 'share-disclosures.json').read_text())
    rows = extract_register()
    add_ownership(rows, profiles)
    lookup = {row['id']: row for row in rows}
    features = json.loads((DATA / 'places.geojson').read_text())['features']
    seen = set()
    DEST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for feature in features:
            ids = feature['properties']['records']
            links = {c: roles for rid in ids for c, roles in lookup[rid]['ownership_links'].items()}
            groups = [k for k in profiles if any(k in lookup[r].get('share_profiles', []) for r in ids)]
            key = ownership_icon(links, groups)
            if key in seen:
                continue
            seen.add(key)
            svg = Path(tmp) / (key + '.svg')
            svg.write_text(draw(links, profiles[groups[0]] if groups else None))
            subprocess.run(['inkscape', str(svg), '--export-type=png', '--export-width=174',
                            '--export-filename=' + str(DEST / (key + '.png'))], check=True, stdout=subprocess.DEVNULL)
    print(f'{len(seen)} Google Earth marker styles generated.')


if __name__ == '__main__':
    main()
