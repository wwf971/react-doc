import {
	FINISH_CONTENT_FILTER, FINISH_LENGTH, ROLE_TOOL, accumulatorMessageGet, chunkAccumulatorCreate, chunkApply, toolArgumentsCheck, toolArgumentsRead,
	toolListRequestBuild, toolResultContentBuild, usageAdd,
} from './agent-message.js';
import { aiWord as w } from '../word/ai-word.js';

// One turn of an agent, pure of any page and of any endpoint: the model is
// asked, the tools it calls are run HERE (in the page), their answers are
// sent back, until the model answers without calling a tool.
//
//   agentTurnRun({ complete, messageList, toolList, request, stepMax, signal, onEvent, confirmAsk })
//     complete(request, { onChunk, signal }) -> { code, message, data: completion }
//                    one chat completion of an OpenAI-compatible endpoint, asked with stream: true.
//                    onChunk(chunk) while it arrives (an endpoint that does not stream calls it never,
//                    and the completion alone is read). whoever gives it knows where the model is
//                    (a service of the page, a key of the person's own): this loop does not
//     messageList    the conversation so far, the new message of the person last: OpenAI messages
//     toolList       [{ name, description, parameters, run(args, { signal }) -> value | Promise, confirmGet? }]
//                    what run answers is words (a text, any json value), or words with pictures for
//                    the model to look at (toolAnswerBuild of agent-message.js)
//     confirmAsk     ({ call, confirm, signal }) -> { isAllowed, message? } | Promise: the person asked
//                    whether a call may run (below). absent: a call that is to be confirmed is not run
//     request        what goes into every request beside messages and tools: { model, temperature, max_tokens, … }
//     stepMax        how many times the model is asked in one turn (8 when absent)
//     signal         an AbortSignal: the turn stops where it is
//     toolContentMap (content, { call }) -> content | Promise: what a tool answered, before it becomes its
//                    message: whoever keeps the log keeps a picture of it as a file there, and the
//                    message names it (agent-file.js: contentFileKeep). absent: as the tool answered
//     onEvent(event) what happens, as it happens (below)
//   -> { code, message, data: { messageList, usage, stepCount, finishReason } }
//      messageList: the messages the turn made (assistant and tool), in order, also when it failed
//      or was stopped part way. finishReason: what the last answer of the model said, or 'stepMax',
//      'stopped', 'error'
//
//   events   { type: 'step', step }                                   the model is asked
//            { type: 'delta', step, text, reasoningText, toolCallList }   its answer so far (reasoningText:
//                                                                     what it says of its reasoning meanwhile)
//            { type: 'answerMeta', step }                             an answer is whole, and the page keeps what it
//                                                                     brought (answerMetaGet) before it is told
//            { type: 'message', step, message, usage, model, key, provider, meta }
//                                                                     an assistant message is whole. key: where the
//                                                                     key that asked came from ({ source, label }), when the
//                                                                     endpoint says so (x_key of the completion). provider:
//                                                                     what the provider said beside the completion, in its
//                                                                     own words (x_provider: { [its name]: … }), or null.
//                                                                     meta: what answerMetaGet answered, or null
//            { type: 'toolConfirm', step, call, confirm }             the person is asked whether a tool may run
//            { type: 'toolStart', step, call: { id, name, args } }    a tool runs
//            { type: 'toolEnd', step, call, message, isError, isDeclined }   it answered: the tool message
//                                                                     (isDeclined: the person said no, it did not run)
//
// A tool that throws, a tool the model names that is none, arguments that do
// not read or do not fit the schema of the tool: each is an ANSWER to the model
// (a tool message saying what went wrong), never the end of the turn. The model
// reads it and goes on.
//
// A CALL THE PERSON IS ASKED ABOUT FIRST. A tool that changes something the person may not want
// changed (it deletes, it makes something new) says so for a call: confirmGet(args) answers what
// the person is asked ({ title, text, kind?, isDanger?, allowLabel?, declineLabel? }), or nothing when
// this call needs no asking. The loop then asks (confirmAsk) BEFORE the tool runs and waits for the
// answer: allowed, the tool runs; declined, it does not, and the model is answered that the person
// declined (a tool message, so the turn goes on and the model says what it does instead). Where
// nobody can be asked (no confirmAsk), such a call is not run. Whether a call is asked about is the
// tool's to say, from what its host decided (a policy the person set, a rule the host enforces):
// the loop never runs past it.
//
// An answer that was cut at its length limit, or that the endpoint declined,
// runs no tool: a call in it may be half written. The turn ends there, and
// says so (code -10 with data.reason 'length'; -8 with 'refusal').
//
// NOTHING SENT IS CHANGED AFTERWARDS. Every request carries the messages
// before it exactly as they were sent and answered, in their order, each
// answer of the model as it came (with what it carries beyond its words). The
// tools stay the same within a conversation too. An endpoint keeps what it
// read of a conversation, and what its model reasoned, only for a conversation
// that stayed as it was.

export const STEP_MAX_DEFAULT = 8;
export const CODE_STOPPED = -11;
export const CODE_REFUSED = -8;
export const CODE_LIMIT = -10;
export const REASON_LENGTH = 'length';
export const REASON_REFUSAL = 'refusal';

export const FINISH_STEP_MAX = 'stepMax';
export const FINISH_STOPPED = 'stopped';
export const FINISH_ERROR = 'error';

function toolErrorText(text) {
	return JSON.stringify({ error: text });
}

// a call of the model read before anything runs: its tool, its arguments, and what is wrong with
// them ('' : nothing)
function toolCallRead(toolList, call) {
	const tool = (toolList ?? []).find((one) => one.name === call.function?.name);
	if (!tool) return { tool: null, args: {}, problemText: toolErrorText(`there is no tool named ${call.function?.name}`) };
	const read = toolArgumentsRead(call.function?.arguments);
	if (read.code !== 0) return { tool, args: {}, problemText: JSON.stringify({ error: read.message, INVALID_JSON: String(call.function?.arguments ?? '') }) };
	const problem = toolArgumentsCheck(tool, read.data);
	if (problem) return { tool, args: read.data, problemText: JSON.stringify({ error: problem, INVALID_JSON: String(call.function?.arguments ?? '') }) };
	return { tool, args: read.data, problemText: '' };
}

// what the person is asked before a call runs, when its tool says it is to be confirmed (null: run it)
function toolConfirmGet(tool, args) {
	if (typeof tool?.confirmGet !== 'function') return null;
	const confirm = tool.confirmGet(args);
	return confirm && typeof confirm === 'object' ? confirm : null;
}

async function toolRun(tool, args, signal) {
	try {
		const value = await tool.run(args, { signal });
		return { content: toolResultContentBuild(value), isError: false };
	} catch (error) {
		return { content: toolErrorText(String(error?.message ?? error)), isError: true };
	}
}

export async function agentTurnRun({ complete, messageList, toolList = [], request = {}, stepMax = STEP_MAX_DEFAULT, signal, onEvent, confirmAsk, toolContentMap, answerMetaGet }) {
	const emit = (event) => {
		try {
			onEvent?.(event);
		} catch {
			// what draws the turn never stops it
		}
	};
	const madeList = [];
	let usage = null;
	const toolRequestList = toolListRequestBuild(toolList);
	const end = (code, message, finishReason, stepCount, more = {}) => ({ code, message, data: { messageList: madeList, usage, stepCount, finishReason, ...more } });
	for (let step = 1; step <= Math.max(1, stepMax); step += 1) {
		if (signal?.aborted) return end(CODE_STOPPED, 'stopped', FINISH_STOPPED, step - 1);
		emit({ type: 'step', step });
		const accumulator = chunkAccumulatorCreate();
		let result;
		try {
			result = await complete(
				{ ...request, messages: [...messageList, ...madeList], ...(toolRequestList.length ? { tools: toolRequestList } : {}), stream: true },
				{
					signal,
					onChunk: (chunk) => {
						chunkApply(accumulator, chunk);
						emit({ type: 'delta', step, text: accumulator.content, reasoningText: accumulator.reasoning, toolCallList: accumulator.toolCallList });
					},
				},
			);
		} catch (error) {
			result = { code: -1, message: String(error?.message ?? error), data: null };
		}
		if (signal?.aborted) {
			// what the model had said when it was stopped is kept as its message
			if (accumulator.content) madeList.push({ role: 'assistant', content: accumulator.content });
			return end(CODE_STOPPED, 'stopped', FINISH_STOPPED, step);
		}
		if (!result || result.code !== 0) return end(result?.code ?? -1, result?.message || w('the model did not answer'), FINISH_ERROR, step);
		const completion = result.data ?? {};
		const choice = Array.isArray(completion.choices) ? completion.choices[0] : undefined;
		const message = choice?.message ?? accumulatorMessageGet(accumulator);
		usage = usageAdd(usage, completion.usage ?? accumulator.usage);
		madeList.push(message);
		// what the page keeps beside the answer (the files it brought), before the answer is told whole
		let meta = null;
		if (typeof answerMetaGet === 'function') {
			emit({ type: 'answerMeta', step });
			try {
				const got = await answerMetaGet({ message, completion, step, signal });
				meta = got && typeof got === 'object' ? got : null;
			} catch {
				// what was not kept beside it leaves the answer as it is
				meta = null;
			}
		}
		emit({
			type: 'message', step, message, usage: completion.usage ?? accumulator.usage ?? null, model: completion.model || accumulator.model || '',
			key: completion.x_key && typeof completion.x_key === 'object' ? completion.x_key : null,
			provider: completion.x_provider && typeof completion.x_provider === 'object' ? completion.x_provider : null, meta,
		});
		const callList = Array.isArray(message.tool_calls) ? message.tool_calls : [];
		const finishReason = choice?.finish_reason || accumulator.finishReason || (callList.length ? 'tool_calls' : 'stop');
		// every call of a message is answered, also one that is not run: a log whose calls have no
		// answer is refused when it is sent again
		const callListSkip = (list, why) => {
			for (const call of list) {
				const toolMessage = { role: ROLE_TOOL, tool_call_id: call.id, content: toolErrorText(why) };
				madeList.push(toolMessage);
				emit({ type: 'toolEnd', step, call: { id: call.id, name: call.function?.name ?? '', args: {} }, message: toolMessage, isError: true });
			}
		};
		// a declined answer and one cut at its length limit run no tool: a call in them may be half written
		if (finishReason === FINISH_CONTENT_FILTER) {
			callListSkip(callList, 'not run: the answer was declined');
			return end(CODE_REFUSED, typeof message.refusal === 'string' && message.refusal ? message.refusal : w('the model declined to answer this'), finishReason, step, { reason: REASON_REFUSAL });
		}
		if (finishReason === FINISH_LENGTH) {
			callListSkip(callList, 'not run: the answer was cut at its length limit before this call was whole');
			return end(CODE_LIMIT, w('the answer was cut at its length limit before it was whole: ask for less at once, or raise the limit'), finishReason, step, { reason: REASON_LENGTH });
		}
		if (callList.length === 0) return end(0, '', finishReason, step);
		for (const [callIndex, call] of callList.entries()) {
			if (signal?.aborted) {
				callListSkip(callList.slice(callIndex), 'not run: the person stopped the turn');
				return end(CODE_STOPPED, 'stopped', FINISH_STOPPED, step);
			}
			const shown = { id: call.id, name: call.function?.name ?? '', args: toolArgumentsRead(call.function?.arguments).data ?? {} };
			const read = toolCallRead(toolList, call);
			const answer = (content, isError, more = {}) => {
				const toolMessage = { role: ROLE_TOOL, tool_call_id: call.id, content };
				madeList.push(toolMessage);
				emit({ type: 'toolEnd', step, call: shown, message: toolMessage, isError, ...more });
			};
			if (read.problemText) {
				emit({ type: 'toolStart', step, call: shown });
				answer(read.problemText, true);
				continue;
			}
			// a call its tool wants confirmed: the person is asked before anything runs
			let confirm = null;
			try {
				confirm = toolConfirmGet(read.tool, read.args);
			} catch (error) {
				answer(toolErrorText(String(error?.message ?? error)), true);
				continue;
			}
			if (confirm) {
				emit({ type: 'toolConfirm', step, call: shown, confirm });
				let said;
				if (typeof confirmAsk !== 'function') {
					answer(toolErrorText('not run: it needs the confirmation of the person, and nobody can be asked here'), true, { isDeclined: true });
					continue;
				}
				{
					try {
						said = await confirmAsk({ call: shown, confirm, signal });
					} catch (error) {
						said = { isAllowed: false, message: String(error?.message ?? error) };
					}
				}
				if (signal?.aborted) {
					callListSkip(callList.slice(callIndex), 'not run: the person stopped the turn');
					return end(CODE_STOPPED, 'stopped', FINISH_STOPPED, step);
				}
				if (!said || said.isAllowed !== true) {
					answer(toolErrorText(`not run: the person declined it${said?.message ? ` (${said.message})` : ''}. Do not ask for it again unless the person says so.`), true, { isDeclined: true });
					continue;
				}
			}
			emit({ type: 'toolStart', step, call: shown });
			const ran = await toolRun(read.tool, read.args, signal);
			let content = ran.content;
			if (typeof toolContentMap === 'function' && !ran.isError) {
				try {
					content = (await toolContentMap(content, { call: shown })) ?? content;
				} catch {
					// what was not kept elsewhere stays in its message, as the tool answered it
					content = ran.content;
				}
			}
			answer(content, ran.isError);
		}
	}
	return end(0, w('the turn was ended after {stepMax} steps', { stepMax }), FINISH_STEP_MAX, stepMax);
}
