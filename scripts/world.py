"""Rolling global city forecast. Reuse the Indian GRIB checks and retain UTC hours."""

import datetime as dt
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from data import (
    CACHE,
    OUT,
    UTC,
    decode,
    decoder,
    fetch,
    inventory,
    range_for,
    url,
    write,
)

ROOT = OUT / "world"
HOURS = 60
SIZE = 256
FIELDS = ["cloud", "temp", "rh", "vis", "aod", "ifs"]


def sampler(cities):
    lat = np.array([c[5] for c in cities])
    lon = np.array([c[6] for c in cities])
    y = (90 - lat) * 4
    j = y.astype(int)
    dy = y - j

    def sample(grid, origin, missing):
        x = ((lon - origin) * 4) % 1440
        i = x.astype(int)
        k = (i + 1) % 1440
        dx = x - i
        a, b, c, d = grid[j, i], grid[j, k], grid[j + 1, i], grid[j + 1, k]
        if any(np.any(v == missing) for v in (a, b, c, d)):
            raise ValueError("Missing meteorological field")
        return (1 - dy) * (a * (1 - dx) + b * dx) + dy * (c * (1 - dx) + d * dx)

    return sample


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def build():
    catalog = (ROOT / "cities.json").read_bytes()
    version = digest(catalog)
    cities = json.loads(catalog)
    sample = sampler(cities)
    now = dt.datetime.now(UTC)
    # Keep a stable start within a cycle and an interpolation endpoint beyond the last hour.
    start = now.replace(hour=now.hour // 3 * 3, minute=0, second=0, microsecond=0)

    def pick(kind):
        run = start - dt.timedelta(hours=3)
        run = run.replace(hour=run.hour // 6 * 6)
        while now - run < dt.timedelta(hours=18):
            lead = int((start - run).total_seconds() / 3600)
            try:
                inventory(kind, run, lead + HOURS, 2)
                return run
            except Exception as e:
                print("Skipping", kind, run, e, flush=True)
            run -= dt.timedelta(hours=6)
        raise RuntimeError("No fresh model for " + kind)

    runs = {k: pick(k) for k in ("gfs", "aod", "ifs")}
    meta = dict(
        catalog=version,
        count=len(cities),
        size=SIZE,
        hours=HOURS,
        start=start.isoformat(),
        runs={k: v.isoformat() for k, v in runs.items()},
    )
    print(meta, flush=True)
    current = ROOT / "forecast.json"
    if current.exists():
        old = json.loads(current.read_bytes())
        if any(meta["runs"][k] < old["runs"][k] for k in runs):
            raise ValueError("Refusing to roll back a model")
        if (
            old["catalog"] == version
            and old["runs"] == meta["runs"]
            and all((ROOT / (key + ".bin")).is_file() for key in old["chunks"])
        ):
            return

    def read(task):
        field, t = task
        kind = field if field in ("ifs", "aod") else "gfs"
        run = runs[kind]
        h = int((start - run).total_seconds() / 3600) + t
        key = f"world-{version[:12]}-{field}-{run:%Y%m%d%H}-{h}.npy"
        if (CACHE / key).exists():
            return np.load(CACHE / key)
        span = range_for(inventory(kind, run, h), field, h)
        raw = fetch(url(kind, run, h), span=span)
        with decoder:
            return decode(raw, field, run, h, key, sample)

    # Preload inventories once so concurrent fields never share a cache writer.
    def index(task):
        k, t = task
        inventory(k, runs[k], int((start - runs[k]).total_seconds() / 3600) + t)

    with ThreadPoolExecutor(6) as pool:
        list(
            pool.map(
                index,
                [
                    (k, t)
                    for k in runs
                    for t in (range(HOURS) if k == "gfs" else range(0, HOURS + 1, 3))
                ],
            )
        )
        tasks = [
            (f, t)
            for t in range(HOURS + 1)
            for f in FIELDS
            if (t % 3 == 0 if f in ("ifs", "aod") else t < HOURS)
        ]
        values = dict(zip(tasks, pool.map(read, tasks)))
    result = np.empty((len(cities), HOURS, 6), dtype="<u2")
    for t in range(HOURS):

        def interp(field):
            p = t // 3 * 3
            w = (t - p) / 3
            return values[field, p] * (1 - w) + values[field, p + 3] * w

        result[:, t, :] = np.rint(
            np.stack(
                [
                    values["cloud", t].clip(0, 100) * 10,
                    (values["temp", t] + 100) * 10,
                    values["rh", t].clip(0, 100) * 10,
                    values["vis", t] / 10,
                    interp("aod") * 1000,
                    interp("ifs").clip(0, 100) * 10,
                ],
                axis=1,
            )
        )
    meta["chunks"] = []
    for i in range(0, len(cities), SIZE):
        raw = result[i : i + SIZE].tobytes()
        key = digest(raw)
        write(ROOT / (key + ".bin"), raw)
        meta["chunks"].append(key)
    write(current, meta)
    for path in ROOT.glob("*.bin"):
        if path.stem not in meta["chunks"]:
            path.unlink()
    print("Published", len(cities), "cities", len(meta["chunks"]), "packets")


if __name__ == "__main__":
    build()
