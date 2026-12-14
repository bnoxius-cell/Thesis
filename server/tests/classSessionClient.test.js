// The client side of a class session that needs no browser (plans 47 and 51): the limits it shares with
// the server, the smile rule, one photo, the report's numbers, and the flow's and report's words.
import { describe, expect, it, vi } from 'vitest';
import { SMILE_MIN, isSmiling, tallySession } from '@/features/teaching/engine/moodBands';
import * as rules from '@/features/teaching/session/sessionRules';
import {
    bucketSeconds, photoChange, pooledCounts, sessionSummary, timeline,
} from '@/features/teaching/session/sessionMaths';
import {
    SESSION_FAILURES, agoLine, changeLine, clockText, inViewLine, liveCounts, liveVerdict, photoStatus,
    photosLine, saveFailedLine,
} from '@/features/teaching/session/sessionCopy';
import { READING_OPTIONS, lastReadingLine } from '@/features/teaching/copy';
import { takePhoto } from '@/features/teaching/session/takePhoto';
import * as report from '@/features/teaching/session/sessionReportCopy';
import { ENGINE_VERSION_PATTERN } from '../utils/classMood.js';
import * as server from '../utils/classSession.js';

const SHARED = [
    'SESSION_NOTICE_VERSION', 'SESSION_NOTE_MAX', 'MAX_SESSION_MINUTES', 'STALE_MINUTES', 'MAX_PHOTOS',
];

describe('session rules', () => {
    it.each(SHARED)('%s is the server value', (name) => {
        expect(rules[name]).toBe(server[name]);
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
// `list` is one [relaxed, neutral, tense, unsure, smiling] per sample, 15 seconds apart.
const session = (list) => list.map((counts, i) => sample(i * 15, ...counts));
const times = (n, counts) => Array.from({ length: n }, () => counts);

describe('timeline', () => {
    it.each([
        [0, 60], [59 * 60, 60], [60 * 60, 60], [61 * 60, 120], [120 * 60, 120], [121 * 60, 180], [180 * 60, 180],
    ])('buckets %i seconds into %i', (seconds, size) => {
        expect(bucketSeconds(seconds)).toBe(size);
    });

    it.each([59, 60, 61, 120, 121, 180])('never has over 60 points for %i minutes', (minutes) => {
        const seconds = minutes * 60;
        const { relaxed } = timeline([sample(0, 1), sample(seconds, 1)], seconds);
        expect(relaxed.length).toBeLessThanOrEqual(60);
        expect(relaxed.at(-1).value).toBe(100);
    });

    it('pools each bucket and leaves a gap where no face was read', () => {
        const samples = [sample(0, 3, 0, 1, 0, 2), sample(30, 1, 0, 3, 1, 0), sample(70, 0, 0, 0, 4), sample(125, 1)];
        const { relaxed, tense, smiling } = timeline(samples, 180);
        expect(relaxed).toEqual([
            { t: 0, value: 50, read: 8, unsure: 1 },
            { t: 60, value: null, read: 0, unsure: 4 },
            { t: 120, value: 100, read: 1, unsure: 0 },
        ]);
        expect(tense.map((point) => point.value)).toEqual([50, null, 0]);
        expect(smiling.map((point) => point.value)).toEqual([25, null, 0]);
    });
});

describe('session summary', () => {
    it('takes the middle reading as typical, in faces of 10', () => {
        const samples = session([[9, 0, 1, 0, 0], [3, 0, 7, 0, 0], [1, 0, 3, 0, 0], [0, 0, 0, 5, 0]]);
        expect(sessionSummary(samples).typicalTense).toBe(7);
    });

    it('ignores a lone face when naming the most tense and most relaxed moments', () => {
        const samples = session([[6, 0, 4, 0, 0], [10, 0, 0, 0, 0], [0, 0, 1, 9, 0], [3, 0, 7, 0, 0], [8, 0, 2, 0, 0]]);
        const summary = sessionSummary(samples);
        expect(summary.mostTense).toEqual({ t: 45, count: 7, read: 10 });
        expect(summary.mostRelaxed).toEqual({ t: 15, count: 10, read: 10 });
    });

    it('names a peak only from 30% of the faces read', () => {
        expect(sessionSummary(session([[8, 0, 2, 0, 0]])).mostTense).toBeNull();
        expect(sessionSummary(session([[7, 0, 3, 0, 0]])).mostTense).toEqual({ t: 0, count: 3, read: 10 });
    });

    it('needs three readings in each quarter to compare the start and end', () => {
        expect(sessionSummary(session(times(11, [10, 0, 0, 0, 0]))).change).toBeNull();
        expect(sessionSummary(session(times(12, [10, 0, 0, 0, 0]))).change).toEqual({ band: null });
    });

    const quarters = (start, end) => sessionSummary(session([...times(3, start), ...times(6, [5, 5, 0, 0, 0]), ...times(3, end)])).change;

    it('reports tension that moved by 15 points', () => {
        expect(quarters([16, 0, 4, 0, 0], [13, 0, 7, 0, 0])).toEqual({ band: 'tense', start: 2, end: 4 });
        expect(quarters([13, 0, 7, 0, 0], [16, 0, 4, 0, 0])).toEqual({ band: 'tense', start: 4, end: 2 });
        // 14 points of tension and of relaxation: about the same.
        expect(quarters([80, 0, 20, 0, 0], [66, 0, 34, 0, 0])).toEqual({ band: null });
    });

    it('looks at relaxed faces when tension stayed put', () => {
        expect(quarters([8, 12, 0, 0, 0], [16, 4, 0, 0, 0])).toEqual({ band: 'relaxed', start: 4, end: 8 });
    });

    it('mentions smiles only when there were some', () => {
        expect(sessionSummary(session([[10, 0, 0, 0, 0]])).smiles).toBeNull();
        expect(sessionSummary(session([[10, 0, 0, 0, 1], [10, 0, 0, 0, 3]])).smiles).toEqual({ percent: 20, t: 15 });
        expect(sessionSummary(session([[0, 0, 1, 0, 0], ...times(3, [10, 0, 0, 0, 0]), [1, 0, 0, 0, 1]])).smiles)
            .toEqual({ percent: 3, t: null });
    });

    it('counts the faces in view', () => {
        expect(sessionSummary(session([[10, 0, 0, 2, 0], [20, 0, 0, 4, 0], [30, 0, 0, 0, 0]])).facesInView)
            .toEqual({ usual: 24, least: 12, most: 30 });
    });

    it('mentions reading quality from 30% unread', () => {
        expect(sessionSummary(session([[71, 0, 0, 29, 0]])).unread).toBeNull();
        expect(sessionSummary(session([[70, 0, 0, 30, 0]])).unread).toEqual({ unsure: 30, faces: 100 });
    });

    it('says how often faces were read', () => {
        expect(sessionSummary(session(times(4, [1, 0, 0, 0, 0]))).coverage).toEqual({ count: 4, everySeconds: 15 });
        expect(sessionSummary([sample(0, 1)]).coverage).toEqual({ count: 1, everySeconds: null });
    });

    it.each([[[]], [session(times(12, [0, 0, 0, 0, 0]))]])('has nothing to say when no face was seen', (samples) => {
        const summary = sessionSummary(samples);
        const { coverage, ...rest } = summary;
        expect(Object.values(rest).every((value) => value === null)).toBe(true);
        expect(coverage?.count ?? 0).toBe(samples.length);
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
    const ended = (video) => ({
        state: 'ended', startedAt, seconds: 5220, totals: { relaxed: 8, neutral: 1, tense: 1, unsure: 0, smiling: 2 }, video,
    });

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
    });

    it('writes only the lines that apply, with clock times from the start', () => {
        const lines = report.summaryLines(sessionSummary(session(times(12, [5, 0, 5, 0, 0]))), startedAt);
        expect(lines).toEqual([
            'Most of the time, about 5 of 10 faces read looked tense.',
            'At 10:05 AM, 5 of 10 faces read looked tense, the most this session.',
            'At 10:05 AM, 5 of 10 faces read looked relaxed, the most this session.',
            'Faces looked about the same from start to end.',
            'Usually 10 faces in view.',
            'Read 12 times, about every 15 seconds.',
        ]);
        expect(report.summaryLines(sessionSummary([]), startedAt)).toEqual([]);
    });

    it('says which way the faces changed, and when most could not be read', () => {
        const samples = session([...times(3, [4, 0, 6, 12, 0]), ...times(6, [10, 0, 0, 12, 0]), ...times(3, [8, 0, 2, 12, 0])]);
        const lines = report.summaryLines(sessionSummary(samples), startedAt);
        expect(lines).toContain('Faces looked less tense toward the end (about 6 in 10 at the start, 2 in 10 at the end).');
        expect(lines).toContain('Most faces couldn\'t be read. Put the camera closer to the class or add light.');
    });

    it('turns timeline points into chart points', () => {
        const [point] = report.chartPoints([{ t: 60, value: null, read: 0, unsure: 3 }], startedAt);
        expect(point).toMatchObject({ t: 60, value: null, title: '10:06 AM', label: '10:06', emptyText: 'No face read' });
        expect(point.details).toEqual([{ label: 'Faces read', value: 0 }, { label: "Couldn't tell", value: 3 }]);
    });

    it('says on a class row where the video is', () => {
        const onDevice = ended({ state: 'onDevice', device: 'Safari on iPhone' });
        expect(report.sessionRow(onDevice, true).meta).toBe('Mostly relaxed · Video on this device');
        expect(report.sessionRow(onDevice, false).meta).toBe('Mostly relaxed · Video on Safari on iPhone');
        expect(report.sessionRow(ended({ state: 'deleted', device: 'x' }), false).meta).toBe('Mostly relaxed · No video');
        expect(report.sessionRow({ ...onDevice, state: 'recording' }, false)).toEqual({
            title: 'Recording now', meta: 'Started 10:05 AM on Safari on iPhone',
        });
    });

    it('gives a session without a video a row and a delete text', () => {
        const photos = ended(undefined);
        expect(report.sessionRow(photos, false).meta).toBe('Mostly relaxed · No video');
        expect(report.sessionRow({ ...photos, state: 'recording' }, false).meta).toBe('Started 10:05 AM');
        expect(report.deleteReportText(photos, false).note).toBeNull();
    });

    it('says what deleting a report does to the video', () => {
        const onDevice = ended({ state: 'onDevice', device: 'Chrome on Windows' });
        expect(report.deleteReportText(onDevice, true).body).toContain('The video is deleted too.');
        expect(report.deleteReportText(onDevice, false).note).toContain('on Chrome on Windows is deleted the next time');
        expect(report.deleteReportText(ended({ state: 'none' }), false)).toEqual({
            body: "The counts and your note are deleted. This can't be undone.", note: null,
        });
    });
});
