import express from 'express';
import userAuth from '../middleware/userAuth.js';
import requireAdmin from '../middleware/requireAdmin.js';
import {
    getOverview, getOverviewCsv, getAdmins, addAdmin, removeAdmin, getFaculty, addFaculty, removeFaculty,
    getClassScans, getClassScan, getClassScanPhotoLink, getAccessLog,
} from '../controllers/adminController.js';

// Every admin route sits behind both checks, so a new route can't forget one.
const adminRouter = express.Router();
adminRouter.use(userAuth, requireAdmin);

adminRouter.get('/overview', getOverview);
adminRouter.get('/overview/csv', getOverviewCsv);
adminRouter.get('/admins', getAdmins);
adminRouter.post('/admins', addAdmin);
adminRouter.delete('/admins', removeAdmin);
adminRouter.get('/faculty', getFaculty);
adminRouter.post('/faculty', addFaculty);
adminRouter.delete('/faculty', removeFaculty);
// Class scans (plan 44, Q7): every read is logged as an admin read.
adminRouter.get('/class-scans', getClassScans);
adminRouter.get('/class-scans/:scanId', getClassScan);
adminRouter.post('/class-scans/:scanId/photo-link', getClassScanPhotoLink);
adminRouter.get('/access-log', getAccessLog);

export default adminRouter;
