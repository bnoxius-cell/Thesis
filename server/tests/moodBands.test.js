// The class mood's bands run on the teacher's device (plan 45, section 4.3): the copy must stay equal to
import { moodSummary } from '@/features/teaching/engine/moodBands';
// the named scan's rules on the server.
import { describe, expect, it } from 'vitest';
import * as mood from '@/features/teaching/engine/moodBands';
import * as classScan from '../utils/classScan.js';

const SHARED = ['MIN_READ_PX', 'MIN_DETECT', 'MAX_YAW', 'MIN_LUMA', 'MIN_TOP_EXPRESSION', 'RELAXED_BELOW', 'TENSE_FROM'];
const CLEAR = { tension: 10, faceWidth: 140, detectScore: 0.9, yaw: 0, luma: 120, topExpressionProbability: 0.9 };

describe('mood bands', () => {
    it.each(SHARED)('%s is the server value', (name) => {
        expect(mood[name]).toBe(classScan[name]);
    });

    it.each([
        [{}, 'relaxed'],
        [{ tension: 19 }, 'relaxed'],
        [{ tension: 20 }, 'neutral'],
        [{ tension: 44 }, 'neutral'],
        [{ tension: 45 }, 'tense'],
        [{ faceWidth: 95 }, 'unsure'],
        [{ faceWidth: 96 }, 'relaxed'],
        [{ detectScore: 0.59 }, 'unsure'],
        [{ yaw: -31 }, 'unsure'],
        [{ yaw: 30 }, 'relaxed'],
        [{ luma: 39 }, 'unsure'],
        [{ topExpressionProbability: 0.39 }, 'unsure'],
    ])('bands %o as %s, like the server', (changes, band) => {
        const reading = { ...CLEAR, ...changes };
        expect(mood.bandFor(reading)).toBe(band);
        expect(classScan.bandFor(reading).band).toBe(band);
    });

    it('tallies readings and counts the readable ones', () => {
        const counts = mood.tallyMood([CLEAR, CLEAR, { ...CLEAR, tension: 50 }, { ...CLEAR, luma: 0 }]);
        expect(counts).toEqual({ relaxed: 2, neutral: 0, tense: 1, unsure: 1 });
        expect(mood.readableCount(counts)).toBe(3);
    });
});

describe('moodSummary', () => {
    const counts = (relaxed, neutral, tense, unsure = 0) => ({ relaxed, neutral, tense, unsure });

    it('names the one face, the majority, or a mixed group', () => {
        expect(moodSummary(counts(0, 0, 1))).toBe('This face looked tense.');
        expect(moodSummary(counts(0, 1, 0, 2))).toBe('The one face that could be read looked neutral.');
        expect(moodSummary(counts(5, 2, 1))).toBe('Overall, the group looked mostly relaxed.');
        expect(moodSummary(counts(2, 2, 1))).toBe("Overall, the group's mood was mixed.");
        expect(moodSummary(counts(0, 0, 0, 3))).toBeNull();
    });
});
