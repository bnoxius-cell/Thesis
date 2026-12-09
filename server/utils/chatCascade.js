import mongoose from 'mongoose';
import groupMessageModel from '../models/groupMessageModel.js';

// Takes a student's id out of every reaction that holds it, in any group (including ones they left), and
// drops emoji left with nobody. One pipeline update, so account deletion stays a single round trip.
export const pullUserReactions = async (userId) => {
    const id = new mongoose.Types.ObjectId(String(userId));
    const holdsUser = {
        $expr: {
            $anyElementTrue: [{
                $map: {
                    input: { $objectToArray: { $ifNull: ['$reactions', {}] } },
                    as: 'entry',
                    in: { $in: [id, '$$entry.v'] },
                },
            }],
        },
    };

    await groupMessageModel.updateMany(
        holdsUser,
        [{
            $set: {
                reactions: {
                    $arrayToObject: {
                        $filter: {
                            input: {
                                $map: {
                                    input: { $objectToArray: '$reactions' },
                                    as: 'entry',
                                    in: {
                                        k: '$$entry.k',
                                        v: { $filter: { input: '$$entry.v', as: 'who', cond: { $ne: ['$$who', id] } } },
                                    },
                                },
                            },
                            as: 'entry',
                            cond: { $gt: [{ $size: '$$entry.v' }, 0] },
                        },
                    },
                },
            },
        }],
        { updatePipeline: true }
    );
};
