"""Build local-only search packs from GeoNames and Natural Earth (10m)."""

import hashlib
import json
import zipfile
from collections import Counter, defaultdict

import numpy as np
import shapely as sh
from data import CACHE, OUT, fetch, write

DEST = OUT / "areas"
BASE = "https://download.geonames.org/export/dump/"
NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_"


def features(layer):
    return json.loads(fetch(NE + layer + ".geojson", layer + ".geojson"))["features"]


def geometry(item):
    return sh.from_geojson(json.dumps(item["geometry"]))


def read_settlements():
    fetch(BASE + "cities500.zip", "cities500.zip")
    regions = {
        c[0]: c[1]
        for c in (
            s.split("\t")
            for s in fetch(BASE + "admin1CodesASCII.txt", "admin1CodesASCII.txt")
            .decode()
            .splitlines()
        )
    }
    records = []
    with zipfile.ZipFile(CACHE / "cities500.zip") as z:
        for line in z.open("cities500.txt"):
            c = line.decode().split("\t")
            lat, lon = float(c[4]), float(c[5])
            if (
                c[6] != "P"
                or c[7] not in ("PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLC")
                or len(c[8]) != 2
                or c[8] == "IN"
                or not c[17]
                or int(c[14]) < 500
                or not -65 <= lat < 75
                or not -180 <= lon < 180
            ):
                continue
            records.append(
                [
                    int(c[0]),
                    c[1],
                    lat,
                    lon,
                    c[8],
                    regions.get(c[8] + "." + c[10], ""),
                    c[17],
                ]
            )
    return records


def near_roads(records):
    roads = [
        geometry(f)
        for f in features("roads")
        if f["properties"].get("featurecla") == "Road"
        and "Ferry" not in str(f["properties"].get("type"))
    ]
    print(len(roads), "roads", flush=True)
    tree = sh.STRtree(roads)
    points = sh.points([(r[3], r[2]) for r in records])
    ids = tree.query(points, predicate="dwithin", distance=0.05)[0]
    return [records[i] for i in np.unique(ids)]


def boundaries():
    shapes, codes = [], []
    for layer in ("admin_0_countries", "lakes"):
        for f in features(layer):
            code = f["properties"].get("ISO_A2_EH", "--") if layer != "lakes" else "~"
            for poly in sh.get_parts(geometry(f)):
                if poly.area < 0.00001:
                    continue
                shapes.append(poly if poly.is_valid else poly.buffer(0))
                codes.append(code)
    return sh.STRtree(shapes), codes


def group(lon, lat):
    return int((lon + 180) // 10), int((lat + 70) // 10)


def cells(tree, codes, ix, iy, rows):
    left, bottom = ix * 10 - 180, iy * 10 - 70
    box = sh.box(left, bottom, left + 10, bottom + 10)
    zone = []
    for idx in sorted(tree.query(box)):
        for geom in sh.get_parts(tree.geometries[idx].intersection(box)):
            if geom.geom_type == "Polygon" and geom.area > 0.000001:
                zone.append((codes[idx], geom))
    if not zone:
        return None
    # Validate settlements against full-resolution boundaries and inland water.
    if rows:
        points = sh.points([(r[3], r[2]) for r in rows])
        owners = defaultdict(set)
        for i, j in (
            sh.STRtree([p for _, p in zone]).query(points, predicate="within").T
        ):
            owners[i].add(zone[j][0])
        rows = [r for i, r in enumerate(rows) if owners[i] == {r[4]}]
    lines = []
    for code, geom in zone:
        simple = geom.simplify(0.0015)
        for ring in [simple.exterior, *simple.interiors]:
            coords = sh.get_coordinates(ring)
            coords = (
                np.rint((coords - [left, bottom]) * 10000)
                .astype(int)
                .flatten()
                .tolist()
            )
            lines.append([code, coords])
    return {"edges": lines, "sites": sorted(rows)}


def build():
    DEST.mkdir(parents=True, exist_ok=True)
    rows = read_settlements()
    print(len(rows), "populated places", flush=True)
    groups = defaultdict(list)
    for r in near_roads(rows):
        groups[group(r[3], r[2])].append(r)
    print(sum(map(len, groups.values())), "near roads", flush=True)
    tree, codes = boundaries()
    manifest = {}
    counts = Counter()
    for x in range(36):
        for y in range(15):
            data = cells(tree, codes, x, y, groups[x, y])
            if not data:
                continue
            key = f"{x}-{y}"
            path = DEST / (key + ".json")
            write(path, data)
            manifest[key] = hashlib.sha256(path.read_bytes()).hexdigest()
            counts.update(r[4] for r in data["sites"])
        if x % 6 == 5:
            print(x, len(manifest), sum(counts.values()), flush=True)
    if sum(counts.values()) < 60000 or len(counts) < 100:
        raise ValueError("Unexpected coverage loss")
    write(DEST / "index.json", manifest)
    print(len(counts), "countries and territories", counts.most_common(14))


if __name__ == "__main__":
    build()
