// The face check's public API. Import from here, not from engine/. Nothing here loads face-api.js:
// the library and its models download only when useFaceCheck's start() runs. The page itself
// (FaceCheckPage) is not exported: the router loads it lazily from its own file.
export { default as useFaceCheck } from "./useFaceCheck";
export { default as useFaceReadings } from "./useFaceReadings";
export { CameraError, attachCamera, detachCamera, hasCamera, openCamera, stopCamera } from "./engine/camera";
// Class scan enrolment (plan 44): three descriptors of the student's face from the live camera.
export { captureEnrolment } from "./engine/enrolCapture";
export { toBase64Float32 } from "./engine/descriptors";
export { CHECK_MS, FACE_MODEL_VERSION, READINGS_FOR_USUAL, compareToUsual } from "./engine/faceSignal";
export { CHECK_SECONDS, FACE_CHECK_PATH } from "./copy";
export { COMPARISON_WORDS } from "./readingWords";
// The face check report (plan 44, R1): its words and number cards, shared with the teacher's copy.
export { default as ReportStats } from "./ReportStats";
export { READING_WORDS, REPORT_CAVEAT, REPORT_PATH, checkInRows, sentLine, teacherStats } from "./reportWords";
