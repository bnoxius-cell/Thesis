import express from 'express';
import userAuth from '../middleware/userAuth.js';
import requireAdmin from '../middleware/requireAdmin.js';
import { getOverview } from '../controllers/adminController.js';

// Every admin route sits behind both checks, so a new route can't forget one.
const adminRouter = express.Router();
adminRouter.use(userAuth, requireAdmin);

adminRouter.get('/overview', getOverview);

export default adminRouter;
