import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentTurnRun } from '../agent/agent-loop.js';
import { AgentSession } from '../agent/AgentSession.js';
import { answerFileViewBuild } from '../chat/chat-message.js';
import { claudeDirectHarness } from '../direct/claude-direct-harness.js';
import { claudeCompleteBuild, claudeCompletionBuild, claudeContainerReplayGet, claudeFileApiBuild, claudeRequestBuild } from '../direct/claude-direct.js';
import { AgentServiceStore } from '../service/AgentServiceStore.js';
import {
	CLAUDE_CODE_TOOL, claudeCodeRunPartBuild, claudeCodeRunRequestBuild, claudeFileIdListOf, claudeProviderIs, claudeSandboxFileKeep,
} from './claude-sandbox.js';

// What one provider does of its own, as a page asks for it and keeps it (../../doc/README.md#what-one-provider-does-of-its-own):
// Claude's sandbox (the part of a request that gives it, the files it made read back and kept), an
// answer that brought files (kept in its meta, drawn under it), the provider apis of a store, and
// the same of Claude asked straight from the page.

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const base64Of = (bytes) => Buffer.from(bytes).toString('base64');

// a completion of a service whose Claude ran code: what its provider said beside it, under its name
function completionMake(fileIdList = ['file_chart'], model = 'claude/claude-opus-5-5') {
	return {
		id: 'c1', model, choices: [{ index: 0, message: { role: 'assistant', content: 'Here is the chart.' }, finish_reason: 'stop' }],
		usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
		x_provider: { claude: { container: { id: 'container_1', expires_at: 'x' }, file_ids: fileIdList, server_tool_blocks: [] } },
	};
}

// the provider apis of a service, by a script: what each file id answers
function providerApiMake(fileById) {
	const askedList = [];
	const providerApiCall = async (provider, api, params) => {
		askedList.push({ provider, api, fileId: params.fileId });
		const file = fileById[params.fileId];
		if (!file) return { code: -3, message: 'no such file', data: { reason: 'fileGone' } };
		if (api === 'fileRemove') return { code: 0, message: '', data: { fileId: params.fileId } };
		return { code: 0, message: '', data: { file: { fileId: params.fileId, name: file.name, mime: file.mime, size: file.bytes.length, dataBase64: base64Of(file.bytes) } } };
	};
	return { providerApiCall, askedList };
}

test('Claude, and the part of a request that gives it its sandbox', () => {
	const claude = { name: 'claude', type: 'anthropic', apiList: [{ name: 'fileGet' }, { name: 'fileRemove' }] };
	assert.equal(claudeProviderIs(claude), true);
	assert.equal(claudeProviderIs({ ...claude, type: 'bedrock' }), false, 'Claude without the Files API (Amazon Bedrock) is not');
	assert.equal(claudeProviderIs({ ...claude, apiList: [] }), false);
	assert.equal(claudeProviderIs(null), false);
	assert.deepEqual(claudeCodeRunPartBuild(), { tools: [CLAUDE_CODE_TOOL] });
	assert.deepEqual(claudeCodeRunRequestBuild('claude'), { x_provider: { claude: { tools: [{ type: 'code_execution_20260521', name: 'code_execution' }] } } }, 'addressed by the name the provider is registered under');
	assert.deepEqual(claudeCodeRunRequestBuild(''), {});
	assert.deepEqual(claudeFileIdListOf(completionMake(['a', 'b', 'a'])), { provider: 'claude', fileIdList: ['a', 'b'] });
	assert.deepEqual(claudeFileIdListOf({ model: 'other/m', x_provider: { claude: { file_ids: ['a'] } } }).fileIdList, [], 'what another provider served says nothing of Claude');
	assert.deepEqual(claudeFileIdListOf({ model: 'claude-opus-5-5', x_provider: { claude: { file_ids: ['a'] } } }), { provider: 'claude', fileIdList: ['a'] }, 'a model without its provider (asked straight): the one name said beside it');
});

test('the files the sandbox made: read back, kept by the host, removed there', async () => {
	const { providerApiCall, askedList } = providerApiMake({ file_chart: { name: 'chart.png', mime: 'image/png', bytes: PNG }, file_doc: { name: 'report.pdf', mime: 'application/pdf', bytes: new Uint8Array([1]) } });
	const keptList = [];
	const fileKeep = async (file) => {
		keptList.push(file);
		return { code: 0, message: '', data: { url: `attachment:${file.name}` } };
	};
	const got = await claudeSandboxFileKeep({ completion: completionMake(['file_chart', 'file_doc', 'file_gone']), providerApiCall, fileKeep });
	assert.deepEqual(got.attachList, [
		{ id: 'file_chart', kind: 'image', name: 'chart.png', mime: 'image/png', size: PNG.length, url: 'attachment:chart.png' },
		{ id: 'file_doc', kind: 'file', name: 'report.pdf', mime: 'application/pdf', size: 1, url: 'attachment:report.pdf' },
	]);
	assert.deepEqual([...keptList[0].bytes], [...PNG], 'the bytes the provider answered in base64, handed to the keeper');
	assert.deepEqual(got.failList, [{ name: 'file_gone', message: 'no such file' }]);
	assert.deepEqual(askedList.map((one) => `${one.api} ${one.fileId}`), ['fileGet file_chart', 'fileRemove file_chart', 'fileGet file_doc', 'fileRemove file_doc', 'fileGet file_gone']);
	// a keeper that does not take it: left where Claude made it, and said
	const left = providerApiMake({ file_chart: { name: 'chart.png', mime: 'image/png', bytes: PNG } });
	const notKept = await claudeSandboxFileKeep({ completion: completionMake(), providerApiCall: left.providerApiCall, fileKeep: async () => ({ code: -1, message: 'full' }) });
	assert.deepEqual(notKept, { attachList: [], failList: [{ name: 'chart.png', message: 'full' }] });
	assert.deepEqual(left.askedList.map((one) => one.api), ['fileGet'], 'not removed: it may be read back later');
	assert.deepEqual(await claudeSandboxFileKeep({ completion: completionMake([]), providerApiCall, fileKeep }), { attachList: [], failList: [] });
});

test('an answer that brought files: kept before it is told whole, in its meta, drawn under it', async () => {
	const completion = completionMake();
	const complete = async (request, { onChunk }) => {
		onChunk({ choices: [{ index: 0, delta: { content: 'Here is the chart.' } }] });
		return { code: 0, message: '', data: completion };
	};
	const eventList = [];
	const result = await agentTurnRun({ complete, messageList: [{ role: 'user', content: 'a chart' }], answerMetaGet: async ({ completion: seen }) => ({ attachList: [{ url: `attachment:${seen.x_provider.claude.file_ids[0]}` }] }), onEvent: (event) => eventList.push(event) });
	assert.equal(result.code, 0);
	const typeList = eventList.map((event) => event.type);
	assert.ok(typeList.indexOf('answerMeta') < typeList.indexOf('message'), 'what the answer brought is kept before the answer is told');
	const told = eventList.find((event) => event.type === 'message');
	assert.deepEqual(told.provider, completion.x_provider, 'what the provider said beside it, in its own words');
	assert.deepEqual(told.meta, { attachList: [{ url: 'attachment:file_chart' }] });

	const { providerApiCall } = providerApiMake({ file_chart: { name: 'chart.png', mime: 'image/png', bytes: PNG } });
	const keptList = [];
	const logStore = {
		load: async () => ({ code: 0, message: '', data: { entryList: [] } }),
		append: async () => ({ code: 0, message: '' }),
		fileKeep: async (file) => {
			keptList.push(file.name);
			return { code: 0, message: '', data: { url: 'attachment:abc' } };
		},
	};
	const session = new AgentSession({
		complete, logStore,
		answerFileListGet: ({ completion: seen, fileKeep }) => claudeSandboxFileKeep({ completion: seen, providerApiCall, fileKeep }),
	});
	await session.send('a chart');
	const answer = session.entryList.at(-1);
	assert.deepEqual(keptList, ['chart.png'], 'kept where the log keeps files');
	assert.deepEqual(answer.meta.attachList, [{ id: 'file_chart', kind: 'image', name: 'chart.png', mime: 'image/png', size: PNG.length, url: 'attachment:abc' }]);
	assert.deepEqual(answer.meta.x_provider, completion.x_provider, 'and what the provider said beside it, for the host to read');
	assert.equal(session.fileMessage, '');
	assert.deepEqual(answerFileViewBuild(answer), { imageList: [{ url: 'attachment:abc', name: 'chart.png' }], fileList: [] }, 'a picture is drawn as a picture');
	assert.deepEqual(answerFileViewBuild({ meta: { attachList: [{ kind: 'file', name: 'r.pdf', url: 'attachment:r' }, { kind: 'image' }] } }).fileList, [{ kind: 'file', name: 'r.pdf', url: 'attachment:r' }], 'any other file as a chip; one without a url is none');
	// a file not kept: said, and the answer is there all the same
	const sessionFail = new AgentSession({ complete, logStore: { ...logStore, fileKeep: async () => ({ code: -1, message: 'full' }) }, answerFileListGet: ({ completion: seen, fileKeep }) => claudeSandboxFileKeep({ completion: seen, providerApiCall, fileKeep }) });
	await sessionFail.send('a chart');
	assert.equal(sessionFail.entryList.at(-1).message.content, 'Here is the chart.');
	assert.equal(sessionFail.entryList.at(-1).meta.attachList, undefined);
	assert.match(sessionFail.fileMessage, /chart\.png of the answer was not kept: full/);
});

test('the store of a service: the provider of the model, its apis asked with the key chosen', async () => {
	const askedList = [];
	const harness = {
		modelList: async () => ({ code: 0, message: '', data: { data: [{ id: 'claude/claude-opus-5-5', provider: 'claude', keyMode: 'caller', isDefault: true }, { id: 'mock/echo', provider: 'mock', keyMode: 'operator' }], providerList: [{ name: 'claude', type: 'anthropic', apiList: [{ name: 'fileGet' }, { name: 'fileRemove' }] }, { name: 'mock', type: 'mock', apiList: [] }] } }),
		providerApiCall: async (provider, api, params, option) => {
			askedList.push({ provider, api, params, option });
			return { code: 0, message: '', data: { ok: true } };
		},
		sessionCreate: () => null,
	};
	const memory = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) }; };
	const store = new AgentServiceStore({ harnessCreate: () => harness, storageKey: 'test.provider', storage: { tab: memory(), browser: memory() } });
	await store.connect();
	assert.equal(store.providerSelected.name, 'claude');
	assert.equal(claudeProviderIs(store.providerSelected), true);
	assert.deepEqual(await store.providerApiCall('claude', 'fileGet', { fileId: 'f' }), { code: 0, message: '', data: { ok: true } });
	assert.deepEqual(askedList[0], { provider: 'claude', api: 'fileGet', params: { fileId: 'f' }, option: { keyChoice: undefined } }, 'a harness without keys: no key choice; the key of the browser goes as its secret');
	store.modelSet('mock/echo');
	assert.equal(claudeProviderIs(store.providerSelected), false);
	const bare = new AgentServiceStore({ harnessCreate: () => ({ ...harness, providerApiCall: undefined }), storageKey: 'test.bare', storage: { tab: memory(), browser: memory() } });
	await bare.connect();
	assert.equal((await bare.providerApiCall('claude', 'fileGet', {})).code, -1);
});

// ---- Claude asked straight from the page
function sdkMake(script, fileById = {}) {
	const askedList = [];
	class FakeAnthropic {
		static APIError = class extends Error {};
		static BadRequestError = class extends Error {};
		constructor() {
			this.beta = { messages: { stream: (params) => {
				askedList.push(JSON.parse(JSON.stringify(params)));
				const step = script.shift();
				return { async* [Symbol.asyncIterator]() { for (const event of step.eventList ?? []) yield event; }, finalMessage: async () => step.message };
			} } };
			this.files = {
				retrieveMetadata: async (id) => ({ id, filename: `/tmp/outputs/${fileById[id].name}`, mime_type: fileById[id].mime, size_bytes: fileById[id].bytes.length }),
				download: async (id) => ({ arrayBuffer: async () => fileById[id].bytes.buffer.slice(0) }),
				delete: async (id) => { askedList.push({ deleted: id }); return { id }; },
			};
		}
	}
	return { sdkGet: async () => FakeAnthropic, askedList };
}

function codeRunMessage(stopReason = 'end_turn', container = 'container_1') {
	return {
		id: 'msg_c', model: 'claude-opus-5-5', stop_reason: stopReason, container: { id: container, expires_at: 'x' }, usage: { input_tokens: 4, output_tokens: 3 },
		content: [
			{ type: 'server_tool_use', id: 'srv_1', name: 'bash_code_execution', input: { command: 'python c.py' } },
			{ type: 'bash_code_execution_tool_result', tool_use_id: 'srv_1', content: { type: 'bash_code_execution_result', stdout: '', stderr: '', return_code: 0, content: [{ type: 'bash_code_execution_output', file_id: 'file_chart' }] } },
			{ type: 'text', text: 'Done.' },
		],
	};
}

test('Claude asked straight from the page: its part, what it says beside an answer, its files', async () => {
	const request = { model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'hi' }], x_provider: { claude: { tools: [CLAUDE_CODE_TOOL], betas: ['b-1'], output_config: { format: { type: 'json_schema' } }, container: 'container_mine' } } };
	const built = claudeRequestBuild(request, {}, true);
	assert.equal(built.code, 0);
	assert.deepEqual(built.data.tools, [CLAUDE_CODE_TOOL]);
	assert.deepEqual(built.data.betas, ['thinking-binding-controls-2026-08-01', 'b-1']);
	assert.deepEqual(built.data.output_config, { format: { type: 'json_schema' }, effort: 'medium' });
	assert.equal(built.data.container, 'container_mine');
	assert.deepEqual(claudeRequestBuild({ ...request, x_provider: { openai: {} } }).data, { reason: 'providerMismatch', provider: 'claude', partProviderList: ['openai'] }, 'a part for another provider: refused, as a service refuses it');
	assert.deepEqual(claudeRequestBuild({ ...request, x_provider: { claude: { model: 'x' } } }).data, { reason: 'partRefused', key: 'model' });
	const completion = claudeCompletionBuild([codeRunMessage('pause_turn'), codeRunMessage()]);
	assert.deepEqual(completion.x_provider.claude.file_ids, ['file_chart']);
	assert.deepEqual(completion.x_provider.claude.container, { id: 'container_1', expires_at: 'x' });
	assert.equal(completion.choices[0].message.content, 'Done.Done.');
	assert.equal(completion.choices[0].message.x_replay.container.id, 'container_1');
	assert.equal(completion.usage.completion_tokens, 6);
	assert.equal(claudeContainerReplayGet([{ role: 'user', content: 'x' }, completion.choices[0].message]), 'container_1');

	// a turn paused on Claude's side goes on in its container; a later turn that runs code goes on in the last one
	const { sdkGet, askedList } = sdkMake([{ message: codeRunMessage('pause_turn') }, { message: codeRunMessage() }, { message: codeRunMessage() }], { file_chart: { name: 'chart.png', mime: 'image/png', bytes: PNG } });
	const complete = claudeCompleteBuild({ keyGet: () => 'sk-ant-api03-abcdefghijklmnop', sdkGet });
	const first = await complete({ model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'a chart' }], ...claudeCodeRunRequestBuild('claude') }, {});
	assert.equal(first.code, 0);
	assert.equal(askedList[1].container, 'container_1');
	assert.equal(askedList[1].messages.at(-1).role, 'assistant');
	const again = await complete({ model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'a chart' }, first.data.choices[0].message, { role: 'user', content: 'red' }], ...claudeCodeRunRequestBuild('claude') }, {});
	assert.equal(again.code, 0);
	assert.equal(askedList[2].container, 'container_1');
	// its files, read back from the page
	const fileApi = claudeFileApiBuild({ keyGet: () => 'sk-ant-api03-abcdefghijklmnop', sdkGet });
	const got = await fileApi('claude', 'fileGet', { fileId: 'file_chart' });
	assert.deepEqual(got.data.file, { fileId: 'file_chart', name: 'chart.png', mime: 'image/png', size: PNG.length, dataBase64: base64Of(PNG) });
	assert.deepEqual((await fileApi('claude', 'fileRemove', { fileId: 'file_chart' })).data, { fileId: 'file_chart' });
	assert.equal((await fileApi('openai', 'fileGet', { fileId: 'x' })).code, -3);
	assert.equal((await fileApi('claude', 'fileGet', { fileId: 'a b' })).code, -1);
	const harness = claudeDirectHarness.create({ secretGet: () => ({ apiKey: 'k' }) });
	const listed = await harness.modelList();
	assert.equal(claudeProviderIs(listed.data.providerList[0]), true, 'the harness lists Claude with the apis of its files');
	assert.equal(typeof harness.providerApiCall, 'function');
});
