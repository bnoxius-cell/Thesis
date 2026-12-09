import { overview, RANGES } from '../utils/adminStats.js';
import { listAdmins, setAdmin } from '../utils/adminRoles.js';
import { validateEmail } from '../utils/validators.js';
import { hit } from '../utils/rateLimit.js';
import { serverError } from '../utils/httpErrors.js';

// Only reached through requireAdmin (see adminRoutes.js).
export const getOverview = async (req, res) => {
    const { range = '12w' } = req.query;
    if (typeof range !== 'string' || !Object.hasOwn(RANGES, range)) {
        return res.status(400).json({ success: false, message: 'Pick a range.' });
    }
    try {
        res.json({ success: true, ...(await overview({ range })) });
    } catch (error) {
        serverError(res, 'Loading the admin overview failed', error);
    }
};

// GET /api/admin/admins
export const getAdmins = async (req, res) => {
    try {
        res.json({ success: true, admins: await listAdmins() });
    } catch (error) {
        serverError(res, 'Loading the admin list failed', error);
    }
};

const MAX_EMAIL_LENGTH = 254;
const ADMIN_CHANGE_RATE = { limit: 10, windowMs: 60 * 1000 };

const emailFrom = (body) => {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    return email.length <= MAX_EMAIL_LENGTH && validateEmail(email) ? email : null;
};

// POST /api/admin/admins and DELETE /api/admin/admins, body { email }. Answers with the new admin list.
const changeAdmin = (admin) => async (req, res) => {
    // Counted before checking, so refused tries count too.
    if (!hit(`admin-roles:${req.userId}`, ADMIN_CHANGE_RATE).ok) {
        return res.status(429).json({ success: false, message: 'Too many changes. Wait a minute and try again.' });
    }
    const email = emailFrom(req.body);
    if (!email) return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
    try {
        const refused = await setAdmin({ actorId: req.userId, email, admin });
        if (refused) return res.status(refused.status).json({ success: false, message: refused.message });
        res.json({ success: true, admins: await listAdmins() });
    } catch (error) {
        serverError(res, admin ? 'Giving admin access failed' : 'Removing admin access failed', error);
    }
};

export const addAdmin = changeAdmin(true);
export const removeAdmin = changeAdmin(false);
