import { describe, test, expect } from 'vitest';
import crypto from 'node:crypto';
import {
    templateKey, sealDescriptor, openDescriptor, descriptorFromBase64, distance,
} from '../utils/faceTemplates.js';
import { person, toBase64 } from './helpers/faceDescriptors.js';

const KEY = crypto.randomBytes(32);

describe('templateKey', () => {
    test('reads a 32-byte base64 key and refuses anything else', () => {
        expect(templateKey({ FACE_TEMPLATE_KEY: KEY.toString('base64') })).toEqual(KEY);
        for (const value of [undefined, '', '   ', crypto.randomBytes(16).toString('base64'), `${KEY.toString('base64')}!!`, 'not base64']) {
            expect(templateKey({ FACE_TEMPLATE_KEY: value })).toBeNull();
        }
    });
});

describe('sealing descriptors', () => {
    test('a sealed descriptor opens to the same numbers and holds none of them in the clear', () => {
        const face = person(1);
        const sealed = sealDescriptor(face, KEY);
        expect(sealed.iv).toHaveLength(12);
        expect(sealed.tag).toHaveLength(16);
        expect(sealed.data.equals(Buffer.from(face.buffer))).toBe(false);
        expect(openDescriptor(sealed, KEY)).toEqual(face);
    });

    test('each seal uses a new IV', () => {
        const face = person(2);
        expect(sealDescriptor(face, KEY).iv.equals(sealDescriptor(face, KEY).iv)).toBe(false);
    });

    test('a changed byte or another key fails to open', () => {
        const sealed = sealDescriptor(person(3), KEY);
        const flipped = (buffer) => {
            const copy = Buffer.from(buffer);
            copy[0] ^= 1;
            return copy;
        };
        expect(() => openDescriptor({ ...sealed, data: flipped(sealed.data) }, KEY)).toThrow();
        expect(() => openDescriptor({ ...sealed, tag: flipped(sealed.tag) }, KEY)).toThrow();
        expect(() => openDescriptor(sealed, crypto.randomBytes(32))).toThrow();
    });
});

describe('descriptorFromBase64', () => {
    test('reads 128 little-endian float32 values', () => {
        const face = person(4);
        expect(descriptorFromBase64(toBase64(face))).toEqual(face);
    });

    test('refuses anything that is not a plausible descriptor', () => {
        const good = toBase64(person(5));
        const withNaN = Float32Array.from(person(5));
        withNaN[7] = Number.NaN;
        const cases = [
            undefined, 42, '', [good],
            Buffer.alloc(511, 1).toString('base64'),
            Buffer.alloc(516, 1).toString('base64'),
            toBase64(withNaN),
            toBase64(new Float32Array(128)),
            toBase64(person(5).map((value) => value * 3)),
            `${good.slice(0, 10)}*${good.slice(10)}`,
            ` ${good}`,
        ];
        cases.forEach((value) => expect(descriptorFromBase64(value)).toBeNull());
    });
});

test('distance is Euclidean', () => {
    expect(distance([0, 0], [3, 4])).toBe(5);
});
