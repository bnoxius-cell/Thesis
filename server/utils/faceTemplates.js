import crypto from 'node:crypto';

// Face templates for class scans (plan 44, section 3): the 128 numbers face-api computes for a face.
// They come in as base64 of 128 float32 values, little-endian (what a Float32Array's bytes are in every
// browser), and are stored only sealed with AES-256-GCM under FACE_TEMPLATE_KEY, which lives in the server
// env and never in the database. Nothing here logs a descriptor or puts one in an error message.

export const DESCRIPTOR_LENGTH = 128;
const DESCRIPTOR_BYTES = DESCRIPTOR_LENGTH * 4;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const CIPHER = 'aes-256-gcm';
// A real face-api descriptor has a length close to 1; anything far off isn't one.
const MIN_NORM = 0.5;
const MAX_NORM = 2;

// The 32-byte key from FACE_TEMPLATE_KEY (base64), or null when it's missing or the wrong size.
export const templateKey = (env = process.env) => {
    const text = env.FACE_TEMPLATE_KEY?.trim();
    if (!text) return null;
    const key = Buffer.from(text, 'base64');
    return key.length === KEY_BYTES && key.toString('base64') === text ? key : null;
};

const toBytes = (descriptor) => {
    const bytes = Buffer.alloc(DESCRIPTOR_BYTES);
    descriptor.forEach((value, index) => bytes.writeFloatLE(value, index * 4));
    return bytes;
};

const fromBytes = (bytes) => Float32Array.from({ length: DESCRIPTOR_LENGTH }, (_, index) => bytes.readFloatLE(index * 4));

// Mongoose hands stored binary back as a Buffer, or as a BSON Binary from a lean query.
const asBuffer = (value) => (Buffer.isBuffer(value) ? value : Buffer.from(value.buffer));

export const sealDescriptor = (descriptor, key) => {
    const iv = crypto.randomBytes(IV_BYTES);
    const cipher = crypto.createCipheriv(CIPHER, key, iv);
    const data = Buffer.concat([cipher.update(toBytes(descriptor)), cipher.final()]);
    return { iv, tag: cipher.getAuthTag(), data };
};

// Throws when the record was changed or sealed with another key.
export const openDescriptor = (sealed, key) => {
    const decipher = crypto.createDecipheriv(CIPHER, key, asBuffer(sealed.iv));
    decipher.setAuthTag(asBuffer(sealed.tag));
    const bytes = Buffer.concat([decipher.update(asBuffer(sealed.data)), decipher.final()]);
    if (bytes.length !== DESCRIPTOR_BYTES) throw new Error('A face template has the wrong size');
    return fromBytes(bytes);
};

export const distance = (a, b) => {
    let sum = 0;
    for (let index = 0; index < a.length; index += 1) sum += (a[index] - b[index]) ** 2;
    return Math.sqrt(sum);
};

const norm = (descriptor) => distance(descriptor, new Float32Array(descriptor.length));

// A Float32Array from the browser's base64, or null when it isn't a plausible descriptor. Buffer.from
// skips characters that aren't base64, so the text must also be exactly what the bytes encode to.
export const descriptorFromBase64 = (text) => {
    if (typeof text !== 'string') return null;
    const bytes = Buffer.from(text, 'base64');
    if (bytes.length !== DESCRIPTOR_BYTES || bytes.toString('base64') !== text) return null;
    const descriptor = fromBytes(bytes);
    if (!descriptor.every(Number.isFinite)) return null;
    const length = norm(descriptor);
    return length >= MIN_NORM && length <= MAX_NORM ? descriptor : null;
};
