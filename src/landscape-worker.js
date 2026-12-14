import { sky, mountains, skyline } from "./landscape-paint.js";

// Send finished layers together so a resize never mixes two horizons.
self.onmessage = ({ data: [w, h] }) => {
  const layers = [sky, mountains, skyline].map((paint) => {
    const canvas = new OffscreenCanvas(w, h);
    paint(canvas.getContext("2d"), w, h);
    return canvas.transferToImageBitmap();
  });
  self.postMessage(layers, layers);
};
