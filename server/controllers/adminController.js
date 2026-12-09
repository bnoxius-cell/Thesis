import { overview, RANGES } from '../utils/adminStats.js';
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
