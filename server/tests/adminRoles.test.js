import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import adminChangeModel from '../models/adminChangeModel.js';
import { PSSResponse } from '../models/Survey.js';
import { adminSource, isAdminUser } from '../utils/adminAccess.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';

const NO_ACCOUNT = 'No verified account uses that email.';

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
    return userModel.create({ name: `Student ${seq}`, email: `student${seq}@x.com`, isAccountVerified: true, ...overrides });
};
const makeOwner = () => makeUser({ name: 'Owner Person', email: 'owner@x.com' });
const makeGranted = () => makeUser({ isAdmin: true });
const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;

const as = (user, req) => (user ? req.set('Cookie', cookieOf(user)) : req);
const listAdmins = (user) => as(user, request(app).get('/api/admin/admins'));
const promote = (user, email) => as(user, request(app).post('/api/admin/admins')).send({ email });
const demote = (user, email) => as(user, request(app).delete('/api/admin/admins')).send({ email });
const getOverview = (user) => as(user, request(app).get('/api/admin/overview'));
const flagOf = async (user) => (await userModel.findById(user._id).lean()).isAdmin;

describe('who is an admin', () => {
    test('a verified account is an admin through ADMIN_EMAILS or the flag, never unverified', () => {
        expect(adminSource({ email: 'Owner@X.com', isAccountVerified: true })).toBe('env');
        expect(adminSource({ email: 'owner@x.com', isAccountVerified: true, isAdmin: true })).toBe('env');
        expect(adminSource({ email: 'a@x.com', isAccountVerified: true, isAdmin: true })).toBe('granted');
        expect(adminSource({ email: 'a@x.com', isAccountVerified: true })).toBeNull();
        expect(isAdminUser({ email: 'a@x.com', isAccountVerified: false, isAdmin: true })).toBe(false);
        expect(isAdminUser(undefined)).toBe(false);
    });

    test('a granted admin opens the admin pages and /api/user/data says so', async () => {
        const granted = await makeGranted();
        expect((await getOverview(granted)).status).toBe(200);
        expect((await request(app).get('/api/user/data').set('Cookie', cookieOf(granted))).body.userData.isAdmin).toBe(true);
    });

    test('an unverified account with the flag is turned away', async () => {
        expect((await getOverview(await makeUser({ isAdmin: true, isAccountVerified: false }))).body)
            .toEqual({ success: false, code: 'unverified', message: 'Please verify your email first.' });
    });
});

describe('admin role routes', () => {
    test('signed out gets no data from any of them', async () => {
        for (const res of [await listAdmins(null), await promote(null, 'a@x.com'), await demote(null, 'a@x.com')]) {
            expect(res.body.success).toBe(false);
            expect(res.body).not.toHaveProperty('admins');
        }
    });

    test('a student who is not an admin gets a 404 from every one, and nothing changes', async () => {
        const student = await makeUser();
        const other = await makeUser();
        await makeOwner();
        for (const res of [await listAdmins(student), await promote(student, other.email), await promote(student, student.email), await demote(student, 'owner@x.com')]) {
            expect(res.status).toBe(404);
            expect(res.body).toEqual({ success: false, message: 'Not found.' });
        }
        expect(await flagOf(student)).toBe(false);
        expect(await flagOf(other)).toBe(false);
        expect(await adminChangeModel.countDocuments()).toBe(0);
    });

    test('lists current admins, ADMIN_EMAILS ones first, without accounts that are not admins', async () => {
        vi.stubEnv('ADMIN_EMAILS', 'owner@x.com, nobody@x.com, pending@x.com');
        const owner = await makeUser({ name: 'Owner Person', email: 'Owner@X.com' });
        await makeUser({ email: 'pending@x.com', isAccountVerified: false });
        await makeUser();
        const granted = await makeUser({ email: 'a.granted@x.com' });
        await promote(owner, granted.email);

        const res = await listAdmins(owner);
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.admins).toEqual([
            { email: 'Owner@X.com', name: 'Owner Person', source: 'env', grantedBy: null, grantedAt: null },
            { email: 'a.granted@x.com', name: granted.name, source: 'granted', grantedBy: { name: 'Owner Person', email: 'Owner@X.com' }, grantedAt: expect.any(String) },
        ]);
    });

    test('an admin gives a verified account admin access, by any case and spacing of its email', async () => {
        const owner = await makeOwner();
        const student = await makeUser({ email: 'promoted@x.com' });

        const res = await promote(owner, '  Promoted@X.COM ');
        expect(res.status).toBe(200);
        expect(res.body.admins.map(({ email, source }) => [email, source])).toEqual([['owner@x.com', 'env'], ['promoted@x.com', 'granted']]);
        expect(await flagOf(student)).toBe(true);
        expect((await getOverview(student)).status).toBe(200);
        const [row] = await adminChangeModel.find().lean();
        expect(row).toMatchObject({ actor: owner._id, target: student._id, isAdmin: true });
        expect(row.createdAt).toBeInstanceOf(Date);
    });

    test('an admin removes a granted admin', async () => {
        const owner = await makeOwner();
        const granted = await makeGranted();

        const res = await demote(owner, granted.email);
        expect(res.status).toBe(200);
        expect(res.body.admins.map(({ email }) => email)).toEqual(['owner@x.com']);
        expect(await flagOf(granted)).toBe(false);
        expect((await getOverview(granted)).status).toBe(404);
        expect(await adminChangeModel.findOne().lean()).toMatchObject({ actor: owner._id, target: granted._id, isAdmin: false });
    });

    test('bad emails are refused before anything is looked up', async () => {
        const owner = await makeOwner();
        for (const email of [undefined, '', 42, ['owner@x.com'], { $ne: null }, 'not-an-email', `${'a'.repeat(250)}@x.com`]) {
            resetRateLimits();
            for (const res of [await promote(owner, email), await demote(owner, email)]) {
                expect(res.status).toBe(400);
                expect(res.body).toEqual({ success: false, message: 'Enter a valid email address.' });
            }
        }
    });

    test('unknown and unverified emails get the same answer', async () => {
        const owner = await makeOwner();
        const pending = await makeUser({ isAccountVerified: false });
        for (const email of ['ghost@x.com', pending.email]) {
            for (const res of [await promote(owner, email), await demote(owner, email)]) {
                expect(res.status).toBe(404);
                expect(res.body).toEqual({ success: false, message: NO_ACCOUNT });
            }
        }
        expect(await flagOf(pending)).toBe(false);
        expect(await adminChangeModel.countDocuments()).toBe(0);
    });

    test('promoting an admin or removing a student is refused', async () => {
        const owner = await makeOwner();
        const granted = await makeGranted();
        const student = await makeUser();
        expect((await promote(owner, granted.email)).body.message).toBe('That account is already an admin.');
        expect((await promote(granted, 'owner@x.com')).status).toBe(409);
        expect((await demote(owner, student.email)).body).toEqual({ success: false, message: "That account isn't an admin." });
        expect(await adminChangeModel.countDocuments()).toBe(0);
    });

    test('an ADMIN_EMAILS admin can never be removed here, even with the flag set', async () => {
        const owner = await makeUser({ email: 'owner@x.com', isAdmin: true });
        const granted = await makeGranted();
        const res = await demote(granted, 'OWNER@x.com');
        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(/ADMIN_EMAILS/);
        expect(await flagOf(owner)).toBe(true);
        expect((await getOverview(owner)).status).toBe(200);
    });

    test('nobody can remove their own admin access', async () => {
        const owner = await makeOwner();
        const granted = await makeGranted();
        for (const [user, email] of [[granted, granted.email], [owner, 'owner@x.com']]) {
            const res = await demote(user, email);
            expect(res.status).toBe(400);
            expect(res.body.message).toBe("You can't remove your own admin access.");
        }
        expect(await flagOf(granted)).toBe(true);
    });

    test('the last admin can not be removed', async () => {
        vi.stubEnv('ADMIN_EMAILS', '');
        const only = await makeGranted();
        expect((await demote(only, only.email)).status).toBe(400);
        expect((await listAdmins(only)).body.admins.map(({ email }) => email)).toEqual([only.email]);
    });

    test('two admins removing each other at once leave one admin', async () => {
        vi.stubEnv('ADMIN_EMAILS', '');
        const [one, two] = await Promise.all([makeGranted(), makeGranted()]);

        const results = await Promise.all([demote(one, two.email), demote(two, one.email)]);
        expect(results.map(({ status }) => status).sort()).toEqual([200, 404]);
        expect([await flagOf(one), await flagOf(two)].filter(Boolean)).toHaveLength(1);
        expect(await adminChangeModel.countDocuments()).toBe(1);
    });

    test('changes are rate limited, refused tries included', async () => {
        const owner = await makeOwner();
        for (let i = 0; i < 10; i += 1) expect((await promote(owner, 'ghost@x.com')).status).toBe(404);
        const res = await promote(owner, 'ghost@x.com');
        expect(res.status).toBe(429);
        expect(res.body.success).toBe(false);
        expect((await listAdmins(owner)).status).toBe(200);
    });
});

describe('account deletion', () => {
    test('rows about the deleted account go, rows they wrote stay without them, other admins keep access', async () => {
        const owner = await makeOwner();
        const middle = await makeUser({ email: 'middle@x.com' });
        const last = await makeUser({ email: 'last@x.com' });
        await promote(owner, middle.email);
        await promote(middle, last.email);

        await deleteAccount(middle._id);

        expect(await adminChangeModel.countDocuments({ target: middle._id })).toBe(0);
        expect(await adminChangeModel.findOne({ target: last._id }).lean()).toMatchObject({ actor: null, isAdmin: true });
        const { admins } = (await listAdmins(owner)).body;
        expect(admins.map(({ email }) => email)).toEqual(['owner@x.com', 'last@x.com']);
        expect(admins[1]).toMatchObject({ source: 'granted', grantedBy: null, grantedAt: expect.any(String) });
    });
});

describe('admin overview', () => {
    test('granted admins are left out of the numbers only while they are admins', async () => {
        const owner = await makeOwner();
        const students = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await Promise.all(students.map((student) => PSSResponse.create({ user: student._id, score: 20, responses: [1, 1, 1, 1, 1] })));
        const totals = async () => (await getOverview(owner)).body.totals;
        expect(await totals()).toMatchObject({ people: 3, verified: 3, checkinsThisWeek: 3 });

        await promote(owner, students[0].email);
        expect(await totals()).toMatchObject({ people: 2, verified: 2, checkinsThisWeek: 2 });

        await demote(owner, students[0].email);
        expect(await totals()).toMatchObject({ people: 3, verified: 3, checkinsThisWeek: 3 });
    });
});
