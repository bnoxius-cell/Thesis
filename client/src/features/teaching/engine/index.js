// The class scan engine's public API (plan 44, section 2.3). Nothing here loads face-api.js until a
// function below runs. One scan, in order:
//   const photo = await canvasFromFile(file);           keep it in a ref; clear the file input
//   await loadScanModels();                             optional, to show a loading step
//   const faces = await detectClassFaces(photo);
//   const body = matchRequest(faces);                   descriptors only; skip the request if body.faces is empty
//   const { matchToken, matches } = (POST /api/classes/teaching/:id/scans/match with body)
//   const results = await readMatchedFaces(photo, faces, matches);
//   const review = await buildReviewImage(photo, faces, matches);   the JPEG Blob to show and upload
//   clearPhoto(photo);                                  also when the teacher cancels or leaves
// Then POST /api/classes/teaching/:id/scans as multipart: photo (review), matchToken, moment, note,
// results (JSON.stringify(results)).
//
// A class mood (plan 45, section 4.2) shares the photo helpers and does this instead:
//   await loadMoodModels();                             detector, landmarks and expressions only
//   const faces = await findClassFaces(photo);
//   const readings = await readClassFaces(photo, faces);
//   const counts = tallyMood(readings);                 moodBands.js; drop the readings
//   const image = await buildMoodImage(photo);          the plain JPEG kept for 30 days
//   clearPhoto(photo);
// On Save the four counts and that picture are sent (POST /api/classes/teaching/:id/moods): no face or
// descriptor.
//
// A class session (plan 51) does this for every photo (session/takePhoto.js):
//   await loadMoodModels();                             once, before the first photo
//   const frame = canvasFromVideo(video);
//   const faces = await findClassFaces(frame);
//   const readings = await readClassFaces(frame, faces);
//   const counts = tallySession(readings);              moodBands.js; drop the readings
//   const image = await buildMoodImage(frame);          only when a face was read
//   clearPhoto(frame);
// `t`, the five counts and that plain picture are sent; no face or descriptor.
export { canvasFromFile, canvasFromVideo, clearPhoto } from "./photo";
export { tallySession } from "./moodBands";
export {
  detectClassFaces, findClassFaces, loadMoodModels, loadScanModels, readClassFaces, readMatchedFaces,
} from "./scanFaces";
export { buildMoodImage, buildReviewImage } from "./compose";
export { MAX_FACES, MIN_MATCH_PX, matchRequest } from "./scanMaths";
