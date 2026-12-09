import userModel from '../models/userModel.js';
import { isAdminUser } from '../utils/adminAccess.js';
import { serverError } from '../utils/httpErrors.js';

// Runs after userAuth. Anyone who isn't an admin gets the same 404 as a route that doesn't exist,
// so the admin pages don't show up for them at all.
const requireAdmin = async (req, res, next) => {
    try {
        const user = await userModel.findById(req.userId).select('email isAccountVerified isAdmin').lean();
        if (!isAdminUser(user)) return res.status(404).json({ success: false, message: 'Not found.' });
        res.set('Cache-Control', 'no-store');
        next();
    } catch (error) {
        serverError(res, 'Checking admin access failed', error);
    }
};

export default requireAdmin;
