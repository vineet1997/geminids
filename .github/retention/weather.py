"""Only complete dated Geminids forecasts may be retired. Default to inspection."""
import datetime as dt
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen

BUCKET = "geminids-tiles"
TILES = {f"{x}-{y}" for x in range(1, 73) for y in range(1, 29)}
FILES = {k + ".bin" for k in TILES} | {"index.json"}
META = "public/data/world/forecast.json"
LIVE = "https://geminids.vineet.cc/data/world/forecast.json"
ARCHIVE = Path("backup")


def require(check, reason):
    if not check:
        raise RuntimeError(reason)


def dated(name):
    if not re.fullmatch(r"[0-9]{10}(-[0-9]{10}){3}", name):
        return False
    try:
        for part in name.split("-"):
            dt.datetime.strptime(part, "%Y%m%d%H")
        return True
    except ValueError:
        return False


def version(data):
    meta = json.loads(data)
    require(meta["hours"] == 60, "Unexpected weather format")
    fields = [meta["start"]] + [meta["runs"][k] for k in ("gfs", "aod", "ifs")]
    return "-".join(dt.datetime.fromisoformat(d).strftime("%Y%m%d%H") for d in fields)


def active():
    current = version(Path(META).read_bytes())
    for url in [LIVE, "https://raw.githubusercontent.com/vineet1997/geminids/main/" + META]:
        with urlopen(Request(url, headers={"Cache-Control": "no-cache"}), timeout=30) as r:
            require(version(r.read()) == current, f"Forecast mismatch at {url}")
    return current


def inventory(client):
    result = {}
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix="v1/"):
        for obj in page.get("Contents", []):
            folder, _, name = obj["Key"][3:].partition("/")
            result.setdefault(folder, {})[name] = [obj["ETag"], obj["Size"]]
    return result


def choose(groups, current):
    complete = sorted(k for k, files in groups.items() if dated(k)
                      and set(files) == FILES and all(item[1] > 0 for item in files.values()))
    require(current in complete, "Live forecast missing or incomplete")
    older = [k for k in complete if k < current]
    # Spare every current/newer start, including any alternate run for the live start.
    return [k for k in older[:-2] if k[:10] < current[:10]]


def get(client, group, key, files):
    return client.get_object(Bucket=BUCKET, Key=f"v1/{group}/{key}",
                             IfMatch=files[key][0])["Body"].read()


def index(client, group, files):
    body = get(client, group, "index.json", files)
    hashes = json.loads(gzip.decompress(body))
    require(set(hashes) == TILES and all(re.fullmatch("[0-9a-f]{64}", h)
                                        for h in hashes.values()), "Invalid " + group)
    return body, hashes


def plan(client):
    live = active()
    groups = inventory(client)
    remove = choose(groups, live)
    for k, files in groups.items():
        if dated(k) and set(files) == FILES:
            index(client, k, files)
        print("retire" if k in remove else "keep", k, len(files),
              sum(o[1] for o in files.values()), flush=True)
    print("Live", live, "retire", len(remove), "sets", len(remove)*len(FILES),
          "objects", sum(o[1] for k in remove for o in groups[k].values()), "bytes")
    return {"live": live, "remove": remove, "groups": groups}


def archive(client, p):
    for k in p["remove"]:
        files = p["groups"][k]
        folder = ARCHIVE / "v1" / k
        folder.mkdir(parents=True)
        body, hashes = index(client, k, files)
        (folder / "index.json").write_bytes(body)

        def copy(tile):
            key = tile + ".bin"
            blob = get(client, k, key, files)
            path = folder / key
            path.write_bytes(blob)
            raw = gzip.decompress(path.read_bytes())
            require(len(raw) == 60*21*21*12 and hashlib.sha256(raw).hexdigest() == hashes[tile],
                    "Backup verification failed " + key)

        with ThreadPoolExecutor(32) as pool:
            list(pool.map(copy, sorted(TILES)))
        print("Verified archive", k, flush=True)
    Path("plan.json").write_text(json.dumps(p, sort_keys=True))


def prune(client):
    before = json.loads(Path("plan.json").read_bytes())
    require(plan(client) == before, "Inventory or references changed since backup")
    expected = before["groups"].copy()
    for k in before["remove"]:
        require(active() == before["live"], "Publication changed")
        # Retire the commit marker first. Never advertise a partially deleted snapshot.
        keys = ["index.json"] + sorted(FILES - {"index.json"})
        for start, end in [(0, 1), (1, 1001), (1001, 2001), (2001, len(keys))]:
            batch = [{"Key": f"v1/{k}/{name}"} for name in keys[start:end]]
            reply = client.delete_objects(Bucket=BUCKET, Delete={"Objects": batch})
            require(not reply.get("Errors"), "Partial delete, check archive and inventory")
        del expected[k]
        print("Retired", k, flush=True)
    after = plan(client)
    require(after["groups"] == expected and after["live"] == before["live"]
            and not after["remove"], "Unexpected post-cleanup inventory")
    print("Verified remaining objects", sum(map(len, expected.values())),
          "bytes", sum(v[1] for group in expected.values() for v in group.values()))


if __name__ == "__main__":
    import boto3
    from botocore.config import Config
    s3 = boto3.client("s3", region_name="auto",
        endpoint_url=f"https://{os.environ['R2_ACCOUNT']}.r2.cloudflarestorage.com",
        config=Config(signature_version="s3v4", max_pool_connections=40,
                      retries={"max_attempts": 7}, request_checksum_calculation="when_required",
                      response_checksum_validation="when_required"))
    if sys.argv[1:] == ["prune"]:
        require(os.getenv("BACKUP_ID", "").isdigit(), "Missing uploaded archive")
        prune(s3)
    else:
        p = plan(s3)
        if sys.argv[1:] == ["archive"] and p["remove"]:
            archive(s3, p)
            with open(os.environ["GITHUB_OUTPUT"], "a") as out:
                print("saved=yes", file=out)
