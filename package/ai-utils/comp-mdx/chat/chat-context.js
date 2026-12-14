// How much of what a model reads at once a conversation fills, pure (no page, no MobX): what the
// ring of a chat box draws (ChatContext.jsx).
//
// A conversation is sent whole with every request, so what the model reads next is about what the
// last request read and what its answer added: the token counts an answer says (meta.usage, OpenAI
// shape: prompt_tokens, completion_tokens, prompt_tokens_details.cached_tokens). What was said after
// the last answer that says its counts (the person's next message, the answers of its tools) is not
// in them yet.
//
//   contextUsageBuild(entryList, contextWindow) -> {
//     isCounted      an answer of the conversation said its counts
//     used           the tokens of the conversation now: the last request read + its answer
//     lastRead       what the last request read; lastCached: of it, read from the cache of the model
//     lastWritten    what its answer added
//     firstRead      what the first request read: the system text, the tools, the first message
//     window         the most tokens the model reads in one request (0: not known)
//     ratio          used / window, at most 1 (null: the window is not known)
//     left           window - used, at least 0 (null: not known)
//     level          ok | warn (from CONTEXT_WARN_RATIO) | full (from CONTEXT_FULL_RATIO)
//     requestCount   the requests asked in all (each answer that says its counts is one)
//     readTotal, writtenTotal, cachedTotal   the tokens of every request together: what was paid for
//     model          the model of the last answer that said its counts ('' when none said)
//   }
//   tokenCountText(count)   a number of tokens as a person reads it: 1,234 · 118k · 1M

export const CONTEXT_WARN_RATIO = 0.7;
export const CONTEXT_FULL_RATIO = 0.9;
export const CONTEXT_LEVEL_OK = 'ok';
export const CONTEXT_LEVEL_WARN = 'warn';
export const CONTEXT_LEVEL_FULL = 'full';

function countOf(value) {
	const number = Number(value);
	return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
}

export function contextUsageBuild(entryList = [], contextWindowInput = 0) {
	const window = countOf(contextWindowInput);
	let last = null;
	let first = null;
	let requestCount = 0;
	let readTotal = 0;
	let writtenTotal = 0;
	let cachedTotal = 0;
	for (const entry of Array.isArray(entryList) ? entryList : []) {
		const usage = entry?.message?.role === 'assistant' ? entry.meta?.usage : null;
		if (!usage || typeof usage !== 'object') continue;
		const read = countOf(usage.prompt_tokens);
		const written = countOf(usage.completion_tokens);
		if (read === 0 && written === 0) continue;
		const cached = countOf(usage.prompt_tokens_details?.cached_tokens);
		const counted = { read, written, cached, model: String(entry.meta?.model ?? '') };
		if (!first) first = counted;
		last = counted;
		requestCount += 1;
		readTotal += read;
		writtenTotal += written;
		cachedTotal += cached;
	}
	const used = last ? last.read + last.written : 0;
	const ratio = window ? Math.min(1, used / window) : null;
	const level = ratio === null ? CONTEXT_LEVEL_OK : ratio >= CONTEXT_FULL_RATIO ? CONTEXT_LEVEL_FULL : ratio >= CONTEXT_WARN_RATIO ? CONTEXT_LEVEL_WARN : CONTEXT_LEVEL_OK;
	return {
		isCounted: Boolean(last),
		used,
		lastRead: last?.read ?? 0,
		lastWritten: last?.written ?? 0,
		lastCached: last?.cached ?? 0,
		firstRead: first?.read ?? 0,
		window,
		ratio,
		left: window ? Math.max(0, window - used) : null,
		level,
		requestCount,
		readTotal,
		writtenTotal,
		cachedTotal,
		model: last?.model ?? '',
	};
}

export function tokenCountText(countInput) {
	const count = countOf(countInput);
	if (count >= 1000000) {
		const millions = count / 1000000;
		return `${Number.isInteger(millions) ? millions : millions.toFixed(millions < 10 ? 2 : 1).replace(/\.?0+$/, '')}M`;
	}
	if (count >= 10000) return `${Math.round(count / 1000)}k`;
	return count.toLocaleString('en-US');
}

// a whole number with its thousands marked, as a table of figures shows it
export function tokenCountFullText(countInput) {
	return countOf(countInput).toLocaleString('en-US');
}

// a share as a person reads it: under 1% with a decimal, else a whole percent
export function ratioText(ratio) {
	if (ratio === null || ratio === undefined) return '';
	const percent = ratio * 100;
	if (percent > 0 && percent < 1) return `${percent.toFixed(1)}%`;
	return `${Math.round(percent)}%`;
}
