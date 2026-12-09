import { eyeAspectRatio } from "./faceSignal";

// face-api.js (the maintained @vladmandic fork) and its three small models. The library is only
// imported here, with import(), so it lands in its own chunk and downloads when a check starts.
// The models are served from our own origin (scripts/copyFaceModels.mjs), so nothing about the
// face check calls another site.
const MODEL_URL = `${import.meta.env.BASE_URL}face-models`;
// Smaller input is faster on phones; 224 still finds a face filling a good part of the frame.
const DETECTOR_OPTIONS = { inputSize: 224, scoreThreshold: 0.5 };

let loading = null;

// WebGL when the device has it, else the plain CPU backend. The library also ships a WASM backend;
// it is never picked, so its binary is never fetched.
async function pickBackend(tf) {
  for (const backend of ["webgl", "cpu"]) {
    try {
      if (await tf.setBackend(backend)) {
        await tf.ready();
        return;
      }
    } catch (error) {
      console.warn(`Face check: the ${backend} backend failed`, error);
    }
  }
  throw new Error("Face check: no backend could start.");
}

async function load() {
  const faceapi = await import("@vladmandic/face-api");
  await pickBackend(faceapi.tf);
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
    faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
  ]);
  const options = new faceapi.TinyFaceDetectorOptions(DETECTOR_OPTIONS);

  // One frame of a playing <video>: null without a face, else the expression probabilities and how
  // open the eyes are. The landmarks themselves never leave this function.
  return async function detect(video) {
    const result = await faceapi.detectSingleFace(video, options).withFaceLandmarks().withFaceExpressions();
    if (!result) return null;
    const { neutral, happy, sad, angry, fearful, disgusted, surprised } = result.expressions;
    const eyes = [result.landmarks.getLeftEye(), result.landmarks.getRightEye()]
      .map(eyeAspectRatio)
      .filter(Number.isFinite);
    return {
      expressions: { neutral, happy, sad, angry, fearful, disgusted, surprised },
      eyeOpenness: eyes.length ? eyes.reduce((sum, value) => sum + value, 0) / eyes.length : null,
    };
  };
}

// The detect function, loaded once per page visit. A failed load is forgotten so a retry can work.
export function loadDetector() {
  loading ??= load().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}
