import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from world import sampler


class GlobalCoordinates(unittest.TestCase):
    def test_origins_and_dateline(self):
        rows = [[None] * 5 + [0.125, lon] for lon in [-179.875, -0.125, 179.875]]
        sample = sampler(rows)
        grid = np.add.outer(np.arange(721) * 10., np.arange(1440))
        west = np.roll(grid, 720, axis=1)
        expected = 3595. + np.array([720.5, 719.5, 719.5])
        np.testing.assert_allclose(sample(grid, 0, -1.), expected)
        np.testing.assert_allclose(sample(west, 180, -1.), expected)

    def test_missing_corner_is_not_clear_weather(self):
        sample = sampler([[None] * 5 + [0.125, 0.125]])
        grid = np.zeros((721, 1440))
        grid[359, 1] = 9999
        with self.assertRaises(ValueError):
            sample(grid, 0, 9999)


if __name__ == "__main__":
    unittest.main()
