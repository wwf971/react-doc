import { contentTextGet } from '../agent/agent-message.js';
import { ATTACH_KIND_IMAGE } from './chat-asset.js';
import { aiWord as w } from '../word/ai-word.js';

// What a list draws of an entry of a session, pure (no page, no MobX): the
// message of a person as what they typed and put in, the state of a tool an
// answer called, the token counts of an answer.
//
//   personViewBuild(entry)             { text, textPartList, assetList, refList, author? }
//   toolStateGet(tool, streaming)      done | failed | running | waiting | none
//   toolErrorTextGet(resultText)       what a tool that failed said went wrong
//   usageTextGet(usage)                '15 tokens (10 in, 5 out)'
//   codeTextPretty(text)               a json text laid out to be read; any other text as it is
//   answerModelViewBuild(entry, labelGet)   the model an answer was written by: { id, label, answeredBy }
//   answerFileViewBuild(entry)         the files an answer brought (meta.attachList): { imageList, fileList }
//   pauseTextGet(ms)                   how long a conversation paused, as a person reads it: '2 days later'

export const TOOL_STATE_DONE = 'done';
export const TOOL_STATE_FAILED = 'failed';
export const TOOL_STATE_RUNNING = 'running';
export const TOOL_STATE_WAITING = 'waiting';
export const TOOL_STATE_NONE = 'none';
// the person is asked whether it may run; the person said no
export const TOOL_STATE_CONFIRMING = 'confirming';
export const TOOL_STATE_DECLINED = 'declined';

// the message of a person as they made it. its words are what they typed (meta.text): the
// message the model reads holds more in front of them (what was true then, what a reference
// resolved to), which nobody typed. only a log that kept no words is read from its parts.
//   text           the words
//   textPartList   the same as it is drawn, a label where a token stood ([{ type: 'text', text } |
//                  { type: 'asset', id, name } | { type: 'ref', kind, id, label }]); null for a message
//                  that kept none (its words are drawn as they are)
//   assetList      every asset of the message, in the order they were put in: [{ id, kind, name, mime,
//                  size, url?, note?, width?, height?, place: line | over }]. a picture kept as a file says
//                  its url; one sent as its bytes (a log that keeps no files) has the url of its part
//   refList        the things referred to
// a url is a data address, or the name of a file kept by whoever keeps the log: the list shows it
// from where that keeper says (session.fileUrl)
export function personViewBuild(entry) {
	const content = entry?.message?.content;
	const meta = entry?.meta ?? {};
	const partUrlList = (Array.isArray(content) ? content : [])
		.filter((part) => part?.type === 'image_url' && typeof part.image_url?.url === 'string')
		.map((part) => part.image_url.url);
	const attachList = Array.isArray(meta.attachList) ? meta.attachList : [];
	const textPartList = Array.isArray(meta.textPartList) && meta.textPartList.length ? meta.textPartList.map((part) => ({ ...part })) : null;
	let assetList;
	if (attachList.some((attach) => attach?.place === 'line' || attach?.place === 'over')) {
		// every asset is listed with its place. the parts of the pictures stand in the message as those
		// with it first, in their order, then those of the text, as they were typed: one without a url
		// of its own (sent as its bytes) is drawn from its part
		assetList = attachList.map((attach) => ({ ...attach }));
		let index = 0;
		for (const asset of assetList) {
			if (asset.place !== 'over' || asset.kind !== ATTACH_KIND_IMAGE) continue;
			const url = partUrlList[index];
			index += 1;
			if (!asset.url && url) asset.url = url;
		}
		const byId = new Map(assetList.map((asset) => [asset.id, asset]));
		for (const part of textPartList ?? []) {
			const asset = part.type === 'asset' ? byId.get(part.id) : undefined;
			if (asset?.kind !== ATTACH_KIND_IMAGE) continue;
			const url = partUrlList[index];
			index += 1;
			if (!asset.url && url) asset.url = url;
		}
	} else {
		// a log of before (assets put with the message listed alone): the pictures of the text are the
		// image parts no asset with it names
		const restList = [...partUrlList];
		assetList = attachList.map((attach) => {
			if (attach.kind !== ATTACH_KIND_IMAGE) return { ...attach, place: 'over' };
			if (attach.url) {
				const index = restList.indexOf(attach.url);
				if (index >= 0) restList.splice(index, 1);
				return { ...attach, place: 'over' };
			}
			return restList.length ? { ...attach, url: restList.shift(), place: 'over' } : { ...attach, place: 'over' };
		});
		assetList.push(...restList.map((url, index) => ({ id: `line-${index + 1}`, kind: ATTACH_KIND_IMAGE, name: '', url, place: 'line' })));
	}
	return {
		text: typeof meta.text === 'string' ? meta.text : contentTextGet(content),
		textPartList,
		assetList,
		refList: [...(meta.refList ?? [])],
		// who wrote it, when it was not the person at the page (meta.author: somebody who joined the conversation)
		...(meta.author && typeof meta.author === 'object' ? { author: { kind: String(meta.author.kind ?? ''), name: String(meta.author.name ?? '') } } : {}),
	};
}

// the message being sent, drawn at once from what the box handed (before its files are kept and it
// stands in the log): the same view, its assets shown from the page itself
export function pendingViewBuild(hand) {
	const given = hand && typeof hand === 'object' ? hand : {};
	return {
		text: String(given.text ?? ''),
		textPartList: Array.isArray(given.textPartList) && given.textPartList.length ? given.textPartList : null,
		assetList: (Array.isArray(given.assetList) ? given.assetList : given.attachList ?? []).map(({ blob: _blob, text: _text, ...asset }) => ({ ...asset, place: asset.place ?? 'over' })),
		refList: [...(given.refList ?? [])],
	};
}

// the state of a tool an answer called (an item of entryShownListBuild's toolList):
//   done, failed   it answered
//   declined       the person was asked whether it may run, and said no
//   confirming     the person is being asked whether it may run
//   running        it runs now (the turn's streaming says so)
//   waiting        a turn runs and it has not started: the tools of an answer run one after another
//   none           no turn runs and it never answered: the turn ended before it ran
export function toolStateGet(tool, streaming) {
	if (tool?.isDone) return tool.isDeclined ? TOOL_STATE_DECLINED : tool.isError ? TOOL_STATE_FAILED : TOOL_STATE_DONE;
	if (!streaming) return TOOL_STATE_NONE;
	const run = (streaming.toolRunList ?? []).find((one) => one.id === tool?.id);
	if (run?.state === 'confirming') return TOOL_STATE_CONFIRMING;
	if (run?.state === 'declined') return TOOL_STATE_DECLINED;
	if (run?.state === 'running') return TOOL_STATE_RUNNING;
	if (run?.state === 'error') return TOOL_STATE_FAILED;
	if (run?.state === 'done') return TOOL_STATE_DONE;
	return TOOL_STATE_WAITING;
}

// what a tool that failed answered is a json text saying what went wrong: { "error": "…" }.
// its error text, or the text itself when it reads otherwise
export function toolErrorTextGet(resultText) {
	const text = String(resultText ?? '').trim();
	if (text === '') return '';
	try {
		const value = JSON.parse(text);
		if (value && typeof value === 'object' && typeof value.error === 'string') return value.error;
	} catch {
		// not json: the text is what it said
	}
	return text;
}

export function usageTextGet(usage) {
	if (!usage) return '';
	const total = Number(usage.total_tokens) || 0;
	const prompt = Number(usage.prompt_tokens) || 0;
	const completion = Number(usage.completion_tokens) || 0;
	if (total === 0 && prompt === 0 && completion === 0) return '';
	const countText = (count) => count.toLocaleString('en-US');
	return w('{total} tokens ({prompt} in, {completion} out)', { total: countText(total || prompt + completion), prompt: countText(prompt), completion: countText(completion) });
}

export function codeTextPretty(textInput) {
	const text = String(textInput ?? '');
	const trimmed = text.trim();
	if (!/^[[{]/.test(trimmed)) return text;
	try {
		return JSON.stringify(JSON.parse(trimmed), null, 2);
	} catch {
		return text;
	}
}

// the model an answer was written by, as the list tags it -> { id, label, answeredBy } | null
//   id           the model asked, as the service names it (meta.model: {provider}/{model})
//   label        what the host calls it (modelLabelGet), else the id
//   answeredBy   the model that answered in its place, where the endpoint handed the request on (a
//                model that declined: x_replay.model names another model than the one asked), else ''
export function answerModelViewBuild(entry, modelLabelGet) {
	const id = String(entry?.meta?.model ?? '');
	if (!id) return null;
	const label = (typeof modelLabelGet === 'function' ? String(modelLabelGet(id) ?? '') : '') || id;
	const asked = id.includes('/') ? id.slice(id.indexOf('/') + 1) : id;
	const replayModel = entry?.message?.x_replay && typeof entry.message.x_replay === 'object' ? String(entry.message.x_replay.model ?? '') : '';
	const answeredBy = replayModel && replayModel !== asked && replayModel !== id ? replayModel : '';
	return { id, label, answeredBy };
}

// the files an answer brought (what a provider's servers made for it, kept as files by the host:
// meta.attachList of the answer, ../agent/AgentSession.js answerFileListGet) -> { imageList, fileList }
//   imageList   the pictures, drawn as pictures: [{ url, name }]
//   fileList    the other files, drawn as chips (a click saves one): [{ id, kind, name, mime, size, url }]
// a url is the name of a file kept by whoever keeps the log: the list shows it from where that keeper says
export function answerFileViewBuild(entry) {
	const imageList = [];
	const fileList = [];
	for (const attach of Array.isArray(entry?.meta?.attachList) ? entry.meta.attachList : []) {
		if (!attach || typeof attach.url !== 'string' || !attach.url) continue;
		if (attach.kind === ATTACH_KIND_IMAGE) imageList.push({ url: attach.url, name: String(attach.name ?? '') });
		else fileList.push({ ...attach });
	}
	return { imageList, fileList };
}

// how long a conversation paused before it was taken up again, as a person reads it
export function pauseTextGet(ms) {
	const value = Math.max(0, Number(ms) || 0);
	const minute = 60 * 1000;
	const hour = 60 * minute;
	const day = 24 * hour;
	if (value < minute) return w('a moment later');
	if (value < 90 * minute) {
		const count = Math.round(value / minute);
		return count === 1 ? w('1 minute later') : w('{count} minutes later', { count });
	}
	if (value < 36 * hour) {
		const count = Math.round(value / hour);
		return count === 1 ? w('1 hour later') : w('{count} hours later', { count });
	}
	const count = Math.round(value / day);
	return count === 1 ? w('1 day later') : w('{count} days later', { count });
}
