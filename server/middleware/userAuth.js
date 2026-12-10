import userModel from '../models/userModel.js';
import { isId, serverError } from '../utils/httpErrors.js';
import { clearSessionCookie, decodeSession, isCurrentSession, sessionTokenOf } from '../utils/session.js';

const UNAUTHORIZED = { success: false, message: 'Unauthorized' };
const UNVERIFIED = { success: false, code: 'unverified', message: 'Please verify your email first.' };

// Lets a request through when its session cookie is valid, the account still exists, the session is from
// the account's current sessionVersion, and the email is verified. `allowUnverified` is only for the few
// routes an unverified account needs to finish signing up.
const authenticate = ({ allowUnverified }) => async (req, res, next) => {
    const token = sessionTokenOf(req);
    if (!token) return res.json(UNAUTHORIZED);

    let session;
    try {
        session = decodeSession(token);
    } catch (error) {
        return res.json({ success: false, message: error.message });
    }
    if (!isId(session.id)) return res.json(UNAUTHORIZED);

    try {
        const user = await userModel.findById(session.id).select('sessionVersion isAccountVerified').lean();
        if (!user || !isCurrentSession(session, user)) {
            // This session can never work again, so the browser can drop it.
            clearSessionCookie(res);
            return res.json(UNAUTHORIZED);
        }
        if (!user.isAccountVerified && !allowUnverified) return res.json(UNVERIFIED);
    } catch (error) {
        return serverError(res, 'Checking a session failed', error);
    }

    req.userId = session.id;
    next();
};

const userAuth = authenticate({ allowUnverified: false });

// For verifying the email, resending its code, the session check and loading the account's own data.
export const userAuthAllowUnverified = authenticate({ allowUnverified: true });

export default userAuth;
