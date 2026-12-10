import { meanLuma } from "@/features/facecheck/engine/brightness";
import { landmarksFor, loadFaceModels, plainExpressions } from "@/features/facecheck/engine/faceModels";
import { clearPhoto } from "./photo";
import { MIN_MATCH_PX, matchedFaces, paddedBox, resultFor, yawFromLandmarks } from "./scanMaths";
import { DEFAULT_TILING, facesFromTile, mergeDetections, tilesFor } from "./tiles";

// Finding and reading faces in a class photo, all on the teacher's device (plan 44, sections 2.3 and 3).
// Every face gets a descriptor for matching; expressions are read only for the faces the server matched,
// so nobody else's face is ever analysed.

const DETECT_NETS = ["ssdMobilenetv1", "faceLandmark68Net", "faceRecognitionNet"];
const READ_NETS = ["faceLandmark68Net", "faceExpressionNet"];
const SSD_OPTIONS = Object.freeze({ minConfidence: 0.5, maxResults: 100 });
// Each face is cut out and scaled to about this width before landmarks, descriptor and expressions, so a
// back-row face and a front-row face reach the models at the same size.
const FACE_PX = 160;
// Room around the face in its cut-out: the aligned box face-api reads from reaches past the detected box.
const CROP_PAD = 0.5;

// The class scan's models (about 12.8 MB the first time; the browser caches them). Optional: the
// functions below load what they need, but calling this first lets the screen show a loading step.
export const loadScanModels = () => loadFaceModels([...new Set([...DETECT_NETS, ...READ_NETS])]);

async function detectIn(faceapi, input, options) {
  const found = await faceapi.detectAllFaces(input, options);
  return found.map(({ score, box }) => ({ x: box.x, y: box.y, width: box.width, height: box.height, score }));
}

// Every face box in the photo: one pass over the whole photo (big faces), plus one per tile (small ones).
async function findFaces(faceapi, photo, tiling, signal) {
  const options = new faceapi.SsdMobilenetv1Options(SSD_OPTIONS);
  const found = await detectIn(faceapi, photo, options);
  const tiles = tiling ? tilesFor(photo.width, photo.height, tiling) : [];
  if (tiles.length < 2) return mergeDetections(found);
  const tileCanvas = document.createElement("canvas");
  try {
    for (const tile of tiles) {
      signal?.throwIfAborted();
      tileCanvas.width = tile.width;
      tileCanvas.height = tile.height;
      tileCanvas.getContext("2d")
        .drawImage(photo, tile.x, tile.y, tile.width, tile.height, 0, 0, tile.width, tile.height);
      found.push(...facesFromTile(await detectIn(faceapi, tileCanvas, options), tile, photo.width, photo.height));
    }
  } finally {
    clearPhoto(tileCanvas);
  }
  return mergeDetections(found);
}

// Draws the face with room around it into `crop`, scaled so the face is FACE_PX wide. Answers the face's
// box in the crop's pixels.
function cropAround(photo, box, crop) {
  const area = paddedBox(box, CROP_PAD, photo.width, photo.height);
  const scale = FACE_PX / box.width;
  crop.width = Math.max(1, Math.round(area.width * scale));
  crop.height = Math.max(1, Math.round(area.height * scale));
  const context = crop.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, area.x, area.y, area.width, area.height, 0, 0, crop.width, crop.height);
  return { x: (box.x - area.x) * scale, y: (box.y - area.y) * scale, width: box.width * scale, height: box.height * scale };
}

async function describe(faceapi, photo, face, crop) {
  const box = cropAround(photo, face.box, crop);
  const result = await landmarksFor(faceapi, crop, { score: face.score, box }).withFaceDescriptor();
  return result?.descriptor ?? null;
}

// Mean brightness of the face inside the crop (0 if the box lies outside it).
function lumaOf(crop, box) {
  const area = paddedBox(box, 0, crop.width, crop.height);
  if (!area.width || !area.height) return 0;
  return meanLuma(crop.getContext("2d").getImageData(area.x, area.y, area.width, area.height).data);
}

// Every face in the photo (a canvas from canvasFromFile), best detection first:
// [{ face, box: { x, y, width, height }, score, descriptor }], `face` being its index for the match
// request. Faces narrower than MIN_MATCH_PX keep their box but get no descriptor (descriptor null).
//   tiling      { tile, overlap } (tiles.js), or null to search the whole photo only
//   signal      AbortSignal: stops between faces and throws its reason
//   onProgress  ({ done, total }) after each face's descriptor
export async function detectClassFaces(photo, { tiling = DEFAULT_TILING, signal, onProgress } = {}) {
  const faceapi = await loadFaceModels(DETECT_NETS);
  const boxes = await findFaces(faceapi, photo, tiling, signal);
  const crop = document.createElement("canvas");
  try {
    const faces = [];
    for (const [face, { score, ...box }] of boxes.entries()) {
      signal?.throwIfAborted();
      const found = { face, box, score, descriptor: null };
      if (box.width >= MIN_MATCH_PX) found.descriptor = await describe(faceapi, photo, found, crop);
      faces.push(found);
      onProgress?.({ done: faces.length, total: boxes.length });
    }
    return faces;
  } finally {
    clearPhoto(crop);
  }
}

// The upload's `results`: one entry per match ([{ face, studentId, name }] from the match request), in
// the matches' order, with the expressions, head turn and light read from that face only.
export async function readMatchedFaces(photo, faces, matches, { signal } = {}) {
  const faceapi = await loadFaceModels(READ_NETS);
  const crop = document.createElement("canvas");
  try {
    const results = [];
    for (const face of matchedFaces(faces, matches)) {
      signal?.throwIfAborted();
      const box = cropAround(photo, face.box, crop);
      const read = await landmarksFor(faceapi, crop, { score: face.score, box }).withFaceExpressions();
      results.push(resultFor(face, {
        expressions: read ? plainExpressions(read.expressions) : null,
        yaw: read ? yawFromLandmarks(read.landmarks.positions) : 0,
        luma: lumaOf(crop, box),
      }));
    }
    return results;
  } finally {
    clearPhoto(crop);
  }
}
