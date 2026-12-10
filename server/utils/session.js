import jwt from 'jsonwebtoken';

// The session is a JWT `{ id, sv }` in an httpOnly cookie. `sv` is the account's sessionVersion when the
// session was issued, so raising the version ends every older session. Tokens issued before the version
// existed carry no `sv` and count as version 0.

const COOKIE_NAME = 'token';

const cookieOptions = () => {
    const production = process.env.NODE_ENV === 'production';
    return { httpOnly: true, secure: production, sameSite: production ? 'none' : 'strict' };
};

// Signs the user in on this response with a session at their current version.
export const issueSession = (res, user, { maxAgeMs }) => {
    const token = jwt.sign(
        { id: String(user._id), sv: user.sessionVersion ?? 0 },
        process.env.JWT_SECRET,
        { expiresIn: Math.ceil(maxAgeMs / 1000) },
    );
    res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: maxAgeMs });
};

export const clearSessionCookie = (res) => res.clearCookie(COOKIE_NAME, cookieOptions());

export const sessionTokenOf = (req) => req.cookies?.[COOKIE_NAME];

// Verifies and decodes a session token. Throws when it's forged, malformed or expired.
export const decodeSession = (token) => jwt.verify(token, process.env.JWT_SECRET);

// Whether a decoded session was issued at the account's current version.
export const isCurrentSession = (session, user) => (session.sv ?? 0) === (user.sessionVersion ?? 0);
