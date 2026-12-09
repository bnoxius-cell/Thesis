// How bright a camera frame is, so a covered camera or a dark room reads as "too dark" rather than
// "no face". The frame is shrunk first: brightness doesn't need detail, and it stays in memory.

const SAMPLE_WIDTH = 32;
const SAMPLE_HEIGHT = 24;

// Mean luma (0-255, Rec. 601 weights) of RGBA pixel data. 0 for no pixels.
export function meanLuma(rgba) {
  const pixels = Math.floor(rgba.length / 4);
  if (pixels === 0) return 0;
  let total = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    total += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  }
  return total / pixels;
}

// A reader that measures the current frame of a playing <video>, reusing one small canvas.
export function createLumaReader() {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return (video) => {
    context.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
    return meanLuma(context.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data);
  };
}
