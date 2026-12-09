// The face check's public API. Import from here, not from engine/. Nothing here loads face-api.js:
// the library and its models download only when useFaceCheck's start() runs.
export { default as useFaceCheck } from "./useFaceCheck";
export { hasCamera } from "./engine/camera";
export { CHECK_MS, FACE_MODEL_VERSION, compareToUsual } from "./engine/faceSignal";
