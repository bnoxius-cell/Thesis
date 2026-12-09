import { CHECK_MS } from "./engine/faceSignal";

// Wording the face check screens share, so the same promise reads the same everywhere. The engine has
// no strings of its own. Never "stress level", "emotion" or "diagnosis" as a claim: it is how tense
// the face looked, an estimate, and it can be wrong.
export const CHECK_SECONDS = CHECK_MS / 1000;
export const ACCURACY_NOTE = "Light, glasses, your camera and your usual expression all change this. It can be wrong.";
export const NEVER_CHANGES = "It never changes your PSS-10, WHO-5 or workload score.";
export const DOWNLOAD_NOTE = "First time only: about 2 MB of model files download to this device.";
export const FACE_CHECK_PATH = "/wellbeing/face-check";
