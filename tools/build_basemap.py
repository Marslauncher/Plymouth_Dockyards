#!/usr/bin/env python3
"""Build the local cartographic backdrop from the OS VectorMap District SX shapefile zip.
Requires GDAL's Python bindings and pyproj. No geocoding or online map rendering.
"""
import argparse
import json
import zipfile
from pathlib import Path
from osgeo import ogr
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
TRANSFORM = Transformer.from_crs(27700, 4326, always_xy=True)
EXTENT = (238500, 48200, 256500, 59700)
PUBLIC_YARD = (245869, 53395, 246383, 53717)
STREET_CONTEXT = (246100, 53600, 248850, 56000)


def box(bounds):
    x1, y1, x2, y2 = bounds
    return ogr.CreateGeometryFromWkt(
        f"POLYGON (({x1} {y1}, {x2} {y1}, {x2} {y2}, {x1} {y2}, {x1} {y1}))"
    )


def coordinates(geom):
    if geom.GetPointCount():
        ll = [TRANSFORM.transform(p[0], p[1]) for p in geom.GetPoints()]
        return [[round(x, 5), round(y, 5)] for x, y in ll]
    return [coordinates(geom.GetGeometryRef(i)) for i in range(geom.GetGeometryCount())]


def collect(geom, result, kind):
    if geom.IsEmpty():
        return
    if geom.GetGeometryName() == kind:
        result.append(coordinates(geom))
    elif geom.GetGeometryName() in ('GEOMETRYCOLLECTION', 'MULTIPOLYGON', 'MULTILINESTRING'):
        for i in range(geom.GetGeometryCount()):
            collect(geom.GetGeometryRef(i), result, kind)


def build(archive):
    ogr.UseExceptions()
    groups = {k: [] for k in ('water', 'intertidal', 'lake', 'wood', 'minor', 'main', 'street', 'building')}
    clipping = box(EXTENT)
    yard = box(PUBLIC_YARD)
    streets = box(STREET_CONTEXT)
    rules = {'TidalWater': ('water', 4), 'Foreshore': ('intertidal', 3),
             'SurfaceWater_Area': ('lake', 4), 'Woodland': ('wood', 6),
             'Building': ('building', 1), 'Road': ('main', 3)}
    with zipfile.ZipFile(archive) as z:
        for name, (default, tolerance) in rules.items():
            layer_path = next(n for n in z.namelist() if n.endswith('_' + name + '.shp'))
            data = ogr.Open('/vsizip/' + str(archive.resolve()) + '/' + layer_path)
            layer = data.GetLayer()
            layer.SetSpatialFilter(yard if name == 'Building' else clipping)
            for feature in layer:
                geom = feature.GetGeometryRef()
                group, clip = default, clipping
                if name == 'Woodland' and geom.Area() < 3800:
                    continue
                if name == 'Building':
                    clip = yard
                if name == 'Road':
                    klass = feature['CLASSIFICA'] or ''
                    if klass.startswith(('A Road', 'B Road', 'Primary Road', 'Motorway')):
                        group = 'main'
                    elif klass.startswith('Minor Road'):
                        group = 'minor'
                    elif klass == 'Local Street' and geom.Intersects(streets):
                        group, clip = 'street', streets
                    else:
                        continue
                part = geom.Intersection(clip)
                if part and not part.IsEmpty():
                    part = part.SimplifyPreserveTopology(tolerance)
                    collect(part, groups[group], 'LINESTRING' if name == 'Road' else 'POLYGON')
    payload = {'layers': groups}
    west, south = TRANSFORM.transform(EXTENT[0], EXTENT[1])
    east, north = TRANSFORM.transform(EXTENT[2], EXTENT[3])
    payload['bounds'] = [[round(south, 5), round(west, 5)], [round(north, 5), round(east, 5)]]
    # GeoJSON order (longitude, latitude) for the paths. Leaflet view bounds use latitude first.
    out = ROOT / 'assets' / 'basemap.js'
    out.write_text('window.PLY_BASE=' + json.dumps(payload, separators=(',', ':')) + ';\n')
    print(', '.join(f'{k}: {len(v)}' for k, v in groups.items()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    build(parser.parse_args().archive)
