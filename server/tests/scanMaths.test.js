import { describe, test, expect } from 'vitest';
import {
    MATCH_DISTANCE, MATCH_MARGIN, MAX_FACES, MAX_REVIEW_BYTES, MAX_REVIEW_SIDE, MIN_BLOCK_PX,
    matchRequest, matchedFaces, paddedBox, pixelBlockSize, readingFor, resultFor, reviewScale, yawFromLandmarks,
} from '@/features/teaching/engine/scanMaths.js';
import {
    MIN_ENROL_SPREAD, descriptorDistance, largestSpread, toBase64Float32,
} from '@/features/facecheck/engine/descriptors.js';
import { descriptorFromBase64 } from '../utils/faceTemplates.js';
import * as classScan from '../utils/classScan.js';
import { MAX_SCAN_PHOTO_BYTES, MAX_SCAN_PHOTO_SIDE } from '../utils/classScanUpload.js';

// A plausible descriptor: 128 values with a length near 1, different for each seed.
const descriptorFor = (seed) => Float32Array.from({ length: 128 }, (_, i) => (Math.sin(seed * 7.3 + i) + 0.2) / 8);
const face = (index, width, descriptor = descriptorFor(index)) => ({
    face: index, box: { x: index * 10, y: 20, width, height: width * 1.2 }, score: 0.9, descriptor,
});

// 68 landmarks, all at the centre, except the two jaw points level with the ears (2 and 14) and the
// nose tip (33), placed as a round head turned by `degrees` would show them.
const turnedHead = (degrees, radius = 50, centre = 200) => {
    const turn = (degrees * Math.PI) / 180;
    const positions = Array.from({ length: 68 }, () => ({ x: centre, y: centre }));
    positions[2] = { x: centre - radius * Math.cos(turn), y: centre };
    positions[14] = { x: centre + radius * Math.cos(turn), y: centre };
    positions[33] = { x: centre + radius * Math.sin(turn), y: centre + 10 };
    return positions;
};

const NEUTRAL = { neutral: 0.9, happy: 0.05, sad: 0.02, angry: 0.01, fearful: 0, disgusted: 0, surprised: 0.02 };
const FROWN = { neutral: 0.2, happy: 0, sad: 0.3, angry: 0.5, fearful: 0, disgusted: 0, surprised: 0 };
const GOOD_READ = { expressions: NEUTRAL, yaw: 5, luma: 120 };

describe('limits shared with the server', () => {
    test('match limits, enrolment spread and review image limits equal the server\'s', () => {
        expect(MAX_FACES).toBe(classScan.MAX_FACES);
        expect(MATCH_DISTANCE).toBe(classScan.MATCH_DISTANCE);
        expect(MATCH_MARGIN).toBe(classScan.MATCH_MARGIN);
        expect(MIN_ENROL_SPREAD).toBe(classScan.MIN_ENROL_SPREAD);
        expect(MAX_REVIEW_BYTES).toBe(MAX_SCAN_PHOTO_BYTES);
        expect(MAX_REVIEW_SIDE).toBe(MAX_SCAN_PHOTO_SIDE);
    });
});

describe('yawFromLandmarks', () => {
    test('reads 0 for a face looking at the camera', () => {
        expect(yawFromLandmarks(turnedHead(0))).toBeCloseTo(0);
    });

    test.each([10, 30, 45, -20, -60])('reads a head turned %i degrees', (degrees) => {
        expect(yawFromLandmarks(turnedHead(degrees))).toBeCloseTo(degrees, 5);
    });

    test('does not depend on how big the face is in the photo', () => {
        expect(yawFromLandmarks(turnedHead(25, 20))).toBeCloseTo(yawFromLandmarks(turnedHead(25, 400)), 5);
    });

    test('stays within the server\'s range when the landmarks are muddled', () => {
        const positions = turnedHead(0);
        [positions[2], positions[14]] = [positions[14], positions[2]];
        positions[33] = { x: 210, y: 200 };
        expect(yawFromLandmarks(positions)).toBe(90);
        positions[33] = { x: 190, y: 200 };
        expect(yawFromLandmarks(positions)).toBe(-90);
    });
});

describe('descriptors', () => {
    test('base64 is the float32 bytes little-endian, and the server reads back the same numbers', () => {
        const descriptor = descriptorFor(3);
        const text = toBase64Float32(descriptor);
        const bytes = Buffer.alloc(512);
        descriptor.forEach((value, index) => bytes.writeFloatLE(value, index * 4));
        expect(text).toBe(bytes.toString('base64'));
        expect(Buffer.from(descriptorFromBase64(text).buffer)).toEqual(Buffer.from(descriptor.buffer));
    });

    test('largestSpread is the widest pair, and 0 for one descriptor', () => {
        const [a, b, c] = [descriptorFor(1), descriptorFor(2), descriptorFor(3)];
        const widest = Math.max(descriptorDistance(a, b), descriptorDistance(a, c), descriptorDistance(b, c));
        expect(largestSpread([a, b, c])).toBe(widest);
        expect(largestSpread([a])).toBe(0);
        expect(descriptorDistance(a, a)).toBe(0);
    });
});

describe('matchRequest', () => {
    test('sends only face indexes and descriptors the server accepts, never a box or pixels', () => {
        const body = matchRequest([face(0, 120), face(1, 60, null), face(2, 200)]);
        expect(body.faces.map(({ face: index }) => index)).toEqual([2, 0]);
        body.faces.forEach((item) => {
            expect(Object.keys(item).sort()).toEqual(['descriptor', 'face']);
            expect(descriptorFromBase64(item.descriptor)).not.toBeNull();
        });
    });

    test('sends at most MAX_FACES, the biggest faces first', () => {
        const faces = Array.from({ length: 90 }, (_, index) => face(index, 80 + index));
        const sent = matchRequest(faces).faces.map(({ face: index }) => index);
        expect(sent).toHaveLength(MAX_FACES);
        expect(sent[0]).toBe(89);
        expect(sent).not.toContain(9);
    });

    test('is empty when no face is big enough to match', () => {
        expect(matchRequest([face(0, 40, null)])).toEqual({ faces: [] });
    });
});

describe('matchedFaces', () => {
    test('answers the matched faces in the matches\' order', () => {
        const faces = [face(0, 100), face(1, 100), face(2, 100)];
        expect(matchedFaces(faces, [{ face: 2 }, { face: 0 }])).toEqual([faces[2], faces[0]]);
    });

    test('throws when a match names a face this scan didn\'t find', () => {
        expect(() => matchedFaces([face(0, 100)], [{ face: 4 }])).toThrow();
    });
});

describe('readingFor', () => {
    test('is a result without the face number, so both modes read a face the same way', () => {
        const found = face(3, 150);
        const { face: index, ...numbers } = resultFor(found, GOOD_READ);
        expect(index).toBe(3);
        expect(readingFor({ box: found.box, score: found.score }, GOOD_READ)).toEqual(numbers);
    });
});

describe('resultFor', () => {
    const token = [{ face: 0, student: 'student-a' }, { face: 3, student: 'student-b' }];

    test('gives the numbers the server checks, which it accepts and bands', () => {
        const results = [
            resultFor(face(0, 140.6), GOOD_READ),
            resultFor(face(3, 150), { ...GOOD_READ, expressions: FROWN }),
        ];
        expect(results[0]).toEqual({
            face: 0, tension: 3, faceWidth: 141, detectScore: 0.9, yaw: 5, luma: 120, topExpressionProbability: 0.9,
        });
        const checked = classScan.scanResultsFrom(JSON.parse(JSON.stringify(results)), token);
        expect(checked.error).toBeUndefined();
        expect(checked.results.map(classScan.bandFor).map(({ band }) => band)).toEqual(['relaxed', 'tense']);
    });

    test('a face with no expressions read is "Couldn\'t tell", not relaxed', () => {
        const result = resultFor(face(0, 140), { expressions: null, yaw: 0, luma: 120 });
        expect(result.topExpressionProbability).toBe(0);
        expect(classScan.bandFor(result)).toMatchObject({ band: 'unsure', unsureReason: 'unclear' });
    });

    test('keeps every number inside the server\'s ranges', () => {
        const result = resultFor({ face: 0, box: { width: 0.4 }, score: 1.2 }, { expressions: FROWN, yaw: -90, luma: 300 });
        expect(result).toMatchObject({ faceWidth: 1, detectScore: 1, luma: 255, yaw: -90 });
        expect(classScan.scanResultsFrom([result], [{ face: 0, student: 's' }]).error).toBeUndefined();
    });
});

describe('review image maths', () => {
    test('blocks make the widest face at most 8 blocks across, never under the floor', () => {
        expect(pixelBlockSize([])).toBe(MIN_BLOCK_PX);
        expect(pixelBlockSize([face(0, 100)])).toBe(MIN_BLOCK_PX);
        expect(pixelBlockSize([face(0, 100), face(1, 401)])).toBe(51);
    });

    test('scales the longest side down to 2560 and never up', () => {
        expect(reviewScale(4000, 3000) * 4000).toBe(2560);
        expect(reviewScale(3000, 4000) * 4000).toBe(2560);
        expect(reviewScale(1600, 1200)).toBe(1);
    });

    test('pads a box on every side, in whole pixels, inside the photo', () => {
        expect(paddedBox({ x: 100, y: 100, width: 100, height: 100 }, 0.15, 1000, 1000))
            .toEqual({ x: 85, y: 85, width: 130, height: 130 });
        expect(paddedBox({ x: 5, y: 950, width: 100, height: 100 }, 0.15, 1000, 1000))
            .toEqual({ x: 0, y: 935, width: 120, height: 65 });
    });
});
