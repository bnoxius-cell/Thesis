// Its own file: the kinds in index.js import taskController, which needs this too.
import groupMessageModel from '../../models/groupMessageModel.js';

// Marks a card as changed, so the next poll re-reads what it shows. It runs after the caller's copy is saved,
// so a failure is only logged: answering with an error would make a retry say "already added".
export const touchCard = (filter) => groupMessageModel
    .updateOne(filter, { $currentDate: { updatedAt: true } })
    .catch((error) => console.error('touchCard error:', error));
