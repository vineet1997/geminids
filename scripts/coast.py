"""Split Natural Earth land into small, local map masks."""

import json

import shapely
import shapely.geometry as geom
from data import OUT, fetch, write


def build():
    dest = OUT / "coast"
    dest.mkdir(exist_ok=True)
    land = json.loads(
        fetch(
            "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson",
            "land.geojson",
        )
    )
    shapes = [
        poly.simplify(0.003)
        for feature in land["features"]
        for poly in shapely.get_parts(geom.shape(feature["geometry"]))
    ]
    tree = shapely.STRtree(shapes)
    for x in range(18):
        for y in range(8):
            lon, lat = x * 20 - 180, y * 20 - 80
            bounds = geom.box(lon, lat, lon + 20, lat + 20)
            rings = []
            for i in sorted(tree.query(bounds)):
                for piece in shapely.get_parts(shapes[i].intersection(bounds)):
                    if piece.geom_type == "Polygon":
                        for ring in [piece.exterior, *piece.interiors]:
                            rings.append(
                                [
                                    [round((a - lon) * 1000), round((b - lat) * 1000)]
                                    for a, b in ring.coords
                                ]
                            )
            write(dest / f"{x}-{y}.json", rings)


if __name__ == "__main__":
    build()
