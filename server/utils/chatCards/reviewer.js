import reviewerModel from '../../models/reviewerModel.js';
import { isId, refusal } from '../httpErrors.js';
import { resolveItemSubject, subjectLabel } from '../subjectMatch.js';
import { shareBlocker, reviewerSnapshot, reviewerTexts, reviewerCopyFields } from '../reviewerShare.js';
import { notFound } from './notFound.js';

export const type = 'reviewer';
export const bodyKey = 'reviewerId';
export const fields = ['reviewer'];
export const hidden = ['reviewerContent'];
export const copies = [reviewerModel, 'copiedFrom'];
export const texts = reviewerTexts;

export const build = async (userId, reviewerId) => {
    const reviewer = isId(reviewerId) ? await reviewerModel.findOne({ _id: reviewerId, owner: userId }) : null;
    if (!reviewer) return notFound('Reviewer');
    const blocker = shareBlocker(reviewer);
    return blocker ? refusal(blocker, 409) : { fields: { type, ...reviewerSnapshot(reviewer) } };
};

export const notice = (message) => ({ type: 'group_share', what: 'a reviewer', title: message.reviewer.title });

export const save = async (message, userId) => {
    if (await reviewerModel.exists({ owner: userId, copiedFrom: `message:${message._id}` })) return null;
    const { subject } = await resolveItemSubject(userId, { course: message.reviewer.course });
    try {
        const copy = await reviewerModel.create(reviewerCopyFields({
            message,
            owner: userId,
            course: subject ? subjectLabel(subject) : message.reviewer.course,
            subject: subject?._id ?? null,
        }));
        return { type, _id: copy._id, title: copy.title };
    } catch (error) {
        // The unique index on (owner, copiedFrom): a save that arrived at the same moment won.
        if (error.code === 11000) return null;
        throw error;
    }
};
