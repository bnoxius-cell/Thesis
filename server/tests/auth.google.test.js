import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

// Mock our local wrapper around google-auth-library rather than the package
// itself — it's a project file, so Vitest never externalizes it, which makes
// the mock reliably apply everywhere authController.js reaches it.
vi.mock('../utils/googleAuth.js', () => ({
    verifyGoogleIdToken: vi.fn(),
}));

import { verifyGoogleIdToken } from '../utils/googleAuth.js';
import app from '../app.js';
import userModel from '../models/userModel.js';
import { LEGAL_VERSION } from '../utils/legal.js';
import { PLEDGE_VERSION } from '../utils/honesty.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';

const mockGooglePayload = (overrides = {}) => ({
    getPayload: () => ({
        name: 'Test Student',
        sub: 'google-id-123',
        picture: 'https://example.com/avatar.png',
        email_verified: true,
        email: 'test.student@student.fatima.edu.ph',
        ...overrides,
    }),
});

beforeAll(connectTestDB);
beforeEach(async () => {
    await clearTestDB();
    verifyGoogleIdToken.mockReset();
});
afterAll(closeTestDB);

// What the app sends again after the student agrees in the sign-up dialog.
const WITH_CONSENT = { token: 'valid-token', acceptedTerms: true, acceptedPledge: true };

describe('POST /api/auth/google', () => {
    test('rejects a missing token', async () => {
        const res = await request(app).post('/api/auth/google').send({});

        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/missing google token/i);
    });

    test('rejects an invalid/expired Google token', async () => {
        verifyGoogleIdToken.mockRejectedValue(new Error('Token used too late'));

        const res = await request(app).post('/api/auth/google').send({ token: 'bad-token' });

        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/google authentication failed/i);
    });

    // Someone signed this address up with a password (and agreed to the terms) but never proved they own it.
    const strangersAccount = async () => userModel.create({
        name: 'Someone Else',
        email: 'test.student@student.fatima.edu.ph',
        password: await bcrypt.hash('attacker-pass-1', 10),
        passwordSet: true,
        isAccountVerified: false,
        verifyEmailOtp: '123456',
        verifyEmailOtpExpireAt: Date.now() + 60000,
        termsVersion: 'stranger-terms',
        termsAcceptedAt: new Date(2020, 0, 1),
        pledgeVersion: 'stranger-pledge',
        pledgeAcceptedAt: new Date(2020, 0, 1),
    });

    test('claiming an unverified email account without both agreements changes nothing and sets no cookie', async () => {
        const before = (await strangersAccount()).toObject();
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());

        for (const consent of [{}, { acceptedTerms: true }, { acceptedTerms: 'true', acceptedPledge: 'true' }]) {
            const res = await request(app).post('/api/auth/google').send({ token: 'valid-token', ...consent });
            expect(res.body, JSON.stringify(consent)).toMatchObject({ success: false, needsConsent: true });
            expect(res.headers['set-cookie']).toBeUndefined();
        }

        expect((await userModel.findById(before._id)).toObject()).toEqual(before);
    });

    test('linking Google to an unverified email account removes the earlier password and records the owner\'s agreements', async () => {
        await strangersAccount();
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());

        const res = await request(app).post('/api/auth/google').send(WITH_CONSENT);
        expect(res.body.success).toBe(true);

        const user = await userModel.findOne({ email: 'test.student@student.fatima.edu.ph' });
        expect(user.termsVersion).toBe(LEGAL_VERSION);
        expect(user.pledgeVersion).toBe(PLEDGE_VERSION);
        expect(user.termsAcceptedAt.getFullYear()).not.toBe(2020);
        expect(user.pledgeAcceptedAt.getFullYear()).not.toBe(2020);
        expect(user.isAccountVerified).toBe(true);
        expect(user.passwordSet).toBe(false);
        expect(user.verifyEmailOtp).toBe('');
        expect(await bcrypt.compare('attacker-pass-1', user.password)).toBe(false);

        const login = await request(app)
            .post('/api/auth/login')
            .send({ email: 'test.student@student.fatima.edu.ph', password: 'attacker-pass-1' });
        expect(login.body.success).toBe(false);
    });

    test('linking Google to a verified account keeps its password', async () => {
        await userModel.create({
            name: 'Real Owner',
            email: 'test.student@student.fatima.edu.ph',
            password: await bcrypt.hash('my-own-pass-1', 10),
            passwordSet: true,
            isAccountVerified: true,
        });
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());

        await request(app).post('/api/auth/google').send({ token: 'valid-token' });

        const user = await userModel.findOne({ email: 'test.student@student.fatima.edu.ph' });
        expect(user.passwordSet).toBe(true);
        expect(await bcrypt.compare('my-own-pass-1', user.password)).toBe(true);
    });

    test('rejects an unverified Google email', async () => {
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload({ email_verified: false }));

        const res = await request(app).post('/api/auth/google').send({ token: 'valid-token' });

        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/not verified/i);
    });

    test('accepts a verified Google email from any domain', async () => {
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload({ email: 'test.student@gmail.com' }));

        const res = await request(app).post('/api/auth/google').send(WITH_CONSENT);

        expect(res.body.success).toBe(true);
        const user = await userModel.findOne({ email: 'test.student@gmail.com' });
        expect(user).not.toBeNull();
    });

    test('a new Google account without both agreements gets needsConsent, no account and no cookie', async () => {
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());
        const flags = [
            {},
            { acceptedTerms: true },
            { acceptedPledge: true },
            { acceptedTerms: 'true', acceptedPledge: 'true' },
            { acceptedTerms: true, acceptedPledge: 1 },
        ];

        for (const consent of flags) {
            const res = await request(app).post('/api/auth/google').send({ token: 'valid-token', ...consent });
            expect(res.body, JSON.stringify(consent)).toMatchObject({ success: false, needsConsent: true });
            expect(res.headers['set-cookie']).toBeUndefined();
        }
        expect(await userModel.countDocuments()).toBe(0);
    });

    test('the same token sent again with both agreements creates the account with terms and pledge', async () => {
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());
        await request(app).post('/api/auth/google').send({ token: 'valid-token' });

        const res = await request(app).post('/api/auth/google').send(WITH_CONSENT);
        expect(res.body.success).toBe(true);
        expect(res.headers['set-cookie']?.[0]).toMatch(/^token=/);

        const user = await userModel.findOne({ email: 'test.student@student.fatima.edu.ph' });
        expect(user.termsVersion).toBe(LEGAL_VERSION);
        expect(user.termsAcceptedAt).toBeInstanceOf(Date);
        expect(user.pledgeVersion).toBe(PLEDGE_VERSION);
        expect(user.pledgeAcceptedAt).toBeInstanceOf(Date);
    });

    test('an existing account signs in without the agreements, and sending them changes nothing', async () => {
        const existing = await userModel.create({
            name: 'Test Student',
            email: 'test.student@student.fatima.edu.ph',
            authProvider: 'google',
            googleId: 'google-id-123',
            isAccountVerified: true,
        });
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());

        const plain = await request(app).post('/api/auth/google').send({ token: 'valid-token' });
        expect(plain.body.success).toBe(true);
        expect(plain.body.needsConsent).toBeUndefined();
        expect(plain.headers['set-cookie']?.[0]).toMatch(/^token=/);

        expect((await request(app).post('/api/auth/google').send(WITH_CONSENT)).body.success).toBe(true);
        const after = await userModel.findById(existing._id);
        expect(after.termsVersion).toBe('');
        expect(after.termsAcceptedAt).toBeNull();
        expect(after.pledgeAcceptedAt).toBeNull();
        expect(after.pledgeVersion).toBeNull();
        expect(await userModel.countDocuments()).toBe(1);
    });

    test('creates a new verified user on first-time Google login', async () => {
        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());

        const res = await request(app).post('/api/auth/google').send(WITH_CONSENT);

        expect(res.body.success).toBe(true);
        expect(res.headers['set-cookie']?.[0]).toMatch(/^token=/);

        const user = await userModel.findOne({ email: 'test.student@student.fatima.edu.ph' });
        expect(user).not.toBeNull();
        expect(user.authProvider).toBe('google');
        expect(user.isAccountVerified).toBe(true);
        expect(user.googleId).toBe('google-id-123');
    });

    test('links Google to an existing local account instead of creating a duplicate', async () => {
        const hashed = await bcrypt.hash('Password123', 10);
        const existing = await userModel.create({
            name: 'Test Student',
            email: 'test.student@student.fatima.edu.ph',
            password: hashed,
            authProvider: 'local',
        });

        verifyGoogleIdToken.mockResolvedValue(mockGooglePayload());

        // The account was never verified, so claiming it takes the agreements (see above).
        const res = await request(app).post('/api/auth/google').send(WITH_CONSENT);

        expect(res.body.success).toBe(true);

        const matchingUsers = await userModel.find({ email: 'test.student@student.fatima.edu.ph' });
        expect(matchingUsers).toHaveLength(1); // no duplicate account created

        const linked = await userModel.findById(existing._id);
        expect(linked.googleId).toBe('google-id-123');
        expect(linked.isAccountVerified).toBe(true);
        expect(linked.authProvider).toBe('local'); // provider label is untouched, identity is just linked
    });
});
