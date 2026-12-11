import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceBackendSubsystem } from './service-backend-subsystem.js';
import { serviceChannelCreate } from './service-channel.js';

// a websocket standing in for the page's: a test opens it, sends it frames, closes it
class SocketFake {
	static list = [];

	constructor(url) {
		this.url = url;
		this.sentList = [];
		this.isClosed = false;
		SocketFake.list.push(this);
	}

	send(text) { this.sentList.push(JSON.parse(text)); }

	close() {
		if (this.isClosed) return;
		this.isClosed = true;
		this.onclose?.();
	}

	open() { this.onopen?.(); }

	frame(value) { this.onmessage?.({ data: JSON.stringify(value) }); }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const CHANNEL = { channelId: 'ch1', ticket: 'tk1', url: 'ws://127.0.0.1:1/__channel', pingIntervalSec: 300 };

async function socketNext(countBefore) {
	for (let index = 0; index < 50 && SocketFake.list.length <= countBefore; index += 1) await tick();
	return SocketFake.list[SocketFake.list.length - 1];
}

test('a channel is opened by the first call that listens, and hands on what arrives for each call', async () => {
	let openCount = 0;
	const channel = serviceChannelCreate({ channelOpen: async () => { openCount += 1; return { code: 0, message: '', data: { channel: CHANNEL } }; }, WebSocketClass: SocketFake });
	const before = SocketFake.list.length;
	const seen = { a: [], b: [] };
	const listening = channel.listen('a', { onFrame: (frame) => seen.a.push(frame), onEnd: (result) => seen.a.push(['end', result]), onLost: () => seen.a.push('lost') });
	const socket = await socketNext(before);
	assert.equal(socket.url, 'ws://127.0.0.1:1/__channel?ticket=tk1');
	socket.open();
	assert.deepEqual(await listening, { code: 0, message: '', data: { channelId: 'ch1' } });
	assert.deepEqual(await channel.listen('b', { onFrame: (frame) => seen.b.push(frame), onLost: () => seen.b.push('lost') }), { code: 0, message: '', data: { channelId: 'ch1' } });
	assert.equal(openCount, 1);
	socket.frame({ code: 0, data: { kind: 'frame', callId: 'a', frameList: [{ n: 1 }, { n: 2 }] } });
	socket.frame({ code: 0, data: { kind: 'frame', callId: 'b', frameList: [{ n: 9 }] } });
	socket.frame({ code: 0, data: { kind: 'frame', callId: 'nobody', frameList: [{ n: 0 }] } });
	socket.frame({ code: 0, data: { kind: 'end', callId: 'a', jobId: 'j1', result: { code: 0, data: { ok: true } } } });
	socket.frame({ code: 0, data: { kind: 'frame', callId: 'a', frameList: [{ n: 3 }] } });
	assert.deepEqual(seen.a, [{ n: 1 }, { n: 2 }, ['end', { code: 0, data: { ok: true } }]]);
	assert.deepEqual(seen.b, [{ n: 9 }]);
	// the channel closes under a call: the call is told, and the next listen opens another
	socket.close();
	assert.deepEqual(seen.b, [{ n: 9 }, 'lost']);
	assert.equal(channel.stateGet(), 'idle');
	const again = channel.listen('c', {});
	const second = await socketNext(before + 1);
	second.open();
	assert.equal((await again).code, 0);
	assert.equal(openCount, 2);
	// forgetting the last call with isClosing closes the channel
	channel.forget('c', { isClosing: true });
	assert.equal(second.isClosed, true);
});

test('a channel that is not opened says why', async () => {
	const refused = serviceChannelCreate({ channelOpen: async () => ({ code: -3, message: 'this deployment has no channel', data: { reason: 'channelOff' } }), WebSocketClass: SocketFake });
	assert.deepEqual(await refused.listen('a', {}), { code: -3, message: 'this deployment has no channel', data: { reason: 'channelOff' } });
	const before = SocketFake.list.length;
	const closing = serviceChannelCreate({ channelOpen: async () => ({ code: 0, data: { channel: CHANNEL } }), WebSocketClass: SocketFake });
	const listening = closing.listen('a', {});
	(await socketNext(before)).close();
	assert.equal((await listening).code, -9);
	assert.equal((await serviceChannelCreate({ channelOpen: async () => ({ code: 0, data: { channel: CHANNEL } }), WebSocketClass: null }).listen('a', {})).code, -9);
});

// a subsystem standing in for fetch
function subsystemFake(answer) {
	const callList = [];
	const fetchFn = async (url, init) => {
		const parsed = new URL(url);
		const body = init.body ? JSON.parse(init.body) : undefined;
		callList.push({ path: parsed.pathname, query: Object.fromEntries(parsed.searchParams), body });
		const made = await answer(parsed.pathname, body, Object.fromEntries(parsed.searchParams));
		return { status: 200, json: async () => made };
	};
	return { callList, fetchFn };
}

const BACKEND = { id: 'cloud', type: 'remote-service.subsystem', config: { url: 'https://subsystem.example.com' } };

test('a stream call: made over https, its frames on the channel, its end the answer', async () => {
	const before = SocketFake.list.length;
	const subsystem = subsystemFake(async (path, body) => {
		if (path === '/status') return { code: 0, data: { auth: { kind: 'none' }, channel: { isOn: true } } };
		if (path === '/channel/open') return { code: 0, data: { channel: CHANNEL } };
		if (path === '/api/call') return { code: 0, data: { job: { serviceId: 's1', jobId: 'j1', api: body.api, status: 'queued' } } };
		return { code: -3, message: 'no such route' };
	});
	const client = serviceBackendSubsystem.clientCreate({ backend: BACKEND, fetchFn: subsystem.fetchFn, WebSocketClass: SocketFake });
	const frameList = [];
	const pending = client.apiStream({ serviceId: 's1' }, 'chatCompletionCreate', { request: { messages: [] } }, { onFrame: (frame) => frameList.push(frame), secret: { apiKey: 'k1' } });
	const socket = await socketNext(before);
	socket.open();
	for (let index = 0; index < 50 && !subsystem.callList.some((one) => one.path === '/api/call'); index += 1) await tick();
	const call = subsystem.callList.find((one) => one.path === '/api/call');
	assert.equal(call.body.listen.channelId, 'ch1');
	assert.match(call.body.listen.callId, /^c[a-z0-9]{20}$/);
	assert.deepEqual(call.body.secret, { apiKey: 'k1' });
	await tick();
	socket.frame({ code: 0, data: { kind: 'frame', callId: call.body.listen.callId, frameList: [{ word: 'Hel' }, { word: 'lo' }] } });
	socket.frame({ code: 0, data: { kind: 'end', callId: call.body.listen.callId, jobId: 'j1', result: { code: 0, message: '', data: { said: 'Hello' } } } });
	assert.deepEqual(await pending, { code: 0, message: '', data: { said: 'Hello' } });
	assert.deepEqual(frameList, [{ word: 'Hel' }, { word: 'lo' }]);
	// a refusal of the call is the answer, and nothing is listened to
	const refusing = subsystemFake(async (path) => (path === '/status' ? { code: 0, data: { auth: { kind: 'none' }, channel: { isOn: true } } } : path === '/channel/open' ? { code: 0, data: { channel: CHANNEL } } : { code: -8, message: 'this model is asked with a key of your own', data: { reason: 'keyRequired' } }));
	const clientRefused = serviceBackendSubsystem.clientCreate({ backend: BACKEND, fetchFn: refusing.fetchFn, WebSocketClass: SocketFake });
	const beforeRefused = SocketFake.list.length;
	const pendingRefused = clientRefused.apiStream({ serviceId: 's1' }, 'chatCompletionCreate', {});
	(await socketNext(beforeRefused)).open();
	assert.deepEqual(await pendingRefused, { code: -8, message: 'this model is asked with a key of your own', data: { reason: 'keyRequired' } });
});

test('a stream call stopped, a channel lost under it, and a subsystem without a channel', async () => {
	let jobReadCount = 0;
	const answer = async (path, body) => {
		if (path === '/status') return { code: 0, data: { auth: { kind: 'none' }, channel: { isOn: true } } };
		if (path === '/channel/open') return { code: 0, data: { channel: CHANNEL } };
		if (path === '/api/call') return { code: 0, data: { job: { serviceId: 's1', jobId: 'j1', api: body.api, status: 'queued' } } };
		if (path === '/job/get') {
			jobReadCount += 1;
			return { code: 0, data: { job: { serviceId: 's1', jobId: 'j1', status: 'done', result: { code: 0, message: '', data: { said: 'read from the job' } } } } };
		}
		return { code: -3, message: 'no such route' };
	};
	const subsystem = subsystemFake(answer);
	const client = serviceBackendSubsystem.clientCreate({ backend: BACKEND, fetchFn: subsystem.fetchFn, WebSocketClass: SocketFake });
	const abort = new AbortController();
	let before = SocketFake.list.length;
	const pending = client.apiStream({ serviceId: 's1' }, 'say', {}, { signal: abort.signal });
	const socket = await socketNext(before);
	socket.open();
	for (let index = 0; index < 50 && !subsystem.callList.some((one) => one.path === '/api/call'); index += 1) await tick();
	await tick();
	abort.abort();
	assert.deepEqual(await pending, { code: -11, message: 'stopped', data: null });
	assert.equal(socket.isClosed, true);
	// the channel is lost under a call: its job says how it ended
	before = SocketFake.list.length;
	const lostPending = client.apiStream({ serviceId: 's1' }, 'say', {});
	const second = await socketNext(before);
	second.open();
	for (let index = 0; index < 50 && subsystem.callList.filter((one) => one.path === '/api/call').length < 2; index += 1) await tick();
	await tick();
	second.close();
	assert.deepEqual(await lostPending, { code: 0, message: '', data: { said: 'read from the job' } });
	assert.equal(jobReadCount, 1);
	// no channel: the call is answered as a job, and no websocket is opened
	const plain = subsystemFake(async (path, body) => (path === '/status' ? { code: 0, data: { auth: { kind: 'none' }, channel: { isOn: false } } } : answer(path, body)));
	const clientPlain = serviceBackendSubsystem.clientCreate({ backend: BACKEND, fetchFn: plain.fetchFn, WebSocketClass: SocketFake });
	before = SocketFake.list.length;
	assert.deepEqual(await clientPlain.apiStream({ serviceId: 's1' }, 'say', {}), { code: 0, message: '', data: { said: 'read from the job' } });
	assert.equal(SocketFake.list.length, before);
	assert.equal(plain.callList.find((one) => one.path === '/api/call').body.listen, undefined);
	assert.deepEqual(clientPlain.moduleOfTemplateGet({ module: { entryUrl: 'https://m/remoteEntry.js?v=1', module: './module' } }), { entryUrl: 'https://m/remoteEntry.js?v=1', module: './module' });
	assert.equal(clientPlain.moduleOfTemplateGet({ module: null }), null);
});
