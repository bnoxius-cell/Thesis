import userModel from '../models/userModel.js';
import facultyChangeModel from '../models/facultyChangeModel.js';
import { isAdminUser } from './adminAccess.js';
import { findVerified, latestGrants } from './adminRoles.js';
import { withUserLock } from './userLock.js';

// Giving and removing faculty access, which only admins can do. Works like admin access (adminRoles.js):
// one change at a time, the admin making it is read again first, and every change leaves an audit row.
// Removing access deletes nothing: the teacher's classes wait, hidden, until access is given back.
const ROLES_LOCK = 'faculty-roles';
const ACTOR_FIELDS = 'email isAccountVerified isAdmin';
const TARGET_FIELDS = 'name email isAccountVerified isFaculty';
const NO_ACCOUNT = 'No verified account uses that email.';

const refusal = (status, message) => ({ status, message });

const changeProblem = (target, faculty) => {
    if (faculty && target.isFaculty) return refusal(409, 'That account is already faculty.');
    if (!faculty && !target.isFaculty) return refusal(409, "That account isn't faculty.");
    return null;
};

// Gives (`faculty` true) or removes (false) faculty access for the verified account with this email, which
// is already trimmed and lowercase. Null when done, else { status, message }.
export const setFaculty = ({ actorId, email, faculty }) => withUserLock(ROLES_LOCK, async () => {
    const actor = await userModel.findById(actorId).select(ACTOR_FIELDS).lean();
    if (!isAdminUser(actor)) return refusal(404, 'Not found.');

    const target = await findVerified(email, TARGET_FIELDS);
    if (!target) return refusal(404, NO_ACCOUNT);
    const problem = changeProblem(target, faculty);
    if (problem) return problem;

    // The audit row goes first, so a change is never made without a record of it.
    const change = await facultyChangeModel.create({ actor: actor._id, target: target._id, isFaculty: faculty });
    // Matches nothing when the account was deleted since it was read.
    const { modifiedCount } = await userModel.updateOne(
        { _id: target._id, isAccountVerified: true, isFaculty: { $ne: faculty } },
        { $set: { isFaculty: faculty } },
    );
    if (!modifiedCount) {
        await facultyChangeModel.deleteOne({ _id: change._id });
        return refusal(404, NO_ACCOUNT);
    }
    return null;
});

// Everyone who is faculty right now, by email. grantedBy is null when the admin who gave the access has
// since deleted their account.
export const listFaculty = async () => {
    const users = await userModel
        .find({ isAccountVerified: true, isFaculty: true })
        .select(TARGET_FIELDS)
        .sort({ email: 1 })
        .lean();
    const grants = await latestGrants(facultyChangeModel, 'isFaculty', users.map(({ _id }) => _id));

    return users.map((user) => {
        const grant = grants.get(String(user._id));
        return {
            email: user.email,
            name: user.name,
            grantedBy: grant?.actor ? { name: grant.actor.name, email: grant.actor.email } : null,
            grantedAt: grant?.createdAt ?? null,
        };
    });
};
