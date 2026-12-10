import express from 'express';
import userAuth from '../middleware/userAuth.js';
import requireFaculty, { requireFacultyAccount } from '../middleware/requireFaculty.js';
import {
    acceptFacultyAgreement, listTeaching, createClass, updateClass, removeClass, listMembers, removeMember,
    joinClass, listMine, leaveClass,
} from '../controllers/classController.js';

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

const classRouter = express.Router();
classRouter.use(userAuth);
classRouter.post('/faculty/agreement', requireFacultyAccount, acceptFacultyAgreement);
classRouter.use('/teaching', teachingRouter);

// Students: only their own memberships.
classRouter.post('/join', joinClass);
classRouter.get('/mine', listMine);
classRouter.delete('/mine/:id', leaveClass);

export default classRouter;
