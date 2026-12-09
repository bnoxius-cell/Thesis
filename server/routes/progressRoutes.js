import express from 'express';
import userAuth from '../middleware/userAuth.js';
import { saveWorkload, getProgress } from '../controllers/progressController.js';

// A student's own progress only: every route reads or writes the signed-in user's rows.
const progressRouter = express.Router();
progressRouter.use(userAuth);

progressRouter.put('/workload', saveWorkload);
progressRouter.get('/', getProgress);

export default progressRouter;
