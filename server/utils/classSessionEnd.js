import facultyClassModel from '../models/facultyClassModel.js';
import classSessionModel, { SUMMARY_PROJECTION } from '../models/classSessionModel.js';
import { STALE_MINUTES } from './classSession.js';
import { deleteSessions } from './classCascade.js';

// Ending a class session (plan 47): the teacher stops it (or starts another), or it went quiet.

// Ends `session` (a row read while it was recording) at `endedAt`, with `note` when one is given. A session
// with no samples has nothing to report, so it is deleted instead. The class's gap counts from the end
// (utils/classMood.js). Answers { session } (the ended row, see SUMMARY_PROJECTION), { deleted: true } when it
// had no samples or is gone, or { classGone: true } when its class was deleted meanwhile (it goes too).
export const endSession = async (session, { endReason, endedAt, note }) => {
    const { deletedCount } = await classSessionModel.deleteOne({ _id: session._id, state: 'recording', sampleCount: 0 });
    if (deletedCount) return { deleted: true };
    const ended = await classSessionModel.findOneAndUpdate(
        { _id: session._id, state: 'recording' },
        { $set: { state: 'ended', endReason, endedAt, ...(note !== undefined && { note }) } },
        { returnDocument: 'after' },
    ).select(SUMMARY_PROJECTION).lean();
    if (!ended) {
        // Something else ended it first: that end stands.
        const current = await classSessionModel.findById(session._id).select(SUMMARY_PROJECTION).lean();
        return current ? { session: current } : { deleted: true };
    }
    const { matchedCount } = await facultyClassModel.updateOne(
        { _id: ended.class },
        { $max: { lastMoodAt: ended.endedAt, lastSessionAt: ended.endedAt } },
    );
    if (!matchedCount) {
        await deleteSessions({ _id: ended._id });
        return { classGone: true };
    }
    return { session: ended };
};

// Ends the sessions matching `filter` that had no sample for STALE_MINUTES, at their last sample (or their
// start, when they had none). Answers how many were recording.
export const endStale = async (filter, now = new Date()) => {
    const cutoff = new Date(now.getTime() - STALE_MINUTES * 60 * 1000);
    const stale = await classSessionModel.find({
        ...filter,
        state: 'recording',
        $or: [{ lastSampleAt: { $lt: cutoff } }, { lastSampleAt: null, startedAt: { $lt: cutoff } }],
    }).select('-samples').lean();
    for (const session of stale) {
        await endSession(session, { endReason: 'stale', endedAt: session.lastSampleAt ?? session.startedAt });
    }
    return stale.length;
};
