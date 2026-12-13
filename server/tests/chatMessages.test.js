import { describe, expect, it } from 'vitest';
import { mergeHeld, mergeIncoming } from '../../client/src/features/people/chatMessages.js';

const card = { _id: 'a1', type: 'task', addedByMe: false, added: { count: 0, of: 3 } };
const change = { _id: 'a1', deleted: false, live: { added: { count: 2, of: 3 } } };

describe('mergeIncoming live state', () => {
    it('copies a change\'s live state onto its message and keeps the rest', () => {
        const [merged] = mergeIncoming([card], { changes: [change] }, { fresh: true });
        expect(merged).toEqual({ ...card, added: { count: 2, of: 3 } });
    });

    it('gives the same answer when the overlap repeats a change', () => {
        const once = mergeIncoming([card], { changes: [change] }, { fresh: true });
        expect(mergeIncoming(once, { changes: [change] }, { fresh: true })).toEqual(once);
    });

    it('ignores a message it does not hold, and leaves a removed one removed', () => {
        const removed = { _id: 'a1', type: 'deleted', deleted: true };
        expect(mergeIncoming([removed], { changes: [change, { ...change, _id: 'zz' }] }, { fresh: true })).toEqual([removed]);
    });
});

describe('mergeHeld (the Shared list)', () => {
    const older = { ...card, _id: 'a0' };

    it('updates a held card from a change and tombstones a deleted one', () => {
        const [first, second] = mergeHeld([card, older], {
            changes: [change, { _id: 'a0', deleted: true, deletedByAdmin: false }],
        });
        expect(first.added).toEqual({ count: 2, of: 3 });
        expect(second).toMatchObject({ _id: 'a0', type: 'deleted', deleted: true });
    });

    it('takes the poll\'s copy of a held card and adds no message it does not hold', () => {
        const latest = { ...card, added: { count: 1, of: 3 } };
        expect(mergeHeld([card], { messages: [latest, { ...card, _id: 'b2' }] })).toEqual([latest]);
    });
});
