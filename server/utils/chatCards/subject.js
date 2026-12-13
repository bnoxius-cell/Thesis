import subjectModel from '../../models/subjectModel.js';
import { isId } from '../httpErrors.js';
import { subjectSnapshot, subjectTexts, saveSubject } from '../subjectShare.js';
import { notFound } from './notFound.js';

export const type = 'subject';
export const bodyKey = 'subjectId';
export const fields = ['subject'];
export const copies = [subjectModel, 'importedFrom'];
export const texts = subjectTexts;
export const save = saveSubject;

// Archived subjects are last term's, so only active ones can be shared.
export const build = async (userId, subjectId) => {
    const subject = isId(subjectId) ? await subjectModel.findOne({ _id: subjectId, owner: userId, archivedAt: null }) : null;
    return subject ? { fields: { type, ...(await subjectSnapshot(subject)) } } : notFound('Subject');
};

export const notice = (message) => ({ type: 'group_share', what: 'a subject', title: message.subject.name });
