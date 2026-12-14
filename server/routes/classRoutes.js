import express from 'express';
import userAuth from '../middleware/userAuth.js';
import requireFaculty, { requireFacultyAccount } from '../middleware/requireFaculty.js';
import {
    acceptFacultyAgreement, listTeaching, createClass, updateClass, removeClass, listMembers, removeMember,
    joinClass, listMine, leaveClass,
} from '../controllers/classController.js';
import {
    getEnrolment, enrol, unenrol, setClassScans, matchClassFaces,
} from '../controllers/classScanController.js';
import {
    saveScan, listScans, getScan, getScanPhotoLink, removeScan, listMyResults,
} from '../controllers/classScanReportController.js';
import {
    saveMood, listMoods, getMood, getMoodPhotoLink, removeMood,
} from '../controllers/classMoodController.js';
import {
    startSession, addPhoto, finishSession, listSessions, getSession, updateSession, removeSession,
    getSessionPhotoLink, removeSessionPhoto,
} from '../controllers/classSessionController.js';
import { listReceived, getReceived } from '../controllers/faceReportController.js';
import { classMoodUpload, classScanUpload, classSessionUpload } from '../utils/classScanUpload.js';

// Faculty classes (plan 44). Teacher routes live on their own router behind requireFaculty, so a new one
// can't forget the check; only accepting the agreement skips the agreement part of it.
const teachingRouter = express.Router();
teachingRouter.use(requireFaculty);
teachingRouter.get('/', listTeaching);
teachingRouter.post('/', createClass);
teachingRouter.patch('/:id', updateClass);
teachingRouter.delete('/:id', removeClass);
teachingRouter.get('/:id/members', listMembers);
teachingRouter.delete('/:id/members/:studentId', removeMember);
teachingRouter.post('/:id/scans/match', matchClassFaces);
teachingRouter.post('/:id/scans', ...classScanUpload, saveScan);
teachingRouter.get('/:id/scans', listScans);
teachingRouter.get('/:id/scans/:scanId', getScan);
teachingRouter.post('/:id/scans/:scanId/photo-link', getScanPhotoLink);
teachingRouter.delete('/:id/scans/:scanId', removeScan);
teachingRouter.post('/:id/moods', ...classMoodUpload, saveMood);
teachingRouter.get('/:id/moods', listMoods);
teachingRouter.get('/:id/moods/:moodId', getMood);
teachingRouter.post('/:id/moods/:moodId/photo-link', getMoodPhotoLink);
teachingRouter.delete('/:id/moods/:moodId', removeMood);
teachingRouter.post('/:id/sessions', startSession);
teachingRouter.get('/:id/sessions', listSessions);
teachingRouter.get('/:id/sessions/:sessionId', getSession);
teachingRouter.patch('/:id/sessions/:sessionId', updateSession);
teachingRouter.delete('/:id/sessions/:sessionId', removeSession);
teachingRouter.post('/:id/sessions/:sessionId/photos', ...classSessionUpload, addPhoto);
teachingRouter.post('/:id/sessions/:sessionId/photos/:photoId/link', getSessionPhotoLink);
teachingRouter.delete('/:id/sessions/:sessionId/photos/:photoId', removeSessionPhoto);
teachingRouter.post('/:id/sessions/:sessionId/finish', finishSession);

// Face check reports students sent this teacher.
const facultyReportsRouter = express.Router();
facultyReportsRouter.use(requireFaculty);
facultyReportsRouter.get('/', listReceived);
facultyReportsRouter.get('/:id', getReceived);

const classRouter = express.Router();
classRouter.use(userAuth);
classRouter.post('/faculty/agreement', requireFacultyAccount, acceptFacultyAgreement);
classRouter.use('/faculty/reports', facultyReportsRouter);
classRouter.use('/teaching', teachingRouter);

// Students: only their own memberships.
classRouter.post('/join', joinClass);
classRouter.get('/mine', listMine);
classRouter.delete('/mine/:id', leaveClass);
classRouter.put('/mine/:id/scans', setClassScans);
classRouter.get('/mine/:id/results', listMyResults);
// Their own face enrolment for class scans.
classRouter.get('/enrol', getEnrolment);
classRouter.post('/enrol', enrol);
classRouter.delete('/enrol', unenrol);

export default classRouter;
