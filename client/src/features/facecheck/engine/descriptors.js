// Face descriptors: the 128 numbers face-api's recognition model gives a face, used by class scans
// (enrolment and matching). Pure, so the server's tests can import it.

export const DESCRIPTOR_LENGTH = 128;
// Three frames of a live face always differ a little; a held-up photo barely does. The server refuses
// enrolments below this (server/utils/classScan.js MIN_ENROL_SPREAD; a test keeps them equal).
export const MIN_ENROL_SPREAD = 0.02;

// Base64 of the float32 values, little-endian: the format the server reads (descriptorFromBase64).
// A DataView sets the byte order explicitly instead of trusting the device's.
export function toBase64Float32(descriptor) {
  const view = new DataView(new ArrayBuffer(descriptor.length * 4));
  descriptor.forEach((value, index) => view.setFloat32(index * 4, value, true));
  let binary = "";
  new Uint8Array(view.buffer).forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

export function descriptorDistance(a, b) {
  let sum = 0;
  for (let index = 0; index < a.length; index += 1) sum += (a[index] - b[index]) ** 2;
  return Math.sqrt(sum);
}

// The largest distance between any two of the descriptors (0 for fewer than two).
export function largestSpread(descriptors) {
  let largest = 0;
  descriptors.forEach((a, index) => {
    descriptors.slice(index + 1).forEach((b) => {
      largest = Math.max(largest, descriptorDistance(a, b));
    });
  });
  return largest;
}
