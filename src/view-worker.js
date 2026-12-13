import { forecast, initSky, skyAt } from "./data";
import { viewingGrid } from "./journey.js";

self.onmessage = async ({ data: { grid, n, first } }) => {
  try {
    const [frame] = await Promise.all([forecast(n), initSky()]);
    const bytes = viewingGrid(grid, frame, first, skyAt);
    self.postMessage(bytes, [bytes.buffer]);
  } catch {
    self.postMessage(null);
  }
};
