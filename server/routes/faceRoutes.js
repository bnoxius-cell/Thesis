import express from 'express';
import userAuth from '../middleware/userAuth.js';
import { giveConsent, withdrawConsent, saveReading, listReadings, deleteReading, deleteReadings } from '../controllers/faceController.js';
import {
    previewReport, listRecipients, sendReport, listSent, takeBack,
} from '../controllers/faceReportController.js';

// The optional face check. A student's own consent and readings only: every route reads or writes
// the signed-in user's rows.
const faceRouter = express.Router();
faceRouter.use(userAuth);

faceRouter.post('/consent', giveConsent);
faceRouter.delete('/consent', withdrawConsent);
faceRouter.post('/readings', saveReading);
faceRouter.get('/readings', listReadings);
faceRouter.delete('/readings', deleteReadings);
faceRouter.delete('/readings/:id', deleteReading);
// Their report, and sending it to one of their teachers (the teacher's side is in classRoutes.js).
faceRouter.get('/reports/preview', previewReport);
faceRouter.get('/reports/recipients', listRecipients);
faceRouter.post('/reports', sendReport);
faceRouter.get('/reports/sent', listSent);
faceRouter.delete('/reports/sent/:id', takeBack);

export default faceRouter;
