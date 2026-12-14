// Claude asked straight from the page, with a key of the person's own (../../doc/README.md#a-model-asked-from-the-page):
// one chat completion in the shapes of this package (an OpenAI-compatible request and completion,
// ../agent/agent-message.js) carried to Claude through the Messages API with the Anthropic SDK, the
// request turned into a Messages request, the events of its stream into chunks, its final message
// into the completion. It is what a page without a backend asks a model with: nothing stands
// between the browser and the API, and the key goes with each request to the API alone.
//
// START READING HERE: claudeCompleteBuild() (the function an agent loop asks with), then
// claudeMessageListBuild() (a conversation as Claude reads it) and claudeCompletionBuild() (its
// answer as the loop reads it).
//
//   a request                                   a Messages request
//   system messages at the start             -> system
//   a user message: a text, or parts         -> the same; an image_url part is an image block (a data
//                                               address: its bytes; any other address: the address)
//   an assistant message                     -> ITS OWN BLOCKS AS CLAUDE ANSWERED THEM (x_replay),
//                                               else its words and its tool calls as blocks
//   tool messages that follow each other     -> ONE user message of tool_result blocks; a tool
//                                               message with pictures: a result of text and images
//   tools                                    -> tools, their arguments streamed as they are written
//   max_completion_tokens | max_tokens       -> max_tokens (option.maxTokens when absent)
//   reasoning_effort                         -> output_config.effort (option.effort when absent)
//   temperature, top_p, tool_choice, …       -> left out: the current models take none of them
//   x_provider.claude                        -> CLAUDE'S OWN PARAMETERS, as the Messages API names them
//                                               (claudePartApply): its tools after the functions (the code
//                                               execution tool), its betas added, output_config beside the
//                                               effort, anything else as it is; never over what is mapped
//                                               here. a part for another provider is refused
//                                               (providerMismatch), as a service refuses it
//
// WHAT THE OPENAI SHAPE CANNOT HOLD comes back beside the completion, in Claude's own words
// (completion.x_provider.claude): the container its code ran in, the blocks of the tools its servers
// ran, the ids of the files its sandbox made (file_ids: read back with claudeFileApiBuild). The
// container is kept in x_replay too, so a later turn that runs code goes on in it; a turn Claude
// paused on its side (pause_turn) is sent back as it came and goes on, a few times at most. The same
// is done by the Claude provider of a backend's llm service.
//
// WHAT CLAUDE ANSWERED IS SENT BACK AS IT CAME. An answer of Claude is more than its words: blocks
// of its reasoning stand before them, and the API reads them again only when they come back
// unchanged, in a conversation that stayed as it was. So the completion carries the blocks of the
// answer as they are (message.x_replay: { provider: 'claude', model, content }), the loop sends
// every message back as it got it, and a request names that conversation again block for block.
// A conversation that was changed all the same is not refused: the request says that a block that
// no longer fits is dropped (thinking.block_binding.prefix_mismatch_behavior: drop_block).
//
// The same mapping is done on a server by the Claude provider of the llm service of the remote
// backend, for a page that asks through a service; the two answer alike, so a conversation reads
// the same wherever it was held.
//
// Pure down to claudeCompleteBuild (no SDK, no browser): tested in node (claude-direct.test.js).

import { aiWord as w } from '../word/ai-word.js';

export const CLAUDE_PROVIDER = 'claude';
export const CLAUDE_REPLAY_KEY = 'x_replay';
export const CLAUDE_MAX_TOKENS_LIMIT = 128000;
export const CLAUDE_EFFORT_LIST = ['low', 'medium', 'high', 'xhigh', 'max'];
const MESSAGE_LENGTH_MAX = 600;

// the controls a request is sent with beside what the conversation is: each a beta of the API, named
// in the request. a request the API refuses with them is sent once more without them
const BETA_BINDING_CONTROLS = 'thinking-binding-controls-2026-08-01';
const BETA_FALLBACK = 'server-side-fallback-2026-07-01';
// what a part of a request for Claude never sets: mapped here from the request itself
const PART_KEY_REFUSED_LIST = ['model', 'messages', 'system', 'max_tokens', 'stream', 'thinking', 'tool_choice', 'stop_sequences', 'cache_control', 'fallbacks'];
const PROVIDER_PART_KEY = 'x_provider';
// a turn Claude paused on its side is sent back this many times at most
const PAUSE_RESUME_MAX = 4;
const FILE_OUTPUT_TYPE_LIST = ['bash_code_execution_output', 'code_execution_output'];

// the codes and reasons a failure is answered with: those of a service that asks a model, so
// whatever draws a failure reads one vocabulary
export const CODE_BAD = -1;
export const CODE_NOT_FOUND = -3;
export const CODE_NOT_READY = -4;
export const CODE_TIMEOUT = -6;
export const CODE_REFUSED = -8;
export const CODE_STOPPED = -11;
export const REASON_KEY_REQUIRED = 'keyRequired';
export const REASON_KEY_REFUSED = 'keyRefused';
export const REASON_UPSTREAM_REFUSED = 'upstreamRefused';
export const REASON_UPSTREAM_FAILED = 'upstreamFailed';
export const REASON_UPSTREAM_BUSY = 'upstreamBusy';
export const REASON_PROVIDER_MISMATCH = 'providerMismatch';
export const REASON_PART_REFUSED = 'partRefused';
export const REASON_FILE_GONE = 'fileGone';
export const CODE_LIMIT = -10;
// the largest file read back from the sandbox in the page (the service's provider says why it caps)
export const CLAUDE_FILE_SIZE_MAX = 32 * 1024 * 1024;

const FINISH_BY_STOP_REASON = {
	end_turn: 'stop', stop_sequence: 'stop', pause_turn: 'stop', max_tokens: 'length', tool_use: 'tool_calls', refusal: 'content_filter',
};

// The models a page asks directly. keyMode caller: each is asked with a key of the person's own.
//   isFallbackOn   a request the model declines is run again on another model by the API itself
//   contextWindow  the most tokens the model reads in one request
//   note           words of the package, as they are written (English): drawn through aiWord where a
//                  model is listed (claude-direct-harness.js)
export const CLAUDE_DIRECT_MODEL_LIST = [
	{ id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'the default', isDefault: true, isFallbackOn: true, contextWindow: 1000000 },
	{ id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'faster, cheaper', isFallbackOn: true, contextWindow: 1000000 },
	{ id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'the fastest', contextWindow: 1000000 },
	{ id: 'claude-fable-5-2', label: 'Claude Fable 5.2', note: 'the most capable; dearer', isFallbackOn: true, contextWindow: 1000000 },
];
export const CLAUDE_DIRECT_OPTION_DEFAULT = { effort: 'medium', maxTokens: 64000, timeoutMs: 600000, isCached: true, isBindingControlled: true };

// ------------------------------------------------- a request as Claude reads it

function textOf(content) {
	if (typeof content === 'string') return content;
	if (!Array.isArray(content)) return '';
	return content.map((part) => (part?.type === 'text' && typeof part.text === 'string' ? part.text : '')).join('');
}

// an image of a message: a data address is its bytes; anything else an address Claude fetches
export function claudeImageBlockBuild(url) {
	const text = String(url ?? '');
	const match = /^data:([^;,]*);base64,(.*)$/s.exec(text);
	if (match) return { type: 'image', source: { type: 'base64', media_type: match[1] || 'image/png', data: match[2] } };
	return { type: 'image', source: { type: 'url', url: text } };
}

// the content of a message of the person, or of what a tool answered, as blocks
function contentBlockListBuild(content) {
	if (typeof content === 'string') return content ? [{ type: 'text', text: content }] : [];
	const blockList = [];
	for (const part of Array.isArray(content) ? content : []) {
		if (!part || typeof part !== 'object') continue;
		if (part.type === 'text' && typeof part.text === 'string') {
			if (part.text) blockList.push({ type: 'text', text: part.text });
		} else if (part.type === 'image_url') {
			const image = part.image_url;
			blockList.push(claudeImageBlockBuild(image && typeof image === 'object' ? image.url : image));
		}
	}
	return blockList;
}

// the arguments of a tool call as an object. what does not read is handed on as it is, under a key that says so
function toolInputRead(argumentsText) {
	try {
		const value = typeof argumentsText === 'string' && argumentsText.trim() ? JSON.parse(argumentsText) : {};
		return value && typeof value === 'object' && !Array.isArray(value) ? value : { value };
	} catch {
		return { INVALID_JSON: String(argumentsText) };
	}
}

// an answer of the model, as blocks: its own, when Claude made it and the loop handed it back; else
// what the message says in the words of this package
function assistantBlockListBuild(message) {
	const replay = message[CLAUDE_REPLAY_KEY];
	if (replay && typeof replay === 'object' && replay.provider === CLAUDE_PROVIDER && Array.isArray(replay.content) && replay.content.length) return replay.content;
	const blockList = [];
	const text = textOf(message.content);
	if (text) blockList.push({ type: 'text', text });
	for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
		const fn = call && typeof call.function === 'object' && call.function ? call.function : {};
		blockList.push({ type: 'tool_use', id: String(call?.id ?? ''), name: String(fn.name ?? ''), input: toolInputRead(fn.arguments) });
	}
	return blockList;
}

// what a tool answered: its words, or its words and its pictures. a tool that failed says so as
// { error }: Claude is told that it is a failure
function toolResultBlockBuild(message) {
	const text = textOf(message.content);
	const blockList = contentBlockListBuild(message.content);
	const isPictured = blockList.some((block) => block.type === 'image');
	const block = { type: 'tool_result', tool_use_id: String(message.tool_call_id ?? ''), content: isPictured ? blockList : text };
	if (text.startsWith('{') && text.slice(0, 40).includes('"error"')) block.is_error = true;
	return block;
}

// the messages of a request -> { system, messageList }: the system text, the messages of a Messages request
export function claudeMessageListBuild(messageListInput) {
	const messageList = Array.isArray(messageListInput) ? messageListInput : [];
	const systemList = [];
	const madeList = [];
	let index = 0;
	while (index < messageList.length && ['system', 'developer'].includes(messageList[index]?.role)) {
		systemList.push(textOf(messageList[index].content));
		index += 1;
	}
	while (index < messageList.length) {
		const message = messageList[index] ?? {};
		if (message.role === 'tool') {
			// every answer of the tools of one turn in ONE message: split, Claude stops calling tools side by side
			const blockList = [];
			while (index < messageList.length && messageList[index]?.role === 'tool') {
				blockList.push(toolResultBlockBuild(messageList[index]));
				index += 1;
			}
			madeList.push({ role: 'user', content: blockList });
			continue;
		}
		if (message.role === 'assistant') {
			const blockList = assistantBlockListBuild(message);
			if (blockList.length) madeList.push({ role: 'assistant', content: blockList });
		} else if (message.role === 'system' || message.role === 'developer') {
			// an instruction that arrives in the middle of a conversation stays where it arrived
			madeList.push({ role: 'system', content: textOf(message.content) });
		} else {
			const blockList = contentBlockListBuild(message.content);
			if (blockList.length) madeList.push({ role: 'user', content: blockList });
		}
		index += 1;
	}
	return { system: systemList.filter(Boolean).join('\n\n'), messageList: madeList };
}

export function claudeToolListBuild(toolList) {
	return (Array.isArray(toolList) ? toolList : []).map((tool) => {
		const fn = tool?.function ?? {};
		return {
			name: String(fn.name ?? ''), description: String(fn.description ?? ''),
			input_schema: fn.parameters && typeof fn.parameters === 'object' ? fn.parameters : { type: 'object', properties: {} },
			// its arguments arrive as they are written, not when they are whole: whoever runs the tool checks them
			eager_input_streaming: true,
		};
	});
}

// the part of a request for Claude (x_provider.claude), put into the Messages request made of the
// rest -> { code, message, data: the request }. a part for another provider, or one setting what is
// mapped here: -1
export function claudePartApply(made, request) {
	const partDict = request?.[PROVIDER_PART_KEY];
	if (!partDict || typeof partDict !== 'object') return { code: 0, message: '', data: made };
	const otherList = Object.keys(partDict).filter((name) => name !== CLAUDE_PROVIDER).sort();
	if (otherList.length) return { code: CODE_BAD, message: `the request carries a part for ${otherList.join(', ')}, and Claude is asked: what one provider does of its own is asked of that provider alone`, data: { reason: REASON_PROVIDER_MISMATCH, provider: CLAUDE_PROVIDER, partProviderList: otherList } };
	const part = partDict[CLAUDE_PROVIDER] && typeof partDict[CLAUDE_PROVIDER] === 'object' ? partDict[CLAUDE_PROVIDER] : {};
	for (const [key, value] of Object.entries(part)) {
		const refused = (why) => ({ code: CODE_BAD, message: why, data: { reason: REASON_PART_REFUSED, key } });
		if (PART_KEY_REFUSED_LIST.includes(key)) return refused(`the part of the request for Claude does not set ${key}: it is said by the request itself`);
		if (key === 'tools') {
			if (!Array.isArray(value) || value.some((tool) => !tool || typeof tool !== 'object')) return refused('the tools of the part for Claude are a list of tools of the Messages API');
			made.tools = [...(made.tools ?? []), ...value];
		} else if (key === 'betas') {
			if (!Array.isArray(value) || value.some((one) => typeof one !== 'string')) return refused('the betas of the part for Claude are a list of texts');
			made.betas = [...new Set([...(made.betas ?? []), ...value])];
		} else if (key === 'output_config') {
			if (!value || typeof value !== 'object' || 'effort' in value) return refused('output_config of the part for Claude is a mapping without effort: the effort is reasoning_effort of the request');
			made.output_config = { ...value, ...made.output_config };
		} else made[key] = value;
	}
	return { code: 0, message: '', data: made };
}

// whether a request gives Claude its sandbox (the code execution tool in its part)
function partCodeRunIs(request) {
	const tools = request?.[PROVIDER_PART_KEY]?.[CLAUDE_PROVIDER]?.tools;
	return Array.isArray(tools) && tools.some((tool) => String(tool?.type ?? '').startsWith('code_execution'));
}

// the container the last answer of Claude ran code in (x_replay.container), '' for none
export function claudeContainerReplayGet(messageList) {
	for (const message of [...(Array.isArray(messageList) ? messageList : [])].reverse()) {
		const replay = message?.role === 'assistant' ? message[CLAUDE_REPLAY_KEY] : null;
		if (replay && replay.provider === CLAUDE_PROVIDER && replay.container?.id) return String(replay.container.id);
	}
	return '';
}

// the Messages request of a chat completion request: what client.beta.messages.stream is given.
//   option         { maxTokens, effort, isFallbackOn, isBindingControlled, isCached } (for the model asked)
//   isControlOn    with the controls a beta names (the top of this file)
//   container      the container a turn goes on in when the part names none (that of the last answer)
// -> { code, message, data: the request }
export function claudeRequestBuild(request, optionInput = {}, isControlOn = true, container = '') {
	const option = { ...CLAUDE_DIRECT_OPTION_DEFAULT, ...optionInput };
	const { system, messageList } = claudeMessageListBuild(request?.messages);
	const maxTokens = request?.max_completion_tokens ?? request?.max_tokens ?? option.maxTokens;
	if (!Number.isInteger(maxTokens) || maxTokens < 1) return { code: CODE_BAD, message: 'max_tokens is a whole number of tokens', data: null };
	const effort = request?.reasoning_effort || option.effort;
	if (!CLAUDE_EFFORT_LIST.includes(effort)) return { code: CODE_BAD, message: `reasoning_effort is one of ${CLAUDE_EFFORT_LIST.join(', ')}`, data: null };
	if (!request?.model) return { code: CODE_BAD, message: 'the request names no model', data: null };
	// the reasoning of the model is on, and as deep as the effort says. a summary of it is asked for, so
	// whoever listens sees that the model is at work before its first word
	const thinking = { type: 'adaptive', display: 'summarized' };
	const betaList = [];
	const made = { model: String(request.model), max_tokens: Math.min(maxTokens, CLAUDE_MAX_TOKENS_LIMIT), messages: messageList, output_config: { effort } };
	if (system) made.system = system;
	const toolList = claudeToolListBuild(request.tools);
	if (toolList.length) {
		made.tools = toolList;
		if (request.tool_choice === 'none') made.tool_choice = { type: 'none' };
	}
	if (request.stop) made.stop_sequences = typeof request.stop === 'string' ? [request.stop] : request.stop.map(String);
	// what a conversation holds so far is read again at a fraction of its price
	if (option.isCached) made.cache_control = { type: 'ephemeral' };
	if (isControlOn && option.isBindingControlled) {
		thinking.block_binding = { prefix_mismatch_behavior: 'drop_block' };
		betaList.push(BETA_BINDING_CONTROLS);
	}
	if (isControlOn && option.isFallbackOn) {
		// a request the model declines is run again on another model, inside the same call
		made.fallbacks = 'default';
		betaList.push(BETA_FALLBACK);
	}
	made.thinking = thinking;
	if (betaList.length) made.betas = betaList;
	const applied = claudePartApply(made, request);
	if (applied.code !== 0) return applied;
	if (container && !('container' in made)) made.container = container;
	return { code: 0, message: '', data: made };
}

// ----------------------------------------- an answer as the loop reads it

// the tokens of an answer in the words of this package. what was read from the cache and what was
// written to it are tokens asked, as the rest
export function claudeUsageBuild(usage) {
	const count = (key) => (Number.isInteger(usage?.[key]) ? usage[key] : 0);
	const cached = count('cache_read_input_tokens');
	const prompt = count('input_tokens') + cached + count('cache_creation_input_tokens');
	const completion = count('output_tokens');
	return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion, prompt_tokens_details: { cached_tokens: cached } };
}

// what an answer of Claude holds beyond the OpenAI shape, in Claude's own words -> the part of the
// completion (x_provider.claude), {} for none: the container, the blocks of its server tools, the
// ids of the files its sandbox made
export function claudeProviderPartBuild(blockList, container) {
	const serverBlockList = blockList.filter((block) => block?.type === 'server_tool_use' || (String(block?.type ?? '').endsWith('_tool_result') && block.type !== 'tool_result'));
	const fileIdList = [];
	for (const block of serverBlockList) {
		const result = block.content && typeof block.content === 'object' && !Array.isArray(block.content) ? block.content : {};
		for (const output of Array.isArray(result.content) ? result.content : []) {
			if (FILE_OUTPUT_TYPE_LIST.includes(output?.type) && typeof output.file_id === 'string' && output.file_id) fileIdList.push(output.file_id);
		}
	}
	const part = {};
	if (container) part.container = container;
	if (serverBlockList.length) part.server_tool_blocks = serverBlockList;
	if (fileIdList.length) part.file_ids = [...new Set(fileIdList)];
	return part;
}

// the final message of Claude (or the messages of one turn it paused and went on with) -> the
// completion: its words, its tool calls, why it ended, what it used, its blocks as they are
// (x_replay, with the container it ran code in), and what the OpenAI shape cannot hold
// (x_provider.claude).
//   argumentsTextByToolId   the arguments of each tool call as the model wrote them (a text), where
//                           the stream was listened to: handed on as written, so whoever runs the tool
//                           reads them strictly (a text cut short does not read, and says so)
export function claudeCompletionBuild(messageOrList, argumentsTextByToolId = {}) {
	const messageList = Array.isArray(messageOrList) ? messageOrList : [messageOrList];
	const message = messageList.at(-1);
	// a copy of what the API sent, without what the SDK keeps beside it (nothing enumerable)
	const blockList = JSON.parse(JSON.stringify(messageList.flatMap((one) => (Array.isArray(one?.content) ? one.content : []))));
	const container = [...messageList].reverse().map((one) => one?.container).find((one) => one?.id) ?? null;
	const text = blockList.filter((block) => block.type === 'text').map((block) => block.text ?? '').join('');
	const callList = blockList.filter((block) => block.type === 'tool_use').map((block) => ({
		id: block.id ?? '', type: 'function',
		function: { name: block.name ?? '', arguments: typeof argumentsTextByToolId[block.id] === 'string' && argumentsTextByToolId[block.id].trim() ? argumentsTextByToolId[block.id] : JSON.stringify(block.input ?? {}) },
	}));
	const finishReason = FINISH_BY_STOP_REASON[message?.stop_reason ?? 'end_turn'] ?? 'stop';
	const made = { role: 'assistant', content: !text && callList.length ? null : text };
	if (callList.length) made.tool_calls = callList;
	if (message?.stop_reason === 'refusal') made.refusal = String(message.stop_details?.explanation || 'The model declined this request.');
	made[CLAUDE_REPLAY_KEY] = { provider: CLAUDE_PROVIDER, model: message?.model ?? '', content: blockList, ...(container ? { container: JSON.parse(JSON.stringify(container)) } : {}) };
	const usage = messageList.map((one) => claudeUsageBuild(one?.usage)).reduce((sum, one) => ({
		prompt_tokens: sum.prompt_tokens + one.prompt_tokens, completion_tokens: sum.completion_tokens + one.completion_tokens, total_tokens: sum.total_tokens + one.total_tokens,
		prompt_tokens_details: { cached_tokens: sum.prompt_tokens_details.cached_tokens + one.prompt_tokens_details.cached_tokens },
	}));
	const part = claudeProviderPartBuild(blockList, container ? JSON.parse(JSON.stringify(container)) : null);
	return {
		id: message?.id ?? '', object: 'chat.completion', created: 0, model: message?.model ?? '',
		choices: [{ index: 0, message: made, finish_reason: finishReason }],
		usage,
		...(Object.keys(part).length ? { [PROVIDER_PART_KEY]: { [CLAUDE_PROVIDER]: part } } : {}),
	};
}

function chunkBuild(state, delta, finishReason = null, usage = undefined) {
	return { id: state.id, object: 'chat.completion.chunk', model: state.model, choices: [{ index: 0, delta: delta ?? {}, finish_reason: finishReason }], ...(usage ? { usage } : {}) };
}

export function claudeStreamStateCreate(model) {
	// toolCount: the tool calls of an answer counted from 0, across the requests of one turn
	return { id: '', model: String(model ?? ''), text: '', toolCount: 0, toolIndexByBlock: {}, toolIdByBlock: {}, argumentsTextByToolId: {} };
}

// one event of the stream of a Messages request -> the chunk it says, or null for an event that
// says nothing of the answer
export function claudeChunkOfEvent(state, event) {
	if (!event || typeof event !== 'object') return null;
	if (event.type === 'message_start') {
		state.id = event.message?.id ?? '';
		state.model = event.message?.model ?? state.model;
		return chunkBuild(state, { role: 'assistant' });
	}
	if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
		const toolIndex = state.toolCount ?? 0;
		state.toolCount = toolIndex + 1;
		state.toolIndexByBlock[event.index] = toolIndex;
		state.toolIdByBlock[event.index] = event.content_block.id;
		state.argumentsTextByToolId[event.content_block.id] = '';
		return chunkBuild(state, { tool_calls: [{ index: toolIndex, id: event.content_block.id, type: 'function', function: { name: event.content_block.name, arguments: '' } }] });
	}
	if (event.type === 'content_block_delta') {
		const delta = event.delta ?? {};
		if (delta.type === 'text_delta') {
			state.text += delta.text ?? '';
			return chunkBuild(state, { content: delta.text ?? '' });
		}
		if (delta.type === 'thinking_delta' && delta.thinking) return chunkBuild(state, { reasoning_content: delta.thinking });
		if (delta.type === 'input_json_delta' && event.index in state.toolIndexByBlock) {
			state.argumentsTextByToolId[state.toolIdByBlock[event.index]] += delta.partial_json ?? '';
			return chunkBuild(state, { tool_calls: [{ index: state.toolIndexByBlock[event.index], function: { arguments: delta.partial_json ?? '' } }] });
		}
	}
	return null;
}

// what the API refused or failed with, as a failure of this package: by the kind of the failure
// (its class in the SDK, its http status), never by its words.
//   errorClass   the classes of the SDK (the module's default export has them): { APIError,
//                APIUserAbortError, APIConnectionError, APIConnectionTimeoutError, … }
export function claudeFailureOfError(error, errorClass = {}) {
	const words = String(error?.message ?? error).slice(0, MESSAGE_LENGTH_MAX);
	const is = (name) => typeof errorClass[name] === 'function' && error instanceof errorClass[name];
	const failure = (code, message, data = {}) => ({ code, message, data });
	if (is('APIUserAbortError') || error?.name === 'AbortError') return failure(CODE_STOPPED, 'stopped');
	if (is('APIConnectionTimeoutError')) return failure(CODE_TIMEOUT, w('the model did not answer in time'));
	if (is('APIConnectionError')) return failure(CODE_NOT_READY, w('Claude was not reached: check the connection of this browser, and that nothing in it blocks api.anthropic.com'), { reason: REASON_UPSTREAM_FAILED });
	const status = Number(error?.status) || 0;
	// no failure of the API: what the model wrote did not read (a tool call cut short), or the stream broke
	if (!is('APIError') || !status) return failure(CODE_NOT_READY, w('the answer of the model was not read whole: {words}', { words }), { reason: REASON_UPSTREAM_FAILED });
	if (status === 401 || status === 403) return failure(CODE_REFUSED, w('Claude did not accept the key ({status}): {words}', { status, words }), { reason: REASON_KEY_REFUSED, status });
	if (status === 404) return failure(CODE_NOT_FOUND, w('the model is not there for this key: {words}', { words }), { status });
	if (status === 429) return failure(CODE_NOT_READY, w('asked too often: {words}', { words }), { reason: REASON_UPSTREAM_BUSY, status });
	if (status === 400 || status === 413 || status === 422) return failure(CODE_BAD, w('the request was refused: {words}', { words }), { reason: REASON_UPSTREAM_REFUSED, status });
	if (status === 503 || status === 529) return failure(CODE_NOT_READY, w('the model is busy ({status}): {words}', { status, words }), { reason: REASON_UPSTREAM_BUSY, status });
	return failure(CODE_NOT_READY, w('the model failed ({status}): {words}', { status, words }), { reason: REASON_UPSTREAM_FAILED, status });
}

// ------------------------------------------------------------ the function that asks

// a key as it is typed: no space in it, not longer than a key is
export function claudeKeyCheck(keyInput) {
	const key = String(keyInput ?? '').trim();
	if (!key) return { code: CODE_REFUSED, message: w('Claude is asked with an API key of your own: paste one first'), data: { reason: REASON_KEY_REQUIRED } };
	if (key.length > 400 || /\s/.test(key)) return { code: CODE_BAD, message: w('what was given as the key is no API key'), data: null };
	return { code: 0, message: '', data: { key } };
}

// the SDK, loaded when a model is first asked: a page that never asks does not carry it
let sdkPromise = null;
function sdkLoad() {
	if (!sdkPromise) sdkPromise = import('@anthropic-ai/sdk').then((module) => module.default ?? module.Anthropic ?? module, (error) => { sdkPromise = null; throw error; });
	return sdkPromise;
}

// a client of the SDK for one call: of a key of the person's own, in a browser. a credential that
// is a token of a sign-in and no API key is sent as a bearer token
function clientDefaultMake(Anthropic, key, option) {
	const common = { dangerouslyAllowBrowser: true, maxRetries: 1, timeout: option.timeoutMs };
	return key.startsWith('sk-ant-oat') ? new Anthropic({ ...common, apiKey: null, authToken: key }) : new Anthropic({ ...common, apiKey: key });
}

// The one function an agent loop asks a model with (../agent/agent-loop.js), asking Claude itself.
//   keyGet()           -> the key of the person's own, read at every call; kept by nobody here
//   modelGet()         -> the model asked, when a request names none
//   optionGet(model)   -> what a request of that model is sent with ({ effort, maxTokens, isFallbackOn, … })
//   sdkGet()           -> the class of the SDK (a test hands its own); clientMake(Anthropic, key, option)
// -> complete(request, { onChunk, signal }) -> { code, message, data: completion }
export function claudeCompleteBuild({ keyGet, modelGet, optionGet, sdkGet = sdkLoad, clientMake = clientDefaultMake } = {}) {
	return async function claudeComplete(requestInput, { onChunk, signal } = {}) {
		const keyRead = claudeKeyCheck(typeof keyGet === 'function' ? keyGet() : '');
		if (keyRead.code !== 0) return keyRead;
		const model = requestInput?.model || (typeof modelGet === 'function' ? modelGet() : '') || '';
		const request = { ...requestInput, model };
		const modelDefine = CLAUDE_DIRECT_MODEL_LIST.find((one) => one.id === model);
		const option = { ...CLAUDE_DIRECT_OPTION_DEFAULT, isFallbackOn: modelDefine?.isFallbackOn === true, ...(typeof optionGet === 'function' ? optionGet(model) : {}) };
		let Anthropic;
		try {
			Anthropic = await sdkGet();
		} catch (error) {
			return { code: CODE_NOT_READY, message: w('what asks Claude did not load: {message}', { message: String(error?.message ?? error) }), data: { reason: REASON_UPSTREAM_FAILED } };
		}
		const client = clientMake(Anthropic, keyRead.data.key, option);
		// a turn that runs code goes on in the container of the last answer, unless its part names one
		const containerReplay = partCodeRunIs(request) && !('container' in (request[PROVIDER_PART_KEY]?.[CLAUDE_PROVIDER] ?? {})) ? claudeContainerReplayGet(request.messages) : '';
		// one turn: each stream read to its end, each event that says something of the answer handed on
		// as a chunk; a turn Claude paused on its side sent back as it came, a few times at most
		const streamRun = async (isControlOn) => {
			const built = claudeRequestBuild(request, option, isControlOn, isControlOn ? containerReplay : '');
			if (built.code !== 0) return built;
			const state = claudeStreamStateCreate(model);
			const messageList = [];
			let params = built.data;
			for (let resume = 0; resume <= PAUSE_RESUME_MAX; resume += 1) {
				// the blocks of each request are counted from 0 again; the tool calls of the turn go on
				state.toolIndexByBlock = {};
				state.toolIdByBlock = {};
				const stream = client.beta.messages.stream(params, { signal });
				for await (const event of stream) {
					const chunk = claudeChunkOfEvent(state, event);
					if (chunk) onChunk?.(chunk);
				}
				const message = await stream.finalMessage();
				messageList.push(message);
				if (message?.stop_reason !== 'pause_turn' || resume === PAUSE_RESUME_MAX) break;
				params = { ...params, messages: [...params.messages, { role: 'assistant', content: message.content }], ...(message.container?.id ? { container: message.container.id } : {}) };
			}
			const completion = claudeCompletionBuild(messageList, state.argumentsTextByToolId);
			onChunk?.(chunkBuild(state, {}, completion.choices[0].finish_reason, completion.usage));
			return { code: 0, message: '', data: completion };
		};
		try {
			return await streamRun(true);
		} catch (error) {
			const isRefusedRequest = error instanceof Anthropic.BadRequestError;
			if (!isRefusedRequest || signal?.aborted || !(option.isBindingControlled || option.isFallbackOn || containerReplay)) return claudeFailureOfError(error, Anthropic);
			// refused with the controls of a beta: once more without them. nothing was handed on yet: a
			// request is refused before its answer begins
			try {
				return await streamRun(false);
			} catch (errorAgain) {
				return claudeFailureOfError(errorAgain, Anthropic);
			}
		}
	};
}

// ---------------------------------------------------------- the files of the sandbox

function base64OfBytes(bytes) {
	let binary = '';
	for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
	return globalThis.btoa(binary);
}

// The apis a provider of Claude declares of its own, asked in the page itself over the Files API with
// the key of the person's own (as the Claude provider of a backend's llm service answers them):
//   fileGet { fileId }      -> { file: { fileId, name, mime, size, dataBase64 } }
//   fileRemove { fileId }   -> { fileId }
// -> providerApiCall(provider, api, params) -> { code, message, data }
export function claudeFileApiBuild({ keyGet, sdkGet = sdkLoad, clientMake = clientDefaultMake, sizeMax = CLAUDE_FILE_SIZE_MAX } = {}) {
	return async function providerApiCall(provider, api, params = {}) {
		if (provider !== CLAUDE_PROVIDER) return { code: CODE_NOT_FOUND, message: `no provider ${provider} here`, data: { reason: 'providerGone', provider } };
		const keyRead = claudeKeyCheck(typeof keyGet === 'function' ? keyGet() : '');
		if (keyRead.code !== 0) return keyRead;
		const fileId = String(params?.fileId ?? '');
		if (!/^[A-Za-z0-9_-]{1,200}$/.test(fileId)) return { code: CODE_BAD, message: 'fileId is the id of a file of the Files API', data: null };
		let Anthropic;
		try {
			Anthropic = await sdkGet();
		} catch (error) {
			return { code: CODE_NOT_READY, message: w('what asks Claude did not load: {message}', { message: String(error?.message ?? error) }), data: { reason: REASON_UPSTREAM_FAILED } };
		}
		const client = clientMake(Anthropic, keyRead.data.key, CLAUDE_DIRECT_OPTION_DEFAULT);
		try {
			if (api === 'fileRemove') {
				await client.files.delete(fileId);
				return { code: 0, message: '', data: { fileId } };
			}
			if (api !== 'fileGet') return { code: CODE_NOT_FOUND, message: `Claude has no api ${api}`, data: { reason: 'apiGone', provider, api } };
			const metadata = await client.files.retrieveMetadata(fileId);
			if (Number(metadata.size_bytes) > sizeMax) return { code: CODE_LIMIT, message: `the file ${metadata.filename} is larger than ${sizeMax} bytes`, data: { limit: 'fileSizeMax', size: metadata.size_bytes, max: sizeMax } };
			const response = await client.files.download(fileId);
			const bytes = new Uint8Array(await response.arrayBuffer());
			const name = String(metadata.filename ?? '').split(/[\\/]/).pop() || fileId;
			return { code: 0, message: '', data: { file: { fileId, name, mime: String(metadata.mime_type || 'application/octet-stream'), size: bytes.length, dataBase64: base64OfBytes(bytes) } } };
		} catch (error) {
			if (Number(error?.status) === 404) return { code: CODE_NOT_FOUND, message: `no file ${fileId} for this key`, data: { reason: REASON_FILE_GONE, fileId } };
			return claudeFailureOfError(error, Anthropic);
		}
	};
}
