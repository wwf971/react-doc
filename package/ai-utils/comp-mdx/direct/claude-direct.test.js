import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentTurnRun } from '../agent/agent-loop.js';
import { toolAnswerBuild } from '../agent/agent-message.js';
import { AGENT_KEY_CHOICE_BROWSER, AgentServiceStore } from '../service/AgentServiceStore.js';
import {
	CLAUDE_DIRECT_MODEL_LIST, claudeChunkOfEvent, claudeCompleteBuild, claudeCompletionBuild, claudeFailureOfError, claudeImageBlockBuild, claudeKeyCheck,
	claudeMessageListBuild, claudeRequestBuild, claudeStreamStateCreate, claudeUsageBuild,
} from './claude-direct.js';
import { claudeDirectHarness } from './claude-direct-harness.js';

const PICTURE = 'data:image/png;base64,AAAA';

// ---- an SDK that answers by a script: what client.beta.messages.stream is asked with, and the events it gives
class FakeAPIError extends Error {
	constructor(status, message) { super(message); this.status = status; }
}
class FakeBadRequestError extends FakeAPIError {}
class FakeAPIUserAbortError extends FakeAPIError {}
class FakeAPIConnectionError extends FakeAPIError {}
class FakeAPIConnectionTimeoutError extends FakeAPIConnectionError {}

function sdkMake(script) {
	const askedList = [];
	class FakeAnthropic {
		static APIError = FakeAPIError;
		static BadRequestError = FakeBadRequestError;
		static APIUserAbortError = FakeAPIUserAbortError;
		static APIConnectionError = FakeAPIConnectionError;
		static APIConnectionTimeoutError = FakeAPIConnectionTimeoutError;
		constructor(option) {
			this.option = option;
			this.beta = {
				messages: {
					stream: (params, requestOption) => {
						askedList.push({ params: JSON.parse(JSON.stringify(params)), clientOption: option, signal: requestOption?.signal });
						const step = script.shift();
						if (!step) throw new Error('the script has no more steps');
						return {
							async* [Symbol.asyncIterator]() {
								if (step.error) throw step.error;
								for (const event of step.eventList) yield event;
							},
							finalMessage: async () => step.message,
						};
					},
				},
			};
		}
	}
	return { sdkGet: async () => FakeAnthropic, askedList };
}

const answerText = {
	eventList: [
		{ type: 'message_start', message: { id: 'msg_1', model: 'claude-opus-5-5' } },
		{ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
		{ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Looking.' } },
		{ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
		{ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'A map ' } },
		{ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'of Japan.' } },
	],
	message: {
		id: 'msg_1', model: 'claude-opus-5-5', stop_reason: 'end_turn',
		content: [{ type: 'thinking', thinking: 'Looking.', signature: 'sig' }, { type: 'text', text: 'A map of Japan.' }],
		usage: { input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 5, output_tokens: 7 },
	},
};

const answerTool = {
	eventList: [
		{ type: 'message_start', message: { id: 'msg_2', model: 'claude-opus-5-5' } },
		{ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'mapShot', input: {} } },
		{ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"wid' } },
		{ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: 'th":640}' } },
	],
	message: {
		id: 'msg_2', model: 'claude-opus-5-5', stop_reason: 'tool_use',
		content: [{ type: 'tool_use', id: 'toolu_1', name: 'mapShot', input: { width: 640 } }],
		usage: { input_tokens: 20, output_tokens: 9 },
	},
};

test('a conversation as Claude reads it', () => {
	assert.deepEqual(claudeImageBlockBuild(PICTURE), { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });
	assert.deepEqual(claudeImageBlockBuild('https://example.com/a.png'), { type: 'image', source: { type: 'url', url: 'https://example.com/a.png' } });
	const replay = { provider: 'claude', model: 'claude-opus-5-5', content: [{ type: 'thinking', thinking: 't', signature: 's' }, { type: 'tool_use', id: 'toolu_1', name: 'mapShot', input: {} }] };
	const built = claudeMessageListBuild([
		{ role: 'system', content: 'You work in an editor of maps.' },
		{ role: 'user', content: [{ type: 'text', text: 'draw this' }, { type: 'image_url', image_url: { url: PICTURE } }] },
		{ role: 'assistant', content: null, tool_calls: [{ id: 'toolu_1', type: 'function', function: { name: 'mapShot', arguments: '{}' } }, { id: 'toolu_2', type: 'function', function: { name: 'mapRead', arguments: '{}' } }], x_replay: replay },
		{ role: 'tool', tool_call_id: 'toolu_1', content: [{ type: 'text', text: '{"width":640}' }, { type: 'image_url', image_url: { url: PICTURE }, name: 'map.png' }] },
		{ role: 'tool', tool_call_id: 'toolu_2', content: '{"error":"no map is open"}' },
		{ role: 'assistant', content: 'Done.' },
		{ role: 'assistant', content: 'cut', tool_calls: [{ id: 'toolu_3', type: 'function', function: { name: 'mapRead', arguments: '{"a":' } }] },
	]);
	assert.equal(built.system, 'You work in an editor of maps.');
	assert.deepEqual(built.messageList.map((message) => message.role), ['user', 'assistant', 'user', 'assistant', 'assistant']);
	assert.deepEqual(built.messageList[0].content[1], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });
	// an answer of Claude goes back as its own blocks
	assert.equal(built.messageList[1].content, replay.content);
	// the answers of the tools of one turn are ONE message; a picture a tool answered is in its result
	assert.deepEqual(built.messageList[2].content, [
		{ type: 'tool_result', tool_use_id: 'toolu_1', content: [{ type: 'text', text: '{"width":640}' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] },
		{ type: 'tool_result', tool_use_id: 'toolu_2', content: '{"error":"no map is open"}', is_error: true },
	]);
	assert.deepEqual(built.messageList[3].content, [{ type: 'text', text: 'Done.' }]);
	// arguments that do not read are handed on as they are
	assert.deepEqual(built.messageList[4].content[1].input, { INVALID_JSON: '{"a":' });
});

test('a request, with and without the controls of a beta', () => {
	const request = { model: 'claude-opus-5-5', messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'hi' }], tools: [{ type: 'function', function: { name: 'mapRead', description: 'd', parameters: { type: 'object', properties: {} } } }], stream: true };
	const built = claudeRequestBuild(request, { isFallbackOn: true });
	assert.equal(built.code, 0);
	assert.deepEqual(built.data, {
		model: 'claude-opus-5-5', max_tokens: 64000, messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], output_config: { effort: 'medium' }, system: 's',
		tools: [{ name: 'mapRead', description: 'd', input_schema: { type: 'object', properties: {} }, eager_input_streaming: true }],
		cache_control: { type: 'ephemeral' }, fallbacks: 'default',
		thinking: { type: 'adaptive', display: 'summarized', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
		betas: ['thinking-binding-controls-2026-08-01', 'server-side-fallback-2026-07-01'],
	});
	const plain = claudeRequestBuild({ ...request, reasoning_effort: 'high', max_tokens: 999999 }, { isFallbackOn: true }, false).data;
	assert.deepEqual(plain.thinking, { type: 'adaptive', display: 'summarized' });
	assert.equal(plain.betas, undefined);
	assert.equal(plain.fallbacks, undefined);
	assert.equal(plain.max_tokens, 128000);
	assert.equal(plain.output_config.effort, 'high');
	assert.equal(claudeRequestBuild({ ...request, reasoning_effort: 'huge' }).code, -1);
	assert.equal(claudeRequestBuild({ messages: [] }).code, -1, 'no model');
});

test('an answer: its chunks, its completion', () => {
	const state = claudeStreamStateCreate('claude-opus-5-5');
	const chunkList = answerTool.eventList.map((event) => claudeChunkOfEvent(state, event)).filter(Boolean);
	assert.deepEqual(chunkList.map((chunk) => chunk.choices[0].delta), [
		{ role: 'assistant' },
		{ tool_calls: [{ index: 0, id: 'toolu_1', type: 'function', function: { name: 'mapShot', arguments: '' } }] },
		{ tool_calls: [{ index: 0, function: { arguments: '{"wid' } }] },
		{ tool_calls: [{ index: 0, function: { arguments: 'th":640}' } }] },
	]);
	assert.equal(state.argumentsTextByToolId.toolu_1, '{"width":640}');
	assert.equal(claudeChunkOfEvent(state, { type: 'content_block_stop', index: 0 }), null);
	const completion = claudeCompletionBuild(answerTool.message, state.argumentsTextByToolId);
	assert.equal(completion.choices[0].finish_reason, 'tool_calls');
	assert.deepEqual(completion.choices[0].message.tool_calls, [{ id: 'toolu_1', type: 'function', function: { name: 'mapShot', arguments: '{"width":640}' } }]);
	assert.equal(completion.choices[0].message.content, null);
	assert.deepEqual(completion.choices[0].message.x_replay, { provider: 'claude', model: 'claude-opus-5-5', content: answerTool.message.content });
	assert.deepEqual(claudeUsageBuild(answerText.message.usage), { prompt_tokens: 105, completion_tokens: 7, total_tokens: 112, prompt_tokens_details: { cached_tokens: 90 } });
	const refused = claudeCompletionBuild({ id: 'm', model: 'x', stop_reason: 'refusal', stop_details: { explanation: 'no' }, content: [] });
	assert.equal(refused.choices[0].finish_reason, 'content_filter');
	assert.equal(refused.choices[0].message.refusal, 'no');
	assert.equal(claudeCompletionBuild({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'cut' }] }).choices[0].finish_reason, 'length');
});

test('a failure, by its kind', () => {
	const errorClass = { APIError: FakeAPIError, APIUserAbortError: FakeAPIUserAbortError, APIConnectionError: FakeAPIConnectionError, APIConnectionTimeoutError: FakeAPIConnectionTimeoutError };
	assert.deepEqual(claudeFailureOfError(new FakeAPIError(401, 'invalid x-api-key'), errorClass), { code: -8, message: 'Claude did not accept the key (401): invalid x-api-key', data: { reason: 'keyRefused', status: 401 } });
	assert.equal(claudeFailureOfError(new FakeAPIError(429, 'slow'), errorClass).data.reason, 'upstreamBusy');
	assert.equal(claudeFailureOfError(new FakeAPIError(400, 'bad'), errorClass).code, -1);
	assert.equal(claudeFailureOfError(new FakeAPIError(404, 'none'), errorClass).code, -3);
	assert.equal(claudeFailureOfError(new FakeAPIError(529, 'busy'), errorClass).data.reason, 'upstreamBusy');
	assert.equal(claudeFailureOfError(new FakeAPIUserAbortError(undefined, 'aborted'), errorClass).code, -11);
	assert.equal(claudeFailureOfError(new FakeAPIConnectionTimeoutError(undefined, 't'), errorClass).code, -6);
	assert.match(claudeFailureOfError(new FakeAPIConnectionError(undefined, 'x'), errorClass).message, /was not reached/);
	assert.match(claudeFailureOfError(new Error('Unable to parse tool parameter JSON'), errorClass).message, /was not read whole/);
	assert.equal(claudeKeyCheck('').data.reason, 'keyRequired');
	assert.equal(claudeKeyCheck('sk ant').code, -1);
	assert.deepEqual(claudeKeyCheck('  sk-ant-api03-x  ').data, { key: 'sk-ant-api03-x' });
});

test('the function that asks: a turn of the loop on Claude, a tool with a picture among it', async () => {
	const sdk = sdkMake([structuredClone(answerTool), structuredClone(answerText)]);
	const complete = claudeCompleteBuild({ keyGet: () => 'sk-ant-api03-test', modelGet: () => 'claude-opus-5-5', sdkGet: sdk.sdkGet });
	const deltaList = [];
	const result = await agentTurnRun({
		complete, messageList: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'what is drawn?' }],
		toolList: [{ name: 'mapShot', parameters: { type: 'object', properties: { width: { type: 'integer' } } }, run: (args) => toolAnswerBuild({ width: args.width }, [{ url: PICTURE }]) }],
		onEvent: (event) => { if (event.type === 'delta') deltaList.push(event.text || event.reasoningText); },
	});
	assert.equal(result.code, 0);
	assert.equal(result.data.messageList.at(-1).content, 'A map of Japan.');
	assert.deepEqual(result.data.usage, { prompt_tokens: 125, completion_tokens: 16, total_tokens: 141 });
	assert.ok(deltaList.includes('Looking.') && deltaList.includes('A map of Japan.'));
	// the client: of the key, in a browser; the request: the model, the tools, the stream's signal
	assert.equal(sdk.askedList[0].clientOption.apiKey, 'sk-ant-api03-test');
	assert.equal(sdk.askedList[0].clientOption.dangerouslyAllowBrowser, true);
	assert.equal(sdk.askedList[0].params.model, 'claude-opus-5-5');
	assert.equal(sdk.askedList[0].params.fallbacks, 'default');
	// the second request carries the answer of Claude as its own blocks, and the picture of the tool
	const second = sdk.askedList[1].params.messages;
	assert.deepEqual(second[1], { role: 'assistant', content: answerTool.message.content });
	assert.deepEqual(second[2].content[0], { type: 'tool_result', tool_use_id: 'toolu_1', content: [{ type: 'text', text: '{"width":640}' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] });
});

test('the function that asks: no key, a key refused, a request refused with its controls', async () => {
	assert.equal((await claudeCompleteBuild({ keyGet: () => '', sdkGet: sdkMake([]).sdkGet })({ model: 'claude-opus-5-5', messages: [] })).data.reason, 'keyRequired');
	const refusedKey = sdkMake([{ error: new FakeAPIError(401, 'invalid x-api-key') }]);
	const failed = await claudeCompleteBuild({ keyGet: () => 'sk-ant-x', sdkGet: refusedKey.sdkGet })({ model: 'claude-haiku-5-5', messages: [{ role: 'user', content: 'hi' }] });
	assert.equal(failed.code, -8);
	assert.equal(refusedKey.askedList[0].params.fallbacks, undefined, 'a model without fallbacks is asked without them');
	// refused with the controls of a beta: asked once more without them
	const twice = sdkMake([{ error: new FakeBadRequestError(400, 'unknown beta') }, structuredClone(answerText)]);
	const answered = await claudeCompleteBuild({ keyGet: () => 'sk-ant-x', sdkGet: twice.sdkGet })({ model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'hi' }] });
	assert.equal(answered.code, 0);
	assert.equal(twice.askedList.length, 2);
	assert.ok(twice.askedList[0].params.betas.length > 0);
	assert.equal(twice.askedList[1].params.betas, undefined);
	// a token of a sign-in goes as a bearer token
	const token = sdkMake([structuredClone(answerText)]);
	await claudeCompleteBuild({ keyGet: () => 'sk-ant-oat01-x', sdkGet: token.sdkGet })({ model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'hi' }] });
	assert.equal(token.askedList[0].clientOption.authToken, 'sk-ant-oat01-x');
	assert.equal(token.askedList[0].clientOption.apiKey, null);
});

test('the store of a service on a harness of no service', async () => {
	const memory = () => { const map = new Map(); return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) }; };
	const store = new AgentServiceStore({ harnessCreate: claudeDirectHarness.create, storageKey: 'test.assistant', storage: { tab: memory(), browser: memory() } });
	assert.equal(store.status, 'idle');
	assert.deepEqual(await store.connect(), { code: 0, message: '' });
	assert.equal(store.status, 'ready');
	assert.deepEqual(store.modelList.map((model) => model.id), CLAUDE_DIRECT_MODEL_LIST.map((model) => model.id));
	assert.equal(store.model, 'claude-opus-5-5');
	assert.equal(store.isKeyListOffered, false);
	assert.equal(store.isKeyNeeded, true);
	assert.match(store.unreadyReason, /paste one first/);
	assert.match(store.keyNote, /straight from this browser/);
	store.keySet(' sk-ant-api03-abcdefghijklmnop ');
	assert.equal(store.unreadyReason, '');
	assert.equal(store.keyChoiceEffective, AGENT_KEY_CHOICE_BROWSER);
	assert.deepEqual(store.secretGet(), { apiKey: 'sk-ant-api03-abcdefghijklmnop' });
	const session = store.sessionCreate({ systemText: 's', toolList: [] });
	assert.equal(typeof session.send, 'function');
	store.modelSet('claude-sonnet-5-5');
	assert.equal(store.modelSelected.label, 'Claude Sonnet 5.5');
});
