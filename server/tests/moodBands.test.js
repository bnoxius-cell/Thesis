// The class mood's bands run on the teacher's device (plan 45, section 4.3): the copy must stay equal to
// the named scan's rules on the server.
import { describe, expect, it } from 'vitest';
import * as mood from '@/features/teaching/engine/moodBands';
import * as words from '@/features/teaching/copy';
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

const counts = (relaxed, neutral, tense, unsure = 0) => ({ relaxed, neutral, tense, unsure });

describe('mood result', () => {
    it.each([
        [counts(14, 7, 4, 3), 'relaxed'],
        [counts(1, 5, 2), 'neutral'],
        [counts(0, 1, 2), 'tense'],
        [counts(2, 2, 1), 'mixed'],
        [counts(2, 2, 0), 'mixed'],
        [counts(0, 0, 1, 4), 'tense'],
        [counts(0, 0, 0, 3), null],
    ])('gives %o the verdict %s', (totals, verdict) => {
        expect(mood.moodVerdict(totals)).toBe(verdict);
    });

    it.each([
        [counts(14, 7, 4, 3), [56, 28, 16]],
        [counts(1, 1, 1), [34, 33, 33]],
        [counts(1, 1, 4), [17, 17, 66]],
        [counts(1, 2, 4), [14, 29, 57]],
        [counts(0, 0, 5), [0, 0, 100]],
    ])('shares %o out as %o, adding to 100', (totals, percents) => {
        const shares = mood.moodShares(totals);
        expect(shares.map((share) => share.percent)).toEqual(percents);
        expect(shares.map((share) => share.band)).toEqual(['relaxed', 'neutral', 'tense']);
        expect(shares.reduce((sum, share) => sum + share.percent, 0)).toBe(100);
    });

    it('always adds to 100', () => {
        for (let relaxed = 0; relaxed <= 20; relaxed += 1) {
            for (let neutral = 0; neutral <= 20; neutral += 1) {
                const shares = mood.moodShares(counts(relaxed, neutral, 7));
                expect(shares.reduce((sum, share) => sum + share.percent, 0)).toBe(100);
            }
        }
    });

    it('names the room, or the one face', () => {
        expect(words.verdictHeading(counts(5, 2, 1))).toBe('Mostly relaxed');
        expect(words.verdictHeading(counts(2, 2, 1))).toBe('A mixed room');
        expect(words.verdictHeading(counts(0, 0, 1))).toBe('This face looked tense');
        expect(words.verdictHeading(counts(0, 1, 0, 2))).toBe('The one face that could be read looked neutral');
    });

    it('counts the faces found and read', () => {
        expect(words.facesFoundLine(counts(14, 7, 4, 3))).toBe('28 faces found, 25 read');
        expect(words.facesFoundLine(counts(1, 0, 0))).toBe('1 face found, 1 read');
    });

    it('says what could be done', () => {
        expect(words.moodAdvice(counts(3, 0, 0))).toContain('carry on as planned');
        expect(words.moodAdvice(counts(0, 3, 0))).toContain('short poll');
        expect(words.moodAdvice(counts(0, 0, 3))).toContain('short breather');
        expect(words.moodAdvice(counts(1, 1, 1))).toContain('looked different');
        expect(words.moodAdvice(counts(0, 0, 1, 5))).toContain("One face can't describe a class");
    });

    it('says what was left out', () => {
        expect(words.unreadLine(counts(3, 0, 0))).toBeNull();
        expect(words.unreadLine(counts(14, 7, 4, 3))).toBe("3 faces couldn't be read and aren't in the percentages.");
        expect(words.unreadLine(counts(2, 0, 0, 1))).toBe("1 face couldn't be read and isn't in the percentages.");
        expect(words.unreadLine(counts(2, 0, 0, 3)))
            .toBe("3 faces couldn't be read and aren't in the percentages. Treat this as a rough picture.");
        expect(words.unreadLine(counts(1, 0, 0, 1))).toBe("1 face couldn't be read.");
        expect(words.unreadLine(counts(1, 0, 0, 3))).toBe("3 faces couldn't be read. Treat this as a rough picture.");
    });

    it('stays empty when nothing could be read', () => {
        expect(words.verdictHeading(counts(0, 0, 0, 3))).toBeNull();
        expect(mood.moodShares(counts(0, 0, 0, 3))).toEqual([]);
    });
});
