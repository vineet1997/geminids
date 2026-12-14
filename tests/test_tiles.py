import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from tiles import grid, weather_tile


class TileTests(unittest.TestCase):
    def test_source_orientations_and_shared_edges(self):
        values = np.arange(1440 * 721).reshape(721, 1440)
        a = grid(values, 0, -1)
        b = grid(np.roll(values, 720, axis=1), 180, -1)
        np.testing.assert_array_equal(a, b)
        self.assertEqual(a[0, 0], values[620, 720])
        self.assertEqual(a[-1, 720], values[60, 0])
        np.testing.assert_array_equal(a[:, 0], a[:, -1])

        def tile(x, y):
            raw = weather_tile(a[None, :, :, None], (x, y))
            return np.frombuffer(raw, dtype=a.dtype).reshape(21, 21)

        np.testing.assert_array_equal(tile(1, 1)[:, -1], tile(2, 1)[:, 0])
        np.testing.assert_array_equal(tile(1, 1)[-1, :], tile(1, 2)[0, :])
        np.testing.assert_array_equal(tile(72, 28)[:, -1], tile(1, 28)[:, 0])
        with self.assertRaises(ValueError):
            grid(values, 0, values[100, 100])
