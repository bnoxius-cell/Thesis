import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

vi.mock('../utils/emailService.js', () => ({
    sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
    sendVerifyEmailOtp: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
    sendPasswordResetSuccessEmail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../utils/googleAuth.js', () => ({
    verifyGoogleIdToken: vi.fn(),
}));

import { verifyGoogleIdToken } from '../utils/googleAuth.js';
import app from '../app.js';
import userModel from '../models/userModel.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';
import { validRegisterPayload } from './helpers/fixtures.js';

// Plan 44, batch S1: sessions carry the account's sessionVersion, and an unverified account's session
// only reaches the routes that finish signing up.

const EMAIL = 'test.student@student.fatima.edu.ph';
const PASSWORD = 'Password123';
const UNAUTHORIZED = { success: false, message: 'Unauthorized' };
const UNVERIFIED = { success: false, code: 'unverified', message: 'Please verify your email first.' };

beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    vi.clearAllMocks();
});
afterAll(closeTestDB);

const googleAs = (email) => verifyGoogleIdToken.mockResolvedValue({
    getPayload: () => ({ name: 'Real Owner', sub: 'google-id-1', picture: '', email_verified: true, email }),
});

const signUp = async () => {
    const agent = request.agent(app);
    expect((await agent.post('/api/auth/register').send(validRegisterPayload({ email: EMAIL, password: PASSWORD }))).body.success).toBe(true);
    return agent;
};

const verifiedUser = async () => userModel.create({
    name: 'Test Student', email: EMAIL, password: await bcrypt.hash(PASSWORD, 10), passwordSet: true, isAccountVerified: true,
});

const signIn = async () => {
    const agent = request.agent(app);
    expect((await agent.post('/api/auth/login').send({ email: EMAIL, password: PASSWORD })).body.success).toBe(true);
    return agent;
};

const signedIn = async (agent) => (await agent.get('/api/tasks')).body.success === true;

const resetPassword = async (agent, password = 'NewPassword456') => {
    await agent.post('/api/auth/send-reset-otp').send({ email: EMAIL });
    const { resetPasswordOtp } = await userModel.findOne({ email: EMAIL });
    const res = await agent.post('/api/auth/reset-password').send({ email: EMAIL, otp: resetPasswordOtp, password });
    expect(res.body.success).toBe(true);
    return res;
};

describe('an unverified session', () => {
    test('is turned away from the app but reaches the routes that finish signing up', async () => {
        const agent = await signUp();

        expect((await agent.get('/api/tasks')).body).toEqual(UNVERIFIED);
        expect((await agent.post('/api/tasks').send({ title: 'x' })).body).toEqual(UNVERIFIED);
        expect((await agent.post('/api/user/accept-terms').send({ acceptedPledge: true })).body).toEqual(UNVERIFIED);
        expect((await agent.post('/api/auth/is-authenticated')).body.success).toBe(true);
        expect((await agent.get('/api/user/data')).body.userData.isAccountVerified).toBe(false);
        expect((await agent.post('/api/auth/send-verify-otp')).body.success).toBe(true);

        const { verifyEmailOtp } = await userModel.findOne({ email: EMAIL });
        expect((await agent.post('/api/auth/verify-email').send({ otp: verifyEmailOtp })).body.success).toBe(true);
        expect(await signedIn(agent)).toBe(true);
    });

    test('from signing in before verifying works the same way, and signing out needs no verified account', async () => {
        await signUp();
        const agent = await signIn();

        expect((await agent.get('/api/tasks')).body).toEqual(UNVERIFIED);
        expect((await agent.post('/api/auth/send-verify-otp')).body.success).toBe(true);
        expect((await agent.post('/api/auth/logout')).body.success).toBe(true);
        expect((await agent.post('/api/auth/is-authenticated')).body).toEqual(UNAUTHORIZED);
    });
});

describe('session version', () => {
    test('the real owner claiming a pre-registered address with Google signs the stranger out', async () => {
        const stranger = await signUp();
        googleAs(EMAIL);

        const owner = request.agent(app);
        expect((await owner.post('/api/auth/google').send({ token: 'valid-token', acceptedTerms: true, acceptedPledge: true })).body.success).toBe(true);

        expect((await stranger.get('/api/user/data')).body).toEqual(UNAUTHORIZED);
        expect((await stranger.post('/api/auth/is-authenticated')).body).toEqual(UNAUTHORIZED);
        expect(await signedIn(stranger)).toBe(false);
        expect(await signedIn(owner)).toBe(true);
        expect((await owner.get('/api/user/data')).body.userData.isAccountVerified).toBe(true);
    });

    test('signing in with Google to an already verified account leaves other sessions alone', async () => {
        await verifiedUser();
        const laptop = await signIn();
        googleAs(EMAIL);

        await request(app).post('/api/auth/google').send({ token: 'valid-token' });

        expect(await signedIn(laptop)).toBe(true);
    });

    test('resetting the password from the sign-in page signs out every session', async () => {
        await verifiedUser();
        const laptop = await signIn();
        const phone = await signIn();

        const res = await resetPassword(request.agent(app));

        expect(res.headers['set-cookie']).toBeUndefined();
        expect(await signedIn(laptop)).toBe(false);
        expect(await signedIn(phone)).toBe(false);
        expect((await request(app).post('/api/auth/login').send({ email: EMAIL, password: 'NewPassword456' })).body.success).toBe(true);
    });

    test('changing the password while signed in keeps this device signed in and signs out the others', async () => {
        await verifiedUser();
        const laptop = await signIn();
        const phone = await signIn();

        await resetPassword(phone);

        expect(await signedIn(phone)).toBe(true);
        expect(await signedIn(laptop)).toBe(false);
    });

    test('a stale session sending a reset does not get a fresh one', async () => {
        await verifiedUser();
        const laptop = await signIn();
        await resetPassword(request.agent(app));

        const res = await resetPassword(laptop, 'ThirdPassword789');

        expect(res.headers['set-cookie']).toBeUndefined();
        expect(await signedIn(laptop)).toBe(false);
    });

    test('a token from before session versions (no sv) still works', async () => {
        const user = await verifiedUser();
        const oldToken = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '1d' });

        expect((await request(app).get('/api/tasks').set('Cookie', `token=${oldToken}`)).body.success).toBe(true);
    });

    test('an account saved before session versions (no field) survives a password reset', async () => {
        const user = await verifiedUser();
        await userModel.collection.updateOne({ _id: user._id }, { $unset: { sessionVersion: '' } });
        const laptop = await signIn();
        const oldToken = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '1d' });

        await resetPassword(request.agent(app));

        expect((await userModel.collection.findOne({ _id: user._id })).sessionVersion).toBe(1);
        expect(await signedIn(laptop)).toBe(false);
        expect((await request(app).get('/api/tasks').set('Cookie', `token=${oldToken}`)).body).toEqual(UNAUTHORIZED);
        const fresh = request.agent(app);
        expect((await fresh.post('/api/auth/login').send({ email: EMAIL, password: 'NewPassword456' })).body.success).toBe(true);
        expect(await signedIn(fresh)).toBe(true);
    });

    test('a deleted account\'s cookie is unauthorized', async () => {
        await verifiedUser();
        const agent = await signIn();
        const cookie = (await agent.post('/api/auth/login').send({ email: EMAIL, password: PASSWORD })).headers['set-cookie'][0].split(';')[0];

        expect((await agent.delete('/api/user/account').send({ password: PASSWORD })).body.success).toBe(true);

        for (const req of [request(app).get('/api/user/data'), request(app).post('/api/auth/is-authenticated'), request(app).get('/api/tasks')]) {
            expect((await req.set('Cookie', cookie)).body).toEqual(UNAUTHORIZED);
        }
    });
});
