import unittest
from unittest.mock import patch, Mock
import weather as w


class WeatherTest(unittest.TestCase):
    def setUp(self):
        self.versions = ["-".join([f"202612{d:02d}00"]*4) for d in range(1, 7)]
        self.files = {f: ["etag", 100] for f in w.FILES}
        self.groups = {k: self.files.copy() for k in self.versions}
        self.groups["sky-2025"] = self.files
        self.groups["directional"] = self.files
        self.groups["-".join(["2026139900"]*4)] = self.files

    def test_lag(self):
        self.assertEqual(w.choose(self.groups, self.versions[3]), self.versions[:1])

    def test_partial_extra_and_zero(self):
        del self.groups[self.versions[0]]["index.json"]
        self.groups[self.versions[1]]["extra"] = ["etag", 2]
        self.groups[self.versions[2]]["1-1.bin"] = ["etag", 0]
        self.assertEqual(w.choose(self.groups, self.versions[5]), [])

    def test_live_incomplete(self):
        del self.groups[self.versions[-1]]["2-3.bin"]
        with self.assertRaises(RuntimeError):
            w.choose(self.groups, self.versions[-1])

    def test_repeat(self):
        live = self.versions[-1]
        remove = w.choose(self.groups, live)
        self.assertEqual(remove, self.versions[:3])
        for k in remove:
            del self.groups[k]
        self.assertEqual(w.choose(self.groups, live), [])

    def test_changed(self):
        client = Mock()
        with patch.object(w.Path, "read_bytes", return_value=b"{}"), patch.object(w, "plan", return_value={"new": 1}):
            with self.assertRaises(RuntimeError):
                w.prune(client)
        client.delete_objects.assert_not_called()
