import { clearPhoto } from "./photo";
import {
  CLEAR_PAD, MAX_MOOD_PHOTO_BYTES, MAX_MOOD_PHOTO_SIDE, MAX_REVIEW_BYTES, matchedFaces, paddedBox, pixelBlockSize,
  reviewScale, scaleToFit,
} from "./scanMaths";

// The only two pictures that leave the teacher's device: the class scan's review image (plan 44, sections
// 2.3 and 3) and the plain photo kept with a class mood (plan 46).
//
// In the review image the whole photo is pixelated, then only the faces the server matched are drawn back clear. A face the
// detector missed is pixelated too. Canvas export carries no EXIF or location.

// Tried in order until the JPEG fits the server's size limit.
const JPEG_QUALITIES = [0.85, 0.7, 0.55];

const toJpeg = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob(
    (blob) => (blob ? resolve(blob) : reject(new Error("The photo couldn't be made."))),
    "image/jpeg",
    quality,
  );
});

async function jpegUnder(canvas, maxBytes) {
  for (const quality of JPEG_QUALITIES) {
    const blob = await toJpeg(canvas, quality);
    if (blob.size <= maxBytes) return blob;
  }
  throw new Error("The photo is too big to save.");
}

// The photo shrunk to one pixel per block (about `block` photo pixels each way, so the blocks tile the
// photo exactly), then blown back up into `out` without smoothing (no ctx.filter: Safari lacks it).
function pixelate(photo, out, block) {
  const small = document.createElement("canvas");
  try {
    small.width = Math.ceil(photo.width / block);
    small.height = Math.ceil(photo.height / block);
    const shrink = small.getContext("2d");
    shrink.imageSmoothingQuality = "high";
    shrink.drawImage(photo, 0, 0, small.width, small.height);
    const context = out.getContext("2d");
    context.imageSmoothingEnabled = false;
    context.drawImage(small, 0, 0, out.width, out.height);
    context.imageSmoothingEnabled = true;
  } finally {
    clearPhoto(small);
  }
}

// The JPEG to upload with the scan: `photo` (from canvasFromFile) pixelated except the faces in `matches`
// ([{ face }] from the match request), padded CLEAR_PAD, at most MAX_REVIEW_SIDE on its longest side and
// MAX_REVIEW_BYTES in size. `faces` (from detectClassFaces) sets the block size.
export async function buildReviewImage(photo, faces, matches) {
  const scale = reviewScale(photo.width, photo.height);
  const out = document.createElement("canvas");
  try {
    out.width = Math.round(photo.width * scale);
    out.height = Math.round(photo.height * scale);
    pixelate(photo, out, pixelBlockSize(faces));
    const context = out.getContext("2d");
    context.imageSmoothingQuality = "high";
    for (const { box } of matchedFaces(faces, matches)) {
      const clear = paddedBox(box, CLEAR_PAD, photo.width, photo.height);
      if (!clear.width || !clear.height) continue;
      context.drawImage(
        photo,
        clear.x, clear.y, clear.width, clear.height,
        clear.x * scale, clear.y * scale, clear.width * scale, clear.height * scale,
      );
    }
    return await jpegUnder(out, MAX_REVIEW_BYTES);
  } finally {
    clearPhoto(out);
  }
}

// The JPEG kept with a class mood: the whole photo as it is, at most MAX_MOOD_PHOTO_SIDE on its longest side
// and MAX_MOOD_PHOTO_BYTES in size. Nothing is drawn on it.
export async function buildMoodImage(photo) {
  const scale = scaleToFit(photo.width, photo.height, MAX_MOOD_PHOTO_SIDE);
  const out = document.createElement("canvas");
  try {
    out.width = Math.round(photo.width * scale);
    out.height = Math.round(photo.height * scale);
    const context = out.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(photo, 0, 0, out.width, out.height);
    return await jpegUnder(out, MAX_MOOD_PHOTO_BYTES);
  } finally {
    clearPhoto(out);
  }
}
