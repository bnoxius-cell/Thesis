// The face check's public API. Import from here, not from engine/. Nothing here loads face-api.js:
// the library and its models download only when useFaceCheck's start() runs. The page itself
// (FaceCheckPage) is not exported: the router loads it lazily from its own file.
export { default as useFaceCheck } from "./useFaceCheck";
export { default as useFaceReadings } from "./useFaceReadings";
export { default as useHasCamera } from "./useHasCamera";
export { hasCamera } from "./engine/camera";
export { CHECK_MS, FACE_MODEL_VERSION, READINGS_FOR_USUAL, compareToUsual } from "./engine/faceSignal";
export { CHECK_SECONDS, FACE_CHECK_PATH } from "./copy";
export { COMPARISON_WORDS } from "./readingWords";
