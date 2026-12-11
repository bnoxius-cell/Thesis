// The faculty pages' pure parts (plan 44, batch U1): the wording stays in step with the server, and a scan
// run skips the match call when there is nothing to send and always drops the photo.
import { describe, expect, it, vi } from 'vitest';
import {
    AGREEMENT_POINTS, FACULTY_AGREEMENT_VERSION, LIMITS, MODE_GAP_HOURS, MOOD_NOTICE_VERSION, UNSURE_NOTES, gapEnd, lastReadingLine, rowNote,
} from '@/features/teaching/copy';
import { TERMS } from '@/pages/legal/legalContent';
import { runMood } from '@/features/teaching/moodRun';
import { MAX_MOOD_PHOTO_BYTES, MAX_MOOD_PHOTO_SIDE, scaleToFit } from '@/features/teaching/engine/scanMaths';
import { MAX_MOOD_FACES, MIN_READ_FACES } from '@/features/teaching/engine/moodBands';
import { BANDS, MOMENTS, MOOD_MOMENTS, moodTitle, scanTitle } from '@/shared/lib/classScanWords';
import { runScan } from '@/features/teaching/scanRun';
import { FACULTY_AGREEMENT_VERSION as SERVER_AGREEMENT_VERSION } from '../utils/facultyAccess.js';
import { SCAN_BANDS, UNSURE_REASONS } from '../utils/classScan.js';
import * as classMood from '../utils/classMood.js';
import { MOOD_MOMENTS as SERVER_MOOD_MOMENTS, MOOD_NOTE_MAX } from '../models/classMoodModel.js';
import { SCAN_MOMENTS, SCAN_NOTE_MAX } from '../models/classScanModel.js';
import { CLASS_NAME_MAX, CLASS_SECTION_MAX } from '../models/facultyClassModel.js';

describe('teaching wording', () => {
    it('matches the server', () => {
        expect(FACULTY_AGREEMENT_VERSION).toBe(SERVER_AGREEMENT_VERSION);
        expect(MOMENTS.map(({ value }) => value)).toEqual([...SCAN_MOMENTS]);
        expect(BANDS.map(({ key }) => key)).toEqual([...SCAN_BANDS]);
        expect(Object.keys(UNSURE_NOTES)).toEqual([...UNSURE_REASONS]);
        expect(LIMITS).toEqual({ className: CLASS_NAME_MAX, section: CLASS_SECTION_MAX, note: SCAN_NOTE_MAX });
    });

    it('lists the agreement in the Terms word for word', () => {
        const faculty = TERMS.sections.find(({ id }) => id === 'faculty');
        expect(faculty.blocks.find(({ ul }) => ul).ul).toEqual(AGREEMENT_POINTS);
    });

    it('words a report row and a scan', () => {
        expect(rowNote({ band: 'unsure', unsureReason: 'turned', usual: null })).toBe('Face turned away');
        expect(rowNote({ band: 'tense', usual: { kind: 'more-tense' } })).toBe('More tense than their usual');
        expect(rowNote({ band: 'neutral', usual: null })).toBe('Not enough earlier scans to compare');
        expect(scanTitle({ moment: 'after', note: 'Quiz 2' })).toBe('After a task · Quiz 2');
        expect(scanTitle({ moment: 'before', note: '' })).toBe('Before a task');
    });
});

const PHOTO = { width: 10, height: 10 };

// A scan with a fake engine: one found face that is sent and matched, unless a test says otherwise.
const setup = ({ faces = [{ face: 0 }], sent = faces, matches = [{ face: 0 }], error, engine: changes = {} } = {}) => {
    const controller = new AbortController();
    const engine = {
        canvasFromFile: vi.fn(async () => PHOTO),
        clearPhoto: vi.fn(),
        loadScanModels: vi.fn(async () => {}),
        detectClassFaces: vi.fn(async () => faces),
        matchRequest: vi.fn(() => ({ faces: sent })),
        readMatchedFaces: vi.fn(async () => [{ face: 0 }]),
        buildReviewImage: vi.fn(async () => 'review-jpeg'),
        ...changes,
    };
    const match = vi.fn(async () => (error ? { error } : { data: { matchToken: 'token', matches } }));
    const photoRef = { current: null };
    const run = () => runScan({ file: 'file', signal: controller.signal, photoRef, engine, match, onStep: () => {} });
    return { controller, engine, match, photoRef, run };
};

const expectPhotoDropped = ({ engine, photoRef }) => {
    expect(engine.clearPhoto).toHaveBeenCalledWith(PHOTO);
    expect(photoRef.current).toBeNull();
};

describe('runScan', () => {
    it('answers the draft to review and drops the photo', async () => {
        const scan = setup();
        expect(await scan.run()).toEqual({ draft: { blob: 'review-jpeg', matchToken: 'token', matched: 1, results: [{ face: 0 }] } });
        expectPhotoDropped(scan);
    });

    it.each([
        ['noFaces', { faces: [] }],
        ['tooSmall', { sent: [] }],
    ])('does not ask for matches when there is nothing to send (%s)', async (kind, options) => {
        const scan = setup(options);
        expect(await scan.run()).toEqual({ failure: { kind } });
        expect(scan.match).not.toHaveBeenCalled();
        expectPhotoDropped(scan);
    });

    it('reads no expressions and builds no image when nobody matched', async () => {
        const scan = setup({ matches: [] });
        expect(await scan.run()).toEqual({ failure: { kind: 'nobody' } });
        expect(scan.engine.readMatchedFaces).not.toHaveBeenCalled();
        expect(scan.engine.buildReviewImage).not.toHaveBeenCalled();
        expectPhotoDropped(scan);
    });

    it('passes on the server message and drops the photo', async () => {
        const scan = setup({ error: "Class scans aren't set up yet." });
        expect(await scan.run()).toEqual({ failure: { kind: 'server', message: "Class scans aren't set up yet." } });
        expectPhotoDropped(scan);
    });

    it('says so when the photo cannot be opened or the engine fails', async () => {
        const unreadable = setup({ engine: { canvasFromFile: async () => { throw new Error('not an image'); } } });
        expect(await unreadable.run()).toEqual({ failure: { kind: 'photo' } });
        const broken = setup({ engine: { loadScanModels: async () => { throw new Error('offline'); } } });
        expect(await broken.run()).toEqual({ failure: { kind: 'engine' } });
        expectPhotoDropped(broken);
    });

    it('stops without sending anything once the teacher cancels', async () => {
        const scan = setup();
        scan.engine.detectClassFaces.mockImplementation(async () => {
            scan.controller.abort();
            return [{ face: 0 }];
        });
        expect(await scan.run()).toBeNull();
        expect(scan.match).not.toHaveBeenCalled();
        expectPhotoDropped(scan);
    });
});

describe('class mood wording', () => {
    it('matches the server', () => {
        expect(MOOD_MOMENTS.map(({ value }) => value)).toEqual([...SERVER_MOOD_MOMENTS]);
        expect(MOOD_NOTICE_VERSION).toBe(classMood.MOOD_NOTICE_VERSION);
        expect(MIN_READ_FACES).toBe(classMood.MIN_READ_FACES);
        expect(MAX_MOOD_FACES).toBe(classMood.MAX_MOOD_FACES);
        expect(MODE_GAP_HOURS).toBe(classMood.MODE_GAP_HOURS);
        expect(LIMITS.note).toBe(MOOD_NOTE_MAX);
        expect(MAX_MOOD_PHOTO_BYTES).toBe(classMood.MAX_MOOD_PHOTO_BYTES);
        expect(MAX_MOOD_PHOTO_SIDE).toBe(classMood.MAX_MOOD_PHOTO_SIDE);
        expect(scaleToFit(3200, 2400, MAX_MOOD_PHOTO_SIDE)).toBe(0.5);
        expect(scaleToFit(800, 600, MAX_MOOD_PHOTO_SIDE)).toBe(1);
    });

    it('words a reading, the last one of a class, and the gap', () => {
        expect(moodTitle({ moment: 'during', note: 'Midterm' })).toBe('During a task or test · Midterm');
        expect(lastReadingLine({ lastMoodAt: null, lastScanAt: null })).toBe('No readings yet');
        expect(lastReadingLine({ lastMoodAt: '2026-12-11T04:00:00Z', lastScanAt: '2026-12-09T04:00:00Z' })).toBe('Last class mood Dec 11');
        expect(lastReadingLine({ lastMoodAt: null, lastScanAt: '2026-12-09T04:00:00Z' })).toBe('Last class scan Dec 9');
        const saved = new Date('2026-12-11T00:00:00Z');
        expect(gapEnd(saved, new Date('2026-12-11T11:59:00Z'))).toEqual(new Date('2026-12-11T12:00:00Z'));
        expect(gapEnd(saved, new Date('2026-12-11T12:00:00Z'))).toBeNull();
        expect(gapEnd(null)).toBeNull();
    });
});

// A class mood with a fake engine: `readable` clear faces and `unsure` dark ones. Anything of the named
// scan's (descriptors, matching, the review image) throws if it is ever touched.
const CLEAR_FACE = { tension: 10, faceWidth: 140, detectScore: 0.9, yaw: 0, luma: 120, topExpressionProbability: 0.9 };
const moodSetup = ({ readable = 10, unsure = 0, engine: changes = {} } = {}) => {
    const controller = new AbortController();
    const readings = [
        ...Array.from({ length: readable }, () => CLEAR_FACE),
        ...Array.from({ length: unsure }, () => ({ ...CLEAR_FACE, luma: 0 })),
    ];
    const never = () => { throw new Error('a class mood must not do this'); };
    const engine = {
        canvasFromFile: vi.fn(async () => PHOTO),
        clearPhoto: vi.fn(),
        loadMoodModels: vi.fn(async () => {}),
        findClassFaces: vi.fn(async () => readings.map(() => ({}))),
        readClassFaces: vi.fn(async () => readings),
        buildMoodImage: vi.fn(async () => 'mood-jpeg'),
        loadScanModels: vi.fn(never),
        detectClassFaces: vi.fn(never),
        matchRequest: vi.fn(never),
        readMatchedFaces: vi.fn(never),
        buildReviewImage: vi.fn(never),
        ...changes,
    };
    const photoRef = { current: null };
    const run = () => runMood({ file: 'file', signal: controller.signal, photoRef, engine, onStep: () => {} });
    return { controller, engine, photoRef, run };
};

describe('runMood', () => {
    it('answers the totals and the picture to keep, drops the photo and never describes or matches a face', async () => {
        const mood = moodSetup({ unsure: 2 });
        expect(await mood.run()).toEqual({ counts: { relaxed: 10, neutral: 0, tense: 0, unsure: 2 }, image: 'mood-jpeg' });
        expect(mood.engine.detectClassFaces).not.toHaveBeenCalled();
        expect(mood.engine.matchRequest).not.toHaveBeenCalled();
        expectPhotoDropped(mood);
    });

    it('gives no counts when no face is readable, whatever the total', async () => {
        const mood = moodSetup({ readable: 0, unsure: 30 });
        expect(await mood.run()).toEqual({ failure: { kind: 'tooFew' } });
        expect(mood.engine.buildMoodImage).not.toHaveBeenCalled();
        expectPhotoDropped(mood);
    });

    it('says when there is no face, and when the photo or the engine fails', async () => {
        const none = moodSetup({ readable: 0 });
        expect(await none.run()).toEqual({ failure: { kind: 'noFaces' } });
        expect(none.engine.buildMoodImage).not.toHaveBeenCalled();
        const unreadable = moodSetup({ engine: { canvasFromFile: async () => { throw new Error('not an image'); } } });
        expect(await unreadable.run()).toEqual({ failure: { kind: 'photo' } });
        const broken = moodSetup({ engine: { loadMoodModels: async () => { throw new Error('offline'); } } });
        expect(await broken.run()).toEqual({ failure: { kind: 'engine' } });
        expectPhotoDropped(broken);
    });

    it('stops once the teacher cancels', async () => {
        const mood = moodSetup();
        mood.engine.findClassFaces.mockImplementation(async () => {
            mood.controller.abort();
            return [{}];
        });
        expect(await mood.run()).toBeNull();
        expect(mood.engine.readClassFaces).not.toHaveBeenCalled();
        expect(mood.engine.buildMoodImage).not.toHaveBeenCalled();
        expectPhotoDropped(mood);
    });
});
