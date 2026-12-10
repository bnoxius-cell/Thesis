// The faculty pages' pure parts (plan 44, batch U1): the wording stays in step with the server, and a scan
// run skips the match call when there is nothing to send and always drops the photo.
import { describe, expect, it, vi } from 'vitest';
import { FACULTY_AGREEMENT_VERSION, LIMITS, UNSURE_NOTES, rowNote } from '@/features/teaching/copy';
import { BANDS, MOMENTS, scanTitle } from '@/shared/lib/classScanWords';
import { runScan } from '@/features/teaching/scanRun';
import { FACULTY_AGREEMENT_VERSION as SERVER_AGREEMENT_VERSION } from '../utils/facultyAccess.js';
import { SCAN_BANDS, UNSURE_REASONS } from '../utils/classScan.js';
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
