// What the browser already knows about camera permission: "granted", "prompt", "denied", or null when
// it can't say (Firefox and Safari don't offer this for the camera). Asking changes nothing.
export async function cameraPermission() {
  try {
    return (await navigator.permissions.query({ name: "camera" })).state;
  } catch {
    return null;
  }
}
