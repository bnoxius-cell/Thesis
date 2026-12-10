import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import classScanModel from '../models/classScanModel.js';
import classScanResultModel from '../models/classScanResultModel.js';
import fileModel from '../models/fileModel.js';
import userModel from '../models/userModel.js';
import { PHOTO_DAYS } from '../utils/classScan.js';
import { expireScanPhotos } from '../utils/classScanJob.js';
import { reloadFileLimits, setFileLimitsForTests } from '../utils/fileLimits.js';
import { setFileStoreForTests } from '../utils/fileStore.js';
import { createMemoryStore } from '../utils/fileStores/memoryStore.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { as, makeTeacher, makeClass, readyStudent, scanClass } from './helpers/classScans.js';

let store;

beforeAll(connectTestDB);
afterAll(async () => {
    reloadFileLimits();
    await closeTestDB();
});
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
    setFileLimitsForTests({});
    store = createMemoryStore();
    setFileStoreForTests(store);
});
afterEach(() => {
    vi.restoreAllMocks();
});

const DAY_MS = 24 * 60 * 60 * 1000;

describe('expireScanPhotos', () => {
    test('keeps the photo at day 29, deletes it at day 30; the link then answers 410 and the results stay', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        await readyStudent(cls, 1);
        const saved = await scanClass(teacher, cls, [1]);
        expect(saved.status).toBe(201);
        const scan = await classScanModel.findById(saved.body.report.id).lean();
        const day = (days) => new Date(scan.createdAt.getTime() + days * DAY_MS);

        expect(await expireScanPhotos(day(PHOTO_DAYS - 1))).toBe(0);
        expect((await classScanModel.findById(scan._id).lean()).photo).not.toBeNull();
        expect(store.size()).toBe(1);

        expect(await expireScanPhotos(scan.photoExpiresAt)).toBe(1);
        const after = await classScanModel.findById(scan._id).lean();
        expect(after).toMatchObject({ photo: null, photoDeletedAt: scan.photoExpiresAt });
        expect(await fileModel.countDocuments()).toBe(0);
        expect(store.size()).toBe(0);
        expect((await userModel.findById(teacher._id).lean()).storageUsedBytes).toBe(0);
        expect(await classScanResultModel.countDocuments()).toBe(1);

        const link = await as(teacher, request(app).post(`/api/classes/teaching/${cls.id}/scans/${scan._id}/photo-link`));
        expect(link.status).toBe(410);
        expect(link.body.message).toBe('This photo was deleted after 30 days.');
        const list = await as(teacher, request(app).get(`/api/classes/teaching/${cls.id}/scans`));
        expect(list.body.scans[0].photoKeptUntil).toBeNull();

        // Running again finds nothing left to do.
        expect(await expireScanPhotos(day(PHOTO_DAYS + 1))).toBe(0);
    });

    test('a scan saved while files were off has no photo to expire', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        await readyStudent(cls, 1);
        setFileLimitsForTests({ availability: { on: false, store: null, reason: 'disabled' } });
        const saved = await scanClass(teacher, cls, [1]);
        expect(saved.body.photoSaved).toBe(false);
        expect(await expireScanPhotos(new Date(Date.now() + 365 * DAY_MS))).toBe(0);
        const link = await as(teacher, request(app).post(`/api/classes/teaching/${cls.id}/scans/${saved.body.report.id}/photo-link`));
        expect(link.status).toBe(404);
    });
});
