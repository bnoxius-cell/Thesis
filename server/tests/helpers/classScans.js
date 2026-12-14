import http from 'node:http';
import { expect, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../app.js';
import userModel from '../../models/userModel.js';
import facultyClassModel from '../../models/facultyClassModel.js';
import { deleteClass } from '../../utils/classCascade.js';
import { FACULTY_AGREEMENT_VERSION } from '../../utils/facultyAccess.js';
import { CLASS_SCAN_CONSENT_VERSION } from '../../utils/classScan.js';
import { resetRateLimits } from '../../utils/rateLimit.js';
import { person, near, toBase64, enrolmentFrames } from './faceDescriptors.js';
import { makeJpeg } from './fileFixtures.js';

// People, classes and requests for the class scan tests (plan 44, batch C3).

let seq = 0;
export const makeUser = (overrides = {}) => {
    seq += 1;
    return userModel.create({ name: `Person ${seq}`, email: `scan${seq}@x.com`, isAccountVerified: true, ...overrides });
};
export const makeTeacher = () => makeUser({
    isFaculty: true, facultyAgreementAt: new Date(), facultyAgreementVersion: FACULTY_AGREEMENT_VERSION,
});
export const makeAdmin = () => makeUser({ isAdmin: true });

export const cookieOf = (user) => `token=${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`;
export const as = (user, req) => req.set('Cookie', cookieOf(user));

// A request written by hand, for what supertest can't send: a body with no length, or a declared one that
// never arrives. The request is dropped once the answer is in.
export const rawPost = (port, path, user, headers) => new Promise((resolve, reject) => {
    const req = http.request({
        host: '127.0.0.1', port, path, method: 'POST', headers: { cookie: cookieOf(user), 'content-type': 'multipart/form-data; boundary=x', ...headers },
    }, (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
            req.destroy();
        });
    });
    req.on('error', reject);
    req.write('--x\r\n');
});

export const makeClass = async (teacher, name = 'IT 301') => (
    await as(teacher, request(app).post('/api/classes/teaching')).send({ name })
).body.class;

export const optIn = (student, classId, optInValue = true) => as(student, request(app).put(`/api/classes/mine/${classId}/scans`))
    .send({ optIn: optInValue, version: CLASS_SCAN_CONSENT_VERSION });

// A student who joined the class, enrolled their face with `seed` and opted in.
export const readyStudent = async (cls, seed) => {
    const student = await makeUser();
    await as(student, request(app).post('/api/classes/join')).send({ code: cls.joinCode });
    const enrolled = await as(student, request(app).post('/api/classes/enrol'))
        .send({ version: CLASS_SCAN_CONSENT_VERSION, adult: true, descriptors: enrolmentFrames(seed) });
    expect(enrolled.status).toBe(200);
    expect((await optIn(student, cls.id)).status).toBe(200);
    return student;
};

// A face in the class photo of the student enrolled with `seed`, and a face of nobody enrolled.
export const photoOf = (seed, index) => ({ face: index, descriptor: toBase64(near(person(seed), 0.1, seed + 50)) });
export const stranger = (seed, index) => ({ face: index, descriptor: toBase64(person(seed)) });

export const match = (teacher, classId, faces) => (
    as(teacher, request(app).post(`/api/classes/teaching/${classId}/scans/match`)).send({ faces })
);

// What the teacher's device reads from one matched face: a clear, readable face by default.
export const faceResult = (face, overrides = {}) => ({
    face, tension: 30, faceWidth: 140, detectScore: 0.9, yaw: 5, luma: 120, topExpressionProbability: 0.7, ...overrides,
});

// POST /api/classes/teaching/:id/scans. Leave a field undefined to leave it out.
export const upload = (teacher, classId, {
    photo = makeJpeg(1600, 1200), matchToken, moment = 'before', note = 'Quiz 2', results = [],
} = {}) => {
    const req = as(teacher, request(app).post(`/api/classes/teaching/${classId}/scans`));
    const fields = { matchToken, moment, note, results: typeof results === 'string' ? results : JSON.stringify(results) };
    Object.entries(fields).forEach(([name, value]) => { if (value !== undefined) req.field(name, value); });
    if (photo) req.attach('photo', photo, 'scan.jpg');
    return req;
};

// Matches the photo (faces from `seeds`, in that order, plus `strangers` unknown faces) and saves the scan
// with a result per matched face (`resultFor(face)` overrides its numbers). Answers the upload response.
// Rate limits start fresh, so a test can take many scans.
export const scanClass = async (teacher, cls, seeds, { strangers = 0, resultFor = () => ({}), ...rest } = {}) => {
    resetRateLimits();
    const faces = [
        ...seeds.map((seed, index) => photoOf(seed, index)),
        ...Array.from({ length: strangers }, (_, index) => stranger(900 + index, seeds.length + index)),
    ];
    const matched = await match(teacher, cls.id, faces);
    expect(matched.status).toBe(200);
    const results = matched.body.matches.map(({ face }) => faceResult(face, resultFor(face)));
    return upload(teacher, cls.id, { matchToken: matched.body.matchToken, results, ...rest });
};

// Deletes the class while a save is uploading its photo, in the order that used to orphan the file: the
// deletion reads the class's rows before the photo is on one, and removes them only after the save has gone
// on to `savedAt`, its next call on the class model. `model` is the one holding the row. Answers a function
// that waits for the deletion to finish.
export const deleteClassMidUpload = ({ store, classId, model, savedAt }) => {
    let reached;
    let release;
    let deletion;
    const rowsRead = new Promise((resolve) => { reached = resolve; });
    const saved = new Promise((resolve) => { release = resolve; });
    const put = store.put.bind(store);
    vi.spyOn(store, 'put').mockImplementationOnce(async (...args) => {
        const deleteMany = model.deleteMany.bind(model);
        vi.spyOn(model, 'deleteMany').mockImplementationOnce(async (filter) => {
            reached();
            await saved;
            return deleteMany(filter);
        });
        const next = facultyClassModel[savedAt].bind(facultyClassModel);
        vi.spyOn(facultyClassModel, savedAt).mockImplementationOnce((...query) => {
            release();
            return next(...query);
        });
        deletion = deleteClass(classId);
        await rowsRead;
        return put(...args);
    });
    return () => deletion;
};
