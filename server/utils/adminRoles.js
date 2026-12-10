import userModel from '../models/userModel.js';
import adminChangeModel from '../models/adminChangeModel.js';
import { adminConditions, adminSource, isAdminUser, ADMIN_EMAIL_COLLATION } from './adminAccess.js';
import { withUserLock } from './userLock.js';

// Giving and removing admin access in the app. ADMIN_EMAILS admins are always admins and can't be removed
// here. Every change runs one at a time and first reads the admin making it again, so two admins removing
// each other at once can't both succeed: the second finds it is no longer an admin. Since nobody can remove
// themselves, whoever removes an admin is an admin who stays, so the last admin can't be removed here.
// Deleting an account takes the same lock (withoutLosingLastAdmin), so the last granted admin can't delete
// theirs either, not even while someone else's admin access is being removed.
// The lock is in memory, like withUserLock everywhere else: the API runs as a single instance.
const ROLES_LOCK = 'admin-roles';
const ADMIN_FIELDS = 'name email isAccountVerified isAdmin';
const NO_ACCOUNT = 'No verified account uses that email.';

const refusal = (status, message) => ({ status, message });

// The verified account with this email (trimmed and lowercase; older accounts may have stored capitals).
export const findVerified = (email, fields = ADMIN_FIELDS) => userModel
    .findOne({ email, isAccountVerified: true })
    .collation(ADMIN_EMAIL_COLLATION)
    .select(fields)
    .lean();

const promoteProblem = (target) => (adminSource(target)
    ? refusal(409, 'That account is already an admin.')
    : null);

const demoteProblem = (actor, target) => {
    if (String(actor._id) === String(target._id)) return refusal(400, "You can't remove your own admin access.");
    const source = adminSource(target);
    if (source === 'env') return refusal(409, "This admin is set in the server's ADMIN_EMAILS and can't be removed here.");
    if (!source) return refusal(409, "That account isn't an admin.");
    return null;
};

// Gives (`admin` true) or removes (false) admin access for the verified account with this email, which is
// already trimmed and lowercase. Null when done, else { status, message }.
export const setAdmin = ({ actorId, email, admin }) => withUserLock(ROLES_LOCK, async () => {
    const actor = await userModel.findById(actorId).select(ADMIN_FIELDS).lean();
    if (!isAdminUser(actor)) return refusal(404, 'Not found.');

    const target = await findVerified(email);
    if (!target) return refusal(404, NO_ACCOUNT);
    const problem = admin ? promoteProblem(target) : demoteProblem(actor, target);
    if (problem) return problem;

    // The audit row goes first, so a change is never made without a record of it.
    const change = await adminChangeModel.create({ actor: actor._id, target: target._id, isAdmin: admin });
    // Matches nothing when the account was deleted since it was read.
    const { modifiedCount } = await userModel.updateOne(
        { _id: target._id, isAccountVerified: true, isAdmin: { $ne: admin } },
        { $set: { isAdmin: admin } },
    );
    if (!modifiedCount) {
        await adminChangeModel.deleteOne({ _id: change._id });
        return refusal(404, NO_ACCOUNT);
    }
    return null;
});

// Verified admins other than this account: ADMIN_EMAILS ones with an account, and granted ones.
const otherAdmins = (userId) => userModel
    .countDocuments({ _id: { $ne: userId }, isAccountVerified: true, $or: adminConditions() })
    .collation(ADMIN_EMAIL_COLLATION);

// Runs `work` (deleting this account) unless the account is the only admin left. An ADMIN_EMAILS admin is
// never the last one: their email stays an admin for whoever signs up with it next. Null when done, else
// { status, message }.
export const withoutLosingLastAdmin = (userId, work) => withUserLock(ROLES_LOCK, async () => {
    const user = await userModel.findById(userId).select(ADMIN_FIELDS).lean();
    if (adminSource(user) === 'granted' && !(await otherAdmins(userId))) {
        return refusal(409, "You're the only admin. Make someone else an admin first.");
    }
    await work();
    return null;
});

// The newest grant row in this audit trail (adminChangeModel, or another with the same shape and its own
// `flag` field) for each of these accounts, by account id.
export const latestGrants = async (changeModel, flag, ids) => {
    const rows = await changeModel
        .find({ target: { $in: ids }, [flag]: true })
        .sort({ createdAt: -1 })
        .populate('actor', 'name email')
        .lean();
    const latest = new Map();
    rows.forEach((row) => {
        if (!latest.has(String(row.target))) latest.set(String(row.target), row);
    });
    return latest;
};

// Everyone who is an admin right now, ADMIN_EMAILS admins first. grantedBy is null for them, and for a
// grant whose admin has since deleted their account.
export const listAdmins = async () => {
    const users = await userModel
        .find({ isAccountVerified: true, $or: adminConditions() })
        .collation(ADMIN_EMAIL_COLLATION)
        .select(ADMIN_FIELDS)
        .sort({ email: 1 })
        .lean();
    const grants = await latestGrants(adminChangeModel, 'isAdmin', users.map(({ _id }) => _id));

    const admins = users.map((user) => {
        const source = adminSource(user);
        const grant = source === 'granted' ? grants.get(String(user._id)) : undefined;
        return {
            email: user.email,
            name: user.name,
            source,
            grantedBy: grant?.actor ? { name: grant.actor.name, email: grant.actor.email } : null,
            grantedAt: grant?.createdAt ?? null,
        };
    });
    return admins.sort((a, b) => Number(a.source !== 'env') - Number(b.source !== 'env'));
};
