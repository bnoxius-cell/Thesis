// Removing a teacher's local session videos (plan 47, section 3.4), with the browser's store mocked.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteLocalSessions } from '@/features/teaching/session/sessionCleanup';
import { deleteVideo, listRecordings } from '@/features/teaching/session/videoStore';

vi.mock('@/features/teaching/session/videoStore', () => ({
    deleteVideo: vi.fn(), dropPending: vi.fn(), listRecordings: vi.fn(),
}));

const rows = [{ sessionId: 'a', classId: 'one' }, { sessionId: 'b', classId: 'two' }];
const deleted = () => deleteVideo.mock.calls.map(([id]) => id);

beforeEach(() => {
    vi.clearAllMocks();
    listRecordings.mockResolvedValue(rows);
});

describe('deleteLocalSessions', () => {
    it('deletes only the recordings that match', async () => {
        await deleteLocalSessions('teacher', (row) => row.classId === 'two');
        expect(deleted()).toEqual(['b']);
    });
});
