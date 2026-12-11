// The shapes a page and a language model exchange, pure: the messages, the
// tools and the answers of an OpenAI-compatible chat completion
// (POST /chat/completions), which every endpoint this package talks to speaks.
// The names inside these shapes are the wire's own (tool_calls, finish_reason,
// prompt_tokens): they are sent and read as they are, never renamed.
//
//   a message      { role: system | user | assistant | tool, content, tool_calls?, tool_call_id? }
//                  content: a text, or parts [{ type: 'text', text } | { type: 'image_url', image_url: { url } }]
//   a tool         { name, description, parameters (a JSON schema of an object), run(args, { signal }) }
//                  sent as { type: 'function', function: { name, description, parameters } }
//   a completion   { id, model, choices: [{ index, message, finish_reason }], usage }
//   a chunk        { id, model, choices: [{ index, delta: { role?, content?, tool_calls?, reasoning_content? }, finish_reason }], usage? }
//                  what a completion asked with stream: true arrives as; its deltas are added up here.
//                  reasoning_content: what an endpoint says of its reasoning while it reasons (a summary), where it says any
//
// WHAT A MESSAGE CARRIES BEYOND THESE KEYS IS KEPT. An endpoint may put into
// the assistant message it answers what it needs handed back to go on from
// where it was (x_replay: the reasoning of the answer, as its model keeps it).
// A page never reads it and never changes it: it sends every message of a
// conversation back as it got it, in the order it got them. An endpoint may
// keep what it read of a conversation only while what came before stays as it
// was, so nothing of the log is edited or dropped once it is sent.
//
//   chunkAccumulatorCreate() / chunkApply(accumulator, chunk)   an answer while it arrives
//   accumulatorMessageGet(accumulator)       the assistant message so far
//   completionBuild(accumulator)             the completion the chunks add up to
//   toolListRequestBuild(toolList)           the tools as a request names them
//   toolArgumentsRead(text)                  the arguments of a tool call: { code, message, data }
//   contentTextGet(content)                  the words of a content, whatever its form
//   usageAdd(usage, more)                    token counts added up
//   toolArgumentsCheck(tool, args)           the arguments against the schema of the tool, as far as a page checks them
//   toolAnswerBuild(value, imageList)        what a tool answers when it has pictures for the model to look at
//   toolResultContentBuild(value)            what a tool answered, as the content of its tool message
//   contentImageListGet(content)             the pictures of a content: their urls
//
// A TOOL MESSAGE MAY CARRY PICTURES. What a tool answers is words (a text, or json); a tool that
// shows the model something (a screenshot of what the person works on) answers pictures beside
// them, and its tool message then has parts as a message of the person has: its words first, then
// each picture as an image_url part. An endpoint that reads no picture in the answer of a tool
// reads the words alone (contentTextGet).

export const ROLE_SYSTEM = 'system';
export const ROLE_USER = 'user';
export const ROLE_ASSISTANT = 'assistant';
export const ROLE_TOOL = 'tool';

// why an answer ended, as the wire says it
export const FINISH_STOP = 'stop';
export const FINISH_TOOL_CALLS = 'tool_calls';
// cut at its length limit: what it holds is not whole, a tool call least of all
export const FINISH_LENGTH = 'length';
// declined by the endpoint: message.refusal says why, where it says
export const FINISH_CONTENT_FILTER = 'content_filter';

export function chunkAccumulatorCreate() {
	return { id: '', model: '', role: ROLE_ASSISTANT, content: '', reasoning: '', toolCallList: [], finishReason: '', usage: null };
}

// one chunk added to what arrived before. a tool call arrives in pieces: its id and its name once,
// its arguments as a text that grows; the pieces of one call carry the same index
export function chunkApply(accumulator, chunk) {
	if (!chunk || typeof chunk !== 'object') return accumulator;
	if (chunk.id) accumulator.id = chunk.id;
	if (chunk.model) accumulator.model = chunk.model;
	if (chunk.usage) accumulator.usage = chunk.usage;
	const choice = Array.isArray(chunk.choices) ? chunk.choices[0] : undefined;
	if (!choice) return accumulator;
	const delta = choice.delta ?? {};
	if (typeof delta.content === 'string') accumulator.content += delta.content;
	if (typeof delta.reasoning_content === 'string') accumulator.reasoning += delta.reasoning_content;
	for (const piece of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
		const index = Number.isInteger(piece.index) ? piece.index : accumulator.toolCallList.length;
		while (accumulator.toolCallList.length <= index) accumulator.toolCallList.push({ id: '', name: '', argumentsText: '' });
		const call = accumulator.toolCallList[index];
		if (piece.id) call.id = piece.id;
		if (piece.function?.name) call.name = piece.function.name;
		if (typeof piece.function?.arguments === 'string') call.argumentsText += piece.function.arguments;
	}
	if (choice.finish_reason) accumulator.finishReason = choice.finish_reason;
	return accumulator;
}

export function accumulatorMessageGet(accumulator) {
	const message = { role: ROLE_ASSISTANT, content: accumulator.content === '' && accumulator.toolCallList.length ? null : accumulator.content };
	if (accumulator.toolCallList.length) {
		message.tool_calls = accumulator.toolCallList.map((call, index) => ({
			id: call.id || `call_${index}`, type: 'function', function: { name: call.name, arguments: call.argumentsText },
		}));
	}
	return message;
}

export function completionBuild(accumulator) {
	return {
		id: accumulator.id, object: 'chat.completion', model: accumulator.model,
		choices: [{ index: 0, message: accumulatorMessageGet(accumulator), finish_reason: accumulator.finishReason || (accumulator.toolCallList.length ? 'tool_calls' : 'stop') }],
		usage: accumulator.usage ?? undefined,
	};
}

export function toolListRequestBuild(toolList) {
	return (toolList ?? []).map((tool) => ({
		type: 'function',
		function: { name: tool.name, description: tool.description ?? '', parameters: tool.parameters ?? { type: 'object', properties: {} } },
	}));
}

// the arguments of a tool call are a json text the model wrote: an object, or nothing
export function toolArgumentsRead(text) {
	if (text === undefined || text === null || String(text).trim() === '') return { code: 0, message: '', data: {} };
	try {
		const value = JSON.parse(String(text));
		if (!value || typeof value !== 'object' || Array.isArray(value)) return { code: -1, message: 'the arguments of a tool are a json object', data: null };
		return { code: 0, message: '', data: value };
	} catch (error) {
		return { code: -1, message: `the arguments do not read as json: ${String(error?.message ?? error)}`, data: null };
	}
}

// the arguments of a call against the schema of its tool, as far as a page checks them: an object,
// every required key there, every key of a simple type of that type. an endpoint that streams the
// arguments as they are written does not check them itself, so what arrives may be cut or mistyped
export function toolArgumentsCheck(tool, args) {
	const schema = tool?.parameters;
	if (!schema || typeof schema !== 'object') return '';
	for (const key of Array.isArray(schema.required) ? schema.required : []) {
		if (args[key] === undefined) return `the argument ${key} is required`;
	}
	const typeIs = {
		string: (value) => typeof value === 'string',
		number: (value) => typeof value === 'number',
		integer: (value) => Number.isInteger(value),
		boolean: (value) => typeof value === 'boolean',
		array: (value) => Array.isArray(value),
		object: (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value),
	};
	for (const [key, define] of Object.entries(schema.properties ?? {})) {
		const check = typeIs[define?.type];
		if (args[key] !== undefined && args[key] !== null && check && !check(args[key])) return `the argument ${key} is of type ${define.type}`;
		if (args[key] !== undefined && Array.isArray(define?.enum) && !define.enum.includes(args[key])) return `the argument ${key} is one of ${define.enum.join(', ')}`;
	}
	return '';
}

export function contentTextGet(content) {
	if (typeof content === 'string') return content;
	if (!Array.isArray(content)) return '';
	return content.map((part) => (part?.type === 'text' && typeof part.text === 'string' ? part.text : '')).join('');
}

export function contentImageCountGet(content) {
	return Array.isArray(content) ? content.filter((part) => part?.type === 'image_url').length : 0;
}

// the pictures of a content, by their urls (a data address, or the name of a file kept elsewhere)
export function contentImageListGet(content) {
	if (!Array.isArray(content)) return [];
	return content.filter((part) => part?.type === 'image_url' && typeof part.image_url?.url === 'string').map((part) => part.image_url.url);
}

export function usageAdd(usage, more) {
	const sum = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, ...(usage ?? {}) };
	for (const key of ['prompt_tokens', 'completion_tokens', 'total_tokens']) sum[key] += Number(more?.[key]) || 0;
	return sum;
}

// what a tool answered, as the text a tool message carries: a text as it is, anything else as json;
// cut where it is longer than a model should be handed at once
export function toolResultTextBuild(value, sizeMax = 60000) {
	let text;
	if (typeof value === 'string') text = value;
	else {
		try {
			text = JSON.stringify(value === undefined ? null : value);
		} catch {
			text = String(value);
		}
	}
	return text.length > sizeMax ? `${text.slice(0, sizeMax)}\n… (cut: ${text.length - sizeMax} more characters)` : text;
}

// what a tool answers when it has pictures for the model to look at: its words (any json value, as a
// tool answers otherwise) and the pictures, each { url (a data address), name? }
//   run: async () => toolAnswerBuild({ width: 800, height: 600 }, [{ url: 'data:image/png;base64,…' }])
//
// AN ANSWER IS TOLD BY ITS MARK, never by its class. The loop that reads an answer may be another
// copy of this module than the one a tool was written against (a harness a service brings as a
// module of its own carries its copy): an instance of the class of one copy is none of the other's.
// The mark is a symbol of the registry of the runtime, the same in every copy.
const TOOL_ANSWER_MARK = Symbol.for('react-doc.ai-utils.toolAnswer');

export function toolAnswerIs(value) {
	return Boolean(value) && typeof value === 'object' && value[TOOL_ANSWER_MARK] === true;
}

export class ToolAnswer {
	constructor(value, imageList = []) {
		this[TOOL_ANSWER_MARK] = true;
		this.value = value;
		this.imageList = (Array.isArray(imageList) ? imageList : []).filter((image) => image && typeof image.url === 'string' && image.url !== '');
	}
}

export function toolAnswerBuild(value, imageList = []) {
	return new ToolAnswer(value, imageList);
}

// what a tool answered, as the content of its tool message: a text (toolResultTextBuild), or, where
// it answered pictures, parts: its words, then each picture
export function toolResultContentBuild(value, sizeMax) {
	if (!toolAnswerIs(value)) return toolResultTextBuild(value, sizeMax);
	const text = toolResultTextBuild(value.value, sizeMax);
	const imageList = (Array.isArray(value.imageList) ? value.imageList : []).filter((image) => image && typeof image.url === 'string' && image.url !== '');
	if (imageList.length === 0) return text;
	return [
		{ type: 'text', text },
		...imageList.map((image) => ({ type: 'image_url', image_url: { url: image.url }, ...(image.name ? { name: String(image.name) } : {}) })),
	];
}

// The log of a branch: a conversation that goes on differently from a place of another. A
// conversation is only added to, so a branch is a new one whose log is the first's up to that place
// (copied as it is: an endpoint reads it again from its cache).
//   isEntryKept true    up to and including the entry, with the answers of the tools it called
//               false   what was before the entry (to say it again, otherwise)
// -> the entries, or null for an entry the log does not hold
export function entryListBranchGet(entryList, entryId, { isEntryKept = true } = {}) {
	const list = Array.isArray(entryList) ? entryList : [];
	const index = list.findIndex((entry) => entry?.id === entryId);
	if (index < 0) return null;
	if (!isEntryKept) return list.slice(0, index);
	const callIdSet = new Set((list[index].message?.tool_calls ?? []).map((call) => call?.id).filter(Boolean));
	let end = index + 1;
	while (end < list.length && list[end].message?.role === ROLE_TOOL && callIdSet.has(list[end].message.tool_call_id)) end += 1;
	return list.slice(0, end);
}
