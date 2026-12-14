"""Publish versioned 5° tiles for the same 60 hours as the city forecast."""

import datetime as dt
import gzip
import hashlib
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from data import CACHE, decode, decoder, fetch, inventory, range_for, sky_magnitude, url
from world import FIELDS, HOURS, ROOT

BUCKET = "geminids-tiles"
CELLS = [(x, y) for x in range(1, 73) for y in range(1, 29)]


def grid(values, origin, missing):
    # South to north from -65 through +75 inclusive, repeating -180 at +180.
    rows = values[620:59:-1]
    if np.any(rows == missing):
        raise ValueError("Incomplete grid")
    return np.roll(rows, 720 if origin == 0 else 0, axis=1)[:, np.arange(1441) % 1440]


def source(meta):
    start = dt.datetime.fromisoformat(meta["start"])
    runs = {k: dt.datetime.fromisoformat(v) for k, v in meta["runs"].items()}
    leads = {k: int((start - r).total_seconds() / 3600) for k, r in runs.items()}
    assert meta["hours"] == HOURS and start.hour % 3 == 0

    def index(task):
        k, t = task
        inventory(k, runs[k], leads[k] + t)

    def read(task):
        field, t = task
        kind = field if field in ("ifs", "aod") else "gfs"
        run, h = runs[kind], leads[kind] + t
        key = f"tile-{field}-{run:%Y%m%d%H}-{h}.npy"
        if (CACHE / key).exists():
            return np.load(CACHE / key, mmap_mode="r")
        span = range_for(inventory(kind, run, h), field, h)
        raw = fetch(url(kind, run, h), span=span)
        with decoder:
            decode(raw, field, run, h, key, grid)
        return np.load(CACHE / key, mmap_mode="r")

    with ThreadPoolExecutor(8) as pool:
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
            for f in FIELDS
            for t in (range(0, HOURS + 1, 3) if f in ("ifs", "aod") else range(HOURS))
        ]
        return dict(zip(tasks, pool.map(read, tasks)))


def quantize(values):
    result = np.empty((HOURS, 561, 1441, 6), dtype="<u2")
    for t in range(HOURS):
        p = t // 3 * 3
        w = (t - p) / 3

        def interp(f, p=p, w=w):
            return values[f, p] * (1 - w) + values[f, p + 3] * w

        for i, field in enumerate(
            (
                values["cloud", t].clip(0, 100) * 10,
                (values["temp", t] + 100) * 10,
                values["rh", t].clip(0, 100) * 10,
                values["vis", t] / 10,
                interp("aod") * 1000,
                interp("ifs").clip(0, 100) * 10,
            )
        ):
            result[t, :, :, i] = np.rint(field)
    return result


def weather_tile(data, xy):
    x, y = ((v - 1) * 20 for v in xy)
    return data[:, y : y + 21, x : x + 21, :].tobytes()


def atlas_tile(xy):
    mag, _ = sky_magnitude(xy)
    return np.rint((mag - 10) * 20).astype("u1").tobytes()


def publish(client, prefix, generate):
    # Commit the checksum directory last. A partial upload is never a snapshot.
    def put(key, raw, mime="application/octet-stream"):
        client.put_object(
            Bucket=BUCKET,
            Key=prefix + "/" + key,
            Body=gzip.compress(raw, compresslevel=4, mtime=0),
            ContentEncoding="gzip",
            ContentType=mime,
            CacheControl="public, max-age=31536000, immutable",
        )

    def upload(xy):
        key = f"{xy[0]}-{xy[1]}"
        raw = generate(xy)
        put(key + ".bin", raw)
        return key, hashlib.sha256(raw).hexdigest()

    checks = {}
    with ThreadPoolExecutor(16) as pool:
        for key, digest in pool.map(upload, CELLS):
            checks[key] = digest
            if len(checks) % 250 == 0:
                print(prefix, len(checks), flush=True)
    put(
        "index.json",
        json.dumps(checks, separators=(",", ":")).encode(),
        "application/json",
    )
    print("Published", prefix, len(checks), flush=True)


def main():
    import boto3
    from botocore.config import Config

    client = boto3.client(
        "s3",
        region_name="auto",
        endpoint_url=f"https://{os.environ['R2_ACCOUNT']}.r2.cloudflarestorage.com",
        config=Config(
            signature_version="s3v4",
            max_pool_connections=24,
            retries={"max_attempts": 7},
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )
    if "sky" in sys.argv:
        publish(client, "v1/sky-2025", atlas_tile)
    if "weather" in sys.argv:
        meta = json.loads((ROOT / "forecast.json").read_bytes())
        version = "-".join(
            dt.datetime.fromisoformat(d).strftime("%Y%m%d%H")
            for d in [meta["start"], *(meta["runs"][k] for k in ("gfs", "aod", "ifs"))]
        )
        prefix = "v1/" + version
        if client.list_objects_v2(Bucket=BUCKET, Prefix=prefix + "/index.json")[
            "KeyCount"
        ]:
            print("Already published", prefix)
            return
        print("Building", prefix, flush=True)
        data = quantize(source(meta))
        publish(client, prefix, lambda xy: weather_tile(data, xy))


if __name__ == "__main__":
    main()
