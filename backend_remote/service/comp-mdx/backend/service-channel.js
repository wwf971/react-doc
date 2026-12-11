// The channel of a backend service subsystem, as a page keeps it
// (doc/remote-service-contract.md#a-channel): one websocket on which what the calls of the page
// emit arrives as it is made, and the end of each. A call itself is made over https; this module
// only LISTENS, and knows no route but the one that opens a channel.
//
//   serviceChannelCreate({ channelOpen, WebSocketClass?, timer?, idleCloseMs? })
//     channelOpen     () -> { code, message, data: { channel: { channelId, ticket, url, pingIntervalSec } } }:
//                     POST /channel/open of the subsystem, as the account signed in
//     WebSocketClass  the websocket of the page (a test hands its own)
//     timer           { setTimeout, clearTimeout } (a test hands its own)
//   -> {
//     listen(callId, { onFrame, onEnd, onLost })
//                     -> { code, message, data: { channelId } }: the channel is open (opened now when it
//                     was not), and what arrives for callId is handed on:
//                       onFrame(frame)    one frame the api emitted, in the order it was emitted
//                       onEnd(result)     the end of the call: the api's own { code, message, data }
//                       onLost()          the channel closed before the end: the page reads the job
//     forget(callId)  nothing more is handed on for the call. when no call is listened to any more
//                     and isClosing is said, the channel is closed: whoever emits finds nobody
//                     listening, and stops making what nobody reads
//     close()         the channel closed; stateGet(): 'idle' | 'opening' | 'open'
//   }
//
// A channel is opened when a call first listens and kept while calls listen; an idle one is pinged
// (a platform closes one that says nothing) and closed after a while. A channel that closes under
// calls tells each (onLost) and is opened anew by the next listen: nothing is retried here.

const IDLE_CLOSE_MS_DEFAULT = 5 * 60 * 1000;
const OPEN_TIMEOUT_MS = 15000;
const PING_INTERVAL_SEC_MIN = 30;

export const CHANNEL_CODE_UNREACHABLE = -9;

export function serviceChannelCreate({ channelOpen, WebSocketClass = globalThis.WebSocket, timer = globalThis, idleCloseMs = IDLE_CLOSE_MS_DEFAULT }) {
	let state = 'idle';
	let socket = null;
	let channelId = '';
	let openPromise = null;
	let pingTimer = null;
	let idleTimer = null;
	let pingIntervalMs = 300000;
	let pingCount = 0;
	const handlerByCallId = new Map();
	// a timer of the channel never keeps a program alive that has nothing else to do (a test, a script)
	const timerSet = (run, ms) => {
		const handle = timer.setTimeout(run, ms);
		handle?.unref?.();
		return handle;
	};

	const timerClear = () => {
		if (pingTimer) timer.clearTimeout(pingTimer);
		if (idleTimer) timer.clearTimeout(idleTimer);
		pingTimer = null;
		idleTimer = null;
	};

	const lost = () => {
		timerClear();
		const handlerList = [...handlerByCallId.values()];
		handlerByCallId.clear();
		socket = null;
		channelId = '';
		state = 'idle';
		openPromise = null;
		for (const handler of handlerList) {
			try {
				handler.onLost?.();
			} catch {
				// what a listener does with the loss is its own
			}
		}
	};

	const close = () => {
		const closing = socket;
		lost();
		try {
			closing?.close();
		} catch {
			// closed already
		}
	};

	// an idle channel says something now and then, and is closed when nothing listened for a while
	const timerArm = () => {
		timerClear();
		if (state !== 'open') return;
		pingTimer = timerSet(() => {
			pingCount += 1;
			try {
				socket?.send(JSON.stringify({ action: 'ping', requestId: `ping${pingCount}` }));
			} catch {
				// a socket that cannot send is closing: its close says so
			}
			timerArm();
		}, pingIntervalMs);
		if (handlerByCallId.size === 0) idleTimer = timerSet(close, idleCloseMs);
	};

	const messageHandle = (text) => {
		let frame;
		try {
			frame = JSON.parse(text);
		} catch {
			return;
		}
		const data = frame?.data;
		const handler = data && typeof data.callId === 'string' ? handlerByCallId.get(data.callId) : undefined;
		if (!handler) return;
		if (data.kind === 'frame') {
			for (const one of Array.isArray(data.frameList) ? data.frameList : []) {
				try {
					handler.onFrame?.(one);
				} catch {
					// a listener that fails on a frame still gets the next, and the end
				}
			}
		} else if (data.kind === 'end') {
			handlerByCallId.delete(data.callId);
			timerArm();
			handler.onEnd?.(data.result && typeof data.result.code === 'number' ? data.result : { code: -1, message: 'the call ended without an answer', data: null });
		}
	};

	const open = () => {
		if (state === 'open') return Promise.resolve({ code: 0, message: '', data: { channelId } });
		if (openPromise) return openPromise;
		if (typeof WebSocketClass !== 'function') return Promise.resolve({ code: CHANNEL_CODE_UNREACHABLE, message: 'this page has no websocket', data: null });
		state = 'opening';
		openPromise = (async () => {
			let opened;
			try {
				opened = await channelOpen();
			} catch (error) {
				opened = { code: CHANNEL_CODE_UNREACHABLE, message: String(error?.message ?? error), data: null };
			}
			const channel = opened?.data?.channel;
			if (!opened || opened.code !== 0 || !channel?.url || !channel?.ticket) {
				state = 'idle';
				openPromise = null;
				return { code: opened?.code ?? -1, message: opened?.message || 'no channel was opened', data: opened?.data ?? null };
			}
			return new Promise((resolve) => {
				let isSettled = false;
				const made = new WebSocketClass(`${channel.url}${channel.url.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(channel.ticket)}`);
				const failTimer = timerSet(() => {
					if (isSettled) return;
					isSettled = true;
					state = 'idle';
					openPromise = null;
					try {
						made.close();
					} catch {
						// never opened
					}
					resolve({ code: CHANNEL_CODE_UNREACHABLE, message: 'the channel did not open in time', data: null });
				}, OPEN_TIMEOUT_MS);
				made.onopen = () => {
					if (isSettled) return;
					isSettled = true;
					timer.clearTimeout(failTimer);
					socket = made;
					channelId = channel.channelId;
					pingIntervalMs = Math.max(PING_INTERVAL_SEC_MIN, Number(channel.pingIntervalSec) || 300) * 1000;
					state = 'open';
					timerArm();
					resolve({ code: 0, message: '', data: { channelId } });
				};
				made.onmessage = (event) => messageHandle(typeof event.data === 'string' ? event.data : '');
				made.onclose = () => {
					if (!isSettled) {
						isSettled = true;
						timer.clearTimeout(failTimer);
						state = 'idle';
						openPromise = null;
						resolve({ code: CHANNEL_CODE_UNREACHABLE, message: 'the channel was refused, or closed as it opened', data: null });
						return;
					}
					if (socket === made) lost();
				};
				made.onerror = () => {
					// its close follows, and says what became of it
				};
			});
		})();
		return openPromise;
	};

	return {
		listen: async (callId, handler) => {
			const opened = await open();
			if (opened.code !== 0) return opened;
			handlerByCallId.set(callId, handler ?? {});
			timerArm();
			return opened;
		},
		forget: (callId, { isClosing = false } = {}) => {
			handlerByCallId.delete(callId);
			if (isClosing && handlerByCallId.size === 0) close();
			else timerArm();
		},
		close,
		stateGet: () => state,
		callCountGet: () => handlerByCallId.size,
	};
}
