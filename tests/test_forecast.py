"""Offline checks for scheduled weather updates. Never modify the real snapshot."""

import datetime as dt
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import requests

from scripts import data


class ForecastTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)
        self.enterContext(patch.object(data, "OUT", self.out))
        clock = self.enterContext(patch.object(data, "dt", wraps=dt))
        clock.datetime.side_effect = dt.datetime
        clock.datetime.now.return_value = dt.datetime(2026, 12, 13, 14, tzinfo=dt.UTC)
        clock.timedelta.side_effect = dt.timedelta
        self.manifest = self.out / "forecast.json"
        run = "2026-12-13T06:00:00+00:00"
        nights = []
        for day in range(12, 16):
            name = f"wx-{day}.bin"
            (self.out / name).write_bytes(b"saved")
            nights.append(dict(day=day, file=name, gfs=run, ifs=run, aod=run))
        self.original = json.dumps(dict(nights=nights, generated=run))
        self.manifest.write_text(self.original)

    def assert_retained(self):
        self.assertEqual(self.manifest.read_text(), self.original)
        for day in range(12, 16):
            self.assertEqual((self.out / f"wx-{day}.bin").read_bytes(), b"saved")

    def test_outage_does_not_publish_or_redate_the_last_snapshot(self):
        def outage(kind, *_):
            if kind == "ifs":
                raise requests.ConnectionError("simulated outage")

        with patch.object(data, "inventory", side_effect=outage):
            with self.assertRaisesRegex(RuntimeError, "No complete ifs"):
                data.weather()
        self.assert_retained()

    def test_older_aerosol_cycle_cannot_replace_a_newer_one(self):
        def delayed(kind, run, *_):
            if kind == "aod" and run.hour > 0:
                raise requests.HTTPError("not yet available")

        with patch.object(data, "inventory", side_effect=delayed):
            data.weather()
        self.assert_retained()
