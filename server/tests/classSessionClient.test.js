// The client side of a class session that needs no browser (plan 47, batch E1): the limits it shares with
// the server, the smile rule, one sample, the device label, the report's numbers, and the video store's
// behaviour where there is no database.
import { describe, expect, it, vi } from 'vitest';
import { SMILE_MIN, isSmiling, tallySession } from '@/features/teaching/engine/moodBands';
import { deviceLabel, isSafari } from '@/features/teaching/session/deviceLabel';
import * as rules from '@/features/teaching/session/sessionRules';
import {
    CHANGE_MINUTES, bucketSeconds, pooledCounts, recentChange, sessionSummary, timeline,
} from '@/features/teaching/session/sessionMaths';
import {
    SESSION_FAILURES, agoLine, changeLine, clockText, inViewLine, liveCounts, liveVerdict, roomLine,
} from '@/features/teaching/session/sessionCopy';
import { READING_OPTIONS, lastReadingLine } from '@/features/teaching/copy';
import { takeSample } from '@/features/teaching/session/takeSample';
import * as report from '@/features/teaching/session/sessionReportCopy';
import * as videoStore from '@/features/teaching/session/videoStore';
import { ENGINE_VERSION_PATTERN } from '../utils/classMood.js';
import * as server from '../utils/classSession.js';

const SHARED = [
    'SESSION_NOTICE_VERSION', 'SESSION_NOTE_MAX', 'MIN_SAMPLE_GAP_SECONDS', 'MAX_SESSION_MINUTES', 'MAX_BATCH',
    'STALE_MINUTES',
];

describe('session rules', () => {
    it.each(SHARED)('%s is the server value', (name) => {
        expect(rules[name]).toBe(server[name]);
    });

    it('sends an engine version the server accepts', () => {
        expect(rules.SESSION_ENGINE_VERSION).toMatch(ENGINE_VERSION_PATTERN);
    });

    it('picks the best format the browser can record', () => {
        expect(rules.pickMimeType(() => true)).toBe('video/webm;codecs=vp8');
        expect(rules.pickMimeType((type) => type !== 'video/webm;codecs=vp8')).toBe('video/webm;codecs=vp9');
        // Safari: MP4 only.
        expect(rules.pickMimeType((type) => type.startsWith('video/mp4'))).toBe('video/mp4;codecs=avc1');
        expect(rules.pickMimeType((type) => type === 'video/mp4')).toBe('video/mp4');
        expect(rules.pickMimeType(() => false)).toBeNull();
    });

    it('counts the minutes of video that fit', () => {
        expect(rules.bytesPerMinute()).toBe(5_625_000);
        expect(rules.minutesOfRoom(5_625_000 * 30)).toBe(30);
        expect(rules.minutesOfRoom(5_625_000 * 30 - 1)).toBe(29);
        expect(rules.minutesOfRoom(0)).toBe(0);
        expect(rules.minutesOfRoom(null)).toBeNull();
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

describe('takeSample', () => {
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
            clearPhoto: (frame) => {
                if (frame) frame.width = frame.height = 0;
            },
            detectClassFaces: never,
            readMatchedFaces: never,
            matchRequest: never,
            ...overrides,
        };
    };

    it('answers the counts and clears the frame', async () => {
        const engine = fakeEngine([reading({ smiling: true }), reading({ tension: 30 }), reading({ yaw: 80 })]);
        const sample = await takeSample({ video: {}, t: 45, engine });
        expect(sample).toEqual({ t: 45, relaxed: 1, neutral: 1, tense: 0, unsure: 1, smiling: 1 });
        expect(server.sampleFrom(sample)).toEqual({ sample });
        expect(engine.frames).toEqual([{ width: 0, height: 0 }]);
    });

    it('answers zeros when no face is in view', async () => {
        const sample = await takeSample({ video: {}, t: 0, engine: fakeEngine([]) });
        expect(sample).toEqual({ t: 0, relaxed: 0, neutral: 0, tense: 0, unsure: 0, smiling: 0 });
    });

    it('answers null when aborted, and clears the frame', async () => {
        const controller = new AbortController();
        const engine = fakeEngine([reading()], {
            findClassFaces: async () => {
                controller.abort();
                return [];
            },
        });
        expect(await takeSample({ video: {}, t: 0, engine, signal: controller.signal })).toBeNull();
        expect(engine.frames).toEqual([{ width: 0, height: 0 }]);
    });

    it('passes an engine failure on, clears the frame and logs nothing', async () => {
        const spies = ['log', 'warn', 'error'].map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
        const engine = fakeEngine([], {
            readClassFaces: async () => {
                throw new Error('boom');
            },
        });
        await expect(takeSample({ video: {}, t: 0, engine })).rejects.toThrow('boom');
        expect(engine.frames).toEqual([{ width: 0, height: 0 }]);
        spies.forEach((spy) => {
            expect(spy).not.toHaveBeenCalled();
            spy.mockRestore();
        });
    });
});

const AGENTS = [
    ['Chrome on Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'],
    ['Edge on Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'],
    ['Firefox on Linux', 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0'],
    ['Safari on Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15'],
    ['Safari on iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1'],
    ['Chrome on iPad', 'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'],
    ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'],
    ['Chrome on ChromeOS', 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'],
    ['Browser on Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36'],
    ['Browser on a device', ''],
];

describe('device label', () => {
    it.each(AGENTS)('is %s', (label, userAgent) => {
        expect(deviceLabel(userAgent)).toBe(label);
        expect(label).toMatch(server.DEVICE_PATTERN);
        expect(isSafari(userAgent)).toBe(label.startsWith('Safari'));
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

// Node has no IndexedDB, like some private windows.
describe('video store with no database', () => {
    it('refuses to start a recording', async () => {
        await expect(videoStore.openStore()).rejects.toThrow(videoStore.VideoStoreError);
        await expect(videoStore.beginRecording({ sessionId: 'a' })).rejects.toThrow(videoStore.VideoStoreError);
    });

    it('reads empty and writes nothing', async () => {
        expect(await videoStore.getVideo('a')).toBeNull();
        expect(await videoStore.listRecordings('u')).toEqual([]);
        expect(await videoStore.pendingFor('a')).toEqual([]);
        await videoStore.addChunk('a', 0, new Blob(['x']));
        await videoStore.endRecording('a', { seconds: 1 });
        await videoStore.addPending('a', [sample(0)]);
        await videoStore.dropPending('a', 0);
        await videoStore.dropPending('a', null);
        await videoStore.deleteVideo('a');
    });

    it('says it does not know how much room there is', async () => {
        expect(await videoStore.storageRoom()).toEqual({ free: null, persisted: false });
        expect(await videoStore.askPersist()).toBe(false);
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

describe('recording words', () => {
    it('says how much video fits', () => {
        expect(roomLine(null)).toBe('About 340 MB an hour. Use your own device.');
        expect(roomLine(45)).toBe('About 340 MB an hour. Room for about 45 minutes here. Use your own device.');
        expect(roomLine(119)).toBe('About 340 MB an hour. Room for about 1 hour here. Use your own device.');
        expect(roomLine(400)).toBe('About 340 MB an hour. Room for about 6 hours here. Use your own device.');
    });

    it('shows recorded time like a clock', () => {
        expect(clockText(0)).toBe('0:00');
        expect(clockText(768.9)).toBe('12:48');
        expect(clockText(3725)).toBe('1:02:05');
    });

    it('has a title, body or server message, and button for every failure', () => {
        Object.entries(SESSION_FAILURES).forEach(([kind, [title, body, button]]) => {
            expect(title, kind).toBeTruthy();
            expect(button, kind).toBeTruthy();
            if (!['gap', 'already'].includes(kind)) expect(body, kind).toBeTruthy();
        });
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

    // Readings every 15 s from t = 0 to 360: the 4 minutes before the last minute, then the last minute.
    const readings = (early, late) => Array.from({ length: 25 }, (_, i) => sample(i * 15, ...(i * 15 > 300 ? late : early)));

    it('compares the last minute with about five minutes earlier', () => {
        expect(CHANGE_MINUTES).toBe(5);
        expect(recentChange(readings([8, 0, 2], [5, 0, 5]))).toEqual({ band: 'tense', direction: 'more' });
        expect(recentChange(readings([5, 0, 5], [8, 0, 2]))).toEqual({ band: 'tense', direction: 'less' });
        expect(recentChange(readings([8, 2, 0], [5, 5, 0]))).toEqual({ band: 'relaxed', direction: 'less' });
        expect(recentChange(readings([8, 0, 2], [7, 0, 3]))).toEqual({ band: null });
    });

    it('counts a 15 point move and not less', () => {
        expect(recentChange(readings([17, 0, 3], [14, 0, 6]))).toEqual({ band: 'tense', direction: 'more' });
        expect(recentChange(readings([17, 0, 3], [15, 0, 5]))).toEqual({ band: null });
    });

    it('waits until both stretches have enough readings with a face read', () => {
        expect(recentChange([])).toBeNull();
        expect(recentChange(readings([8, 0, 2], [5, 0, 5]).slice(-10))).toBeNull();
        const unread = readings([0, 0, 0, 3], [5, 0, 5]);
        expect(recentChange(unread)).toBeNull();
    });

    it('writes the comparison as a line', () => {
        expect(changeLine(null, 5)).toBeNull();
        expect(changeLine({ band: null }, 5)).toBe('About the same as 5 minutes ago.');
        expect(changeLine({ band: 'tense', direction: 'more' }, 5)).toBe('More faces looked tense than 5 minutes ago.');
        expect(changeLine({ band: 'relaxed', direction: 'less' }, 5)).toBe('Fewer faces looked relaxed than 5 minutes ago.');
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

    it('says what deleting a report does to the video', () => {
        const onDevice = ended({ state: 'onDevice', device: 'Chrome on Windows' });
        expect(report.deleteReportText(onDevice, true).body).toContain('The video is deleted too.');
        expect(report.deleteReportText(onDevice, false).note).toContain('on Chrome on Windows is deleted the next time');
        expect(report.deleteReportText(ended({ state: 'none' }), false)).toEqual({
            body: "The counts and your note are deleted. This can't be undone.", note: null,
        });
    });
});
