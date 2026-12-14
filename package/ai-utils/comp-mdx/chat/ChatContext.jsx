import { useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { X } from '../../../../main/frontend/UICommon.js';
import { CONTEXT_LEVEL_FULL, CONTEXT_LEVEL_WARN, contextUsageBuild, ratioText, tokenCountFullText, tokenCountText } from './chat-context.js';
import { ChatPopover } from './ChatAsset.jsx';
import { aiWord as w } from '../word/ai-word.js';
import './Chat.css';

// How much of what the model reads at once the conversation fills (../../doc/README.md#the-context-ring),
// as a ring in the foot of the chat box: the part filled drawn round it, in a warning color when it
// is nearly full. A press shows the figures, floating over it (chat-context.js says what each is).
//
//   data.session          the session (its entryList: the counts its answers said)
//   config.contextWindow  the most tokens the model chosen reads in one request (the model list of the
//                         service says it: contextWindow); 0 or absent: not known, the ring shows the
//                         tokens alone and draws no share
//   config.modelLabel     what the model chosen is called

const RING_SIZE = 18;
const RING_STROKE = 2.5;

function ContextRingFace({ ratio, level, isCounted }) {
	const radius = (RING_SIZE - RING_STROKE) / 2;
	const length = 2 * Math.PI * radius;
	const filled = ratio === null ? 0 : Math.max(isCounted && ratio > 0 ? 0.03 : 0, ratio);
	return (
		<svg className="ai-chat-context-ring" data-level={level} width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} aria-hidden="true">
			<circle className="ai-chat-context-track" cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={radius} fill="none" strokeWidth={RING_STROKE} />
			{filled > 0 ? (
				<circle
					className="ai-chat-context-fill"
					cx={RING_SIZE / 2}
					cy={RING_SIZE / 2}
					r={radius}
					fill="none"
					strokeWidth={RING_STROKE}
					strokeLinecap="round"
					strokeDasharray={`${filled * length} ${length}`}
					transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
				/>
			) : null}
		</svg>
	);
}

function FactRow({ label, value, title, isSub = false }) {
	return (
		<div className="ai-chat-context-row" data-sub={isSub ? '' : undefined} title={title}>
			<span className="ai-chat-context-label">{label}</span>
			<span className="ai-chat-context-value">{value}</span>
		</div>
	);
}

function ContextDetail({ usage, modelLabel, onClose }) {
	const tokens = (count) => w('{count} tokens', { count: tokenCountFullText(count) });
	return (
		<div className="ai-chat-context-detail">
			<div className="ai-chat-asset-view-head">
				<span className="ai-chat-asset-view-name">{w('Context')}</span>
				<button type="button" className="doc-button-icon" title={w('Close')} aria-label={w('Close')} onMouseDown={(event) => event.preventDefault()} onClick={() => onClose('button')}>
					<X size={13} aria-hidden="true" />
				</button>
			</div>
			<div className="ai-chat-context-sum">
				<span className="ai-chat-context-share" data-level={usage.level}>{usage.ratio === null ? tokenCountText(usage.used) : ratioText(usage.ratio)}</span>
				<span className="ai-chat-context-of">
					{usage.window
						? w('{used} of {window} tokens', { used: tokenCountFullText(usage.used), window: tokenCountFullText(usage.window) })
						: w('{used} tokens; how many the model reads at once is not known', { used: tokenCountFullText(usage.used) })}
				</span>
			</div>
			{usage.window ? (
				<span className="ai-chat-context-bar" data-level={usage.level} aria-hidden="true">
					<span style={{ width: `${Math.max(usage.used > 0 ? 0.5 : 0, (usage.ratio ?? 0) * 100)}%` }} />
				</span>
			) : null}
			{usage.isCounted ? (
				<>
					<div className="ai-chat-context-group">
						<FactRow label={w('Read by the last request')} value={tokens(usage.lastRead)} title={w('The system text, the tools and the whole conversation, as the model read them the last time it was asked')} />
						{usage.lastCached ? <FactRow isSub label={w('of it, from the cache')} value={tokens(usage.lastCached)} title={w('Read again from what the model kept of an earlier request: faster, and cheaper')} /> : null}
						<FactRow label={w('Its answer')} value={tokens(usage.lastWritten)} />
						{usage.left !== null ? <FactRow label={w('Left')} value={tokens(usage.left)} /> : null}
						<FactRow label={w('At the start')} value={tokens(usage.firstRead)} title={w('What the first request read: the system text, the tools and the first message')} />
					</div>
					<div className="ai-chat-context-group">
						<span className="ai-chat-context-group-label">{w('This conversation in all')}</span>
						<FactRow label={w('Requests to the model')} value={tokenCountFullText(usage.requestCount)} />
						<FactRow label={w('Read')} value={tokens(usage.readTotal)} title={w('Every request reads the whole conversation again: this is what was read in all')} />
						{usage.cachedTotal ? <FactRow isSub label={w('of it, from the cache')} value={tokens(usage.cachedTotal)} /> : null}
						<FactRow label={w('Written')} value={tokens(usage.writtenTotal)} />
					</div>
				</>
			) : <p className="ai-chat-context-note">{w('Nothing was asked in this conversation yet: the first answer says how much it fills.')}</p>}
			{modelLabel ? <FactRow label={w('Model')} value={modelLabel} /> : null}
			{usage.level === CONTEXT_LEVEL_FULL || usage.level === CONTEXT_LEVEL_WARN ? (
				<p className="ai-chat-context-note" data-level={usage.level}>
					{usage.level === CONTEXT_LEVEL_FULL
						? w('The conversation is nearly as long as the model reads at once: a new conversation goes on best from here (it starts empty).')
						: w('The conversation fills most of what the model reads at once. Requests grow slower and dearer as it grows.')}
				</p>
			) : null}
			{usage.isCounted ? <p className="ai-chat-context-note">{w('As the last answer counted it: what was said since is not in yet.')}</p> : null}
		</div>
	);
}

export const ChatContextRing = observer(function ChatContextRing({ data = {}, config = {} }) {
	const session = data.session;
	const buttonRef = useRef(null);
	const [isOpen, isOpenSet] = useState(false);
	if (!session) return null;
	const usage = contextUsageBuild(session.entryList, config.contextWindow);
	const title = !usage.isCounted
		? w('Context: nothing was asked yet · click for more')
		: usage.ratio === null
			? w('Context: {used} tokens · click for more', { used: tokenCountText(usage.used) })
			: w('Context: {share} of {window} tokens · click for more', { share: ratioText(usage.ratio), window: tokenCountText(usage.window) });
	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				className="doc-button-icon ai-chat-context-button"
				data-level={usage.level}
				aria-expanded={isOpen}
				aria-label={title}
				title={isOpen ? undefined : title}
				// the focus stays in the text being typed
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => isOpenSet(!isOpen)}
			>
				<ContextRingFace ratio={usage.ratio} level={usage.level} isCounted={usage.isCounted} />
			</button>
			{isOpen && buttonRef.current ? (
				<ChatPopover anchorElement={buttonRef.current} label={w('Context')} onClose={() => isOpenSet(false)}>
					<ContextDetail usage={usage} modelLabel={config.modelLabel ?? ''} onClose={() => isOpenSet(false)} />
				</ChatPopover>
			) : null}
		</>
	);
});
