import { createLumaReader } from "./brightness";
import { attachCamera, detachCamera, openCamera, stopCamera } from "./camera";
import { MIN_ENROL_SPREAD, largestSpread } from "./descriptors";
import { TINY_DETECTOR, landmarksFor, loadFaceModels } from "./faceModels";
import { MIN_LUMA } from "./faceSignal";

// Class scan enrolment (plan 44, section 2.2): three descriptors of the student's own face from the live
// camera, never from a file. Frames are read in memory and dropped; only the numbers come out.

const NETS = ["tinyFaceDetector", "faceLandmark68Net", "faceRecognitionNet"];
// The server's ENROL_DESCRIPTORS.
const FRAMES = 3;
// Apart enough that the head moves a little between frames, which a held-up photo can't do.
const FRAME_GAP_MS = 800;
const RETRY_MS = 250;
const GIVE_UP_MS = 20_000;
// Smaller faces give poorer descriptors, and a class scan compares against these.
const MIN_FACE_PX = 160;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function mostCommon(list) {
  const counts = new Map();
  list.forEach((item) => counts.set(item, (counts.get(item) ?? 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// One frame: { descriptor } or { problem }. The detector runs on a still copy, so the face it finds is
// the face the landmarks and descriptor are read from. A second face in view is refused rather than
// guessed at, and no descriptor is ever computed for it.
async function readFrame({ faceapi, options, video, frame, readLuma }) {
  if (readLuma(video) < MIN_LUMA) return { problem: "too-dark" };
  frame.width = video.videoWidth;
  frame.height = video.videoHeight;
  frame.getContext("2d").drawImage(video, 0, 0, frame.width, frame.height);
  const found = await faceapi.detectAllFaces(frame, options);
  if (found.length === 0) return { problem: "no-face" };
  if (found.length > 1) return { problem: "many-faces" };
  if (found[0].box.width < MIN_FACE_PX) return { problem: "too-far" };
  const result = await landmarksFor(faceapi, frame, found[0]).withFaceDescriptor();
  return result ? { descriptor: result.descriptor } : { problem: "no-face" };
}

async function collectFrames({ faceapi, video, signal, onFrame }) {
  const options = new faceapi.TinyFaceDetectorOptions(TINY_DETECTOR);
  const readLuma = createLumaReader();
  const frame = document.createElement("canvas");
  const descriptors = [];
  const problems = [];
  const startedAt = performance.now();
  try {
    for (;;) {
      const { descriptor, problem } = await readFrame({ faceapi, options, video, frame, readLuma });
      signal.throwIfAborted();
      if (descriptor) descriptors.push(descriptor);
      else problems.push(problem);
      onFrame?.({ hint: problem ?? "ok", captured: descriptors.length, needed: FRAMES });
      if (descriptors.length === FRAMES) break;
      if (performance.now() - startedAt > GIVE_UP_MS) return { failure: mostCommon(problems) ?? "no-face" };
      await wait(descriptor ? FRAME_GAP_MS : RETRY_MS);
      signal.throwIfAborted();
    }
  } finally {
    frame.width = 0;
    frame.height = 0;
  }
  return largestSpread(descriptors) < MIN_ENROL_SPREAD ? { failure: "too-still" } : { descriptors };
}

// Loads the models, opens the front camera on `video`, and reads three frames at least FRAME_GAP_MS
// apart, each with exactly one face at least MIN_FACE_PX wide in enough light. The camera is always
// stopped before this returns or throws.
//   video    an empty <video> on the page (it shows the self-view; mirror it in CSS)
//   signal   AbortSignal: stops between frames and throws its reason
//   onStep   ("loading" | "starting" | "capturing") as each step begins
//   onFrame  ({ hint, captured, needed }) after every frame; hint is "ok" or a failure reason below
// Resolves to { descriptors: [Float32Array x3] } (send them with toBase64Float32 from descriptors.js)
// or { failure } with "too-dark", "no-face", "many-faces", "too-far" (after GIVE_UP_MS, the most common
// problem) or "too-still" (the frames barely differ: move a little and try again). Throws camera.js's
// CameraError when the camera can't open, the signal's reason when stopped, or a model load error.
export async function captureEnrolment({ video, signal, onStep, onFrame }) {
  onStep?.("loading");
  const faceapi = await loadFaceModels(NETS);
  signal.throwIfAborted();
  onStep?.("starting");
  const stream = await openCamera(signal);
  try {
    await attachCamera(video, stream);
    signal.throwIfAborted();
    onStep?.("capturing");
    return await collectFrames({ faceapi, video, signal, onFrame });
  } finally {
    stopCamera(stream);
    detachCamera(video);
  }
}
