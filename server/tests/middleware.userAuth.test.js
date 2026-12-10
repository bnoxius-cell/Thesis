import { describe, test, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import userAuth, { userAuthAllowUnverified } from '../middleware/userAuth.js';
import userModel from '../models/userModel.js';
import { connectTestDB, clearTestDB, closeTestDB } from './helpers/testDb.js';

// Exercises the middleware directly against mock req/res/next, with no HTTP layer. It reads the
// account behind the token, so it needs the in-memory database. The full sign-in flows that issue
// and revoke sessions are in sessionVersion.test.js.
const mockRes = () => {
    const res = {};
    res.json = vi.fn().mockReturnValue(res);
    res.status = vi.fn().mockReturnValue(res);
    res.clearCookie = vi.fn().mockReturnValue(res);
    return res;
};

const run = async (middleware, token) => {
    const req = { cookies: token === undefined ? {} : { token } };
    const res = mockRes();
    const next = vi.fn();
    await middleware(req, res, next);
    return { req, res, next };
};

const makeUser = (overrides = {}) => userModel.create({
    name: 'Test Student', email: `s${Math.random()}@x.com`, isAccountVerified: true, ...overrides,
});
const tokenFor = (user, payload = {}) => jwt.sign({ id: String(user._id), ...payload }, process.env.JWT_SECRET);

beforeAll(connectTestDB);
beforeEach(clearTestDB);
afterAll(closeTestDB);

describe('userAuth middleware', () => {
    test('rejects a request with no token cookie', async () => {
        const { res, next } = await run(userAuth);

        expect(next).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Unauthorized' });
    });

    test('rejects an invalid/garbage token', async () => {
        const { res, next } = await run(userAuth, 'not-a-real-jwt');

        expect(next).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('rejects a validly-signed token whose payload has no id, or an id that is not one', async () => {
        for (const payload of [{ notAnId: 'whatever' }, { id: 'user-123' }]) {
            const { res, next } = await run(userAuth, jwt.sign(payload, process.env.JWT_SECRET));

            expect(next).not.toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Unauthorized' });
        }
    });

    test('accepts a valid token and attaches userId to the request', async () => {
        const user = await makeUser();
        const { req, res, next } = await run(userAuth, tokenFor(user, { sv: 0 }));

        expect(req.userId).toBe(String(user._id));
        expect(next).toHaveBeenCalledTimes(1);
        expect(res.json).not.toHaveBeenCalled();
    });

    test('a token from before session versions (no sv) counts as version 0', async () => {
        const fresh = await makeUser();
        const bumped = await makeUser({ sessionVersion: 1 });

        expect((await run(userAuth, tokenFor(fresh))).next).toHaveBeenCalledTimes(1);
        expect((await run(userAuth, tokenFor(bumped))).res.json).toHaveBeenCalledWith({ success: false, message: 'Unauthorized' });
    });

    test('an account saved before the field existed (no sessionVersion) takes version 0 tokens', async () => {
        const user = await makeUser();
        await userModel.collection.updateOne({ _id: user._id }, { $unset: { sessionVersion: '' } });

        expect((await run(userAuth, tokenFor(user, { sv: 0 }))).next).toHaveBeenCalledTimes(1);
        expect((await run(userAuth, tokenFor(user))).next).toHaveBeenCalledTimes(1);
    });

    test('rejects a token from an older session version', async () => {
        const user = await makeUser({ sessionVersion: 2 });
        const { res, next } = await run(userAuth, tokenFor(user, { sv: 1 }));

        expect(next).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Unauthorized' });
        expect(res.clearCookie).toHaveBeenCalledWith('token', expect.any(Object));
    });

    test('rejects the token of an account that no longer exists', async () => {
        const user = await makeUser();
        await userModel.deleteOne({ _id: user._id });
        const { res, next } = await run(userAuthAllowUnverified, tokenFor(user));

        expect(next).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Unauthorized' });
        expect(res.clearCookie).toHaveBeenCalledWith('token', expect.any(Object));
    });

    test('an unverified account is turned away unless the route allows it', async () => {
        const user = await makeUser({ isAccountVerified: false });

        const strict = await run(userAuth, tokenFor(user));
        expect(strict.next).not.toHaveBeenCalled();
        expect(strict.res.json).toHaveBeenCalledWith({ success: false, code: 'unverified', message: 'Please verify your email first.' });

        const allowed = await run(userAuthAllowUnverified, tokenFor(user));
        expect(allowed.next).toHaveBeenCalledTimes(1);
        expect(allowed.req.userId).toBe(String(user._id));
    });
});
