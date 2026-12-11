import { ROLE_ASSISTANT, ROLE_TOOL } from './agent-message.js';

// A conversation taken up again (../../doc/README.md#a-conversation-taken-up-again): what a model
// is told when a conversation goes on after it was read back from where it is kept, or after a
// long while. Pure, no MobX.
//
// A model reads a conversation as one stretch of time. One that was kept and is opened again a
// day later reads the same to it as one that never paused: it would go on from what it saw then
// (the state a tool answered, a picture it took), and that may no longer hold. So the first
// message of the person after such a pause says, in front of what they typed, THAT the
// conversation paused, FOR HOW LONG, and that what was seen before is to be looked at again.
// It is part of that message (as what is true now is, contextTextGet): a conversation is only
// added to, and its system text stays what it was.
//
//   resumeStateGet({ timeLast, timeNow, isReloaded, gapMs })
//       -> null: the conversation goes on as it was
//       -> { kind: 'reloaded' | 'paused', gapMs, timeLast, timeNow }
//          reloaded   its log was read back from its keeper (the page was opened anew, or the
//                     conversation opened from the list): whatever the time between
//          paused     the same page, and nothing said for gapMs or longer
//   resumeTextBuild(state, hint?)   the note, in the words a model reads; hint: what the host adds
//                                   (what is to be looked at again in its app, with which tools)
//   durationTextGet(ms)             'less than a minute', '5 minutes', '2 hours', '3 days'
//   timeTextGet(ms)                 '2026-12-11 14:03 +09': a time with its zone
//   logCallOpenListGet(entryList)   the calls of tools at the end of a log that no tool answered
//                                   (the page was closed while they ran): [{ id, name }]

// a pause from which the same page says that time passed
export const RESUME_GAP_MS_DEFAULT = 30 * 60 * 1000;
export const RESUME_KIND_RELOADED = 'reloaded';
export const RESUME_KIND_PAUSED = 'paused';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function resumeStateGet({ timeLast, timeNow = Date.now(), isReloaded = false, gapMs = RESUME_GAP_MS_DEFAULT } = {}) {
	const last = Number(timeLast);
	// an empty log is a conversation that begins: nothing is taken up
	if (!Number.isFinite(last) || last <= 0) return null;
	const gap = Math.max(0, Number(timeNow) - last);
	if (isReloaded) return { kind: RESUME_KIND_RELOADED, gapMs: gap, timeLast: last, timeNow: Number(timeNow) };
	if (Number(gapMs) > 0 && gap >= Number(gapMs)) return { kind: RESUME_KIND_PAUSED, gapMs: gap, timeLast: last, timeNow: Number(timeNow) };
	return null;
}

export function durationTextGet(ms) {
	const value = Math.max(0, Number(ms) || 0);
	const count = (unit, name) => {
		const number = Math.round(value / unit);
		return `${number} ${name}${number === 1 ? '' : 's'}`;
	};
	if (value < MINUTE) return 'less than a minute';
	if (value < 90 * MINUTE) return count(MINUTE, 'minute');
	if (value < 36 * HOUR) return count(HOUR, 'hour');
	return count(DAY, 'day');
}

// a time with its zone, as a person of that zone writes it
export function timeTextGet(ms, offsetMinute = -new Date(ms).getTimezoneOffset()) {
	const pad = (number) => String(number).padStart(2, '0');
	// the wall clock of the zone, read through the UTC fields of a shifted time
	const wall = new Date(Number(ms) + offsetMinute * MINUTE);
	const sign = offsetMinute < 0 ? '-' : '+';
	const hour = Math.floor(Math.abs(offsetMinute) / 60);
	const minute = Math.abs(offsetMinute) % 60;
	return `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())} ${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())} ${sign}${pad(hour)}${minute ? `:${pad(minute)}` : ''}`;
}

export function resumeTextBuild(state, hint = '') {
	if (!state) return '';
	const gap = durationTextGet(state.gapMs);
	const when = `its last message was at ${timeTextGet(state.timeLast)}, it is now ${timeTextGet(state.timeNow)}`;
	const head = state.kind === RESUME_KIND_RELOADED
		? `[The conversation is taken up again] This conversation was kept, and the person opens it again now, ${gap} after its last message (${when}). The page was opened anew since then. Nothing you saw before is certain to hold any more: what the person has open, what they changed meanwhile, the state a tool answered, a picture you took. A tool that was running when the page was closed did not finish.`
		: `[Time has passed] Nothing was said in this conversation for ${gap} (${when}). The person may have changed things meanwhile, and what you saw before may no longer hold.`;
	const act = 'Before you rely on anything from earlier in the conversation, or change anything, look again with the tools that read, and go on from what you find now. Say in a few words what changed, if something did.';
	return [head, act, String(hint ?? '').trim()].filter(Boolean).join(' ');
}

// The calls of tools at the end of a log that have no answer: the last answer of the model asked
// for tools, and the page went before each of them answered. A log like that is refused when it
// is sent again (every call is answered), so a session answers them itself before its next turn.
// A call without an answer further up, with other messages after it, is not found here: nothing
// can be added there.
export function logCallOpenListGet(entryList) {
	const list = Array.isArray(entryList) ? entryList : [];
	let index = list.length - 1;
	const answeredSet = new Set();
	while (index >= 0 && list[index]?.message?.role === ROLE_TOOL) {
		answeredSet.add(list[index].message.tool_call_id);
		index -= 1;
	}
	const message = index >= 0 ? list[index]?.message : null;
	if (!message || message.role !== ROLE_ASSISTANT || !Array.isArray(message.tool_calls)) return [];
	return message.tool_calls.filter((call) => call?.id && !answeredSet.has(call.id)).map((call) => ({ id: call.id, name: call.function?.name ?? '' }));
}
