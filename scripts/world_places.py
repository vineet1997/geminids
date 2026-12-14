"""One-time city catalogue. Store scalar zenith estimates only, never the world raster."""

import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import json
from data import OUT, CACHE, fetch, write, sky_magnitude


def build():
    base = "https://download.geonames.org/export/dump/"
    fetch(base + "cities15000.zip", "cities15000.zip")
    regions = {
        row[0]: row[1]
        for row in (
            s.split("\t")
            for s in fetch(base + "admin1CodesASCII.txt", "admin1CodesASCII.txt")
            .decode()
            .splitlines()
        )
    }
    tiles = defaultdict(list)
    with zipfile.ZipFile(CACHE / "cities15000.zip") as z:
        for line in z.open("cities15000.txt"):
            c = line.decode().split("\t")
            lat, lon = float(c[4]), float(c[5])
            if (
                c[6] != "P"
                or c[8] == "IN"
                or not -65 <= lat < 75
                or not -180 <= lon < 180
            ):
                continue
            assert c[17] and c[0].isdigit()
            x, y = int((lon + 180) * 120), int((lat + 65) * 120)
            region = regions.get(c[8] + "." + c[10], c[10])
            row = [
                int(c[0]),
                c[1],
                c[2] if c[2] != c[1] else "",
                c[8],
                region,
                lat,
                lon,
                c[17],
                int(c[14]),
            ]
            tiles[x // 600 + 1, y // 600 + 1].append((row, x % 600, y % 600))

    def sample(tile):
        mag, _ = sky_magnitude(tile)
        return [row + [round(float(mag[y, x]), 2)] for row, x, y in tiles[tile]]

    print(len(tiles), "occupied tiles", flush=True)
    rows = []
    with ThreadPoolExecutor(5) as pool:
        for i, group in enumerate(pool.map(sample, sorted(tiles))):
            rows.extend(group)
            if i % 50 == 0:
                print(i, len(rows), flush=True)
    rows.sort(key=lambda r: (-r[8], r[0]))
    assert len(rows) > 28000 and len(set(r[0] for r in rows)) == len(rows)
    path = OUT / "world"
    path.mkdir(exist_ok=True)
    write(path / "cities.json", rows)
    # The full atlas keeps neighbouring cities. The guide must never route
    # those same entries through the Indian clock and destination search.
    foreign = {(c[2] or c[1], round(c[5], 4), round(c[6], 4)) for c in rows}
    local = json.loads((OUT / "cities.json").read_bytes())
    write(path / "india.json", [c for c in local if tuple(c[:3]) not in foreign])
    print(len(rows), "cities")


if __name__ == "__main__":
    build()
