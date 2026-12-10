// Copies the face check's model files from the installed @vladmandic/face-api into public/, so the
// site serves them itself and the face check never calls another site. Runs before dev and build;
// public/face-models/ is gitignored, and the pinned package version keeps the weights fixed.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The first three are the face check's; class scans add the SSD detector (small faces in a group photo)
// and the recognition model (descriptors).
const MODELS = [
  "tiny_face_detector_model",
  "face_landmark_68_model",
  "face_expression_model",
  "ssd_mobilenetv1_model",
  "face_recognition_model",
];

const client = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(client, "node_modules", "@vladmandic", "face-api");
const target = join(client, "public", "face-models");

mkdirSync(target, { recursive: true });
for (const model of MODELS) {
  for (const file of [`${model}-weights_manifest.json`, `${model}.bin`]) {
    copyFileSync(join(source, "model", file), join(target, file));
  }
}
// The models and library are MIT licensed; the notice travels with them.
copyFileSync(join(source, "LICENSE"), join(target, "LICENSE.txt"));
