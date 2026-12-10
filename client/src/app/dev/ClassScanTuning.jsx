import { useEffect, useRef, useState } from "react";
import { Button, Segment } from "@/shared/ui";
import { captureEnrolment } from "@/features/facecheck";
import { descriptorDistance, largestSpread } from "@/features/facecheck/engine/descriptors";
import {
  buildReviewImage, canvasFromFile, clearPhoto, detectClassFaces, loadScanModels, matchRequest, readMatchedFaces,
} from "@/features/teaching/engine";
import { MATCH_DISTANCE, MATCH_MARGIN, MIN_MATCH_PX, reviewScale } from "@/features/teaching/engine/scanMaths";
import { DEFAULT_TILING, tilesFor } from "@/features/teaching/engine/tiles";
import Section from "./Section";
import "./ui-specimen.css";

// Class scan tuning (plan 44, batch E1). Development only: AppRoutes mounts it at /dev/class-scan.
// Everything runs on this device and this page makes no requests except the model files. The photo
// stays in a canvas ref and is cleared on leaving; reference faces live in memory until then.

const TILINGS = [
  { value: 0, label: "Whole photo" },
  { value: 768, label: "768" },
  { value: 1024, label: "1024" },
  { value: 1536, label: "1536" },
];
const PREVIEW_WIDTH = 960;

const fixed = (value, places = 2) => (Number.isFinite(value) ? value.toFixed(places) : "-");
const tilingFor = (tile) => (tile ? { ...DEFAULT_TILING, tile } : null);

// How a face compares with the reference faces, as the server would see it (one face per reference,
// closest first): { ref, distance, lead, matched } or null without a descriptor or references.
function compareToRefs(faces, refs) {
  const nearest = new Map();
  faces.forEach(({ face, descriptor }) => {
    if (!descriptor || refs.length === 0) return;
    const ranked = refs
      .map(({ label, descriptors }) => ({
        ref: label,
        distance: Math.min(...descriptors.map((known) => descriptorDistance(descriptor, known))),
      }))
      .sort((a, b) => a.distance - b.distance);
    const lead = (ranked[1]?.distance ?? Infinity) - ranked[0].distance;
    nearest.set(face, { ...ranked[0], lead, matched: false });
  });
  const taken = new Set();
  [...nearest.values()]
    .filter(({ distance, lead }) => distance < MATCH_DISTANCE && lead >= MATCH_MARGIN)
    .sort((a, b) => a.distance - b.distance)
    .forEach((entry) => {
      if (taken.has(entry.ref)) return;
      taken.add(entry.ref);
      entry.matched = true;
    });
  return nearest;
}

const tokenColour = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// The photo with its tiles and face boxes, numbered by face index. Development only: it shows the photo
// clear, which no student-facing screen ever does.
function drawPreview(canvas, photo, tiles, faces, matchedSet) {
  const scale = Math.min(1, PREVIEW_WIDTH / photo.width);
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const context = canvas.getContext("2d");
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  context.lineWidth = 2;
  context.setLineDash([6, 4]);
  context.strokeStyle = tokenColour("--watch");
  tiles.forEach(({ x, y, width, height }) => context.strokeRect(x * scale, y * scale, width * scale, height * scale));
  context.setLineDash([]);
  context.font = `600 13px ${tokenColour("--font-ui")}`;
  faces.forEach(({ face, box, descriptor }) => {
    let colour = tokenColour(descriptor ? "--accent" : "--text-muted");
    if (matchedSet.has(face)) colour = tokenColour("--good");
    context.strokeStyle = colour;
    context.fillStyle = colour;
    context.strokeRect(box.x * scale, box.y * scale, box.width * scale, box.height * scale);
    context.fillText(String(face), box.x * scale, box.y * scale - 3);
  });
}

export default function ClassScanTuning() {
  const photoRef = useRef(null);
  const previewRef = useRef(null);
  const videoRef = useRef(null);
  const refsRef = useRef([]);
  const captureRef = useRef(null);
  const [tile, setTile] = useState(DEFAULT_TILING.tile);
  const [matchAll, setMatchAll] = useState(false);
  const [status, setStatus] = useState("Pick a group photo.");
  const [decodeMs, setDecodeMs] = useState(null);
  const [run, setRun] = useState(null);
  const [history, setHistory] = useState([]);
  const [reviewUrl, setReviewUrl] = useState(null);
  const [refLabels, setRefLabels] = useState([]);
  const [refLabel, setRefLabel] = useState("");
  const [refStatus, setRefStatus] = useState("-");
  const [capturing, setCapturing] = useState(false);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => {
    if (reviewUrl) URL.revokeObjectURL(reviewUrl);
  }, [reviewUrl]);

  useEffect(() => () => {
    captureRef.current?.abort();
    clearPhoto(photoRef.current);
  }, []);

  async function analyse() {
    const photo = photoRef.current;
    if (!photo) return;
    setBusy(true);
    const times = {};
    const timed = async (name, work) => {
      const startedAt = performance.now();
      const result = await work();
      times[name] = Math.round(performance.now() - startedAt);
      return result;
    };
    try {
      setStatus("Loading models");
      await timed("Models", loadScanModels);
      setStatus("Finding faces");
      const tiling = tilingFor(tile);
      const faces = await timed("Detect and describe", () => detectClassFaces(photo, { tiling }));
      const nearest = compareToRefs(faces, refsRef.current);
      const matches = faces
        .filter(({ face, descriptor }) => nearest.get(face)?.matched || (matchAll && descriptor))
        .map(({ face }) => ({ face }));
      setStatus("Reading matched faces");
      const results = await timed("Read matched", () => readMatchedFaces(photo, faces, matches));
      setStatus("Building the review image");
      const review = await timed("Review image", () => buildReviewImage(photo, faces, matches));

      const tiles = tiling ? tilesFor(photo.width, photo.height, tiling) : [];
      drawPreview(previewRef.current, photo, tiles, faces, new Set(matches.map(({ face }) => face)));
      const resultOf = new Map(results.map((result) => [result.face, result]));
      const request = matchRequest(faces);
      const scale = reviewScale(photo.width, photo.height);
      const setting = TILINGS.find((option) => option.value === tile).label;
      setReviewUrl(URL.createObjectURL(review));
      setRun({
        times,
        tiles: tiles.length,
        found: faces.length,
        readable: request.faces.length,
        matched: matches.length,
        requestKb: new Blob([JSON.stringify(request)]).size / 1024,
        reviewKb: review.size / 1024,
        reviewSize: `${Math.round(photo.width * scale)} x ${Math.round(photo.height * scale)}`,
        rows: faces.map(({ face, box, score, descriptor }) => ({
          face, width: box.width, score, readable: Boolean(descriptor), ...nearest.get(face), result: resultOf.get(face),
        })),
      });
      setHistory((list) => [
        { setting, tiles: tiles.length, found: faces.length, readable: request.faces.length, ms: times["Detect and describe"] },
        ...list,
      ]);
      setStatus("Done");
    } catch (error) {
      console.error("Class scan tuning failed", error);
      setStatus(`Failed: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function onPick(event) {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    clearPhoto(photoRef.current);
    photoRef.current = null;
    setHasPhoto(false);
    setStatus("Opening the photo");
    const startedAt = performance.now();
    try {
      photoRef.current = await canvasFromFile(file);
    } catch (error) {
      console.error("Class scan tuning: the photo couldn't be opened", error);
      setStatus("That photo couldn't be opened.");
      return;
    }
    setHasPhoto(true);
    setDecodeMs(Math.round(performance.now() - startedAt));
    await analyse();
  }

  async function addReference() {
    const controller = new AbortController();
    captureRef.current = controller;
    setCapturing(true);
    const label = refLabel.trim() || `Ref ${refsRef.current.length + 1}`;
    try {
      const result = await captureEnrolment({
        video: videoRef.current,
        signal: controller.signal,
        onStep: setRefStatus,
        onFrame: ({ hint, captured, needed }) => setRefStatus(`${captured} of ${needed} frames (${hint})`),
      });
      if (result.failure) {
        setRefStatus(`Failed: ${result.failure}`);
        return;
      }
      refsRef.current.push({ label, descriptors: result.descriptors });
      setRefLabels(refsRef.current.map((ref) => ref.label));
      setRefLabel("");
      setRefStatus(`Added ${label}, spread ${fixed(largestSpread(result.descriptors), 3)}`);
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("Class scan tuning: reference capture failed", error);
      setRefStatus(`Failed: ${error.reason ?? error.message}`);
    } finally {
      captureRef.current = null;
      setCapturing(false);
    }
  }

  return (
    <main id="main" className="specimen">
      <h1>Class scan tuning</h1>
      <p className="specimen-note">
        Nothing here is sent or saved. Faces narrower than {MIN_MATCH_PX} px get no descriptor. A face
        matches a reference under {MATCH_DISTANCE} when it leads the next reference by {MATCH_MARGIN}.
      </p>

      <Section title="Reference faces (live camera, kept in memory)">
        <video ref={videoRef} className="specimen-video" width="320" height="240" />
        <div className="specimen-stack">
          <label className="specimen-field">
            Name
            <input value={refLabel} onChange={(event) => setRefLabel(event.target.value)} />
          </label>
          <Button onClick={addReference} disabled={capturing}>Add reference face</Button>
          <p>Status: {refStatus}</p>
          <p>References: {refLabels.length ? refLabels.join(", ") : "none"}</p>
        </div>
      </Section>

      <Section title="Photo">
        <div className="specimen-stack">
          <input type="file" accept="image/*" onChange={onPick} disabled={busy} />
          <Segment label="Tiling" options={TILINGS} value={tile} onChange={setTile} />
          <label className="specimen-check">
            <input type="checkbox" checked={matchAll} onChange={(event) => setMatchAll(event.target.checked)} />
            Treat every face with a descriptor as matched
          </label>
          <Button variant="secondary" onClick={analyse} disabled={!hasPhoto || busy}>Run again</Button>
          <p>Status: {status}</p>
        </div>
      </Section>

      <Section title="Found">
        <canvas ref={previewRef} className="specimen-canvas" />
        {run && (
          <dl>
            <div><dt>Tiles</dt><dd>{run.tiles || "none"}</dd></div>
            <div><dt>Faces found</dt><dd>{run.found}</dd></div>
            <div><dt>With a descriptor (sent to match)</dt><dd>{run.readable}</dd></div>
            <div><dt>Matched</dt><dd>{run.matched}</dd></div>
            <div><dt>Match request</dt><dd>{fixed(run.requestKb, 1)} KB of descriptors</dd></div>
            <div><dt>Open photo</dt><dd>{decodeMs ?? "-"} ms</dd></div>
            {Object.entries(run.times).map(([name, ms]) => (
              <div key={name}><dt>{name}</dt><dd>{ms} ms</dd></div>
            ))}
          </dl>
        )}
      </Section>

      {run && (
        <Section title="Faces">
          <div className="specimen-scroll">
            <table className="specimen-table">
              <thead>
                <tr>
                  <th>#</th><th>Width</th><th>Score</th><th>Descriptor</th><th>Nearest</th><th>Distance</th>
                  <th>Lead</th><th>Matched</th><th>Tension</th><th>Yaw</th><th>Light</th><th>Top expr.</th>
                </tr>
              </thead>
              <tbody>
                {run.rows.map((row) => (
                  <tr key={row.face}>
                    <td>{row.face}</td>
                    <td>{fixed(row.width, 0)}</td>
                    <td>{fixed(row.score)}</td>
                    <td>{row.readable ? "yes" : "too small"}</td>
                    <td>{row.ref ?? "-"}</td>
                    <td>{fixed(row.distance, 3)}</td>
                    <td>{fixed(row.lead, 3)}</td>
                    <td>{row.result ? "yes" : "-"}</td>
                    <td>{row.result?.tension ?? "-"}</td>
                    <td>{fixed(row.result?.yaw, 1)}</td>
                    <td>{fixed(row.result?.luma, 0)}</td>
                    <td>{fixed(row.result?.topExpressionProbability)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {history.length > 0 && (
        <Section title="Runs">
          <table className="specimen-table">
            <thead>
              <tr><th>Tiling</th><th>Tiles</th><th>Faces</th><th>With descriptor</th><th>Detect ms</th></tr>
            </thead>
            <tbody>
              {history.map((entry, index) => (
                <tr key={history.length - index}>
                  <td>{entry.setting}</td><td>{entry.tiles}</td><td>{entry.found}</td>
                  <td>{entry.readable}</td><td>{entry.ms}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {reviewUrl && (
        <Section title={`Review image (${run.reviewSize}, ${fixed(run.reviewKb, 0)} KB)`}>
          <img src={reviewUrl} alt="The review image: the photo pixelated except matched faces" className="specimen-canvas" />
        </Section>
      )}
    </main>
  );
}
