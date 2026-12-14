import { describe, test, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import userModel from '../models/userModel.js';
import groupModel from '../models/groupMode.js';
import groupMessageModel from '../models/groupMessageModel.js';
import facultyClassModel from '../models/facultyClassModel.js';
import classScanModel from '../models/classScanModel.js';
import classMoodModel from '../models/classMoodModel.js';
import classSessionModel from '../models/classSessionModel.js';
import { canRead } from '../utils/fileAccess.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);

let owner;
let member;
let outsider;
let group;
let message;
beforeEach(async () => {
    await clearTestDB();
    [owner, member, outsider] = await Promise.all(['a', 'b', 'c'].map((name) => userModel.create({ name, email: `${name}@student.fatima.edu.ph` })));
    group = await groupModel.create({ name: 'Study', admin: owner._id, members: [owner._id, member._id] });
    message = await groupMessageModel.create({ group: group._id, sender: owner._id, text: 'here' });
});

const chatFile = (overrides = {}) => ({ scope: 'chat', owner: owner._id, group: group._id, message: message._id, ...overrides });

describe('canRead', () => {
    test('chat: members of the group can read while the message exists', async () => {
        expect(await canRead(member._id, chatFile())).toBe(true);
        expect(await canRead(String(owner._id), chatFile())).toBe(true);
    });

    test('chat: a non-member, or a member who left, cannot', async () => {
        expect(await canRead(outsider._id, chatFile())).toBe(false);
        await groupModel.updateOne({ _id: group._id }, { $pull: { members: member._id } });
        expect(await canRead(member._id, chatFile())).toBe(false);
    });

    test('chat: a deleted message, or one from another group, closes the file', async () => {
        const other = await groupModel.create({ name: 'Other', admin: owner._id, members: [owner._id, member._id] });
        const elsewhere = await groupMessageModel.create({ group: other._id, sender: owner._id, text: 'x' });
        expect(await canRead(member._id, chatFile({ message: elsewhere._id }))).toBe(false);

        await groupMessageModel.updateOne({ _id: message._id }, { $set: { type: 'deleted', deletedAt: new Date() } });
        expect(await canRead(member._id, chatFile())).toBe(false);
        expect(await canRead(member._id, chatFile({ message: new mongoose.Types.ObjectId() }))).toBe(false);
    });

    test('library: only the owner', async () => {
        const file = { scope: 'library', owner: owner._id, subject: new mongoose.Types.ObjectId() };
        expect(await canRead(owner._id, file)).toBe(true);
        expect(await canRead(member._id, file)).toBe(false);
    });

    test("classScan: the class's teacher while still faculty, or an admin; only while the scan holds the photo", async () => {
        const teacher = await userModel.create({ name: 't', email: 't@x.com', isAccountVerified: true, isFaculty: true });
        const otherTeacher = await userModel.create({ name: 'o', email: 'o@x.com', isAccountVerified: true, isFaculty: true });
        const admin = await userModel.create({ name: 'd', email: 'd@x.com', isAccountVerified: true, isAdmin: true });
        const cls = await facultyClassModel.create({ faculty: teacher._id, name: 'IT 301', joinCode: 'ABCDEF' });
        const photoId = new mongoose.Types.ObjectId();
        const scan = await classScanModel.create({ class: cls._id, faculty: teacher._id, moment: 'other', facesMatched: 0, photo: photoId });
        const file = { _id: photoId, scope: 'classScan', owner: teacher._id, scan: scan._id };

        expect(await canRead(teacher._id, file)).toBe(true);
        expect(await canRead(admin._id, file)).toBe(true);
        expect(await canRead(otherTeacher._id, file)).toBe(false);
        expect(await canRead(owner._id, file)).toBe(false);
        expect(await canRead(teacher._id, { ...file, scan: null })).toBe(false);
        expect(await canRead(teacher._id, { ...file, _id: new mongoose.Types.ObjectId() })).toBe(false);

        await userModel.updateOne({ _id: teacher._id }, { isFaculty: false });
        expect(await canRead(teacher._id, file)).toBe(false);
        await classScanModel.updateOne({ _id: scan._id }, { photo: null });
        expect(await canRead(admin._id, file)).toBe(false);
    });

    test("classMood: only the class's teacher while still faculty, never an admin; only while the mood holds the photo", async () => {
        const teacher = await userModel.create({ name: 't', email: 't@x.com', isAccountVerified: true, isFaculty: true });
        const otherTeacher = await userModel.create({ name: 'o', email: 'o@x.com', isAccountVerified: true, isFaculty: true });
        const admin = await userModel.create({ name: 'd', email: 'd@x.com', isAccountVerified: true, isAdmin: true });
        const cls = await facultyClassModel.create({ faculty: teacher._id, name: 'IT 301', joinCode: 'ABCDEF' });
        const photoId = new mongoose.Types.ObjectId();
        const mood = await classMoodModel.create({
            class: cls._id, faculty: teacher._id, moment: 'other', counts: { relaxed: 1, neutral: 0, tense: 0, unsure: 0 },
            noticeVersion: 'x', engineVersion: 'x', photo: photoId,
        });
        const file = { _id: photoId, scope: 'classMood', owner: teacher._id, mood: mood._id };

        expect(await canRead(teacher._id, file)).toBe(true);
        expect(await canRead(admin._id, file)).toBe(false);
        expect(await canRead(otherTeacher._id, file)).toBe(false);
        expect(await canRead(owner._id, file)).toBe(false);
        expect(await canRead(teacher._id, { ...file, mood: null })).toBe(false);
        expect(await canRead(teacher._id, { ...file, _id: new mongoose.Types.ObjectId() })).toBe(false);

        await userModel.updateOne({ _id: teacher._id }, { isFaculty: false });
        expect(await canRead(teacher._id, file)).toBe(false);
        await userModel.updateOne({ _id: teacher._id }, { isFaculty: true });
        await classMoodModel.updateOne({ _id: mood._id }, { photo: null });
        expect(await canRead(teacher._id, file)).toBe(false);
    });

    test("classSession: only the class's teacher while still faculty, never an admin; only while a sample holds the photo", async () => {
        const teacher = await userModel.create({ name: 't', email: 't@x.com', isAccountVerified: true, isFaculty: true });
        const otherTeacher = await userModel.create({ name: 'o', email: 'o@x.com', isAccountVerified: true, isFaculty: true });
        const admin = await userModel.create({ name: 'd', email: 'd@x.com', isAccountVerified: true, isAdmin: true });
        const cls = await facultyClassModel.create({ faculty: teacher._id, name: 'IT 301', joinCode: 'ABCDEF' });
        const photoId = new mongoose.Types.ObjectId();
        const counts = { relaxed: 1, neutral: 0, tense: 0, unsure: 0, smiling: 0 };
        const session = await classSessionModel.create({
            class: cls._id, faculty: teacher._id, noticeVersion: 'x', noticeConfirmedAt: new Date(), engineVersion: 'x',
            startedAt: new Date(), video: { state: 'none', device: 'x' }, photoExpiresAt: new Date(Date.now() + 60_000),
            samples: [{ t: 0, ...counts }, { t: 60, ...counts, photo: photoId }],
        });
        const file = { _id: photoId, scope: 'classSession', owner: teacher._id, session: session._id };

        expect(await canRead(teacher._id, file)).toBe(true);
        expect(await canRead(admin._id, file)).toBe(false);
        expect(await canRead(otherTeacher._id, file)).toBe(false);
        expect(await canRead(owner._id, file)).toBe(false);
        expect(await canRead(teacher._id, { ...file, session: null })).toBe(false);
        // Past its date, before the hourly job has deleted it.
        await classSessionModel.updateOne({ _id: session._id }, { $set: { photoExpiresAt: new Date() } });
        expect(await canRead(teacher._id, file)).toBe(false);
        await classSessionModel.updateOne({ _id: session._id }, { $set: { photoExpiresAt: new Date(Date.now() + 60_000) } });
        expect(await canRead(teacher._id, { ...file, _id: new mongoose.Types.ObjectId() })).toBe(false);

        await userModel.updateOne({ _id: teacher._id }, { isFaculty: false });
        expect(await canRead(teacher._id, file)).toBe(false);
        await userModel.updateOne({ _id: teacher._id }, { isFaculty: true });
        await classSessionModel.updateOne({ _id: session._id }, { $set: { 'samples.$[].photo': null } });
        expect(await canRead(teacher._id, file)).toBe(false);
    });

    test('anything else is a no', async () => {
        expect(await canRead(owner._id, { ...chatFile(), scope: 'other' })).toBe(false);
        expect(await canRead(owner._id, chatFile({ group: null }))).toBe(false);
        expect(await canRead(null, chatFile())).toBe(false);
        expect(await canRead(owner._id, null)).toBe(false);
    });
});
