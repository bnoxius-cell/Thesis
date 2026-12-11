import { describe, test, expect, vi } from 'vitest';
import {
    FACE_MODEL_VERSION, MIN_LUMA, USUAL_BAND,
    compareToUsual, countBlinks, expressionTension, eyeAspectRatio, isTooSlow, liveHint, summarize,
} from '@/features/facecheck/engine/faceSignal.js';
import { sampleFace } from '@/features/facecheck/engine/sampler.js';
import { meanLuma } from '@/features/facecheck/engine/brightness.js';
import { FACE_MODEL_VERSIONS, readingFrom } from '../utils/faceCheck.js';

const NEUTRAL = { neutral: 0.95, happy: 0.02, sad: 0.01, angry: 0.01, fearful: 0, disgusted: 0, surprised: 0.01 };
const HAPPY = { neutral: 0.05, happy: 0.95, sad: 0, angry: 0, fearful: 0, disgusted: 0, surprised: 0 };
const FROWN = { neutral: 0.2, happy: 0, sad: 0.3, angry: 0.5, fearful: 0, disgusted: 0, surprised: 0 };
const OPEN = 0.3;
const LIGHT = 120;

// 20 s at 10 frames a second; `frame(i)` returns the sample's other fields.
const run = (frame, count = 200, stepMs = 100) => Array.from({ length: count }, (_, i) => ({ at: i * stepMs, ...frame(i) }));
const face = (expressions = NEUTRAL, eyeOpenness = OPEN) => ({ luma: LIGHT, face: { expressions, eyeOpenness } });
// Two closed frames in the middle of every `every` frames: by default a blink every 4 s, so 5 in
// the 20 s, 15 a minute.
const isClosed = (i, every) => [every / 2, every / 2 + 1].includes(i % every);
const blinking = (expressions = NEUTRAL, every = 40) => (i) => face(expressions, isClosed(i, every) ? 0.1 : OPEN);

describe('expressionTension', () => {
    test('a smile reads relaxed and a frown reads tense', () => {
        expect(expressionTension(HAPPY)).toBe(0);
        expect(expressionTension(NEUTRAL)).toBeLessThan(0.05);
        expect(expressionTension(FROWN)).toBeCloseTo(0.74);
    });

    test('missing or empty probabilities read as 0', () => {
        expect(expressionTension(undefined)).toBe(0);
        expect(expressionTension({})).toBe(0);
    });
});

describe('eyeAspectRatio', () => {
    const eye = (height) => [
        { x: 0, y: 0 }, { x: 1, y: -height }, { x: 2, y: -height },
        { x: 3, y: 0 }, { x: 2, y: height }, { x: 1, y: height },
    ];
    test('taller eyes read more open', () => {
        expect(eyeAspectRatio(eye(0.5))).toBeCloseTo(1 / 3);
        expect(eyeAspectRatio(eye(0.1))).toBeLessThan(eyeAspectRatio(eye(0.5)));
    });
    test('an eye with no width is null', () => {
        expect(eyeAspectRatio(Array(6).fill({ x: 1, y: 1 }))).toBeNull();
    });
});

describe('countBlinks', () => {
    test('counts each closing and reopening once', () => {
        expect(countBlinks(run(blinking()))).toBe(5);
    });

    test('a steady face has no blinks', () => {
        expect(countBlinks(run(() => face()))).toBe(0);
    });

    test('eyes shut for longer than a blink do not count', () => {
        expect(countBlinks(run((i) => face(NEUTRAL, i >= 50 && i < 70 ? 0.1 : OPEN)))).toBe(0);
    });

    test('losing the face mid-blink does not count', () => {
        const samples = run((i) => {
            if (i === 50) return face(NEUTRAL, 0.1);
            if (i === 51) return { luma: LIGHT, face: null };
            return face();
        });
        expect(countBlinks(samples)).toBe(0);
    });

    test('follows each face: narrower eyes still blink', () => {
        expect(countBlinks(run((i) => face(NEUTRAL, isClosed(i, 40) ? 0.05 : 0.2)))).toBe(5);
    });

    test('no usable frames, no blinks', () => {
        expect(countBlinks([])).toBe(0);
        expect(countBlinks(run(() => ({ luma: 5, face: null })))).toBe(0);
    });
});

describe('summarize', () => {
    test('a steady neutral face gives a low reading in the server\'s ranges', () => {
        const { reading } = summarize(run(blinking()), 20_000);
        expect(reading).toEqual({ tension: 2, blinkPerMin: 15, quality: 1, modelVersion: FACE_MODEL_VERSION });
        expect(readingFrom(reading).error).toBeUndefined();
        expect(FACE_MODEL_VERSIONS).toContain(reading.modelVersion);
    });

    test('a frown reads more tense than a smile', () => {
        const frown = summarize(run(blinking(FROWN)), 20_000).reading;
        const smile = summarize(run(blinking(HAPPY)), 20_000).reading;
        expect(frown.tension).toBeGreaterThan(50);
        expect(smile.tension).toBe(0);
    });

    test('fast blinking raises the reading', () => {
        const calm = summarize(run(blinking(NEUTRAL, 40)), 20_000).reading;
        const fast = summarize(run(blinking(NEUTRAL, 10)), 20_000).reading;
        expect(fast.blinkPerMin).toBeGreaterThan(calm.blinkPerMin);
        expect(fast.tension).toBeGreaterThan(calm.tension);
    });

    test('no face in the frames gives no reading', () => {
        expect(summarize(run(() => ({ luma: LIGHT, face: null })), 20_000)).toEqual({ failure: 'no-face' });
    });

    test('a covered camera or dark room gives no reading', () => {
        expect(summarize(run(() => ({ luma: 3, face: null })), 20_000)).toEqual({ failure: 'too-dark' });
    });

    test('a face in under 70% of frames gives no reading', () => {
        const samples = run((i) => (i % 10 < 4 ? { luma: LIGHT, face: null } : face()));
        expect(summarize(samples, 20_000)).toEqual({ failure: 'no-face' });
    });

    test('at 70% the reading is made and says so', () => {
        const samples = run((i) => (i % 10 < 3 ? { luma: LIGHT, face: null } : face()));
        expect(summarize(samples, 20_000).reading.quality).toBe(0.7);
    });

    test('dim frames count as unusable even with a face', () => {
        const samples = run(() => ({ luma: MIN_LUMA - 1, face: { expressions: NEUTRAL, eyeOpenness: OPEN } }));
        expect(summarize(samples, 20_000)).toEqual({ failure: 'too-dark' });
    });

    test('a slow device gives no reading', () => {
        expect(summarize(run(() => face(), 20, 1000), 20_000)).toEqual({ failure: 'too-slow' });
        expect(summarize([], 0)).toEqual({ failure: 'too-slow' });
    });
});

describe('a slow but usable device', () => {
    test('gets a reading from expression alone', () => {
        const { reading } = summarize(run(() => face(FROWN), 40, 500), 20_000);
        expect(reading.tension).toBe(Math.round(expressionTension(FROWN) * 100));
    });
});

describe('isTooSlow', () => {
    test('waits a few seconds before judging', () => {
        expect(isTooSlow(1, 5000)).toBe(false);
        expect(isTooSlow(8, 6000)).toBe(true);
        expect(isTooSlow(9, 6000)).toBe(false);
    });
});

describe('liveHint', () => {
    test('names what to fix from the recent frames', () => {
        expect(liveHint([])).toBeNull();
        expect(liveHint(run(() => face(), 10))).toBe('ok');
        expect(liveHint(run(() => ({ luma: 3, face: null }), 10))).toBe('too-dark');
        expect(liveHint(run(() => ({ luma: LIGHT, face: null }), 10))).toBe('no-face');
    });
});

describe('compareToUsual', () => {
    const readings = (...values) => values.map((tension) => ({ tension }));

    test('learns the usual over the first three readings', () => {
        expect(compareToUsual({ tension: 40 }, [])).toEqual({ kind: 'learning', needed: 3 });
        expect(compareToUsual({ tension: 40 }, readings(10, 20))).toEqual({ kind: 'learning', needed: 1 });
    });

    test('compares with the median of earlier readings', () => {
        const earlier = readings(10, 20, 30, 90);
        expect(compareToUsual({ tension: 25 }, earlier)).toEqual({ kind: 'usual', usual: 25, difference: 0 });
        expect(compareToUsual({ tension: 25 + USUAL_BAND }, earlier).kind).toBe('usual');
        expect(compareToUsual({ tension: 26 + USUAL_BAND }, earlier).kind).toBe('more-tense');
        expect(compareToUsual({ tension: 24 - USUAL_BAND }, earlier).kind).toBe('more-relaxed');
    });

    test('ignores entries without a number', () => {
        expect(compareToUsual({ tension: 50 }, [null, { tension: 'x' }, ...readings(10, 10)]).kind).toBe('learning');
    });
});

describe('meanLuma', () => {
    test('black is 0, white is 255, no pixels is 0', () => {
        expect(meanLuma(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]))).toBe(0);
        expect(meanLuma(new Uint8ClampedArray([255, 255, 255, 255]))).toBeCloseTo(255);
        expect(meanLuma(new Uint8ClampedArray([]))).toBe(0);
    });
});

describe('sampleFace', () => {
    // A phone's first inference can take seconds (shader compile). It must not count as a slow device.
    test('a slow first inference is not a slow device', async () => {
        vi.useFakeTimers();
        try {
            let calls = 0;
            const detect = async () => {
                calls += 1;
                if (calls === 1) await new Promise((resolve) => setTimeout(resolve, 2500));
                return { expressions: NEUTRAL, eyeOpenness: OPEN };
            };
            const pending = sampleFace({
                video: {},
                detect,
                readLuma: () => LIGHT,
                durationMs: 5000,
                signal: new AbortController().signal,
            });
            await vi.advanceTimersByTimeAsync(10_000);
            const result = await pending;
            expect(result.failure).toBeUndefined();
            expect(result.reading.quality).toBe(1);
        } finally {
            vi.useRealTimers();
        }
    });
});
