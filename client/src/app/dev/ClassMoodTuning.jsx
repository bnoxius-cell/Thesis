import { useEffect, useRef, useState } from "react";
import { Segment } from "@/shared/ui";
import {
  canvasFromFile, clearPhoto, findClassFaces, loadMoodModels, readClassFaces,
} from "@/features/teaching/engine";
import { bandFor, MIN_READ_FACES, readableCount, tallyMood } from "@/features/teaching/engine/moodBands";
import { DEFAULT_TILING, tilesFor } from "@/features/teaching/engine/tiles";
import Section from "./Section";
import "./ui-specimen.css";

// Class mood tuning (plan 45, batch U1). Development only: AppRoutes mounts it at /dev/class-mood.
// Everything runs on this device and this page makes no requests except the model files. It shows each
// face's size and band, which the real flow never does.

const TILINGS = [
  { value: 0, label: "Whole photo" },
  { value: DEFAULT_TILING.tile, label: "Tiles" },
];
const PREVIEW_WIDTH = 960;

const tokenColour = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const BAND_TOKENS = { relaxed: "--good", neutral: "--border-input", tense: "--watch", unsure: "--text-muted" };

function drawPreview(canvas, photo, readings) {
  const scale = Math.min(1, PREVIEW_WIDTH / photo.width);
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const context = canvas.getContext("2d");
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  context.lineWidth = 2;
  context.font = `600 13px ${tokenColour("--font-ui")}`;
  readings.forEach((reading, index) => {
    const { x, y, width, height } = reading.box;
    context.strokeStyle = tokenColour(BAND_TOKENS[bandFor(reading)]);
    context.fillStyle = context.strokeStyle;
    context.strokeRect(x * scale, y * scale, width * scale, height * scale);
    context.fillText(String(index), x * scale, y * scale - 3);
  });
}

export default function ClassMoodTuning() {
  const photoRef = useRef(null);
  const previewRef = useRef(null);
  const [tile, setTile] = useState(DEFAULT_TILING.tile);
  const [status, setStatus] = useState("Pick a group photo.");
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => clearPhoto(photoRef.current), []);

  async function analyse(tileSize) {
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
      await timed("Models", loadMoodModels);
      setStatus("Reading faces");
      const tiling = tileSize ? DEFAULT_TILING : null;
      const faces = await timed("Detect", () => findClassFaces(photo, { tiling }));
      const readings = await timed("Read", () => readClassFaces(photo, faces));
      drawPreview(previewRef.current, photo, readings);
      setRun({
        times,
        tiles: tiling ? tilesFor(photo.width, photo.height, tiling).length : 0,
        found: faces.length,
        counts: tallyMood(readings),
        readings,
      });
      setStatus("Done");
    } catch (error) {
      console.error("Class mood tuning failed", error);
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
    try {
      photoRef.current = await canvasFromFile(file);
    } catch (error) {
      console.error("Class mood tuning: the photo couldn't be opened", error);
      setStatus("That photo couldn't be opened.");
      return;
    }
    await analyse(tile);
  }

  const changeTile = (next) => {
    setTile(next);
    analyse(next);
  };

  return (
    <main id="main" className="specimen">
      <h1>Class mood tuning</h1>
      <p className="specimen-note">
        Nothing here is sent or saved. A teacher is shown a result only from {MIN_READ_FACES} readable faces.
      </p>

      <Section title="Photo">
        <div className="specimen-stack">
          <input type="file" accept="image/*" onChange={onPick} disabled={busy} />
          <Segment label="Tiling" options={TILINGS} value={tile} onChange={changeTile} disabled={busy} />
          <p>Status: {status}</p>
        </div>
      </Section>

      <Section title="Found">
        <canvas ref={previewRef} className="specimen-canvas" />
        {run && (
          <dl>
            <div><dt>Tiles</dt><dd>{run.tiles || "none"}</dd></div>
            <div><dt>Faces found</dt><dd>{run.found}</dd></div>
            <div><dt>Readable</dt><dd>{readableCount(run.counts)}</dd></div>
            {Object.entries(run.counts).map(([band, count]) => (
              <div key={band}><dt>{band}</dt><dd>{count}</dd></div>
            ))}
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
                <tr><th>#</th><th>Width</th><th>Score</th><th>Band</th><th>Tension</th><th>Yaw</th><th>Light</th><th>Top expr.</th></tr>
              </thead>
              <tbody>
                {run.readings.map((reading, index) => (
                  <tr key={index}>
                    <td>{index}</td><td>{reading.faceWidth}</td><td>{reading.detectScore}</td><td>{bandFor(reading)}</td>
                    <td>{reading.tension}</td><td>{reading.yaw}</td><td>{reading.luma}</td><td>{reading.topExpressionProbability}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </main>
  );
}
