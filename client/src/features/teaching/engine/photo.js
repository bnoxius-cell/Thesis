// The class photo on the teacher's device (plan 44, section 2.3). The file is decoded straight into a
// canvas for the caller to hold in a ref: never in React state, storage or the console. The decoded
// bitmap is closed at once, and clearPhoto drops the canvas's pixels when the scan is done or abandoned.

// iOS Safari refuses canvases over 16,777,216 pixels, so a 24 MP phone photo is scaled down to fit.
const MAX_PIXELS = 16_000_000;

// An image of width x height drawn into a new canvas, scaled down to at most MAX_PIXELS.
function drawToCanvas(source, width, height) {
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// The photo, upright (its EXIF orientation applied), in a canvas. Rejects when the browser can't
// decode the file (not an image, or a format it doesn't read).
export async function canvasFromFile(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return drawToCanvas(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

// The frame a <video> is showing, in a canvas to clear after use. Throws when it has no frame yet.
export function canvasFromVideo(video) {
  if (!video.videoWidth || !video.videoHeight) throw new Error("The video has no frame yet.");
  return drawToCanvas(video, video.videoWidth, video.videoHeight);
}

// Empties a canvas (the photo, or any working copy of it). Safe on null.
export function clearPhoto(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}
