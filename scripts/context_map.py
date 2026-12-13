"""Build local geographic context without sending a visitor's pin to a map service."""
import json

import shapely as geo

from data import OUT, fetch, write

bounds = geo.box(64, 4, 101, 41)
names = json.loads((OUT / 'cities.json').read_text(encoding='utf8'))
directory = OUT / 'context'
directory.mkdir(exist_ok=True)


def vectors(layer):
    url = f'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_{layer}.geojson'
    rows = json.loads(fetch(url, layer + '.geojson'))['features']
    lines = []
    for row in rows:
        if not row['geometry']:
            continue
        shape = geo.from_geojson(json.dumps(row['geometry']))
        if not bounds.intersects(shape):
            continue
        if layer == 'land':
            shape = shape.boundary
        if layer == 'roads' and row['properties'].get('featurecla') != 'Road':
            continue
        lines.append(shape.simplify(0.0015))
    return geo.STRtree(lines)


def pieces(tree, region):
    paths = []
    for k in sorted(tree.query(region)):
        clipped = tree.geometries[k].intersection(region)
        for line in geo.get_parts(clipped):
            if line.geom_type == 'LineString' and line.length > 0.002:
                paths.append([[round(x, 4), round(y, 4)] for x,y in line.coords])
    return paths


layers = {k: vectors(v) for k,v in [('roads','roads'),('rivers','rivers_lake_centerlines'),('coast','land')]}
for j in range(14):
    for i in range(14):
        x, y = 65 + i * 2.5, 40 - j * 2.5
        box = geo.box(x - .5, y - 3, x + 3, y + .5)
        places = [p for p in names if x-.5 <= p[2] <= x+3 and y-3 <= p[1] <= y+.5]
        write(directory / f'{i}-{j}.json', dict(places=places, **{k: pieces(v, box) for k,v in layers.items()}))
