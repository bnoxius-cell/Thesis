// The class session's moving parts with the browser and the server faked (plan 51, C1): the photo queue,
// closing a session, and the photo taker's interval, pause, away limit, retry and stop.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishSession, sendSessionPhoto } from '@/shared/api/classes.js';
import { detachCamera, stopCamera } from '@/features/facecheck/engine/camera.js';
import { takePhoto } from '@/features/teaching/session/takePhoto.js';
import { createPhotoQueue } from '@/features/teaching/session/photoQueue.js';
import { closeSession, onSessionClosed } from '@/features/teaching/session/closeSession.js';
import { createSessionRecorder } from '@/features/teaching/session/sessionRecorder.js';
import { AWAY_MINUTES, RETRY_UPLOAD_SECONDS } from '@/features/teaching/session/sessionRules.js';

vi.mock('@/shared/api/classes.js', () => ({ finishSession: vi.fn(), sendSessionPhoto: vi.fn() }));
vi.mock('@/features/facecheck/engine/camera.js', () => ({ stopCamera: vi.fn(), detachCamera: vi.fn() }));
vi.mock('@/features/teaching/session/takePhoto.js', () => ({ takePhoto: vi.fn() }));

const counts = (t) => ({ t, relaxed: 1, neutral: 0, tense: 0, unsure: 0, smiling: 0 });
const photo = (t) => ({ counts: counts(t), image: new Blob(['jpeg'], { type: 'image/jpeg' }) });
const saved = { data: { photoSaved: true }, status: 201 };
const offline = { error: 'offline' };
// The `t` of every photo that was sent, in order.
const sentTimes = () => sendSessionPhoto.mock.calls.map(([, , form]) => JSON.parse(form.get('sample')).t);

beforeEach(() => {
    vi.resetAllMocks();
    sendSessionPhoto.mockResolvedValue(saved);
});

describe('photo queue', () => {
    let onChange;
    const queueOf = (...times) => {
        const queue = createPhotoQueue({ classId: 'c', sessionId: 's', onChange });
        times.forEach((t) => queue.add(photo(t)));
        return queue;
    };
    const changes = (key) => onChange.mock.calls.map(([change]) => change).filter((change) => key in change);
    const statuses = () => changes('photos').at(-1).photos.map(({ status }) => status);

    beforeEach(() => {
        onChange = vi.fn();
    });

    it('sends each photo with its counts, one at a time, and never hands out the picture', async () => {
        const queue = queueOf(0, 300);
        expect(await queue.flush()).toBe('sent');
        expect(sendSessionPhoto.mock.calls[0].slice(0, 2)).toEqual(['c', 's']);
        const form = sendSessionPhoto.mock.calls[0][2];
        expect(JSON.parse(form.get('sample'))).toEqual(counts(0));
        expect(form.get('photo').type).toBe('image/jpeg');
        expect(sentTimes()).toEqual([0, 300]);
        expect(changes('photos').at(-1).photos).toEqual([
            { t: 0, counts: counts(0), status: 'kept' }, { t: 300, counts: counts(300), status: 'kept' },
        ]);
        expect([queue.count, queue.waiting]).toEqual([2, 0]);
        await queue.flush();
        expect(sendSessionPhoto).toHaveBeenCalledTimes(2);
    });

    it('shares a send on its way, which takes what is added meanwhile', async () => {
        let answer;
        sendSessionPhoto.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
        const queue = queueOf(0);
        const first = queue.flush();
        queue.add(photo(30));
        expect(queue.flush()).toBe(first);
        expect(sendSessionPhoto).toHaveBeenCalledTimes(1);
        answer(saved);
        expect(await first).toBe('sent');
        expect(sentTimes()).toEqual([0, 30]);
    });

    it('sends a photo once more when another got in first', async () => {
        sendSessionPhoto.mockResolvedValueOnce({ code: 'retry', status: 409 });
        expect(await queueOf(0).flush()).toBe('sent');
        expect(sentTimes()).toEqual([0, 0]);
    });

    it('treats a full session as sent', async () => {
        sendSessionPhoto.mockResolvedValue({ code: 'photos_full', status: 409 });
        const queue = queueOf(0);
        expect(await queue.flush()).toBe('sent');
        expect(queue.waiting).toBe(0);
        expect(statuses()).toEqual(['kept']);
    });

    it.each([[offline], [{ status: 500 }], [{ status: 429 }]])('keeps a photo for the next try after %o', async (answer) => {
        sendSessionPhoto.mockResolvedValueOnce(answer);
        const queue = queueOf(0, 30);
        expect(await queue.flush()).toBe('failed');
        expect(statuses()).toEqual(['failed', 'sending']);
        expect(queue.waiting).toBe(2);
        expect(await queue.flush()).toBe('sent');
        expect(sentTimes()).toEqual([0, 0, 30]);
        expect(statuses()).toEqual(['kept', 'kept']);
    });

    it.each([
        [{ code: 'session_ended', status: 409 }, 'ended'], [{ status: 404 }, 'gone'],
    ])('drops what it can never save after %o', async (answer, result) => {
        sendSessionPhoto.mockResolvedValueOnce(saved).mockResolvedValueOnce(answer);
        const queue = queueOf(0, 30, 60);
        expect(await queue.flush()).toBe(result);
        expect([queue.count, queue.waiting]).toEqual([1, 0]);
        expect(statuses()).toEqual(['kept']);
    });

    it('drops a refused photo, says why and goes on', async () => {
        sendSessionPhoto.mockResolvedValueOnce({ error: 'Too big.', status: 413 });
        const queue = queueOf(0, 30);
        expect(await queue.flush()).toBe('sent');
        expect(queue.count).toBe(1);
        expect(changes('notice')).toEqual([{ notice: 'Too big.' }]);
    });

    it('passes on why a photo was not kept', async () => {
        sendSessionPhoto.mockResolvedValue({ data: { photoSaved: false, message: 'Files are off.' } });
        await queueOf(0).flush();
        expect(changes('notice')).toEqual([{ notice: 'Files are off.' }]);
    });
});

describe('closing a session', () => {
    const close = () => closeSession({ classId: 'c', sessionId: 's' });

    it.each([
        [{ data: { session: {} }, status: 200 }, 'saved'],
        [{ data: { deleted: true }, status: 200 }, 'deleted'],
        [{ status: 404 }, 'gone'],
        [offline, 'failed'],
    ])('answers %o as %s', async (answer, outcome) => {
        finishSession.mockResolvedValue(answer);
        expect(await close()).toBe(outcome);
        expect(finishSession).toHaveBeenCalledWith('c', 's');
    });

    it('tells listeners once a session has ended, not when it failed', async () => {
        const listener = vi.fn();
        const stop = onSessionClosed(listener);
        finishSession.mockResolvedValueOnce(offline).mockResolvedValue({ status: 404 });
        await close();
        expect(listener).not.toHaveBeenCalled();
        await close();
        expect(listener).toHaveBeenCalledTimes(1);
        stop();
        await close();
        expect(listener).toHaveBeenCalledTimes(1);
    });
});

// A page whose visibility a test can change.
function fakePage() {
    const listeners = new EventTarget();
    const page = {
        hidden: false,
        addEventListener: (...args) => listeners.addEventListener(...args),
        removeEventListener: (...args) => listeners.removeEventListener(...args),
        show(hidden) {
            page.hidden = hidden;
            listeners.dispatchEvent(new Event('visibilitychange'));
        },
    };
    return page;
}

describe('photo taker', () => {
    let page;
    let track;
    let onChange;
    let onStop;
    let queue;

    const changes = (key) => onChange.mock.calls.map(([change]) => change).filter((change) => key in change);
    const taken = () => takePhoto.mock.calls.map(([{ t }]) => t);
    const wait = (seconds) => vi.advanceTimersByTimeAsync(seconds * 1000);

    function startTaker(intervalSeconds = 30) {
        const stream = { getVideoTracks: () => [track] };
        queue = createPhotoQueue({ classId: 'c', sessionId: 's', onChange });
        const taker = createSessionRecorder({
            stream, video: { play: () => Promise.resolve() }, intervalSeconds, queue, engine: {}, onChange, onStop,
        });
        taker.start();
        return taker;
    }

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
        page = fakePage();
        track = Object.assign(new EventTarget(), { readyState: 'live' });
        onChange = vi.fn();
        onStop = vi.fn();
        takePhoto.mockImplementation(async ({ t }) => photo(t));
        vi.stubGlobal('document', page);
        vi.stubGlobal('window', new EventTarget());
        vi.stubGlobal('navigator', {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('takes the first photo at once, then one every interval, and stops at three', async () => {
        startTaker();
        await wait(0);
        expect(taken()).toEqual([0]);
        expect(changes('nextT').at(-1)).toEqual({ taking: false, notRead: null, nextT: 30 });
        await wait(29);
        expect(taken()).toEqual([0]);
        await wait(1);
        expect(taken()).toEqual([0, 30]);
        await wait(300);
        expect(taken()).toEqual([0, 30, 60]);
        expect(sentTimes()).toEqual([0, 30, 60]);
        expect(changes('seconds').at(-1)).toEqual({ seconds: 330 });
    });

    it('does not count or send a photo with no face read, and tries again an interval later', async () => {
        takePhoto.mockImplementationOnce(async ({ t }) => ({ counts: counts(t), image: null }));
        startTaker();
        await wait(0);
        expect(changes('notRead').at(-1)).toEqual({ taking: false, notRead: 0, nextT: 30 });
        expect(sendSessionPhoto).not.toHaveBeenCalled();
        await wait(200);
        expect(taken()).toEqual([0, 30, 60, 90]);
        expect(sentTimes()).toEqual([30, 60, 90]);
    });

    it('takes no photo while off screen and the due one on return', async () => {
        startTaker();
        await wait(10);
        page.show(true);
        expect(changes('step').at(-1)).toEqual({ step: 'paused' });
        await wait(50);
        expect(taken()).toEqual([0]);
        page.show(false);
        expect(changes('step').at(-1)).toEqual({ step: 'live' });
        await wait(0);
        expect(taken()).toEqual([0, 60]);
        await wait(30);
        expect(taken()).toEqual([0, 60, 90]);
        expect(onStop).not.toHaveBeenCalled();
    });

    it('drops a photo being read when the page is hidden, and takes it on return', async () => {
        let signal;
        takePhoto.mockImplementationOnce((args) => new Promise((resolve) => {
            signal = args.signal;
            signal.addEventListener('abort', () => resolve(null));
        }));
        startTaker();
        await wait(0);
        page.show(true);
        expect(signal.aborted).toBe(true);
        expect(changes('taking').at(-1)).toEqual({ taking: false });
        page.show(false);
        await wait(0);
        expect(sentTimes()).toEqual([0]);
    });

    it('sends a photo again every 15 seconds until it arrives', async () => {
        sendSessionPhoto.mockResolvedValueOnce(offline).mockResolvedValueOnce(offline);
        startTaker(600);
        await wait(RETRY_UPLOAD_SECONDS - 1);
        expect(sentTimes()).toEqual([0]);
        await wait(1);
        expect(sentTimes()).toEqual([0, 0]);
        await wait(RETRY_UPLOAD_SECONDS);
        expect(sentTimes()).toEqual([0, 0, 0]);
        await wait(60);
        expect(sendSessionPhoto).toHaveBeenCalledTimes(3);
        expect(queue.waiting).toBe(0);
    });

    it('asks to stop when the server ended the session', async () => {
        sendSessionPhoto.mockResolvedValue({ code: 'session_ended', status: 409 });
        startTaker();
        await wait(0);
        expect(onStop).toHaveBeenCalledWith('ended');
    });

    it('stops as away after enough time off screen', async () => {
        startTaker();
        page.show(true);
        await vi.advanceTimersByTimeAsync(AWAY_MINUTES * 60_000 - 1);
        expect(onStop).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(onStop).toHaveBeenCalledWith('away');
    });

    it('stops as away on return when a slowed timer has not fired yet', () => {
        startTaker();
        page.show(true);
        // The clock moves on without the timer running, as in a throttled or sleeping tab.
        vi.setSystemTime(Date.now() + AWAY_MINUTES * 60_000);
        page.show(false);
        expect(onStop).toHaveBeenCalledWith('away');
        expect(changes('step').at(-1)).toEqual({ step: 'paused' });
    });

    it('stops as away when the camera is gone on return', () => {
        startTaker();
        page.show(true);
        track.readyState = 'ended';
        page.show(false);
        expect(onStop).toHaveBeenCalledWith('away');
    });

    it('turns the camera off at once on stop and takes nothing more', async () => {
        const taker = startTaker();
        await wait(10);
        const stopping = taker.stop();
        expect(taker.stop()).toBe(stopping);
        expect(stopCamera).toHaveBeenCalledTimes(1);
        expect(detachCamera).toHaveBeenCalledTimes(1);
        expect(await stopping).toEqual({ waiting: 0 });
        await wait(AWAY_MINUTES * 60);
        page.show(true);
        page.show(false);
        expect(taken()).toEqual([0]);
        expect(onStop).not.toHaveBeenCalled();
    });

    it('tries once more on stop and says what is still unsent', async () => {
        sendSessionPhoto.mockResolvedValue(offline);
        const taker = startTaker();
        await wait(0);
        expect(await taker.stop()).toEqual({ waiting: 1 });
        const tries = sendSessionPhoto.mock.calls.length;
        expect(tries).toBeGreaterThan(1);
        await wait(120);
        expect(sendSessionPhoto).toHaveBeenCalledTimes(tries);
    });
});
