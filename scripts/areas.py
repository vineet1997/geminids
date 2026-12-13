"""India-only public locality anchors for the automatic comparison."""
import zipfile

from data import OUT, CACHE, write


def area_index():
    # Additional rural localities already included in the manual catalogue.
    rural = {"10167887": ("Deota", 27.812, 76.759),
             "9915866": ("Patan Kalan", 28.053, 76.85)}
    sites = {}
    with zipfile.ZipFile(CACHE / "IN.zip") as z:
        for line in z.open("IN.txt"):
            row = line.decode().rstrip("\n").split("\t")
            if row[6] != "P" or row[8] != "IN" or row[7] not in {
                "PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPLC"
            }:
                continue
            identifier, name = row[0], row[2] or row[1]
            lat, lon = round(float(row[4]), 4), round(float(row[5]), 4)
            if identifier in rural:
                n, y, x = rural[identifier]
                assert name == n and max(abs(lat-y), abs(lon-x)) < .04
                lat, lon = y, x
            elif int(row[14]) < 3000 and not row[7].startswith("PPLA"):
                continue
            if name and 5 <= lat <= 40 and 65 <= lon <= 100:
                sites[identifier] = [identifier, name, lat, lon]
    write(OUT / "india.json", list(sites.values()))
    print(len(sites), "verified India locality IDs")


if __name__ == "__main__":
    area_index()
