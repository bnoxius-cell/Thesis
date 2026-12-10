import { describe, test, expect } from 'vitest';
import { MATCH_DISTANCE, MATCH_MARGIN, matchFaces, enrolmentProblem } from '../utils/classScan.js';
import { distance } from '../utils/faceTemplates.js';
import { person, near } from './helpers/faceDescriptors.js';

// Two-number "descriptors" keep the distances easy to read; matching doesn't care about the length.
const student = (studentId, ...descriptors) => ({ studentId, descriptors });
const face = (index, descriptor) => ({ face: index, descriptor });

describe('matchFaces', () => {
    test('a face close to one student matches them, using their nearest descriptor', () => {
        const students = [student('ana', [5, 5], [0, 0]), student('ben', [3, 0])];
        expect(matchFaces([face(0, [0.1, 0])], students)).toEqual([{ face: 0, studentId: 'ana', distance: expect.closeTo(0.1) }]);
    });

    test('nobody to match, or nobody close enough, matches nothing', () => {
        expect(matchFaces([face(0, [0, 0])], [])).toEqual([]);
        expect(matchFaces([face(0, [0, 0])], [student('ana', [1, 0])])).toEqual([]);
    });

    test('two faces nearest the same student: only the closer one gets them', () => {
        const students = [student('ana', [0, 0]), student('ben', [5, 5])];
        expect(matchFaces([face(0, [0.3, 0]), face(1, [0.1, 0])], students)).toEqual([
            { face: 1, studentId: 'ana', distance: expect.closeTo(0.1) },
        ]);
    });

    test('a face about as close to two students matches neither', () => {
        const students = [student('ana', [0, 0]), student('ben', [0.4, 0])];
        const between = [0.17, 0];
        expect(distance(between, [0.4, 0]) - distance(between, [0, 0])).toBeLessThan(MATCH_MARGIN);
        expect(matchFaces([face(0, between)], students)).toEqual([]);
        // Clearly closer to one: matched.
        expect(matchFaces([face(0, [0.02, 0])], students)).toEqual([{ face: 0, studentId: 'ana', distance: expect.closeTo(0.02) }]);
    });

    test('a face exactly at the threshold does not match', () => {
        const atThreshold = [MATCH_DISTANCE, 0];
        expect(distance(atThreshold, [0, 0])).toBe(MATCH_DISTANCE);
        expect(matchFaces([face(0, atThreshold)], [student('ana', [0, 0])])).toEqual([]);
    });

    test('the nearest pairs are taken first across a class', () => {
        const [ana, ben, cy] = [person(1), person(2), person(3)];
        const students = [student('ana', ana), student('ben', ben), student('cy', cy)];
        const faces = [face(0, near(cy, 0.2)), face(1, near(ana, 0.1)), face(2, person(4)), face(3, near(ben, 0.3))];
        expect(matchFaces(faces, students).map(({ face: index, studentId }) => [index, studentId]))
            .toEqual([[1, 'ana'], [0, 'cy'], [3, 'ben']]);
    });
});

describe('enrolmentProblem', () => {
    test('one face that moved a little is fine', () => {
        const face0 = person(10);
        expect(enrolmentProblem([face0, near(face0, 0.05, 1), near(face0, 0.05, 2)])).toBeNull();
    });

    test('identical frames (a held-up photo) and unrelated faces are refused', () => {
        const face0 = person(11);
        expect(enrolmentProblem([face0, face0, near(face0, 0.001)])).toMatch(/all the same/);
        expect(enrolmentProblem([person(12), person(13), person(14)])).toMatch(/one face/);
        expect(enrolmentProblem([face0, near(face0, 0.05), near(face0, 0.5)])).toMatch(/one face/);
    });
});
