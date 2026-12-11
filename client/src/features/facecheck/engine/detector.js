import { TINY_DETECTOR, loadFaceModels, plainExpressions } from "./faceModels";
import { eyeAspectRatio } from "./faceSignal";

// The face check's detector: the tiny face detector, landmarks and expressions (faceModels.js loads them).
const NETS = ["tinyFaceDetector", "faceLandmark68Net", "faceExpressionNet"];

let loading = null;

// Runs every net once on a blank picture, so the graphics shaders are built while the check is still
// loading. A frame with no face only warms up the face finder, and the other two would then stall the
// timed check for seconds, which reads as a slow device.
async function warmUp(faceapi, options) {
  const blank = document.createElement("canvas");
  blank.width = blank.height = TINY_DETECTOR.inputSize;
  await faceapi.detectSingleFace(blank, options);
  await faceapi.nets.faceLandmark68Net.detectLandmarks(blank);
  await faceapi.nets.faceExpressionNet.predictExpressions(blank);
}

async function load() {
  const faceapi = await loadFaceModels(NETS);
  const options = new faceapi.TinyFaceDetectorOptions(TINY_DETECTOR);
  await warmUp(faceapi, options);

  // One frame of a playing <video>: null without a face, else the expression probabilities and how
  // open the eyes are. The landmarks themselves never leave this function.
  return async function detect(video) {
    const result = await faceapi.detectSingleFace(video, options).withFaceLandmarks().withFaceExpressions();
    if (!result) return null;
    const eyes = [result.landmarks.getLeftEye(), result.landmarks.getRightEye()]
      .map(eyeAspectRatio)
      .filter(Number.isFinite);
    return {
      expressions: plainExpressions(result.expressions),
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
