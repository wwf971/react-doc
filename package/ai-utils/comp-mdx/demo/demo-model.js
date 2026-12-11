import { ROLE_ASSISTANT, ROLE_TOOL, contentTextGet } from '../agent/agent-message.js';

// A model that answers by a script, for the demonstration of the chat
// components (ChatPanelDemo.jsx): no network, nothing asked of anyone. It is
// the function a session is handed as `complete` (../agent/agent-loop.js), and
// writes its answer a word at a time, as an endpoint streams one.
//
// What it answers follows from words of the message it reads:
//
//   time, clock   it calls the tool clockRead, then says what the tool answered
//   broken        it calls clockRead with a zone that is none: the tool fails, and it says so
//   think         it says what it reasons before it answers
//   long          a long answer, for the scrolling of a list
//   fail          it fails: the turn ends with its message
//   anything else an answer showing the light Markdown a list draws
//
//   demoModelCreate({ delay })   -> complete(request, { onChunk, signal })
//   demoToolListCreate({ delay }) -> the tools of the demonstration: clockRead
//   DEMO_SOURCE_LIST             two sources of things to refer to (one answers at once, one later)
//   demoReferenceResolve         a thing of them, as words for the model

export const DEMO_MODEL_NAME = 'scripted';
export const DEMO_TOOL_NAME = 'clockRead';
const DELAY_DEFAULT = 32;

// a wait a stopped turn does not wait out
function sleep(duration, signal) {
	if (!(duration > 0) || signal?.aborted) return Promise.resolve();
	return new Promise((resolve) => {
		const timer = setTimeout(done, duration);
		function done() {
			clearTimeout(timer);
			signal?.removeEventListener('abort', done);
			resolve();
		}
		signal?.addEventListener('abort', done);
	});
}

// a text in the pieces it is streamed in: its words, each with the space after it
function pieceListGet(text) {
	return String(text ?? '').split(/(?<=\s)/).filter(Boolean);
}

const TEXT_LONG = [
	'A long answer, to see a list follow its end while it is written, and stay where the reader is once they scroll up.',
	...Array.from({ length: 14 }, (unused, index) => `${index + 1}. Line ${index + 1} of the long answer: the words of this line stand for a paragraph of an answer, long enough to wrap in a narrow panel.`),
	'That was the long answer.',
].join('\n\n');

const TEXT_REASONING = [
	'The message asks for some thought.',
	'First: what does it ask? It names the word think.',
	'Second: nothing needs looking up, so no tool is called.',
	'Third: the answer can be short.',
	'So: say what was reasoned, in a sentence.',
].join('\n');

// what the script does at one step of a turn, from the messages it is sent:
//   { failure }                          the model does not answer
//   { reasoning?, text?, toolCall? }     what it reasons, says and calls
export function demoStepBuild(messageList) {
	const last = messageList[messageList.length - 1];
	if (last?.role === ROLE_TOOL) {
		let value = null;
		try {
			value = JSON.parse(String(last.content ?? ''));
		} catch {
			// a text that is no json is said as it is
		}
		if (typeof value?.error === 'string') return { text: `The tool could not answer: *${value.error}*. Nothing else was tried.` };
		if (value?.time) return { text: `The tool answered:\n\n\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n\nSo it is **${value.time}** in the zone \`${value.zone}\`.` };
		return { text: `The tool answered: ${String(last.content ?? '')}` };
	}
	const content = last?.content;
	const text = contentTextGet(content);
	const imageCount = Array.isArray(content) ? content.filter((part) => part?.type === 'image_url').length : 0;
	const wordIs = (word) => new RegExp(`\\b${word}\\b`, 'i').test(text);
	if (wordIs('fail')) return { failure: { code: -1, message: 'The scripted model fails when it reads the word "fail": a turn that fails says why, and what was said before it stays', data: null } };
	if (wordIs('time') || wordIs('clock')) return { text: 'Let me look at the clock.', toolCall: { name: DEMO_TOOL_NAME, args: { zone: '+09' } } };
	if (wordIs('broken')) return { toolCall: { name: DEMO_TOOL_NAME, args: { zone: 'nowhere' } } };
	if (wordIs('think')) return { reasoning: TEXT_REASONING, text: 'After some thought: this answer needed no tool, and is one sentence long.' };
	if (wordIs('long')) return { text: TEXT_LONG };
	const pictureText = imageCount === 0 ? '' : ` It came with ${imageCount === 1 ? 'a picture' : `${imageCount} pictures`}, which a script does not look at.`;
	return {
		text: [
			`This answer is written by a script, a word at a time, as a model writes one.${pictureText}`,
			'- a list, with `code in a line`\n- *slanted* and **bold** words\n- a [link](https://example.com) opening in another tab',
			'```js\n// a code block\nconst words = answer.split(\' \');\n```',
			'Try the words **time**, **broken**, **think**, **long** or **fail**.',
		].join('\n\n'),
	};
}

export function demoModelCreate({ delay = DELAY_DEFAULT } = {}) {
	let completionCount = 0;
	return async function complete(request, { onChunk, signal } = {}) {
		completionCount += 1;
		const id = `demo-${completionCount}`;
		const messageList = Array.isArray(request?.messages) ? request.messages : [];
		const step = demoStepBuild(messageList);
		const chunkSend = (delta) => onChunk?.({ id, model: DEMO_MODEL_NAME, choices: [{ index: 0, delta }] });
		const stopped = { code: -11, message: 'stopped', data: null };
		await sleep(delay * 8, signal);
		if (signal?.aborted) return stopped;
		if (step.failure) return step.failure;
		for (const piece of pieceListGet(step.reasoning)) {
			chunkSend({ reasoning_content: piece });
			await sleep(delay, signal);
			if (signal?.aborted) return stopped;
		}
		for (const piece of pieceListGet(step.text)) {
			chunkSend({ content: piece });
			await sleep(delay, signal);
			if (signal?.aborted) return stopped;
		}
		const message = { role: ROLE_ASSISTANT, content: step.text || null };
		if (step.toolCall) {
			const call = { id: `${id}-call`, type: 'function', function: { name: step.toolCall.name, arguments: JSON.stringify(step.toolCall.args) } };
			// a call arrives in pieces: its name, then its arguments as a text that grows
			chunkSend({ tool_calls: [{ index: 0, id: call.id, function: { name: call.function.name, arguments: '' } }] });
			const half = Math.ceil(call.function.arguments.length / 2);
			for (const piece of [call.function.arguments.slice(0, half), call.function.arguments.slice(half)]) {
				await sleep(delay * 6, signal);
				if (signal?.aborted) return stopped;
				chunkSend({ tool_calls: [{ index: 0, function: { arguments: piece } }] });
			}
			message.tool_calls = [call];
		}
		const promptCount = messageList.reduce((sum, one) => sum + pieceListGet(contentTextGet(one.content)).length, 0);
		const completionWordCount = pieceListGet(step.reasoning).length + pieceListGet(step.text).length + (step.toolCall ? 6 : 0);
		return {
			code: 0,
			message: '',
			data: {
				id, object: 'chat.completion', model: DEMO_MODEL_NAME,
				choices: [{ index: 0, message, finish_reason: step.toolCall ? 'tool_calls' : 'stop' }],
				usage: { prompt_tokens: promptCount, completion_tokens: completionWordCount, total_tokens: promptCount + completionWordCount },
			},
		};
	};
}

// the tool of the demonstration: the time now in a zone written as +09. a zone written otherwise
// is refused, which is how a tool that fails is shown
export function demoToolListCreate({ delay = DELAY_DEFAULT, timeGet = Date.now } = {}) {
	return [{
		name: DEMO_TOOL_NAME,
		description: 'The time now, in a zone.',
		parameters: { type: 'object', properties: { zone: { type: 'string', description: 'the zone, written as +09 or -05' } }, required: [] },
		run: async ({ zone = '+00' } = {}, { signal } = {}) => {
			await sleep(delay * 22, signal);
			if (!/^[+-]\d{2}$/.test(String(zone))) throw new Error(`no zone is written ${zone}`);
			const date = new Date(timeGet() + Number(zone) * 3600 * 1000);
			const pad = (value) => String(value).padStart(2, '0');
			return { time: `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`, zone };
		},
	}];
}

const DOCUMENT_LIST = [
	{ id: 'doc-start', label: 'Getting started', detail: 'guide/start.md', text: 'How a first page is made: a folder, an entry, a document.' },
	{ id: 'doc-install', label: 'Install', detail: 'guide/install.md', text: 'What is installed first, and how it is checked.' },
	{ id: 'doc-layout', label: 'Folder layout', detail: 'guide/layout.md', text: 'Which folder holds what, and which names are fixed.' },
	{ id: 'doc-release', label: 'Release notes', detail: 'notes/release.md', text: 'What changed in each release, the latest first.' },
	{ id: 'doc-glossary', label: 'Glossary', detail: 'notes/glossary.md', text: 'The words of the guide, each said once.' },
];
const PERSON_LIST = [
	{ id: 'person-aiko', label: 'Aiko Tanaka', detail: 'design', text: 'Aiko Tanaka works on design.' },
	{ id: 'person-ben', label: 'Ben Carter', detail: 'engineering', text: 'Ben Carter works on engineering.' },
	{ id: 'person-chen', label: 'Chen Wei', detail: 'engineering', text: 'Chen Wei works on engineering.' },
	{ id: 'person-dana', label: 'Dana Lindqvist', detail: 'writing', text: 'Dana Lindqvist writes the guide.' },
];

function listMatch(list, queryText) {
	const query = String(queryText ?? '').trim().toLowerCase();
	return list
		.filter((item) => query === '' || item.label.toLowerCase().includes(query) || item.detail.toLowerCase().includes(query))
		.map(({ id, label, detail }) => ({ id, label, detail }));
}

// two sources of things to refer to: the documents answer at once, the people after a moment, as
// a source asking a service does
export const DEMO_SOURCE_LIST = [
	{ kind: 'document', label: 'Document', search: (queryText) => listMatch(DOCUMENT_LIST, queryText) },
	{ kind: 'person', label: 'Person', search: (queryText) => new Promise((resolve) => { setTimeout(() => resolve(listMatch(PERSON_LIST, queryText)), 350); }) },
];

export function demoReferenceResolve(reference) {
	const found = [...DOCUMENT_LIST, ...PERSON_LIST].find((item) => item.id === reference?.id);
	return found ? { code: 0, message: '', data: { text: found.text } } : { code: -1, message: 'nothing of the demonstration is named so', data: null };
}
