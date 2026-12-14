// The client side of a class session that needs no browser (plans 47 and 51): the limits it shares with
// the server, the smile rule, one photo, the report's numbers, and the flow's and report's words.
import { describe, expect, it, vi } from 'vitest';
import { SMILE_MIN, isSmiling, tallySession } from '@/features/teaching/engine/moodBands';
import * as rules from '@/features/teaching/session/sessionRules';
import { photoChange, photoSummary, pooledCounts } from '@/features/teaching/session/sessionMaths';
import {
    SESSION_FAILURES, agoLine, changeLine, clockText, inViewLine, liveCounts, liveVerdict, photoStatus,
    photosLine, saveFailedLine,
} from '@/features/teaching/session/sessionCopy';
import { READING_OPTIONS, lastReadingLine } from '@/features/teaching/copy';
import { takePhoto } from '@/features/teaching/session/takePhoto';
import * as report from '@/features/teaching/session/sessionReportCopy';
import { ENGINE_VERSION_PATTERN } from '../utils/classMood.js';
import * as server from '../utils/classSession.js';
import { PHOTO_DAYS } from '../utils/classScan.js';

const SHARED = [
    'SESSION_NOTICE_VERSION', 'SESSION_NOTE_MAX', 'MAX_SESSION_MINUTES', 'MAX_PHOTOS',
];

describe('session rules', () => {
    it.each(SHARED)('%s is the server value', (name) => {
        expect(rules[name]).toBe(server[name]);
    });

    it('keeps photos as long as the server does', () => {
        expect(rules.PHOTO_DAYS).toBe(PHOTO_DAYS);
    });

    it('offers the intervals the server accepts, five minutes first', () => {
        expect(rules.PHOTO_INTERVALS).toEqual(server.PHOTO_INTERVALS);
        expect(rules.PHOTO_INTERVALS).toContain(rules.DEFAULT_INTERVAL);
        expect(rules.DEFAULT_INTERVAL).toBe(300);
        expect(rules.PHOTO_INTERVALS.map(rules.intervalLabel)).toEqual(['30 s', '1 min', '2 min', '5 min', '10 min']);
    });

    it('sends an engine version the server accepts', () => {
        expect(rules.SESSION_ENGINE_VERSION).toMatch(ENGINE_VERSION_PATTERN);
    });
});

const face = (changes = {}) => ({
    neutral: 0, happy: 0, sad: 0, angry: 0, fearful: 0, disgusted: 0, surprised: 0, ...changes,
});
const reading = (changes = {}) => ({
    tension: 10, faceWidth: 140, detectScore: 0.9, yaw: 0, luma: 120, topExpressionProbability: 0.9,
    smiling: false, ...changes,
});

describe('smiles', () => {
    it.each([
        [face({ happy: 0.49, neutral: 0.4 }), false],
        [face({ happy: SMILE_MIN, neutral: 0.4 }), true],
        [face({ happy: 0.9 }), true],
        [face({ happy: 0.5, angry: 0.6 }), false],
        [null, false],
    ])('reads %o as smiling: %s', (expressions, smiling) => {
        expect(isSmiling(expressions)).toBe(smiling);
    });

    it('never counts a face that could not be read', () => {
        const readings = [reading({ smiling: true }), reading({ smiling: true, luma: 0 }), reading({ tension: 50 })];
        expect(tallySession(readings)).toEqual({ relaxed: 1, neutral: 0, tense: 1, unsure: 1, smiling: 1 });
    });
});

describe('takePhoto', () => {
    const fakeEngine = (readings, overrides = {}) => {
        const frames = [];
        const never = () => {
            throw new Error('A session never computes a descriptor or matches a face.');
        };
        return {
            frames,
            canvasFromVideo: () => {
                frames.push({ width: 1920, height: 1080 });
                return frames.at(-1);
            },
            findClassFaces: async () => readings.map((_, i) => ({ box: i })),
            readClassFaces: async () => readings,
            buildMoodImage: vi.fn(async (frame) => `jpeg of ${frame.width} wide`),
            clearPhoto: (frame) => {
                if (frame) frame.width = frame.height = 0;
            },
            detectClassFaces: never,
            readMatchedFaces: never,
            matchRequest: never,
            ...overrides,
        };
    };

    it('answers the counts and the picture, and clears the frame', async () => {
        const engine = fakeEngine([reading({ smiling: true }), reading({ tension: 30 }), reading({ yaw: 80 })]);
        const photo = await takePhoto({ video: {}, t: 45, engine });
        expect(photo).toEqual({
            counts: { t: 45, relaxed: 1, neutral: 1, tense: 0, unsure: 1, smiling: 1 }, image: 'jpeg of 1920 wide',
        });
        expect(server.sampleFrom(photo.counts)).toEqual({ sample: photo.counts });
        expect(engine.frames).toEqual([{ width: 0, height: 0 }]);
    });

    it.each([[[]], [[reading({ yaw: 80 })]]])('makes no picture when no face can be read', async (readings) => {
        const engine = fakeEngine(readings);
        const photo = await takePhoto({ video: {}, t: 0, engine });
        expect(photo.image).toBeNull();
        expect(engine.buildMoodImage).not.toHaveBeenCalled();
    });

    it('answers null when aborted, and clears the frame', async () => {
        const controller = new AbortController();
        const engine = fakeEngine([reading()], {
            findClassFaces: async () => {
                controller.abort();
                return [];
            },
        });
        expect(await takePhoto({ video: {}, t: 0, engine, signal: controller.signal })).toBeNull();
        expect(engine.frames).toEqual([{ width: 0, height: 0 }]);
    });

    it('passes an engine failure on, clears the frame and logs nothing', async () => {
        const spies = ['log', 'warn', 'error'].map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
        const engine = fakeEngine([], {
            readClassFaces: async () => {
                throw new Error('boom');
            },
        });
        await expect(takePhoto({ video: {}, t: 0, engine })).rejects.toThrow('boom');
        expect(engine.frames).toEqual([{ width: 0, height: 0 }]);
        spies.forEach((spy) => {
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        });
    });
});

const sample = (t, relaxed = 0, neutral = 0, tense = 0, unsure = 0, smiling = 0) => ({
    t, relaxed, neutral, tense, unsure, smiling,
});
// `list` is one [relaxed, neutral, tense, unsure, smiling] per photo, 5 minutes apart.
const photos = (...list) => list.map((counts, i) => sample(i * 300, ...counts));
const summaryOf = (...list) => photoSummary(photos(...list), 300);

describe('photo summary', () => {
    it('has no comparison or most tense photo with only one photo', () => {
        expect(summaryOf([5, 0, 5, 0, 1])).toMatchObject({
            change: null, mostTense: null, smiles: 10, facesInView: { least: 10, most: 10 },
            coverage: { count: 1, apart: null },
        });
    });

    it('compares the first photo with the last, in faces of 10', () => {
        expect(summaryOf([8, 0, 2, 0, 0], [5, 0, 5, 0, 0]).change).toEqual({ band: 'tense', start: 2, end: 5 });
        expect(summaryOf([8, 12, 0, 0, 0], [5, 0, 5, 0, 0], [16, 4, 0, 0, 0]).change)
            .toEqual({ band: 'relaxed', start: 4, end: 8 });
    });

    it('counts a 15 point move and not less', () => {
        expect(summaryOf([17, 0, 3, 0, 0], [14, 0, 6, 0, 0]).change).toMatchObject({ band: 'tense' });
        expect(summaryOf([80, 0, 20, 0, 0], [66, 0, 34, 0, 0]).change).toEqual({ band: null, everyPhoto: true });
    });

    it('says whether a photo in between differed', () => {
        expect(summaryOf([8, 0, 2, 0, 0], [2, 0, 8, 0, 0], [8, 0, 2, 0, 0]).change)
            .toEqual({ band: null, everyPhoto: false });
    });

    it('names the most tense photo, never one with a lone face', () => {
        expect(summaryOf([6, 0, 4, 0, 0], [3, 0, 7, 0, 0], [0, 0, 1, 9, 0]).mostTense)
            .toEqual({ number: 2, t: 300, count: 7, read: 10 });
    });

    it('names no most tense photo on a tie or under 30% of the faces read', () => {
        expect(summaryOf([3, 0, 7, 0, 0], [6, 0, 14, 0, 0]).mostTense).toBeNull();
        expect(summaryOf([8, 0, 2, 0, 0], [9, 0, 1, 0, 0]).mostTense).toBeNull();
        expect(summaryOf([7, 0, 3, 0, 0], [9, 0, 1, 0, 0]).mostTense).toMatchObject({ number: 1, count: 3 });
    });

    it('mentions reading quality from 30% unread', () => {
        expect(summaryOf([71, 0, 0, 29, 0]).unread).toBeNull();
        expect(summaryOf([70, 0, 0, 30, 0]).unread).toEqual({ unsure: 30, faces: 100 });
    });

    it('gives the interval only when no photo came late', () => {
        expect(summaryOf([1, 0, 0, 0, 0], [1, 0, 0, 0, 0], [1, 0, 0, 0, 0]).coverage).toEqual({ count: 3, apart: 300 });
        expect(photoSummary([sample(0, 1), sample(600, 1)], 300).coverage).toEqual({ count: 2, apart: null });
    });

    it('pools the totals for the verdict and tiles', () => {
        const totals = { relaxed: 14, neutral: 7, tense: 4, unsure: 3, smiling: 5 };
        expect(pooledCounts(totals)).toMatchObject({ read: 25, unsure: 3, verdict: 'relaxed', smilingPercent: 20 });
        expect(pooledCounts(totals).shares.map((share) => share.percent)).toEqual([56, 28, 16]);
        const none = { relaxed: 0, neutral: 0, tense: 0, unsure: 2, smiling: 0 };
        expect(pooledCounts(none)).toEqual({ read: 0, unsure: 2, verdict: null, shares: [], smilingPercent: null });
    });
});

// Batch C1: the chooser's third option, the class card line, and the live panel's words and maths.
describe('reading chooser', () => {
    it('offers a class session, closed for a while after a class scan', () => {
        expect(READING_OPTIONS.map((option) => option.path)).toEqual(['mood', 'scan', 'session']);
        const session = READING_OPTIONS.find((option) => option.path === 'session');
        expect(session).toMatchObject({ title: 'Class session (recording)', blockedBy: 'lastScanAt', after: 'class scan' });
    });

    it('names whichever reading was last', () => {
        const at = (day) => `2026-12-${String(day).padStart(2, '0')}T04:00:00Z`;
        expect(lastReadingLine({ lastMoodAt: null, lastScanAt: null, lastSessionAt: null })).toBe('No readings yet');
        expect(lastReadingLine({ lastMoodAt: at(9), lastScanAt: at(8), lastSessionAt: at(10) })).toBe('Last class session Dec 10');
        expect(lastReadingLine({ lastMoodAt: at(11), lastScanAt: at(8), lastSessionAt: at(10) })).toBe('Last class mood Dec 11');
        expect(lastReadingLine({ lastMoodAt: at(9), lastScanAt: at(11), lastSessionAt: at(10) })).toBe('Last class scan Dec 11');
        // A finished session moves lastMoodAt to its end too.
        expect(lastReadingLine({ lastMoodAt: at(10), lastScanAt: null, lastSessionAt: at(10) })).toBe('Last class session Dec 10');
        expect(lastReadingLine({ lastMoodAt: at(10), lastScanAt: at(10) })).toBe('Last class scan Dec 10');
    });
});

describe('session words', () => {
    it('says when photos are taken', () => {
        expect(photosLine(30)).toContain('then one every 30 s, up to 3.');
        expect(photosLine(300)).toContain('then one every 5 min, up to 3.');
    });

    it('shows time like a clock', () => {
        expect(clockText(0)).toBe('0:00');
        expect(clockText(768.9)).toBe('12:48');
        expect(clockText(3725)).toBe('1:02:05');
    });

    it('has a title, body or server message, and button for every failure', () => {
        Object.entries(SESSION_FAILURES).forEach(([kind, [title, body, button]]) => {
            expect(title, kind).toBeTruthy();
            expect(button, kind).toBeTruthy();
            if (kind !== 'gap') expect(body, kind).toBeTruthy();
        });
    });

    it('says what is not saved yet', () => {
        expect(saveFailedLine(0)).toContain("so the session isn't saved yet.");
        expect(saveFailedLine(1)).toContain("so 1 photo isn't saved yet.");
        expect(saveFailedLine(2)).toContain("so 2 photos aren't saved yet.");
    });

    const kept = (n) => Array.from({ length: n }, () => ({ status: 'kept' }));
    const status = (changes) => photoStatus({ photos: [], taking: false, notRead: null, nextT: 300, seconds: 12, ...changes });

    it.each([
        [{ taking: true }, 'Taking photo 1…', null],
        [{ photos: [{ status: 'sending' }] }, 'Taking photo 1…', null],
        [{ photos: kept(1) }, 'Photo 1 of 3 kept.', 'Next in 4:48.'],
        [{ photos: kept(3) }, 'All 3 photos kept. The camera stays on until you stop it.', null],
        [{ notRead: 0 }, "No face could be read in that photo, so it wasn't kept.", 'Next try in 4:48.'],
        [{}, 'No photo yet.', 'Next try in 4:48.'],
        [{ photos: [...kept(1), { status: 'failed' }], taking: true }, "Photo 2 couldn't be saved yet. Trying again.", null],
    ])('tells the teacher where the photos are (%o)', (changes, text, next) => {
        expect(status(changes)).toEqual({ text, next });
    });
});

describe('live mood panel', () => {
    it('gives a verdict only when a face was read', () => {
        expect(liveVerdict(sample(0, 14, 1, 1, 0))).toEqual({ emoji: '😌', text: 'Most faces looked relaxed' });
        expect(liveVerdict(sample(0, 1, 1, 5))).toEqual({ emoji: '😟', text: 'Most faces looked tense' });
        expect(liveVerdict(sample(0, 2, 2, 2))).toEqual({ emoji: '🔀', text: 'Faces looked mixed' });
        expect(liveVerdict(sample(0, 0, 1, 0, 3))).toEqual({ emoji: '😐', text: 'The one face read looked neutral' });
        expect(liveVerdict(sample(0, 0, 0, 0, 3))).toEqual({ emoji: '❔', text: 'No face could be read' });
        expect(liveVerdict(sample(0))).toEqual({ emoji: '❔', text: 'No faces in view' });
    });

    it('counts faces, never students, and never says stressed', () => {
        const counts = sample(0, 14, 1, 1, 2, 3);
        expect(liveCounts(counts).map(({ emoji, text }) => `${emoji} ${text}`))
            .toEqual(['😌 14 relaxed', '😐 1 neutral', '😟 1 tense', '🙂 3 smiling', "❔ 2 couldn't tell"]);
        expect(inViewLine(counts)).toBe('18 faces in view, 16 read.');
        const words = [liveVerdict(counts).text, inViewLine(counts), ...liveCounts(counts).map(({ text }) => text)].join(' ');
        expect(words).not.toMatch(/student|stress/i);
    });

    it('says how long ago the reading was', () => {
        expect(agoLine(3)).toBe('Read just now');
        expect(agoLine(12)).toBe('Read 12 seconds ago');
        expect(agoLine(60)).toBe('Read 1 minute ago');
        expect(agoLine(150)).toBe('Read 2 minutes ago');
    });

    it('compares a photo with the one before', () => {
        const counts = (relaxed, neutral, tense) => sample(0, relaxed, neutral, tense);
        expect(photoChange(counts(8, 0, 2), counts(5, 0, 5))).toEqual({ band: 'tense', direction: 'more' });
        expect(photoChange(counts(5, 0, 5), counts(8, 0, 2))).toEqual({ band: 'tense', direction: 'less' });
        expect(photoChange(counts(8, 2, 0), counts(5, 5, 0))).toEqual({ band: 'relaxed', direction: 'less' });
    });

    it('counts a 15 point move and not less', () => {
        const counts = (relaxed, tense) => sample(0, relaxed, 0, tense);
        expect(photoChange(counts(17, 3), counts(14, 6))).toEqual({ band: 'tense', direction: 'more' });
        expect(photoChange(counts(17, 3), counts(15, 5))).toEqual({ band: null });
    });

    it('has nothing to compare without a photo before with a face read', () => {
        expect(photoChange(undefined, sample(0, 1))).toBeNull();
        expect(photoChange(sample(0, 0, 0, 0, 3), sample(0, 1))).toBeNull();
        expect(photoChange(sample(0, 1), sample(0))).toBeNull();
    });

    it('writes the comparison as a line', () => {
        expect(changeLine(null)).toBeNull();
        expect(changeLine({ band: null })).toBe('About the same as the photo before.');
        expect(changeLine({ band: 'tense', direction: 'more' })).toBe('More faces looked tense than in the photo before.');
        expect(changeLine({ band: 'relaxed', direction: 'less' })).toBe('Fewer faces looked relaxed than in the photo before.');
    });
});

describe('report words', () => {
    const startedAt = new Date(2026, 11, 11, 10, 5).toISOString();
    const at = (minutes) => new Date(new Date(startedAt).getTime() + minutes * 60_000).toISOString();
    const ended = (changes = {}) => ({
        state: 'ended', startedAt, endedAt: at(12), seconds: 600, intervalSeconds: 300, photoCount: 3,
        photosKeptUntil: new Date(2027, 0, 10, 10, 5).toISOString(),
        totals: { relaxed: 8, neutral: 1, tense: 1, unsure: 0, smiling: 2 }, ...changes,
    });
    const old = ended({ intervalSeconds: null, seconds: 5220, endedAt: at(90), photoCount: 0, photosKeptUntil: null });
    const lines = (...list) => report.summaryLines(summaryOf(...list), startedAt);

    it.each([[10, 'under 1 min'], [3120, '52 min'], [5220, '1 h 27 min'], [7200, '2 h']])('%i seconds is %s', (seconds, text) => {
        expect(report.durationText(seconds)).toBe(text);
    });

    it('names the pooled verdict', () => {
        expect(report.sessionVerdict({ relaxed: 8, neutral: 1, tense: 1, unsure: 0 }).text).toBe('Mostly relaxed');
        expect(report.sessionVerdict({ relaxed: 1, neutral: 1, tense: 1, unsure: 0 }).text).toBe('A mixed session');
        expect(report.sessionVerdict({ relaxed: 0, neutral: 0, tense: 0, unsure: 4 }).text).toBe('No face could be read');
    });

    it('gives each tile its percent, or a dash when no face was read', () => {
        expect(report.tileValues({ relaxed: 14, neutral: 7, tense: 4, unsure: 3, smiling: 5 })).toEqual([
            { band: 'relaxed', value: '56%' }, { band: 'neutral', value: '28%' },
            { band: 'tense', value: '16%' }, { band: 'smiling', value: '20%' },
        ]);
        const none = report.tileValues({ relaxed: 0, neutral: 0, tense: 0, unsure: 2, smiling: 0 });
        expect(none.map((tile) => tile.value)).toEqual(['–', '–', '–', '–']);
        expect(report.unreadLine(1)).toBe("1 face couldn't be read");
        expect(report.unreadLine(3)).toBe("3 faces couldn't be read");
    });

    it('heads a photo session with its times and interval, an old one with its recorded time', () => {
        expect(report.reportTimes(ended())).toBe('10:05 AM to 10:17 AM · a photo every 5 min');
        expect(report.reportTimes(old)).toBe('10:05 AM to 11:35 AM · 1 h 27 min recorded');
        expect(report.reportTimes(ended({ state: 'recording', endedAt: null }))).toBe('Started 10:05 AM');
    });

    it('writes only the lines that apply', () => {
        expect(lines([8, 0, 2, 0, 1], [3, 0, 7, 0, 0], [5, 0, 5, 0, 1])).toEqual([
            'From the first photo to the last, faces looked more tense (about 2 in 10, then 5 in 10).',
            'Photo 2 (10:10 AM) had the most faces looking tense: 7 of 10 read.',
            'Smiles were seen in 7% of faces read.',
            '10 faces in view in each photo.',
            '3 photos, 5 minutes apart.',
        ]);
        expect(lines([10, 0, 0, 2, 0])).toEqual(['12 faces in view in each photo.', '1 photo.']);
        expect(report.summaryLines(photoSummary([], 300), startedAt)).toEqual([]);
    });

    it('covers a short stop, a range of faces and faces that could not be read', () => {
        expect(lines([8, 0, 2, 12, 0], [18, 0, 12, 0, 0])).toEqual([
            'From the first photo to the last, faces looked more tense (about 2 in 10, then 4 in 10).',
            'Photo 2 (10:10 AM) had the most faces looking tense: 12 of 30 read.',
            'From 22 to 30 faces in view.',
            '2 photos, stopped before the third.',
        ]);
        expect(lines([4, 0, 0, 6, 0])).toContain("Most faces couldn't be read. Put the camera closer to the class or add light.");
    });

    it('says why a photo cannot be opened', () => {
        const gone = (changes, days) => report.photoGoneLine(
            { photoId: null, photoDeleted: false, ...changes }, startedAt, new Date(startedAt).getTime() + days * 86_400_000,
        );
        expect(gone({ photoId: 'abc' }, 1)).toBeNull();
        expect(gone({}, 1)).toBe('No photo kept (files were off)');
        expect(gone({ photoDeleted: true }, 29)).toBe('Photo deleted');
        expect(gone({ photoDeleted: true }, 30)).toBe('Deleted after 30 days');
    });

    it('writes a class page row for each kind of session', () => {
        expect(report.sessionRow(ended()).meta).toBe('Mostly relaxed · 3 photos kept until Jan 10');
        expect(report.sessionRow(ended()).title).toContain('· 12 min');
        expect(report.sessionRow(ended({ photoCount: 1 })).meta).toBe('Mostly relaxed · 1 photo kept until Jan 10');
        expect(report.sessionRow(ended({ photoCount: 0, photosKeptUntil: null })).meta).toBe('Mostly relaxed · no photo kept');
        expect(report.sessionRow(old).meta).toBe('Mostly relaxed · Older video session');
        expect(report.sessionRow(old).title).toContain('· 1 h 27 min');
        expect(report.sessionRow(ended({ state: 'recording' }))).toEqual({ title: 'Running now', meta: 'Started 10:05 AM' });
    });

    it('lists what deleting a report removes, and words the older sessions their own way', () => {
        expect(report.deleteReportText(ended())).toContain('your note and the photos are deleted');
        expect(report.deleteReportText(old)).toBe("The counts and your note are deleted. This can't be undone.");
        expect(report.honestyText(ended())).toContain('counted in every photo');
        expect(report.honestyText(old)).toContain('counted many times');
    });
});
