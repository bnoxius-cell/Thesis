import facultyClassModel from '../models/facultyClassModel.js';
import classMemberModel from '../models/classMemberModel.js';

// Everything that goes with a class membership or a class (plan 44, section 4). One place, so the class
// scan batches add their data here and every way out (leaving, being removed, deleting a class or an
// account) deletes it.

// Memberships matching `filter` (a student leaving, a teacher removing them, a deleted account).
// Answers how many went.
export const removeMemberships = async (filter) => {
    const { deletedCount } = await classMemberModel.deleteMany(filter);
    return deletedCount;
};

// Classes matching `filter` with everything in them. The class goes first, so nobody can join it while
// its memberships are being deleted.
export const deleteClasses = async (filter) => {
    const classes = await facultyClassModel.find(filter).select('_id').lean();
    if (!classes.length) return 0;
    const ids = classes.map(({ _id }) => _id);
    const { deletedCount } = await facultyClassModel.deleteMany({ _id: { $in: ids } });
    await removeMemberships({ class: { $in: ids } });
    return deletedCount;
};

export const deleteClass = (classId) => deleteClasses({ _id: classId });
