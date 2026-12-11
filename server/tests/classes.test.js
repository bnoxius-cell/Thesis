import { describe, test, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../app.js';
import userModel from '../models/userModel.js';
import facultyClassModel from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';
import { FACULTY_AGREEMENT_VERSION } from '../utils/facultyAccess.js';
import { deleteAccount } from '../utils/accountDeletion.js';
import { resetRateLimits } from '../utils/rateLimit.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';

const NO_CLASS = { success: false, message: 'Class not found.' };
const NO_CODE = { success: false, message: 'No class uses that code.' };

beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    resetRateLimits();
});
afterEach(() => vi.restoreAllMocks());
afterAll(closeTestDB);

let seq = 0;
const makeUser = (overrides = {}) => {
    seq += 1;
    return userModel.create({ name: `Person ${seq}`, email: `person${seq}@x.com`, isAccountVerified: true, ...overrides });
};
const makeTeacher = () => makeUser({
    isFaculty: true, facultyAgreementAt: new Date(), facultyAgreementVersion: FACULTY_AGREEMENT_VERSION,
});
const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;

const as = (user, req) => req.set('Cookie', cookieOf(user));
const createClass = async (teacher, body = { name: 'IT 301', section: 'BSIT 3-1' }) => (
    await as(teacher, request(app).post('/api/classes/teaching')).send(body)
);
const makeClass = async (teacher, body) => (await createClass(teacher, body)).body.class;
const teaching = (teacher) => as(teacher, request(app).get('/api/classes/teaching'));
const editClass = (teacher, id, body) => as(teacher, request(app).patch(`/api/classes/teaching/${id}`)).send(body);
const removeClass = (teacher, id) => as(teacher, request(app).delete(`/api/classes/teaching/${id}`));
const members = (teacher, id) => as(teacher, request(app).get(`/api/classes/teaching/${id}/members`));
const removeMember = (teacher, id, studentId) => as(teacher, request(app).delete(`/api/classes/teaching/${id}/members/${studentId}`));
const join = (student, code) => as(student, request(app).post('/api/classes/join')).send({ code });
const mine = (student) => as(student, request(app).get('/api/classes/mine'));
const leave = (student, id) => as(student, request(app).delete(`/api/classes/mine/${id}`));
const memberIds = async (classId) => (await classMemberModel.find({ class: classId }).lean()).map(({ student }) => String(student));

describe('teaching classes', () => {
    test('a teacher creates, lists, renames and re-codes a class', async () => {
        const teacher = await makeTeacher();
        const res = await createClass(teacher, { name: '  IT 301 ', section: ' BSIT 3-1 ' });
        expect(res.status).toBe(201);
        const created = res.body.class;
        expect(created).toMatchObject({ name: 'IT 301', section: 'BSIT 3-1', memberCount: 0, archivedAt: null });
        expect(created.joinCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

        const student = await makeUser();
        await join(student, created.joinCode);
        expect((await teaching(teacher)).body.classes).toEqual([{ ...created, memberCount: 1 }]);

        const renamed = await editClass(teacher, created.id, { name: 'IT 302', section: '' });
        expect(renamed.body.class).toMatchObject({ name: 'IT 302', section: '', joinCode: created.joinCode, memberCount: 1 });

        const recoded = (await editClass(teacher, created.id, { newCode: true })).body.class;
        expect(recoded.joinCode).not.toBe(created.joinCode);
        expect((await join(await makeUser(), created.joinCode)).body).toEqual(NO_CODE);
    });

    test('bad class fields are refused', async () => {
        const teacher = await makeTeacher();
        for (const body of [{}, { name: '   ' }, { name: 42 }, { name: 'x'.repeat(81) }, { name: 'IT', section: 'x'.repeat(41) }]) {
            expect((await createClass(teacher, body)).status).toBe(400);
        }
        const { id } = await makeClass(teacher);
        for (const body of [{}, { name: '' }, { newCode: 'yes' }]) {
            expect((await editClass(teacher, id, body)).status).toBe(400);
        }
        expect(await facultyClassModel.countDocuments()).toBe(1);
    });

    test("teacher A can't read, edit, delete or list members of teacher B's class", async () => {
        const a = await makeTeacher();
        const b = await makeTeacher();
        const bClass = await makeClass(b);
        const student = await makeUser();
        await join(student, bClass.joinCode);

        for (const res of [
            await editClass(a, bClass.id, { name: 'Mine now' }),
            await editClass(a, bClass.id, { newCode: true }),
            await removeClass(a, bClass.id),
            await members(a, bClass.id),
            await removeMember(a, bClass.id, student._id),
        ]) {
            expect(res.status).toBe(404);
            expect(res.body).toEqual(NO_CLASS);
        }
        expect((await teaching(a)).body.classes).toEqual([]);
        expect(await facultyClassModel.findById(bClass.id).lean()).toMatchObject({ name: 'IT 301', joinCode: bClass.joinCode });
        expect(await memberIds(bClass.id)).toEqual([String(student._id)]);
    });

    test('malformed and unknown class ids answer 404', async () => {
        const teacher = await makeTeacher();
        for (const id of ['nope', new mongoose.Types.ObjectId()]) {
            expect((await editClass(teacher, id, { name: 'x' })).body).toEqual(NO_CLASS);
            expect((await removeClass(teacher, id)).status).toBe(404);
            expect((await members(teacher, id)).status).toBe(404);
        }
    });

    test('students get a 404 from every teaching route', async () => {
        const teacher = await makeTeacher();
        const { id, joinCode } = await makeClass(teacher);
        const student = await makeUser();
        await join(student, joinCode);
        for (const res of [
            await teaching(student),
            await createClass(student),
            await editClass(student, id, { name: 'x' }),
            await removeClass(student, id),
            await members(student, id),
            await removeMember(student, id, student._id),
        ]) {
            expect(res.status).toBe(404);
            expect(res.body).toEqual({ success: false, message: 'Not found.' });
        }
        expect(await facultyClassModel.countDocuments()).toBe(1);
    });
});

describe('rosters', () => {
    test('the members list holds only id, name and picture', async () => {
        const teacher = await makeTeacher();
        const { id, joinCode } = await makeClass(teacher);
        const student = await makeUser({ name: 'Ana', avatar: 'data:image/png;base64,AAAA', bio: 'hi' });
        await join(student, joinCode);

        const res = await members(teacher, id);
        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.members).toHaveLength(1);
        expect(Object.keys(res.body.members[0]).sort()).toEqual(['avatar', 'id', 'name']);
        expect(res.body.members[0]).toEqual({ id: String(student._id), name: 'Ana', avatar: 'data:image/png;base64,AAAA' });
    });

    test('a teacher removes a member; removing a non-member answers 404', async () => {
        const teacher = await makeTeacher();
        const { id, joinCode } = await makeClass(teacher);
        const [stays, goes, outsider] = await Promise.all([makeUser(), makeUser(), makeUser()]);
        await join(stays, joinCode);
        await join(goes, joinCode);

        expect((await removeMember(teacher, id, goes._id)).status).toBe(200);
        expect(await memberIds(id)).toEqual([String(stays._id)]);
        for (const studentId of [goes._id, outsider._id, 'nope']) {
            expect((await removeMember(teacher, id, studentId)).status).toBe(404);
        }
        expect((await mine(goes)).body.classes).toEqual([]);
    });
});

describe('joining and leaving', () => {
    test('a student joins with the code in any case and spacing, sees the class, and joining again is fine', async () => {
        const teacher = await makeTeacher();
        await userModel.updateOne({ _id: teacher._id }, { name: 'Ms Cruz' });
        const created = await makeClass(teacher);
        const student = await makeUser();
        const expected = {
            id: created.id, name: 'IT 301', section: 'BSIT 3-1', teacherName: 'Ms Cruz', scanOptIn: false, sessions: null,
        };

        const res = await join(student, `  ${created.joinCode.toLowerCase().slice(0, 3)} ${created.joinCode.slice(3)} `);
        expect(res.status).toBe(200);
        expect(res.body.class).toEqual(expected);
        expect((await join(student, created.joinCode)).body.class).toEqual(expected);
        expect(await memberIds(created.id)).toEqual([String(student._id)]);
        expect((await mine(student)).body.classes).toEqual([expected]);
    });

    test('a wrong or malformed code answers 404', async () => {
        const teacher = await makeTeacher();
        await makeClass(teacher);
        const student = await makeUser();
        for (const code of ['ZZZZZZ', '', undefined, 42, { $ne: null }, 'ABC']) {
            const res = await join(student, code);
            expect(res.status).toBe(404);
            expect(res.body).toEqual(NO_CODE);
        }
        expect(await classMemberModel.countDocuments()).toBe(0);
    });

    test('the 11th try in a minute is refused, even with the right code', async () => {
        const teacher = await makeTeacher();
        const { joinCode } = await makeClass(teacher);
        const student = await makeUser();
        for (let i = 0; i < 10; i += 1) expect((await join(student, 'ZZZZZZ')).status).toBe(404);
        const res = await join(student, joinCode);
        expect(res.status).toBe(429);
        expect(await classMemberModel.countDocuments()).toBe(0);
    });

    test("a deleted account's old cookie can't join", async () => {
        const teacher = await makeTeacher();
        const { joinCode } = await makeClass(teacher);
        const student = await makeUser();
        await deleteAccount(student._id);
        expect((await join(student, joinCode)).body).toEqual({ success: false, message: 'Unauthorized' });
        expect(await classMemberModel.countDocuments()).toBe(0);
    });

    test('an unverified account cannot join', async () => {
        const teacher = await makeTeacher();
        const { joinCode } = await makeClass(teacher);
        const res = await join(await makeUser({ isAccountVerified: false }), joinCode);
        expect(res.body).toEqual({ success: false, code: 'unverified', message: 'Please verify your email first.' });
        expect(await classMemberModel.countDocuments()).toBe(0);
    });

    test('a class whose teacher is no longer faculty is hidden from students, and comes back with access', async () => {
        const teacher = await makeTeacher();
        const created = await makeClass(teacher);
        const member = await makeUser();
        await join(member, created.joinCode);
        await userModel.updateOne({ _id: teacher._id }, { isFaculty: false });

        expect((await join(await makeUser(), created.joinCode)).body).toEqual(NO_CODE);
        expect((await mine(member)).body.classes).toEqual([]);
        expect(await memberIds(created.id)).toEqual([String(member._id)]);

        await userModel.updateOne({ _id: teacher._id }, { isFaculty: true });
        expect((await mine(member)).body.classes.map(({ id }) => id)).toEqual([created.id]);
    });

    test("a teacher can't join their own class", async () => {
        const teacher = await makeTeacher();
        const { joinCode } = await makeClass(teacher);
        const res = await join(teacher, joinCode);
        expect(res.status).toBe(400);
        expect(await classMemberModel.countDocuments()).toBe(0);
    });

    test('a student leaves a class; leaving one they are not in answers 404', async () => {
        const teacher = await makeTeacher();
        const one = await makeClass(teacher);
        const two = await makeClass(teacher, { name: 'IT 302' });
        const student = await makeUser();
        const other = await makeUser();
        await join(student, one.joinCode);
        await join(student, two.joinCode);
        await join(other, one.joinCode);

        expect((await leave(student, one.id)).status).toBe(200);
        expect((await mine(student)).body.classes.map(({ id }) => id)).toEqual([two.id]);
        expect(await memberIds(one.id)).toEqual([String(other._id)]);
        for (const id of [one.id, 'nope', new mongoose.Types.ObjectId()]) {
            expect((await leave(student, id)).body).toEqual(NO_CLASS);
        }
    });
});

describe('deleting', () => {
    test('deleting a class deletes its memberships and its code stops working', async () => {
        const teacher = await makeTeacher();
        const gone = await makeClass(teacher);
        const kept = await makeClass(teacher, { name: 'IT 302' });
        const student = await makeUser();
        await join(student, gone.joinCode);
        await join(student, kept.joinCode);

        expect((await removeClass(teacher, gone.id)).status).toBe(200);
        expect(await facultyClassModel.exists({ _id: gone.id })).toBeNull();
        expect(await classMemberModel.countDocuments({ class: gone.id })).toBe(0);
        expect((await mine(student)).body.classes.map(({ id }) => id)).toEqual([kept.id]);
        expect((await join(await makeUser(), gone.joinCode)).body).toEqual(NO_CODE);
    });

    test("deleting a teacher's account deletes their classes and memberships; a student's takes them out", async () => {
        const teacher = await makeTeacher();
        const other = await makeTeacher();
        const theirs = await makeClass(teacher);
        const kept = await makeClass(other);
        const [student, leaving] = await Promise.all([makeUser(), makeUser()]);
        for (const user of [student, leaving]) {
            await join(user, theirs.joinCode);
            await join(user, kept.joinCode);
        }

        await deleteAccount(teacher._id);
        expect(await facultyClassModel.exists({ _id: theirs.id })).toBeNull();
        expect(await classMemberModel.countDocuments({ class: theirs.id })).toBe(0);

        await deleteAccount(leaving._id);
        expect(await memberIds(kept.id)).toEqual([String(student._id)]);
        expect((await members(other, kept.id)).body.members.map(({ id }) => id)).toEqual([String(student._id)]);
    });
});
