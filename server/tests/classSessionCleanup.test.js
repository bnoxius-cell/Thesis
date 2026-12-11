// Removing a teacher's local session videos (plan 47, section 3.4), with the browser's store and the API
// mocked: a video only goes when the server's whole list, answered with a 200, no longer has its session.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSessionIds } from '@/shared/api/classes';
import { deleteLocalSessions, sweepVideos } from '@/features/teaching/session/sessionCleanup';
import { SESSION_ID_CAP } from '@/features/teaching/session/sessionRules';
import { deleteVideo, listRecordings } from '@/features/teaching/session/videoStore';

vi.mock('@/shared/api/classes', () => ({ fetchSessionIds: vi.fn() }));
vi.mock('@/features/teaching/session/videoStore', () => ({
    deleteVideo: vi.fn(), dropPending: vi.fn(), listRecordings: vi.fn(),
}));

const rows = [{ sessionId: 'a', classId: 'one' }, { sessionId: 'b', classId: 'two' }];
const deleted = () => deleteVideo.mock.calls.map(([id]) => id);

beforeEach(() => {
    vi.clearAllMocks();
    listRecordings.mockResolvedValue(rows);
});

describe('sweepVideos', () => {
    it('deletes the recordings the server no longer lists', async () => {
        fetchSessionIds.mockResolvedValue({ data: { ids: ['b'] } });
        await sweepVideos('teacher');
        expect(listRecordings).toHaveBeenCalledWith('teacher');
        expect(deleted()).toEqual(['a']);
    });

    it.each([
        ['a network error', { error: 'offline' }],
        ['a 404', { error: 'gone', status: 404 }],
        ['a list cut off at the cap', { data: { ids: Array.from({ length: SESSION_ID_CAP }, () => 'z') } }],
    ])('deletes nothing after %s', async (_, answer) => {
        fetchSessionIds.mockResolvedValue(answer);
        await sweepVideos('teacher');
        expect(deleted()).toEqual([]);
    });

    it('asks nothing when this browser has no recordings', async () => {
        listRecordings.mockResolvedValue([]);
        await sweepVideos('teacher');
        expect(fetchSessionIds).not.toHaveBeenCalled();
    });
});

describe('deleteLocalSessions', () => {
    it('deletes only the recordings that match', async () => {
        await deleteLocalSessions('teacher', (row) => row.classId === 'two');
        expect(deleted()).toEqual(['b']);
    });
});
