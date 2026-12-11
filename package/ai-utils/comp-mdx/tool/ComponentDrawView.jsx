import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, CircleAlert, CodeIcon, Expand, LoaderCircle, Puzzle, Shapes } from '../../../../main/frontend/UICommon.js';
import { PanelPopup } from '../../../../main/comp-doc/popup/PanelPopup.jsx';
import { toolArgumentsRead } from '../agent/agent-message.js';
import { TOOL_STATE_CONFIRMING, TOOL_STATE_DECLINED, TOOL_STATE_DONE, TOOL_STATE_FAILED, TOOL_STATE_NONE, TOOL_STATE_RUNNING, TOOL_STATE_WAITING, toolErrorTextGet } from '../chat/chat-message.js';
import { registryAtCall } from '../registry/registry.js';
import { SandboxFrame } from '../sandbox/SandboxFrame.jsx';
import { componentProgramBuild } from './component-program.js';
import { COMPONENT_REGISTRY_KIND } from './tool-component.js';
import { aiWord as w } from '../word/ai-word.js';
import './Tool.css';

// How the calls of the drawing tools stand in a conversation (../../doc/README.md#drawing-a-component):
// views of the message list (ChatMessageList: a tool that brings a view is drawn by it, in place of
// its row), the same for whoever keeps the conversation and whoever reads it by a link.
//
//   ComponentDrawView       a drawing: drawn where its call stands, in a frame of its own, with the
//                           components registered BEFORE it (what is registered later changes
//                           nothing drawn). its title, Larger (a dialog), Code (what the model wrote).
//                           one that failed says why, plainly
//   ComponentRegisterView   a component registered: one row (its name, what it draws); open, the
//                           component drawn with the example it was given, and its code
//
//   data   { tool: { id, name, argumentsText, resultText, isDone, isError }, state, entryList }
//          state: of chat-message.js (done, failed, running, …); entryList: the log it stands in

const KIND_LIST = [COMPONENT_REGISTRY_KIND];
const HEIGHT_MAX = 720;
// how far out of sight a drawing is made already (px): scrolling meets it drawn
const NEAR_MARGIN = '600px 0px';

// once the element comes near the sight it stays made (a drawing scrolled past keeps its state)
function useNearOnce(ref) {
	const [isNear, isNearSet] = useState(typeof IntersectionObserver !== 'function');
	useEffect(() => {
		if (isNear || !ref.current) return undefined;
		const observer = new IntersectionObserver((list) => {
			if (list.some((one) => one.isIntersecting)) isNearSet(true);
		}, { rootMargin: NEAR_MARGIN });
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [isNear, ref]);
	return isNear;
}

function argsOf(tool) {
	return toolArgumentsRead(tool?.argumentsText).data ?? {};
}

// the state of a call not done yet, in words
function stateLabelGet(state) {
	if (state === TOOL_STATE_WAITING) return w('waiting');
	if (state === TOOL_STATE_RUNNING) return w('being checked');
	if (state === TOOL_STATE_CONFIRMING) return w('waiting for you');
	if (state === TOOL_STATE_DECLINED) return w('declined');
	if (state === TOOL_STATE_FAILED) return w('failed');
	return w('not run');
}

// what the model wrote, shown under the thing when asked for: code, in the face of code
function CodeShown({ code }) {
	return <pre className="ai-chat-code ai-draw-code">{code || w('(nothing)')}</pre>;
}

// the frame of a program, with what it threw said plainly under it
function ProgramFrame({ program, programKey, title, heightMax, onError }) {
	const [frameState, frameStateSet] = useState(null);
	useEffect(() => {
		if (frameState?.status === 'error' || frameState?.status === 'left') onError?.(frameState.message);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [frameState?.status, frameState?.message]);
	const isError = frameState?.status === 'error' || frameState?.status === 'left';
	return (
		<>
			<SandboxFrame program={program} programKey={programKey} heightMax={heightMax} title={title} onState={frameStateSet} />
			{isError ? (
				<p className="ai-draw-error" role="alert">
					<CircleAlert size={13} aria-hidden="true" />
					<span>{frameState.isLater ? w('It failed after it was drawn: {message}', { message: frameState.message }) : frameState.message}</span>
				</p>
			) : null}
			{frameState?.status === 'drawn' && frameState.width > frameState.widthPlace + 1 && frameState.widthPlace > 0 ? (
				<p className="doc-note ai-draw-note">{w('It is wider than this place: it scrolls sideways, or open it larger')}</p>
			) : null}
		</>
	);
}

export function ComponentDrawView({ data = {} }) {
	const { tool, state, entryList } = data;
	const ref = useRef(null);
	const isNear = useNearOnce(ref);
	const [isCodeOpen, isCodeOpenSet] = useState(false);
	const [isLarge, isLargeSet] = useState(false);
	const args = argsOf(tool);
	const code = typeof args.code === 'string' ? args.code : '';
	const title = typeof args.title === 'string' ? args.title.trim() : '';
	const isDone = state === TOOL_STATE_DONE;
	// read against the registry as it was at its own place in the log
	const registryKey = isDone ? `${tool.id}:${entryList?.length ?? 0}` : '';
	const built = useMemo(() => (isDone ? componentProgramBuild({ code, registry: registryAtCall(entryList, tool.id, { kindList: KIND_LIST }), label: title || 'the drawing' }) : null),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[registryKey, code, title]);
	const programKey = built?.code === 0 ? JSON.stringify(built.data.program) : '';
	const errorText = state === TOOL_STATE_FAILED ? toolErrorTextGet(tool.resultText) : built && built.code !== 0 ? built.message : '';
	const isBusy = state === TOOL_STATE_RUNNING || state === TOOL_STATE_WAITING || state === TOOL_STATE_CONFIRMING;
	const usedList = built?.code === 0 ? built.data.usedList : [];
	return (
		<div ref={ref} className="ai-draw" data-state={state}>
			<div className="ai-draw-head">
				<Shapes className="ai-draw-icon" size={13} aria-hidden="true" />
				<span className="ai-draw-title" title={title || undefined}>{title || w('A drawing')}</span>
				{!isDone ? (
					<span className="doc-status" data-tone={state === TOOL_STATE_FAILED ? 'error' : isBusy ? 'busy' : 'plain'}>
						{isBusy ? <LoaderCircle className="doc-spin" size={11} aria-hidden="true" /> : <span className="doc-status-dot" />}
						{stateLabelGet(state)}
					</span>
				) : null}
				{usedList.length ? (
					<span className="ai-draw-uses" title={w('Registered components it uses: {list}', { list: usedList.join(', ') })}>
						<Puzzle size={11} aria-hidden="true" />{usedList.join(', ')}
					</span>
				) : null}
				<span className="ai-draw-grow" />
				{code ? (
					<button type="button" className="doc-button ai-draw-button" aria-pressed={isCodeOpen} title={isCodeOpen ? w('Hide the code') : w('The code the assistant wrote')} onClick={() => isCodeOpenSet(!isCodeOpen)}>
						<CodeIcon size={12} aria-hidden="true" /><span>{w('Code')}</span>
					</button>
				) : null}
				{programKey ? (
					<button type="button" className="doc-button ai-draw-button" title={w('Open the drawing larger, in a dialog')} onClick={() => isLargeSet(true)}>
						<Expand size={12} aria-hidden="true" /><span>{w('Larger')}</span>
					</button>
				) : null}
			</div>
			{errorText ? (
				<p className="ai-draw-error" role="alert">
					<CircleAlert size={13} aria-hidden="true" />
					<span>{w('Not drawn: {message}', { message: errorText })}</span>
				</p>
			) : null}
			{programKey && isNear ? <ProgramFrame program={built.data.program} programKey={programKey} title={title} heightMax={HEIGHT_MAX} /> : null}
			{programKey && !isNear ? <div className="ai-draw-frame-later" /> : null}
			{isCodeOpen ? <CodeShown code={code} /> : null}
			{isLarge && programKey ? (
				<PanelPopup panelId="aiDrawLarger" title={title || w('A drawing')} isOpen onClose={() => isLargeSet(false)} className="ai-draw-dialog" bodyClassName="ai-draw-dialog-body">
					<ProgramFrame program={built.data.program} programKey={programKey} title={title} heightMax={0} />
				</PanelPopup>
			) : null}
		</div>
	);
}

export function ComponentRegisterView({ data = {} }) {
	const { tool, state, entryList } = data;
	const [isOpen, isOpenSet] = useState(false);
	const args = argsOf(tool);
	const name = typeof args.name === 'string' ? args.name : '';
	const code = typeof args.code === 'string' ? args.code : '';
	const description = typeof args.description === 'string' ? args.description : '';
	const example = args.example && typeof args.example === 'object' && !Array.isArray(args.example) ? args.example : null;
	const isDone = state === TOOL_STATE_DONE;
	const isBusy = state === TOOL_STATE_RUNNING || state === TOOL_STATE_WAITING || state === TOOL_STATE_CONFIRMING;
	const errorText = state === TOOL_STATE_FAILED ? toolErrorTextGet(tool.resultText) : '';
	// drawn with its example, among what was registered before it: only once it is opened
	const registryKey = isDone && isOpen && example ? `${tool.id}:${entryList?.length ?? 0}` : '';
	const built = useMemo(() => (registryKey ? componentProgramBuild({ code, registry: registryAtCall(entryList, tool.id, { kindList: KIND_LIST }), name, props: example, label: name }) : null),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[registryKey, code, name]);
	const programKey = built?.code === 0 ? JSON.stringify(built.data.program) : '';
	const Chevron = isOpen ? ChevronDown : ChevronRight;
	return (
		<div className="ai-chat-tool ai-draw-register" data-state={state}>
			<button
				type="button"
				className="ai-chat-tool-row"
				aria-expanded={isOpen}
				title={isOpen ? w('Click: the row alone') : w('Click: the component drawn with its example, and its code')}
				onClick={() => isOpenSet(!isOpen)}
			>
				<Chevron className="ai-chat-tool-chevron" size={12} aria-hidden="true" />
				<Puzzle className="ai-chat-tool-icon" size={13} aria-hidden="true" />
				<span className="ai-chat-tool-name">{isDone ? w('Registered <{name}>', { name }) : `<${name || '?'}>`}</span>
				{!isDone ? (
					<span className="doc-status" data-tone={state === TOOL_STATE_FAILED ? 'error' : isBusy ? 'busy' : 'plain'}>
						{isBusy ? <LoaderCircle className="doc-spin" size={11} aria-hidden="true" /> : <span className="doc-status-dot" />}
						{state === TOOL_STATE_FAILED ? w('not registered') : stateLabelGet(state)}
					</span>
				) : null}
				{description ? <span className="ai-draw-register-says" title={description}>{description}</span> : null}
			</button>
			{errorText ? (
				<p className="ai-draw-error ai-draw-register-error" role="alert">
					<CircleAlert size={13} aria-hidden="true" />
					<span>{errorText}</span>
				</p>
			) : null}
			{isOpen ? (
				<div className="ai-chat-tool-detail">
					{example ? (
						<div className="ai-chat-tool-part">
							<span className="ai-chat-tool-part-label">{w('Drawn with its example')}</span>
							{built && built.code !== 0 ? <p className="ai-draw-error"><CircleAlert size={13} aria-hidden="true" /><span>{built.message}</span></p> : null}
							{programKey ? <ProgramFrame program={built.data.program} programKey={programKey} title={name} heightMax={HEIGHT_MAX} /> : null}
							{!isDone ? <span className="doc-note">{w('It is drawn here once it is registered')}</span> : null}
						</div>
					) : null}
					<div className="ai-chat-tool-part">
						<span className="ai-chat-tool-part-label">{w('Code')}</span>
						<CodeShown code={code} />
					</div>
				</div>
			) : null}
		</div>
	);
}
