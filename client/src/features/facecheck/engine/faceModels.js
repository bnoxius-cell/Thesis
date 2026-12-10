// face-api.js (the maintained @vladmandic fork) and its models, shared by the face check and class
// scans. The library is only imported here, with import(), so it lands in its own chunk and downloads
// when a check or scan starts. The models are served from our own origin (scripts/copyFaceModels.mjs),
// so nothing about faces calls another site.
const MODEL_URL = `${import.meta.env.BASE_URL}face-models`;

// The nets callers may ask for, by their face-api name.
const NETS = new Set(["tinyFaceDetector", "ssdMobilenetv1", "faceLandmark68Net", "faceExpressionNet", "faceRecognitionNet"]);

// Smaller input is faster on phones; 224 still finds a face filling a good part of a camera frame.
export const TINY_DETECTOR = Object.freeze({ inputSize: 224, scoreThreshold: 0.5 });

let library = null;
const nets = new Map();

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
      console.warn(`Face models: the ${backend} backend failed`, error);
    }
  }
  throw new Error("Face models: no backend could start.");
}

// A failed load is forgotten so a retry can work.
function loadLibrary() {
  library ??= import("@vladmandic/face-api")
    .then(async (faceapi) => {
      await pickBackend(faceapi.tf);
      return faceapi;
    })
    .catch((error) => {
      library = null;
      throw error;
    });
  return library;
}

function loadNet(faceapi, name) {
  if (!nets.has(name)) {
    nets.set(name, faceapi.nets[name].loadFromUri(MODEL_URL).catch((error) => {
      nets.delete(name);
      throw error;
    }));
  }
  return nets.get(name);
}

// The face-api module with these nets loaded. Each net downloads once per page visit, whoever asks.
export async function loadFaceModels(names) {
  const unknown = names.find((name) => !NETS.has(name));
  if (unknown) throw new Error(`Face models: there is no model called ${unknown}.`);
  const faceapi = await loadLibrary();
  await Promise.all(names.map((name) => loadNet(faceapi, name)));
  return faceapi;
}

// face-api's FaceExpressions as a plain object of the seven probabilities.
export function plainExpressions({ neutral, happy, sad, angry, fearful, disgusted, surprised }) {
  return { neutral, happy, sad, angry, fearful, disgusted, surprised };
}

// The landmarks of a face already found in `input` (a face-api FaceDetection, or a plain
// { score, box } in input pixels), as a face-api task: chain .withFaceDescriptor() or
// .withFaceExpressions(). It aligns the face exactly as detectSingleFace(...).withFaceLandmarks() does,
// so descriptors from different detectors stay comparable.
export function landmarksFor(faceapi, input, found) {
  const detection = found instanceof faceapi.FaceDetection ? found : toDetection(faceapi, input, found);
  return new faceapi.DetectSingleFaceLandmarksTask(Promise.resolve({ detection }), input, false);
}

function toDetection(faceapi, input, { score, box }) {
  const { width, height } = input;
  const relative = { x: box.x / width, y: box.y / height, width: box.width / width, height: box.height / height };
  return new faceapi.FaceDetection(score, relative, { width, height });
}
