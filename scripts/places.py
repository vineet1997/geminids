"""Refresh GeoNames place/hotel indexes and a Natural Earth coastline."""

import json
import zipfile

import shapely
from areas import area_index
from data import CACHE, OUT, fetch, stamp, write


def placefile(source):
    name = source + ".zip"
    path = CACHE / name
    if not path.exists():
        fetch("https://download.geonames.org/export/dump/" + name, name)
    with zipfile.ZipFile(path) as z:
        for line in z.open(source + ".txt"):
            row = line.decode().strip().split("\t")
            lat, lon = round(float(row[4]), 4), round(float(row[5]), 4)
            if 5 <= lat <= 40 and 65 <= lon <= 100:
                yield row, lat, lon


places = {}
hotels = {}
for row, lat, lon in placefile("IN"):
    name = row[2] or row[1]
    if row[7] == "HTL" and name.strip():
        hotels[name.lower(), round(lat, 3), round(lon, 3)] = [name, lat, lon, row[0]]
    if row[6] == "P" and (int(row[14]) >= 3000 or row[7].startswith("PPLA")):
        places[row[0]] = [name, lat, lon, int(row[14])]
for row, lat, lon in placefile("cities15000"):
    if row[6] == "P":
        places[row[0]] = [row[2] or row[1], lat, lon, int(row[14])]
area_index()
write(OUT / "cities.json", sorted(places.values(), key=lambda a: -a[3]))
write(OUT / "hotels.json", list(hotels.values()))
print(len(places), len(hotels))
land = json.loads(
    fetch(
        "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson",
        "land.geojson",
    )
)
region = shapely.box(-5, -40, 165, 75)
parts = []
for f in land["features"]:
    s = shapely.from_geojson(json.dumps(f["geometry"]))
    if not region.intersects(s):
        continue
    p = shapely.intersection(shapely.make_valid(s), region)
    for g in shapely.get_parts(p):
        local = g.intersects(shapely.box(64, 4, 101, 41))
        if g.area > (0.00001 if local else 0.03):
            parts.append(
                [
                    [round(x, 4), round(y, 4)]
                    for x, y in g.simplify(0.002 if local else 0.04).exterior.coords
                ]
            )
write(OUT / "land.json", parts)
write(
    OUT / "places.json",
    {"hotels": len(hotels), "cities": len(places), "generated": stamp()},
)
