// One scan from a chosen photo to the review image (plan 44, section 2.3). The engine and the match call
// are passed in, so a test can run this without a browser. The photo lives in `photoRef` while this runs and
// is cleared on every way out; only the pixelated review image leaves it.
//
// Answers { draft: { blob, matchToken, matched, results } }, { failure: { kind, message? } }, or null when
// `signal` was aborted (the teacher cancelled or left).
export async function runScan({ file, signal, photoRef, engine, match, onStep }) {
  let photo = null;
  try {
    try {
      photo = await engine.canvasFromFile(file);
    } catch {
      return signal.aborted ? null : { failure: { kind: "photo" } };
    }
    signal.throwIfAborted();
    photoRef.current = photo;

    onStep({ step: "loading" });
    await engine.loadScanModels();
    signal.throwIfAborted();

    onStep({ step: "analysing" });
    const faces = await engine.detectClassFaces(photo, {
      signal,
      onProgress: (progress) => onStep({ step: "analysing", progress }),
    });
    signal.throwIfAborted();
    const body = engine.matchRequest(faces);
    if (!body.faces.length) return { failure: { kind: faces.length ? "tooSmall" : "noFaces" } };

    const { data, error } = await match(body);
    signal.throwIfAborted();
    if (error) return { failure: { kind: "server", message: error } };
    const { matchToken, matches } = data;
    if (!matches.length) return { failure: { kind: "nobody" } };

    const results = await engine.readMatchedFaces(photo, faces, matches, { signal });
    const blob = await engine.buildReviewImage(photo, faces, matches);
    signal.throwIfAborted();
    return { draft: { blob, matchToken, matched: matches.length, results } };
  } catch {
    // Not logged: an engine error could carry photo data.
    return signal.aborted ? null : { failure: { kind: "engine" } };
  } finally {
    engine.clearPhoto(photo);
    if (photoRef.current === photo) photoRef.current = null;
  }
}
