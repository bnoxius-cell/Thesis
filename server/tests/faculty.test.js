import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import facultyChangeModel from '../models/facultyChangeModel.js';
import { FACULTY_AGREEMENT_VERSION, isFacultyUser, facultyAgreementNeeded } from '../utils/facultyAccess.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';

const NO_ACCOUNT = 'No verified account uses that email.';
const NOT_FOUND = { success: false, message: 'Not found.' };

beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
    vi.stubEnv('ADMIN_EMAILS', 'owner@x.com');
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});
afterAll(closeTestDB);

let seq = 0;
const makeUser = (overrides = {}) => {
    seq += 1;
    return userModel.create({ name: `Person ${seq}`, email: `person${seq}@x.com`, isAccountVerified: true, ...overrides });
};
const makeOwner = () => makeUser({ name: 'Owner Person', email: 'owner@x.com' });
const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;

const as = (user, req) => (user ? req.set('Cookie', cookieOf(user)) : req);
const listFaculty = (user) => as(user, request(app).get('/api/admin/faculty'));
const grant = (user, email) => as(user, request(app).post('/api/admin/faculty')).send({ email });
const revoke = (user, email) => as(user, request(app).delete('/api/admin/faculty')).send({ email });
const accept = (user, version = FACULTY_AGREEMENT_VERSION) => as(user, request(app).post('/api/classes/faculty/agreement')).send({ version });
const teaching = (user) => as(user, request(app).get('/api/classes/teaching'));
const userData = async (user) => (await as(user, request(app).get('/api/user/data'))).body.userData;
const facultyOf = async (user) => (await userModel.findById(user._id).lean()).isFaculty;

describe('who is faculty', () => {
    test('only a verified account with the flag, and the agreement must be the current one', () => {
        expect(isFacultyUser({ isAccountVerified: true, isFaculty: true })).toBe(true);
        expect(isFacultyUser({ isAccountVerified: false, isFaculty: true })).toBe(false);
        expect(isFacultyUser({ isAccountVerified: true })).toBe(false);
        expect(isFacultyUser(null)).toBe(false);

        const faculty = { isAccountVerified: true, isFaculty: true };
        expect(facultyAgreementNeeded(faculty)).toBe(true);
        expect(facultyAgreementNeeded({ ...faculty, facultyAgreementAt: new Date(), facultyAgreementVersion: 'old' })).toBe(true);
        expect(facultyAgreementNeeded({ ...faculty, facultyAgreementAt: new Date(), facultyAgreementVersion: FACULTY_AGREEMENT_VERSION })).toBe(false);
        expect(facultyAgreementNeeded({ isAccountVerified: true })).toBe(false);
    });
});

describe('giving and removing faculty access', () => {
    test('an admin gives a verified account faculty access, by any case of its email, with an audit row', async () => {
        const owner = await makeOwner();
        const teacher = await makeUser({ email: 'teacher@x.com', name: 'Ms Cruz' });

        const res = await grant(owner, '  Teacher@X.com ');
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.faculty).toEqual([
            { email: 'teacher@x.com', name: 'Ms Cruz', grantedBy: { name: 'Owner Person', email: 'owner@x.com' }, grantedAt: expect.any(String) },
        ]);
        expect(await facultyOf(teacher)).toBe(true);
        expect(await facultyChangeModel.findOne().lean()).toMatchObject({ actor: owner._id, target: teacher._id, isFaculty: true });
        expect(await userData(teacher)).toMatchObject({ isFaculty: true, facultyAgreementNeeded: true });
        expect((await listFaculty(owner)).body.faculty.map(({ email }) => email)).toEqual(['teacher@x.com']);
    });

    test('an admin removes it, with an audit row, and nothing else changes', async () => {
        const owner = await makeOwner();
        const teacher = await makeUser();
        await grant(owner, teacher.email);

        const res = await revoke(owner, teacher.email);
        expect(res.status).toBe(200);
        expect(res.body.faculty).toEqual([]);
        expect(await facultyOf(teacher)).toBe(false);
        expect(await facultyChangeModel.findOne({ isFaculty: false }).lean()).toMatchObject({ actor: owner._id, target: teacher._id });
        expect(await userData(teacher)).toMatchObject({ isFaculty: false, facultyAgreementNeeded: false });
    });

    test('unknown and unverified emails get the same 404 and leave no row', async () => {
        const owner = await makeOwner();
        const pending = await makeUser({ isAccountVerified: false });
        for (const email of ['ghost@x.com', pending.email]) {
            for (const res of [await grant(owner, email), await revoke(owner, email)]) {
                expect(res.status).toBe(404);
                expect(res.body).toEqual({ success: false, message: NO_ACCOUNT });
            }
        }
        expect(await facultyOf(pending)).toBe(false);
        expect(await facultyChangeModel.countDocuments()).toBe(0);
    });

    test('granting faculty twice or removing it from a student is refused', async () => {
        const owner = await makeOwner();
        const teacher = await makeUser({ isFaculty: true });
        const student = await makeUser();
        expect((await grant(owner, teacher.email)).body).toEqual({ success: false, message: 'That account is already faculty.' });
        const res = await revoke(owner, student.email);
        expect(res.status).toBe(409);
        expect(res.body.message).toBe("That account isn't faculty.");
        expect(await facultyChangeModel.countDocuments()).toBe(0);
    });

    test('non-admins, faculty included, get a 404 from every faculty admin route and nothing changes', async () => {
        const teacher = await makeUser({ isFaculty: true });
        const student = await makeUser();
        for (const user of [student, teacher]) {
            for (const res of [await listFaculty(user), await grant(user, student.email), await revoke(user, teacher.email)]) {
                expect(res.status).toBe(404);
                expect(res.body).toEqual(NOT_FOUND);
            }
        }
        for (const res of [await listFaculty(null), await grant(null, student.email)]) {
            expect(res.body.success).toBe(false);
            expect(res.body).not.toHaveProperty('faculty');
        }
        expect(await facultyOf(student)).toBe(false);
        expect(await facultyOf(teacher)).toBe(true);
        expect(await facultyChangeModel.countDocuments()).toBe(0);
    });

    test('bad emails are refused before anything is looked up', async () => {
        const owner = await makeOwner();
        for (const email of [undefined, '', 42, { $ne: null }, 'not-an-email']) {
            resetRateLimits();
            expect((await grant(owner, email)).status).toBe(400);
        }
    });

    test('an account deleted while being granted gets a 404 and leaves no audit row', async () => {
        const owner = await makeOwner();
        const teacher = await makeUser();
        const updateOne = userModel.updateOne.bind(userModel);
        vi.spyOn(userModel, 'updateOne').mockImplementationOnce(async (...args) => {
            await userModel.deleteOne({ _id: teacher._id });
            return updateOne(...args);
        });

        const res = await grant(owner, teacher.email);
        expect(res.status).toBe(404);
        expect(res.body.message).toBe(NO_ACCOUNT);
        expect(await facultyChangeModel.countDocuments()).toBe(0);
    });

    test('changes share the admin rate limit, refused tries included', async () => {
        const owner = await makeOwner();
        for (let i = 0; i < 10; i += 1) expect((await grant(owner, 'ghost@x.com')).status).toBe(404);
        expect((await grant(owner, 'ghost@x.com')).status).toBe(429);
        expect((await request(app).post('/api/admin/admins').set('Cookie', cookieOf(owner)).send({ email: 'ghost@x.com' })).status).toBe(429);
    });

    test('deleting an account removes rows about it and keeps the ones it made without its name', async () => {
        const owner = await makeOwner();
        const middle = await makeUser({ email: 'middle@x.com', isAdmin: true });
        const teacher = await makeUser({ email: 'teacher@x.com' });
        await grant(owner, middle.email);
        await grant(middle, teacher.email);

        await deleteAccount(middle._id);

        expect(await facultyChangeModel.countDocuments({ target: middle._id })).toBe(0);
        expect(await facultyChangeModel.findOne({ target: teacher._id }).lean()).toMatchObject({ actor: null, isFaculty: true });
        expect((await listFaculty(owner)).body.faculty).toEqual([
            { email: 'teacher@x.com', name: teacher.name, grantedBy: null, grantedAt: expect.any(String) },
        ]);
    });
});

describe('faculty routes and the agreement', () => {
    test('a student, an unverified account with the flag and signed-out requests get no faculty data', async () => {
        for (const res of [await teaching(await makeUser()), await accept(await makeUser())]) {
            expect(res.status).toBe(404);
            expect(res.body).toEqual(NOT_FOUND);
        }
        const unverified = await makeUser({ isFaculty: true, isAccountVerified: false });
        for (const res of [await teaching(unverified), await accept(unverified)]) {
            expect(res.body).toEqual({ success: false, code: 'unverified', message: 'Please verify your email first.' });
        }
        expect((await teaching(null)).body).toMatchObject({ success: false });
        expect((await teaching(null)).body).not.toHaveProperty('classes');
    });

    test('faculty without the agreement, or with an old one, get 403 needs_agreement', async () => {
        const fresh = await makeUser({ isFaculty: true });
        const old = await makeUser({ isFaculty: true, facultyAgreementAt: new Date(), facultyAgreementVersion: '2020-01-01' });
        for (const user of [fresh, old]) {
            const res = await teaching(user);
            expect(res.status).toBe(403);
            expect(res.body).toMatchObject({ success: false, code: 'needs_agreement' });
        }
    });

    test('accepting the current version opens the faculty routes; any other version is refused', async () => {
        const teacher = await makeUser({ isFaculty: true });
        for (const version of [null, '2020-01-01', { $ne: null }]) {
            expect((await accept(teacher, version)).status).toBe(400);
        }
        expect((await teaching(teacher)).status).toBe(403);

        const res = await accept(teacher);
        expect(res.status).toBe(200);
        expect(res.body.facultyAgreementAt).toEqual(expect.any(String));
        const saved = await userModel.findById(teacher._id).lean();
        expect(saved.facultyAgreementVersion).toBe(FACULTY_AGREEMENT_VERSION);

        const list = await teaching(teacher);
        expect(list.status).toBe(200);
        expect(list.body).toEqual({ success: true, classes: [] });
        expect(await userData(teacher)).toMatchObject({ isFaculty: true, facultyAgreementNeeded: false });
    });

    test('faculty whose access is removed get 404 straight away, with the same session', async () => {
        const owner = await makeOwner();
        const teacher = await makeUser();
        await grant(owner, teacher.email);
        await accept(teacher);
        expect((await teaching(teacher)).status).toBe(200);

        await revoke(owner, teacher.email);
        expect((await teaching(teacher)).status).toBe(404);
        expect((await accept(teacher)).status).toBe(404);

        await grant(owner, teacher.email);
        expect((await teaching(teacher)).status).toBe(200);
    });
});
