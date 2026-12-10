import userModel from '../models/userModel.js';
import { isFacultyUser, facultyAgreementNeeded } from '../utils/facultyAccess.js';
import { serverError } from '../utils/httpErrors.js';

const FACULTY_FIELDS = 'name email isAccountVerified isFaculty facultyAgreementAt facultyAgreementVersion';

// Runs after userAuth and reads the account again on every request, so access an admin removed stops at
// once, even in a tab that is already open. Anyone who isn't faculty gets the same 404 as a route that
// doesn't exist. Faculty who haven't accepted the current Faculty agreement get 403 `needs_agreement`,
// except on the route that accepts it (`agreement: false`). The account is on `req.faculty`.
const facultyCheck = ({ agreement }) => async (req, res, next) => {
    try {
        const user = await userModel.findById(req.userId).select(FACULTY_FIELDS).lean();
        if (!isFacultyUser(user)) return res.status(404).json({ success: false, message: 'Not found.' });
        res.set('Cache-Control', 'no-store');
        if (agreement && facultyAgreementNeeded(user)) {
            return res.status(403).json({
                success: false,
                code: 'needs_agreement',
                message: 'Read and accept the Faculty agreement first.',
            });
        }
        req.faculty = user;
        next();
    } catch (error) {
        serverError(res, 'Checking faculty access failed', error);
    }
};

const requireFaculty = facultyCheck({ agreement: true });

// Only for accepting the agreement itself.
export const requireFacultyAccount = facultyCheck({ agreement: false });

export default requireFaculty;
