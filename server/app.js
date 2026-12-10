import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import authRouter from './routes/authRoutes.js';
import userRouter from './routes/userRoutes.js';
import surveyRouter from './routes/surveyRoutes.js';
import taskRouter from './routes/taskRoutes.js';
import friendRouter from './routes/friendRoutes.js';
import groupRouter from './routes/groupRoutes.js';
import notificationRouter from './routes/notificationRoutes.js';
import scheduleRouter from './routes/scheduleRoutes.js';
import reviewerRouter from './routes/reviewerRoutes.js';
import subjectRouter from './routes/subjectRoutes.js';
import fileRouter from './routes/fileRoutes.js';
import flashcardRouter from './routes/flashcardRoutes.js';
import feedbackRouter from './routes/feedbackRoutes.js';
import healthRouter from './routes/healthRoutes.js';
import adminRouter from './routes/adminRoutes.js';
import progressRouter from './routes/progressRoutes.js';
import faceRouter from './routes/faceRoutes.js';
import classRouter from './routes/classRoutes.js';

// Express app wiring only — no DB connection, no app.listen(). Kept separate from
// server.js so tests can import the app directly (via supertest) without booting
// a real server or touching the real database. server.js is the actual entry point.
const app = express();
// Schedule entries can carry a small inline picture, and a class scan match sends up
// to 80 face descriptors (about 55 KB), so both need more headroom than the 100kb
// default. Registered first so the body is parsed once, with this limit; every other
// route keeps the default.
app.use(compression());
app.use('/api/schedules', express.json({ limit: '300kb' }));
app.use('/api/classes', express.json({ limit: '200kb' }));
app.use(express.json());

// In dev, Vite auto-bumps to 5174/5175/... whenever something is already holding 5173
// (e.g. a leftover `npm run dev` from a previous session), which would otherwise fail
// CORS against a single hardcoded origin. Allow any localhost port in development;
// production only allows the origins listed in CLIENT_URL (comma-separated, so the
// vercel.app address and the custom domain can both work).
const allowedClientOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((url) => url.trim().replace(/\/+$/, ''))
    .filter(Boolean);
const isDev = process.env.NODE_ENV !== 'production';
const localhostOrigin = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;

app.use(cors({
    origin: isDev
        ? (origin, callback) => {
            if (!origin || localhostOrigin.test(origin)) return callback(null, true);
            callback(new Error('Not allowed by CORS'));
        }
        : (origin, callback) => {
            if (!origin || allowedClientOrigins.includes(origin)) return callback(null, true);
            callback(new Error('Not allowed by CORS'));
        },
    credentials: true,
}));
app.use(cookieParser());

// Plain 200 for uptime monitors/health checks hitting the bare root — there's
// no other unauthenticated GET route, so without this they'd see a 404.
app.get('/', (req, res) => res.send('OK'));

app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/user', userRouter);
app.use('/api/surveys', surveyRouter);
app.use('/api/tasks', taskRouter);
app.use('/api/friends', friendRouter);
app.use('/api/groups', groupRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/schedules', scheduleRouter);
// PDF uploads are multipart, parsed by multer inside this router; express.json() skips them.
app.use('/api/reviewers', reviewerRouter);
app.use('/api/subjects', subjectRouter);
app.use('/api/files', fileRouter);
app.use('/api/flashcards', flashcardRouter);
app.use('/api/feedback', feedbackRouter);
app.use('/api/progress', progressRouter);
app.use('/api/face', faceRouter);
// Faculty classes: teacher routes are faculty only (utils/facultyAccess.js), everyone else gets a 404.
app.use('/api/classes', classRouter);
// Admin only (utils/adminAccess.js); everyone else gets a 404.
app.use('/api/admin', adminRouter);

export default app;
