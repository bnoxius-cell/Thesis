import workloadSnapshotModel from '../models/workloadSnapshotModel.js';
import userModel from '../models/userModel.js';
import taskModel from '../models/taskModel.js';
import { PSSResponse, WHOResponse } from '../models/Survey.js';
import { manilaDay, manilaStart } from '../utils/activity.js';
import { progressReport, bucketsFor, RANGES, DEFAULT_RANGE } from '../utils/progress.js';
import { serverError } from '../utils/httpErrors.js';

const isScore = (value) => Number.isInteger(value) && value >= 0 && value <= 100;

// Today's workload, as worked out in the app. One row per Manila day: a later send the same day
// replaces it. Only describes the sender's own week, so a range check is all it needs.
export const saveWorkload = async (req, res) => {
    const { score, loadScore } = req.body ?? {};
    if (!isScore(score) || !isScore(loadScore)) {
        return res.status(400).json({ success: false, message: 'Workload scores must be whole numbers from 0 to 100.' });
    }
    try {
        // A deleted account still signed in on another device must not leave a row behind.
        if (!(await userModel.exists({ _id: req.userId }))) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }
        const day = manilaDay();
        await workloadSnapshotModel.updateOne(
            { user: req.userId, day },
            { $set: { score, loadScore } },
            { upsert: true },
        );
        res.json({ success: true, day, score, loadScore });
    } catch (error) {
        serverError(res, 'Saving a workload snapshot failed', error);
    }
};

const oldestFirst = { createdAt: 1 };
const checkinsOf = (Model, user) => Model.find({ user }).sort(oldestFirst).select('score createdAt').lean();

// The student's own check-ins and workload over a range, with before and after for each.
export const getProgress = async (req, res) => {
    const { range = DEFAULT_RANGE } = req.query;
    if (typeof range !== 'string' || !Object.hasOwn(RANGES, range)) {
        return res.status(400).json({ success: false, message: 'Pick a range.' });
    }
    try {
        const user = req.userId;
        const now = new Date();
        // Finished tasks only count inside the range's buckets, so 7d and 30d load from the first one.
        const tasksSince = range === 'all' ? null : manilaStart(bucketsFor(range, now).buckets[0].start);
        const [pss, who, load, tasks] = await Promise.all([
            checkinsOf(PSSResponse, user),
            checkinsOf(WHOResponse, user),
            workloadSnapshotModel.find({ user }).sort({ day: 1 }).select('day loadScore').lean(),
            taskModel
                .find({ owner: user, completedAt: tasksSince ? { $gte: tasksSince } : { $ne: null } })
                .select('completedAt')
                .lean(),
        ]);
        const toPoint = ({ score, createdAt }) => ({ value: score, at: createdAt });
        res.json({
            success: true,
            ...progressReport({
                range,
                now,
                pss: pss.map(toPoint),
                who: who.map(toPoint),
                load: load.map(({ day, loadScore }) => ({ value: loadScore, day })),
                tasksDone: tasks.map(({ completedAt }) => completedAt),
            }),
        });
    } catch (error) {
        serverError(res, 'Loading progress failed', error);
    }
};
