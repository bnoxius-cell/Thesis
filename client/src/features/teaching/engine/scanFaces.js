import { meanLuma } from "@/features/facecheck/engine/brightness";
import { landmarksFor, loadFaceModels, plainExpressions } from "@/features/facecheck/engine/faceModels";
import { clearPhoto } from "./photo";
import { isSmiling, MAX_MOOD_FACES } from "./moodBands";
import { MIN_MATCH_PX, matchedFaces, paddedBox, readingFor, resultFor, yawFromLandmarks } from "./scanMaths";
import { DEFAULT_TILING, facesFromTile, mergeDetections, tilesFor } from "./tiles";

// Finding and reading faces in a class photo, all on the teacher's device (plan 44, sections 2.3 and 3;
// plan 45, section 4.2). In a class scan every face gets a descriptor for matching and expressions are
// read only for the faces the server matched. A class mood reads every face's expressions and never
// computes a descriptor.

const DETECT_NETS = ["ssdMobilenetv1", "faceLandmark68Net", "faceRecognitionNet"];
const READ_NETS = ["faceLandmark68Net", "faceExpressionNet"];
// No recognition net: a class mood can't tell anyone apart.
const MOOD_NETS = ["ssdMobilenetv1", ...READ_NETS];
const SSD_OPTIONS = Object.freeze({ minConfidence: 0.5, maxResults: 100 });
// Each face is cut out and scaled to about this width before landmarks, descriptor and expressions, so a
// back-row face and a front-row face reach the models at the same size.
const FACE_PX = 160;
// Room around the face in its cut-out: the aligned box face-api reads from reaches past the detected box.
const CROP_PAD = 0.5;
// The side of the blank frame that warms the detector up.
const WARM_PX = 512;

// The class scan's models (about 12.8 MB the first time; the browser caches them). Optional: the
// functions below load what they need, but calling this first lets the screen show a loading step.
export const loadScanModels = () => loadFaceModels([...new Set([...DETECT_NETS, ...READ_NETS])]);

// The class mood's models (about 6.3 MB the first time). `onProgress` ({ done, total }) after each one.
export async function loadMoodModels({ onProgress } = {}) {
  let done = 0;
  await Promise.all(MOOD_NETS.map(async (net) => {
    await loadFaceModels([net]);
    done += 1;
    onProgress?.({ done, total: MOOD_NETS.length });
  }));
}

async function detectIn(faceapi, input, options) {
  const found = await faceapi.detectAllFaces(input, options);
  return found.map(({ score, box }) => ({ x: box.x, y: box.y, width: box.width, height: box.height, score }));
}

// Every face in the photo: one pass over the whole photo (big faces), plus one per tile (small ones).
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

// The detector's first run can find a face that isn't there, so it goes to a blank frame. Once per visit.
let detectorWarm = null;
function warmDetector(faceapi) {
  detectorWarm ??= (async () => {
    const blank = document.createElement("canvas");
    blank.width = blank.height = WARM_PX;
    await faceapi.detectAllFaces(blank, new faceapi.SsdMobilenetv1Options(SSD_OPTIONS));
  })().catch((error) => {
    detectorWarm = null;
    throw error;
  });
  return detectorWarm;
}

// Every face in the photo (a canvas from canvasFromFile), best detection first: [{ box, score }].
export async function findClassFaces(photo, { tiling = DEFAULT_TILING, signal } = {}) {
  const faceapi = await loadFaceModels(["ssdMobilenetv1"]);
  await warmDetector(faceapi);
  const found = await findFaces(faceapi, photo, tiling, signal);
  return found.map(({ score, ...box }) => ({ box, score }));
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
  const boxes = await findClassFaces(photo, { tiling, signal });
  const crop = document.createElement("canvas");
  try {
    const faces = [];
    for (const [face, { box, score }] of boxes.entries()) {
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

// One face's expressions, head turn and light: { expressions, yaw, luma }.
async function readFace(faceapi, photo, face, crop) {
  const box = cropAround(photo, face.box, crop);
  const read = await landmarksFor(faceapi, crop, { score: face.score, box }).withFaceExpressions();
  return {
    expressions: read ? plainExpressions(read.expressions) : null,
    yaw: read ? yawFromLandmarks(read.landmarks.positions) : 0,
    luma: lumaOf(crop, box),
  };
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
      results.push(resultFor(face, await readFace(faceapi, photo, face, crop)));
    }
    return results;
  } finally {
    clearPhoto(crop);
  }
}

// A class mood's readings, for the MAX_MOOD_FACES biggest of `faces` (from findClassFaces), biggest
// first: [{ box, smiling, ...readingFor }]. They stay on this device and are tallied at once (moodBands.js).
export async function readClassFaces(photo, faces, { signal, onProgress } = {}) {
  const faceapi = await loadFaceModels(READ_NETS);
  const biggest = [...faces].sort((a, b) => b.box.width - a.box.width).slice(0, MAX_MOOD_FACES);
  const crop = document.createElement("canvas");
  try {
    const readings = [];
    for (const face of biggest) {
      signal?.throwIfAborted();
      const read = await readFace(faceapi, photo, face, crop);
      readings.push({ box: face.box, ...readingFor(face, read), smiling: isSmiling(read.expressions) });
      onProgress?.({ done: readings.length, total: biggest.length });
    }
    return readings;
  } finally {
    clearPhoto(crop);
  }
}
