"""Reproducible public data build. Run at project root using Python 3.12."""

import datetime as dt
import gzip
import io
import json
import sys
import time
from threading import Lock
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import eccodes as ec
import numpy as np
import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "data"
CACHE = ROOT / ".cache"
for d in (OUT, CACHE, OUT / "sky"):
    d.mkdir(exist_ok=True, parents=True)
UTC = dt.UTC


def stamp():
    return dt.datetime.now(UTC).isoformat(timespec="seconds")


def write(path, data):
    if isinstance(data, (list, dict)):
        data = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    if path.exists() and path.read_bytes() == data:
        return
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(data)
    try:
        tmp.replace(path)
    except PermissionError:
        # Some Windows workspaces allow changing the manifest but deny
        # replacing an existing file. Use this fallback only for that small
        # local JSON file. All forecast grids must already be complete.
        if sys.platform != "win32" or path != OUT / "forecast.json":
            raise
        json.loads(data)
        path.write_bytes(data)
        if path.read_bytes() != data:
            raise IOError("Forecast manifest verification failed")
        tmp.unlink(missing_ok=True)


def fetch(url, key=None, span=None, tries=4):
    cache = CACHE / key if key else None
    if cache and cache.exists():
        return cache.read_bytes()
    for i in range(tries):
        try:
            with requests.get(
                url,
                headers={"Range": "bytes=" + span} if span else {},
                timeout=(10, 35),
                stream=True,
            ) as r:
                r.raise_for_status()
                if span and (
                    r.status_code != 206
                    or not r.headers["Content-Range"].startswith("bytes " + span + "/")
                ):
                    raise ValueError(
                        "Incorrect byte range " + str(r.headers.get("Content-Range"))
                    )
                raw = r.content
                if span and (raw[:4] != b"GRIB" or raw[-4:] != b"7777"):
                    raise ValueError("GRIB truncated")
                if cache:
                    write(cache, raw)
                return raw
        except Exception:
            if i + 1 == tries:
                raise
            time.sleep(2**i)


def url(kind, run, h):
    day = run.strftime("%Y%m%d")
    z = run.strftime("%H")
    if kind == "ifs":
        return f"https://storage.googleapis.com/ecmwf-open-data/{day}/{z}z/ifs/0p25/oper/{day}{z}0000-{h}h-oper-fc.grib2"
    if kind == "aod":
        return f"https://noaa-gefs-pds.s3.amazonaws.com/gefs.{day}/{z}/chem/pgrb2ap25/gefs.chem.t{z}z.a2d_0p25.f{h:03}.grib2"
    return f"https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{day}/{z}/atmos/gfs.t{z}z.pgrb2.0p25.f{h:03}"


def inventory(kind, run, h, tries=4):
    key = f"{kind}-{run:%Y%m%d%H}-{h}"
    path = url(kind, run, h)
    raw = fetch(
        path.removesuffix(".grib2") + ".index" if kind == "ifs" else path + ".idx",
        key + ".idx",
        tries=tries,
    )
    return raw.decode().splitlines()


def range_for(lines, field, h):
    if field == "ifs":
        (row,) = [
            a
            for a in map(json.loads, lines)
            if a.get("param") == "tcc" and a.get("levtype") == "sfc"
        ]
        return f"{row['_offset']}-{row['_offset'] + row['_length'] - 1}"
    terms = {
        "aod": [
            ":AOTK:entire atmosphere:",
            ":aerosol=Total aerosol:",
            ">=5.45e-07,<=5.65e-07",
        ],
        "cloud": [":TCDC:entire atmosphere:"],
        "temp": [":TMP:2 m above ground:"],
        "rh": [":RH:2 m above ground:"],
        "vis": [":VIS:surface:"],
    }[field]
    ids = [
        i
        for i, line in enumerate(lines)
        if all(t in line for t in [*terms, f":{h} hour fcst:"])
    ]
    if len(ids) != 1:
        raise ValueError((field, h, ids))
    i = ids[0]
    return lines[i].split(":")[1] + "-" + str(int(lines[i + 1].split(":")[1]) - 1)


decoder = Lock()


def read(task):
    run, h, field = task
    kind = field if field in ("aod", "ifs") else "gfs"
    key = f"{field}-{run:%Y%m%d%H}-{h}.npy"
    if (CACHE / key).exists():
        return np.load(CACHE / key)
    span = range_for(inventory(kind, run, h), field, h)
    raw = fetch(url(kind, run, h), span=span)
    # The Windows ecCodes parser shares state. Keep downloads concurrent.
    with decoder:
        return decode(raw, field, run, h, key)


def decode(raw, field, run, h, key, sample=None):
    g = ec.codes_new_from_message(raw)
    try:

        def get(k):
            return ec.codes_get(g, k)

        assert (
            get("Ni"),
            get("Nj"),
            get("latitudeOfFirstGridPointInDegrees"),
            get("longitudeOfFirstGridPointInDegrees"),
            get("jScansPositively"),
            get("iScansNegatively"),
        ) == (1440, 721, 90, 180 if field == "ifs" else 0, 0, 0)
        assert (
            get("dataDate") == int(run.strftime("%Y%m%d"))
            and get("dataTime") == run.hour * 100
            and get("endStep") == h
        )
        origin = 980 if field == "ifs" else 260
        grid = ec.codes_get_values(g).reshape(721, 1440)
        a = (
            grid[200:341, origin : origin + 141].copy()
            if sample is None
            else sample(
                grid, get("longitudeOfFirstGridPointInDegrees"), get("missingValue")
            )
        )
        assert np.isfinite(a).all() and not np.any(a == get("missingValue"))
        if field == "temp":
            a -= 273.15
        if field == "ifs":
            a *= 100
        bounds = {
            "aod": (0, 30),
            "vis": (0, 200000),
            "temp": (-100, 65),
            "rh": (0, 110),
            "cloud": (0, 101),
            "ifs": (0, 101),
        }
        lo, hi = bounds[field]
        assert lo <= a.min() and a.max() <= hi, (field, a.min(), a.max())
        stream = io.BytesIO()
        np.save(stream, a)
        write(CACHE / key, stream.getvalue())
        print(key, round(a.min(), 2), round(a.max(), 2), flush=True)
        return a
    finally:
        ec.codes_release(g)


def weather():
    now = dt.datetime.now(UTC)
    old = (
        json.loads((OUT / "forecast.json").read_text())
        if (OUT / "forecast.json").exists()
        else {}
    )
    results = []
    with ThreadPoolExecutor(5) as ex:
        for day in [12, 13, 14, 15]:
            prev = next((n for n in old.get("nights", []) if n["day"] == day), None)
            start = dt.datetime(2026, 12, day, 15, tzinfo=UTC)
            if (
                prev
                and "ifs" in prev
                and (OUT / prev["file"]).is_file()
                and now > start + dt.timedelta(hours=8)
            ):
                results.append(prev)
                continue
            latest = min(now, start - dt.timedelta(hours=1))
            latest = latest.replace(
                hour=latest.hour // 6 * 6, minute=0, second=0, microsecond=0
            )

            def pick(kind, latest=latest, start=start):
                for back in range(0, 25, 6):
                    run = latest - dt.timedelta(hours=back)
                    first = int((start - run).total_seconds() / 3600)
                    if first + 9 > 120:
                        continue
                    try:
                        inventory(kind, run, first + 9, 1)
                    except requests.RequestException as error:
                        print(f"Skipping {kind} {run}: {error}")
                        continue
                    return run, first
                raise RuntimeError(f"No complete {kind} forecast cycle for {start}")

            gr, gh = pick("gfs")
            ar, ah = pick("aod")
            er, eh = pick("ifs")
            print(day, gr, ar, er, flush=True)
            if (
                prev
                and "ifs" in prev
                and (
                    prev["gfs"] > gr.isoformat()
                    or prev["aod"] > ar.isoformat()
                    or prev["ifs"] > er.isoformat()
                )
            ):
                print("Retaining newer snapshot")
                results.append(prev)
                continue
            if (
                prev
                and (gr.isoformat(), ar.isoformat(), er.isoformat())
                == (prev["gfs"], prev["aod"], prev.get("ifs"))
                and (OUT / prev["file"]).is_file()
            ):
                results.append(prev)
                continue
            tasks = []
            for h in range(9):
                inventory("gfs", gr, gh + h)
                tasks.extend((gr, gh + h, f) for f in ["cloud", "temp", "rh", "vis"])
                if h % 3 == 0:
                    inventory("aod", ar, ah + h)
                    tasks.append((ar, ah + h, "aod"))
            inventory("aod", ar, ah + 9)
            tasks.append((ar, ah + 9, "aod"))
            tasks.extend((er, eh + h, "ifs") for h in [0, 3, 6, 9])
            vals = dict(zip(tasks, ex.map(read, tasks)))
            frames = []
            for h in range(9):
                c, t, r, v = (
                    vals[gr, gh + h, f] for f in ["cloud", "temp", "rh", "vis"]
                )
                p = h // 3 * 3
                w = (h - p) / 3
                a = (
                    vals[ar, ah + p, "aod"] * (1 - w)
                    + vals[ar, ah + min(9, p + 3), "aod"] * w
                )
                e = vals[er, eh + p, "ifs"] * (1 - w) + vals[er, eh + p + 3, "ifs"] * w
                frames.append(
                    np.stack(
                        [
                            np.clip(c, 0, 100) * 10,
                            (t + 100) * 10,
                            np.clip(r, 0, 100) * 10,
                            v / 10,
                            a * 1000,
                            np.clip(e, 0, 100) * 10,
                        ],
                        axis=-1,
                    )
                )
            data = np.rint(frames).astype("<u2")
            name = f"wx-{day}-{gr:%d%H}-{ar:%d%H}-{er:%d%H}.bin"
            write(OUT / name, data.tobytes())
            results.append(
                {
                    "day": day,
                    "gfs": gr.isoformat(),
                    "aod": ar.isoformat(),
                    "ifs": er.isoformat(),
                    "file": name,
                }
            )
    if old.get("nights") != results:
        write(OUT / "forecast.json", {"generated": stamp(), "nights": results})
    for path in OUT.glob("wx-*.bin"):
        if not any(n["file"] == path.name for n in results):
            path.unlink()


def sky_magnitude(xy):
    x, y = xy
    name = f"binary_tile_{x}_{y}.dat.gz"
    raw = gzip.decompress(
        fetch(
            "https://djlorenz.github.io/astronomy/binary_tiles/2025/" + name,
            "2025-" + name,
        )
    )
    data = np.frombuffer(raw, dtype="i1").astype("i4")
    row = data[1:].reshape(600, 600)
    row[0, 0] += 128 * data[0]
    row[:, 0] = row[:, 0].cumsum()
    ratio = np.expm1(0.0195 * row.cumsum(axis=1)) / 39
    mag = 22 - 2.5 * np.log10(1 + ratio)
    assert mag.min() > 10 and mag.max() <= 22
    return mag, ratio


def sky_tile(xy):
    x, y = xy
    mag, ratio = sky_magnitude(xy)
    write(OUT / "sky" / f"{x}-{y}.bin", np.rint((mag - 10) * 20).astype("u1").tobytes())
    # overview in linear radiance, then convert to magnitude
    means = ratio.reshape(150, 4, 150, 4).mean(axis=(1, 3))
    return np.rint((12 - 2.5 * np.log10(1 + means)) * 20).astype("u1")


def sky():
    with ThreadPoolExecutor(4) as pool:
        tiles = list(
            pool.map(sky_tile, [(x, y) for y in range(15, 22) for x in range(50, 57)])
        )
    overview = np.block([tiles[i : i + 7] for i in range(0, 49, 7)])
    print(overview.shape, overview.min(), overview.max())
    assert overview.shape == (1050, 1050)
    write(OUT / "sky" / "overview.bin", overview.tobytes())


if __name__ == "__main__":
    if "sky" in sys.argv:
        sky()
    if "weather" in sys.argv or len(sys.argv) == 1:
        weather()
