import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import classMemberModel from '../models/classMemberModel.js';
import faceTemplateModel from '../models/faceTemplateModel.js';
import scanMatchModel from '../models/scanMatchModel.js';
import { FACULTY_AGREEMENT_VERSION } from '../utils/facultyAccess.js';
import { CLASS_SCAN_CONSENT_VERSION as VERSION, MAX_FACES } from '../utils/classScan.js';
import { CLASS_SCAN_CONSENT_VERSION as SCREEN_VERSION } from '../../client/src/features/classes/copy.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { person, near, toBase64, enrolmentFrames } from './helpers/faceDescriptors.js';

const NOT_SET_UP = { success: false, message: "Class scans aren't set up yet." };

beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});
afterAll(closeTestDB);

let seq = 0;
const makeUser = (overrides = {}) => {
    seq += 1;
    return userModel.create({ name: `Person ${seq}`, email: `enrol${seq}@x.com`, isAccountVerified: true, ...overrides });
};
const makeTeacher = () => makeUser({
    isFaculty: true, facultyAgreementAt: new Date(), facultyAgreementVersion: FACULTY_AGREEMENT_VERSION,
});
const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;
const as = (user, req) => req.set('Cookie', cookieOf(user));

const makeClass = async (teacher, name = 'IT 301') => (
    await as(teacher, request(app).post('/api/classes/teaching')).send({ name })
).body.class;
const join = (student, code) => as(student, request(app).post('/api/classes/join')).send({ code });
const mine = (student) => as(student, request(app).get('/api/classes/mine'));
const leave = (student, id) => as(student, request(app).delete(`/api/classes/mine/${id}`));
const removeClass = (teacher, id) => as(teacher, request(app).delete(`/api/classes/teaching/${id}`));

const enrolBody = (seed, overrides = {}) => ({ version: VERSION, adult: true, descriptors: enrolmentFrames(seed), ...overrides });
const enrol = (student, body) => as(student, request(app).post('/api/classes/enrol')).send(body);
const unenrol = (student) => as(student, request(app).delete('/api/classes/enrol'));
const enrolment = (student) => as(student, request(app).get('/api/classes/enrol'));
const optIn = (student, classId, body = { optIn: true, version: VERSION }) => (
    as(student, request(app).put(`/api/classes/mine/${classId}/scans`)).send(body)
);
const match = (teacher, classId, faces) => (
    as(teacher, request(app).post(`/api/classes/teaching/${classId}/scans/match`)).send({ faces })
);

// A face in a class photo of the student enrolled with `seed`.
const photoOf = (seed, index) => ({ face: index, descriptor: toBase64(near(person(seed), 0.1, seed + 50)) });
const stranger = (seed, index) => ({ face: index, descriptor: toBase64(person(seed)) });

// A student who joined the class, enrolled with `seed` and (unless told not to) opted in.
const readyStudent = async (cls, seed, { optedIn = true } = {}) => {
    const student = await makeUser();
    await join(student, cls.joinCode);
    expect((await enrol(student, enrolBody(seed))).status).toBe(200);
    if (optedIn) expect((await optIn(student, cls.id)).status).toBe(200);
    return student;
};

// Every value in a raw document, to prove nothing is stored as plain numbers.
const plainNumberArrays = (value) => {
    if (Array.isArray(value)) {
        return (value.length && value.every((item) => typeof item === 'number') ? 1 : 0)
            + value.reduce((sum, item) => sum + plainNumberArrays(item), 0);
    }
    if (value && typeof value === 'object' && value.constructor === Object) {
        return Object.values(value).reduce((sum, item) => sum + plainNumberArrays(item), 0);
    }
    return 0;
};

describe('enrolling a face', () => {
    test("the consent screen's version is the one the server accepts", () => {
        expect(SCREEN_VERSION).toBe(VERSION);
    });

    test('a verified student enrols; the template is sealed and the API never returns it', async () => {
        const student = await makeUser();
        const res = await enrol(student, enrolBody(1));
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ success: true, enrolled: true });

        const status = await enrolment(student);
        expect(status.body).toEqual({ success: true, enrolled: true, consentAt: res.body.consentAt });
        expect((await as(student, request(app).get('/api/user/data'))).body.userData.classScanEnrolled).toBe(true);
        for (const body of [res.body, status.body]) expect(JSON.stringify(body)).not.toMatch(/descriptor/i);

        const raw = await mongoose.connection.collection('facetemplates').findOne({ user: student._id });
        expect(raw).toMatchObject({ consentVersion: VERSION });
        expect(raw.adultConfirmedAt).toBeInstanceOf(Date);
        expect(raw.descriptors).toHaveLength(3);
        expect(plainNumberArrays(raw)).toBe(0);
        const sent = enrolBody(1).descriptors.map((text) => Buffer.from(text, 'base64'));
        raw.descriptors.forEach(({ data }, index) => expect(Buffer.from(data.buffer).equals(sent[index])).toBe(false));
        // Not even selected unless matching asks for it.
        expect((await faceTemplateModel.findOne({ user: student._id }).lean()).descriptors).toBeUndefined();
    });

    test('enrolling again replaces the template', async () => {
        const student = await makeUser();
        await enrol(student, enrolBody(1));
        const before = await faceTemplateModel.findOne({ user: student._id }).select('+descriptors').lean();
        await enrol(student, enrolBody(2));
        const after = await faceTemplateModel.find({ user: student._id }).select('+descriptors').lean();
        expect(after).toHaveLength(1);
        expect(Buffer.from(after[0].descriptors[0].data.buffer).equals(Buffer.from(before.descriptors[0].data.buffer))).toBe(false);
    });

    test('bad enrolments are refused and nothing is saved', async () => {
        const student = await makeUser();
        const frames = enrolmentFrames(3);
        const withNaN = Float32Array.from(person(3));
        withNaN[0] = Number.NaN;
        const same = toBase64(person(4));
        const bodies = [
            enrolBody(3, { adult: undefined }),
            enrolBody(3, { adult: 'true' }),
            enrolBody(3, { version: '2020-01-01' }),
            enrolBody(3, { version: undefined }),
            enrolBody(3, { descriptors: frames.slice(0, 2) }),
            enrolBody(3, { descriptors: [...frames, frames[0]] }),
            enrolBody(3, { descriptors: [Buffer.alloc(511, 1).toString('base64'), frames[1], frames[2]] }),
            enrolBody(3, { descriptors: [toBase64(withNaN), frames[1], frames[2]] }),
            enrolBody(3, { descriptors: [same, same, same] }),
            enrolBody(3, { descriptors: [person(5), person(6), person(7)].map(toBase64) }),
            enrolBody(3, { descriptors: 'nope' }),
            {},
        ];
        for (const body of bodies) {
            const res = await enrol(student, body);
            expect(res.status, JSON.stringify(Object.keys(body))).toBe(400);
        }
        expect(await faceTemplateModel.countDocuments()).toBe(0);
    });

    test('an unverified account cannot enrol', async () => {
        const res = await enrol(await makeUser({ isAccountVerified: false }), enrolBody(1));
        expect(res.body).toEqual({ success: false, code: 'unverified', message: 'Please verify your email first.' });
        expect(await faceTemplateModel.countDocuments()).toBe(0);
    });

    test('without FACE_TEMPLATE_KEY enrolling and matching answer 503', async () => {
        vi.stubEnv('FACE_TEMPLATE_KEY', '');
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const enrolled = await enrol(await makeUser(), enrolBody(1));
        expect(enrolled.status).toBe(503);
        expect(enrolled.body).toEqual(NOT_SET_UP);
        expect((await match(teacher, cls.id, [stranger(1, 0)])).body).toEqual(NOT_SET_UP);
        expect(await faceTemplateModel.countDocuments()).toBe(0);
    });
});

describe('opting in to a class', () => {
    test('opting in needs an enrolment and the current consent text; /mine shows the choice', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const student = await makeUser();
        await join(student, cls.joinCode);

        const early = await optIn(student, cls.id);
        expect(early.status).toBe(409);
        expect(early.body.code).toBe('needs_enrolment');
        await enrol(student, enrolBody(1));
        for (const body of [{ optIn: true }, { optIn: true, version: 'old' }, { optIn: 'yes', version: VERSION }, {}]) {
            expect((await optIn(student, cls.id, body)).status).toBe(400);
        }
        expect((await mine(student)).body.classes[0].scanOptIn).toBe(false);

        expect((await optIn(student, cls.id)).body).toEqual({ success: true, scanOptIn: true });
        expect((await mine(student)).body.classes[0].scanOptIn).toBe(true);
        expect((await optIn(student, cls.id, { optIn: false })).body).toEqual({ success: true, scanOptIn: false });
        expect((await mine(student)).body.classes[0].scanOptIn).toBe(false);
        expect(await faceTemplateModel.countDocuments({ user: student._id })).toBe(1);
    });

    test("a class the student isn't in, or a malformed id, answers 404", async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const student = await makeUser();
        await enrol(student, enrolBody(1));
        for (const id of [cls.id, 'nope', new mongoose.Types.ObjectId()]) {
            expect((await optIn(student, id)).status).toBe(404);
        }
        expect(await classMemberModel.countDocuments()).toBe(0);
    });

    test("a hidden class (teacher no longer faculty) can't be opted into, but opting out still works", async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const student = await readyStudent(cls, 1);
        await userModel.updateOne({ _id: teacher._id }, { isFaculty: false });
        await optIn(student, cls.id, { optIn: false });
        expect((await optIn(student, cls.id)).status).toBe(404);
        expect((await classMemberModel.findOne({ student: student._id }).lean()).scanOptInAt).toBeNull();
    });
});

describe('matching a class photo', () => {
    test('only opted-in, enrolled members are matched; the answer holds no descriptors', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const other = await makeClass(teacher, 'IT 302');
        const ana = await readyStudent(cls, 1);
        const notOptedIn = await readyStudent(cls, 2, { optedIn: false });
        // Opted in somewhere else only.
        const elsewhere = await makeUser();
        await join(elsewhere, other.joinCode);
        await enrol(elsewhere, enrolBody(3));
        await optIn(elsewhere, other.id);

        const res = await match(teacher, cls.id, [photoOf(2, 0), photoOf(1, 1), photoOf(3, 2), stranger(9, 3)]);
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.matches).toEqual([{ face: 1, studentId: String(ana._id), name: ana.name }]);
        expect(res.body.matchToken).toMatch(/^[0-9a-f]{64}$/);
        expect(JSON.stringify(res.body)).not.toMatch(/descriptor/i);
        expect(JSON.stringify(res.body)).not.toContain(String(notOptedIn._id));

        const row = await mongoose.connection.collection('scanmatches').findOne({});
        expect(Object.keys(row).sort()).toEqual(['__v', '_id', 'class', 'expiresAt', 'faceCount', 'faculty', 'matches', 'token', 'usedAt']);
        expect(row).toMatchObject({ token: res.body.matchToken, faceCount: 4, usedAt: null });
        expect(String(row.faculty)).toBe(String(teacher._id));
        expect(String(row.class)).toBe(cls.id);
        expect(row.matches.map(({ face, student }) => [face, String(student)])).toEqual([[1, String(ana._id)]]);
        expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60 * 1000);
    });

    test("another teacher's class and non-faculty answer 404", async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        await readyStudent(cls, 1);
        for (const caller of [await makeTeacher(), await makeUser()]) {
            expect((await match(caller, cls.id, [photoOf(1, 0)])).status).toBe(404);
        }
        expect((await match(teacher, 'nope', [photoOf(1, 0)])).status).toBe(404);
        expect(await scanMatchModel.countDocuments()).toBe(0);
    });

    test('bad face lists are refused', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const tooMany = Array.from({ length: MAX_FACES + 1 }, (_, index) => stranger(index + 1, index));
        const lists = [
            undefined, [], tooMany,
            [stranger(1, 0), stranger(2, 0)],
            [stranger(1, -1)], [stranger(1, 1.5)], [stranger(1, MAX_FACES)], [stranger(1, '0')],
            [{ face: 0, descriptor: 'AAAA' }], [{ face: 0 }],
        ];
        for (const faces of lists) {
            // Every try counts towards the limit, so start each one fresh.
            resetRateLimits();
            expect((await match(teacher, cls.id, faces)).status).toBe(400);
        }
        const full = Array.from({ length: MAX_FACES }, (_, index) => stranger(index + 1, index));
        expect((await match(teacher, cls.id, full)).status).toBe(200);
    });

    test('a photo that matches nobody gets no token', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        await readyStudent(cls, 1);
        const res = await match(teacher, cls.id, [stranger(5, 0), stranger(6, 1)]);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, matchToken: null, expiresAt: null, matches: [] });
        expect(await scanMatchModel.countDocuments()).toBe(0);
    });

    test('the 6th match in a minute is refused', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        for (let i = 0; i < 5; i += 1) expect((await match(teacher, cls.id, [stranger(1, 0)])).status).toBe(200);
        expect((await match(teacher, cls.id, [stranger(1, 0)])).status).toBe(429);
    });

    test('a consent version bump stops matching until the student agrees again', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const ana = await readyStudent(cls, 1);
        await classMemberModel.updateOne({ student: ana._id }, { scanOptInVersion: '2000-01-01' });
        expect((await match(teacher, cls.id, [photoOf(1, 0)])).body.matches).toEqual([]);
        await optIn(ana, cls.id);
        await faceTemplateModel.updateOne({ user: ana._id }, { consentVersion: '2000-01-01' });
        expect((await match(teacher, cls.id, [photoOf(1, 0)])).body.matches).toEqual([]);
        expect((await enrolment(ana)).body.enrolled).toBe(false);
    });
});

describe('withdrawing and deleting', () => {
    const matchedToken = async (teacher, cls, seed) => (await match(teacher, cls.id, [photoOf(seed, 0)])).body.matchToken;
    // Tokens an upload could still use: a withdrawal takes the student out of a token and marks it.
    const usableTokens = async () => (await scanMatchModel.find({ choiceChanged: { $ne: true } }).lean()).map(({ token }) => token);
    const tokensNaming = (student) => scanMatchModel.countDocuments({ 'matches.student': student._id });

    test('un-enrolling deletes the template, every opt-in and their place in tokens', async () => {
        const teacher = await makeTeacher();
        const one = await makeClass(teacher);
        const two = await makeClass(teacher, 'IT 302');
        const ana = await readyStudent(one, 1);
        await join(ana, two.joinCode);
        await optIn(ana, two.id);
        const ben = await readyStudent(one, 2);
        await matchedToken(teacher, one, 1);
        await matchedToken(teacher, two, 1);
        const bensToken = await matchedToken(teacher, one, 2);

        expect((await unenrol(ana)).body).toEqual({ success: true, enrolled: false });
        expect(await faceTemplateModel.exists({ user: ana._id })).toBeNull();
        expect(await classMemberModel.countDocuments({ student: ana._id, scanOptInAt: { $ne: null } })).toBe(0);
        expect(await classMemberModel.countDocuments({ student: ana._id })).toBe(2);
        expect(await usableTokens()).toEqual([bensToken]);
        expect(await tokensNaming(ana)).toBe(0);
        expect(await faceTemplateModel.exists({ user: ben._id })).not.toBeNull();
        expect((await match(teacher, one.id, [photoOf(1, 0)])).body.matches).toEqual([]);
        // Again is fine.
        expect((await unenrol(ana)).status).toBe(200);
    });

    test("opting out of one class keeps the template and the other class's tokens", async () => {
        const teacher = await makeTeacher();
        const one = await makeClass(teacher);
        const two = await makeClass(teacher, 'IT 302');
        const ana = await readyStudent(one, 1);
        await join(ana, two.joinCode);
        await optIn(ana, two.id);
        await matchedToken(teacher, one, 1);
        const kept = await matchedToken(teacher, two, 1);

        await optIn(ana, one.id, { optIn: false });
        expect(await faceTemplateModel.exists({ user: ana._id })).not.toBeNull();
        expect(await usableTokens()).toEqual([kept]);
        expect(await scanMatchModel.countDocuments({ class: one.id, 'matches.student': ana._id })).toBe(0);
        expect((await match(teacher, one.id, [photoOf(1, 0)])).body.matches).toEqual([]);
    });

    test('leaving or being removed takes them out of tokens in that class; deleting a class takes all of its tokens', async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const ana = await readyStudent(cls, 1);
        const ben = await readyStudent(cls, 2);
        await matchedToken(teacher, cls, 1);
        const bensToken = await matchedToken(teacher, cls, 2);

        await leave(ana, cls.id);
        expect(await usableTokens()).toEqual([bensToken]);
        expect(await tokensNaming(ana)).toBe(0);
        await as(teacher, request(app).delete(`/api/classes/teaching/${cls.id}/members/${ben._id}`));
        expect(await usableTokens()).toEqual([]);
        expect(await tokensNaming(ben)).toBe(0);

        const other = await makeClass(teacher, 'IT 302');
        await readyStudent(other, 3);
        await matchedToken(teacher, other, 3);
        await removeClass(teacher, other.id);
        expect(await scanMatchModel.countDocuments({ class: other.id })).toBe(0);
    });

    test("deleting a student's account removes their template and tokens naming them; a teacher's, their tokens", async () => {
        const teacher = await makeTeacher();
        const cls = await makeClass(teacher);
        const ana = await readyStudent(cls, 1);
        await matchedToken(teacher, cls, 1);
        const otherTeacher = await makeTeacher();
        const otherClass = await makeClass(otherTeacher);
        await readyStudent(otherClass, 5);
        await matchedToken(otherTeacher, otherClass, 5);

        await deleteAccount(ana._id);
        expect(await faceTemplateModel.exists({ user: ana._id })).toBeNull();
        expect(await scanMatchModel.countDocuments({ 'matches.student': ana._id })).toBe(0);
        expect(await scanMatchModel.countDocuments({ faculty: otherTeacher._id })).toBe(1);

        await deleteAccount(otherTeacher._id);
        expect(await scanMatchModel.countDocuments({ faculty: otherTeacher._id })).toBe(0);
    });
});
