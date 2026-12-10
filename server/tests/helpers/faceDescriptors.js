import { DESCRIPTOR_LENGTH } from '../../utils/faceTemplates.js';

// Made-up face descriptors for class scan tests. Two random unit vectors in 128 dimensions are about 1.4
// apart, so different "people" never match; `near` gives the same person at a chosen distance.

const seeded = (seed) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648 - 0.5;
};

const unit = (values) => {
    const length = Math.hypot(...values);
    return Float32Array.from(values, (value) => value / length);
};

// A new person's face, the same for the same seed.
export const person = (seed) => {
    const next = seeded(seed);
    return unit(Array.from({ length: DESCRIPTOR_LENGTH }, next));
};

// The same face, `gap` away (a random direction picked by `seed`).
export const near = (descriptor, gap, seed = 99) => {
    const direction = person(seed);
    return Float32Array.from(descriptor, (value, index) => value + gap * direction[index]);
};

// What the browser sends: the Float32Array's little-endian bytes in base64.
export const toBase64 = (descriptor) => Buffer.from(Float32Array.from(descriptor).buffer).toString('base64');

// Three enrolment frames of one face that moved a little.
export const enrolmentFrames = (seed) => {
    const face = person(seed);
    return [face, near(face, 0.05, seed + 1), near(face, 0.05, seed + 2)].map(toBase64);
};
