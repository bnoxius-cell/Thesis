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
export { canvasFromFile, clearPhoto } from "./photo";
export { detectClassFaces, loadScanModels, readMatchedFaces } from "./scanFaces";
export { buildReviewImage } from "./compose";
export { MAX_FACES, MIN_MATCH_PX, matchRequest } from "./scanMaths";
