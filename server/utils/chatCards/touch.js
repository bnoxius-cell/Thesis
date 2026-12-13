// Its own file: the kinds in index.js import taskController, which needs this too.
import groupMessageModel from '../../models/groupMessageModel.js';

// Marks a card as changed, so the next poll re-reads what it shows.
export const touchCard = (filter) => groupMessageModel.updateOne(filter, { $currentDate: { updatedAt: true } });
