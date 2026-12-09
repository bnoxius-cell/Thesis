// The front camera for the face check. Video only, never recorded: frames are read in memory and
// dropped. Every way out goes through stopCamera, which turns the camera light off.

const CONSTRAINTS = Object.freeze({
  audio: false,
  video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
});

// getUserMedia error names, by what the student can do about them.
const REASONS = Object.freeze({
  NotAllowedError: "denied",
  SecurityError: "denied",
  NotFoundError: "no-camera",
  OverconstrainedError: "no-camera",
  NotReadableError: "camera-busy",
  AbortError: "camera-busy",
});

// A failure the UI can name: reason is "no-camera", "denied", "camera-busy" or "camera-failed".
export class CameraError extends Error {
  constructor(reason, cause) {
    super(`Camera unavailable: ${reason}`, { cause });
    this.reason = reason;
  }
}

const canAsk = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

// Whether to offer the face check at all. Browsers list cameras before permission (without names);
// if listing fails, say yes and let opening the camera give the real answer.
export async function hasCamera() {
  if (!canAsk()) return false;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.some((device) => device.kind === "videoinput");
  } catch {
    return true;
  }
}

export function stopCamera(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

// Opens the camera. If the check was cancelled while the browser was asking, the stream is
// stopped at once and an AbortError is thrown, so the light never stays on.
export async function openCamera(signal) {
  if (!canAsk()) throw new CameraError("no-camera");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
  } catch (error) {
    throw new CameraError(REASONS[error?.name] ?? "camera-failed", error);
  }
  if (signal.aborted) {
    stopCamera(stream);
    throw signal.reason;
  }
  return stream;
}

// Shows the stream in the page's <video> and waits for the first frame. iOS only plays inline,
// muted video, and React doesn't reliably set `muted`, so both are set here.
export async function attachCamera(video, stream) {
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (error) {
    throw new CameraError("camera-failed", error);
  }
}

export function detachCamera(video) {
  if (video) video.srcObject = null;
}
