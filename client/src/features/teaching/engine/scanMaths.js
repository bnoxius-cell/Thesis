import { toBase64Float32 } from "@/features/facecheck/engine/descriptors";
import { expressionTension } from "@/features/facecheck/engine/faceSignal";

// The numbers of a class scan (plan 44, sections 2.3 and 5). Pure, so the server's tests can import it.
// A face is { face, box: { x, y, width, height }, score, descriptor } from scanFaces.js, in pixels of
// the photo's canvas; a match is { face, studentId, name } from POST .../scans/match.

// Faces narrower than this aren't sent for matching (too small to identify), so they stay pixelated.
export const MIN_MATCH_PX = 80;
// The server's limits and matching rules (server/utils/classScan.js; a test keeps them equal). The
// matching numbers are only used by /dev/class-scan, to show what the server would decide.
export const MAX_FACES = 80;
export const MATCH_DISTANCE = 0.45;
export const MATCH_MARGIN = 0.08;

// The review image: the size and longest side the server accepts (server/utils/classScanUpload.js), and
// pixel blocks no smaller than this, so that no face is more than FACE_BLOCKS blocks wide.
export const MAX_REVIEW_BYTES = 2 * 1024 * 1024;
export const MAX_REVIEW_SIDE = 2560;
// The same two limits for the plain photo kept with a class mood.
export const MAX_MOOD_PHOTO_BYTES = 1024 * 1024;
export const MAX_MOOD_PHOTO_SIDE = 1600;
export const MIN_BLOCK_PX = 24;
export const FACE_BLOCKS = 8;
// Matched faces are drawn back clear with this much room on every side, as a share of the box.
export const CLEAR_PAD = 0.15;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places;
const toDegrees = (radians) => (radians * 180) / Math.PI;

// Head turn in degrees from face-api's 68 landmarks ([{ x, y }]): 0 facing the camera, up to 90 in
// profile, positive when the nose is nearer the photo's right edge. Treats the head as round: the nose
// tip (33) sits in front, the jaw points level with the ears (2 and 14) at its sides, so the gaps from
// nose to each side differ by sin(turn) and add up to cos(turn).
export function yawFromLandmarks(positions) {
  const nose = positions[33].x;
  const toLeft = nose - positions[2].x;
  const toRight = positions[14].x - nose;
  return clamp(toDegrees(Math.atan2(toLeft - toRight, toLeft + toRight)), -90, 90);
}

// The body of POST /api/classes/teaching/:id/scans/match: the descriptors only, never any pixels. At
// most MAX_FACES, the biggest faces first (the likeliest to be recognised); faces not sent stay
// pixelated. An empty list means no face was big enough, and the request shouldn't be made.
export function matchRequest(faces) {
  return {
    faces: faces
      .filter((face) => face.descriptor)
      .sort((a, b) => b.box.width - a.box.width)
      .slice(0, MAX_FACES)
      .map(({ face, descriptor }) => ({ face, descriptor: toBase64Float32(descriptor) })),
  };
}

// The faces the server matched, in the matches' order. Throws if a match names a face that wasn't found
// here, since the upload must carry exactly one result per match.
export function matchedFaces(faces, matches) {
  const byIndex = new Map(faces.map((face) => [face.face, face]));
  return matches.map(({ face }) => {
    const found = byIndex.get(face);
    if (!found) throw new Error(`Class scan: the server matched face ${face}, which this scan didn't find.`);
    return found;
  });
}

// The numbers a band is worked out from, as server/utils/classScan.js RESULT_RANGES expects them, for a
// face { box, score } and its `read` { expressions, yaw, luma }. With no expressions the top probability
// is 0, which reads as "Couldn't tell".
export function readingFor({ box, score }, { expressions, yaw, luma }) {
  const probabilities = Object.values(expressions ?? {}).filter(Number.isFinite);
  return {
    tension: Math.round(expressionTension(expressions) * 100),
    faceWidth: Math.max(1, Math.round(box.width)),
    detectScore: round(clamp(score, 0, 1), 3),
    yaw: round(yaw, 1),
    luma: round(clamp(luma, 0, 255), 1),
    topExpressionProbability: round(probabilities.length ? Math.max(...probabilities) : 0, 3),
  };
}

// One entry of the upload's `results`. The server works out the band.
export const resultFor = (face, read) => ({ face: face.face, ...readingFor(face, read) });

// The pixel block size for the review image, in photo pixels: big enough that the widest face found is
// at most FACE_BLOCKS blocks across. The floor alone covers any face up to MIN_BLOCK_PX * FACE_BLOCKS
// (192 px) wide, including ones the detector missed and photos where it found none.
export function pixelBlockSize(faces) {
  const widest = Math.max(0, ...faces.map(({ box }) => box.width));
  return Math.max(MIN_BLOCK_PX, Math.ceil(widest / FACE_BLOCKS));
}

// How much to shrink a width x height photo so its longest side is at most `maxSide` (1 or less).
export const scaleToFit = (width, height, maxSide) => Math.min(1, maxSide / Math.max(width, height));
export const reviewScale = (width, height) => scaleToFit(width, height, MAX_REVIEW_SIDE);

// A box grown by `pad` of its size on every side, in whole pixels, kept inside the image.
export function paddedBox(box, pad, imageWidth, imageHeight) {
  const x = Math.max(0, Math.floor(box.x - box.width * pad));
  const y = Math.max(0, Math.floor(box.y - box.height * pad));
  const right = Math.min(imageWidth, Math.ceil(box.x + box.width * (1 + pad)));
  const bottom = Math.min(imageHeight, Math.ceil(box.y + box.height * (1 + pad)));
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}
