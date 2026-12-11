import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { Check, ChevronsUpDown, Search } from '../../../../main/frontend/UICommon.js';
import { AGENT_KEY_MODE_CALLER } from './AgentServiceStore.js';
import { AGENT_MODEL_SEARCH_COUNT_MIN, agentModelGroupListBuild, agentModelLabelGet, agentModelProviderCountGet } from './agent-service-view.js';
import { aiWord as w } from '../word/ai-word.js';
import './AgentService.css';

// The model a service asks, chosen: a button naming the one chosen, and under it the models the
// service lists.
//
//   [ Swift ⌃⌄ ]
//   ┌──────────────────────────────────────┐
//   │ ⌕ Find a model                       │  from AGENT_MODEL_SEARCH_COUNT_MIN models on
//   │ House                                │  a group per provider, where there are several
//   │ ✓ Swift                              │  the one chosen
//   │   short answers, at once             │  its note, under its name
//   │   Steady                             │
//   │ Own key                              │
//   │   Deep                     your key  │  a model asked with a key of the person's own
//   └──────────────────────────────────────┘
//
// It is the page's parts put together: the panel is a popover of the page under its button
// (AnchoredPopover, in the top layer, so it opens over a dialog too), its field and its rows the
// shared ones of a search (doc-search-field, doc-search-result). A click on a row chooses it;
// ↑ ↓ move, Enter chooses, Escape empties the field and then closes; a pointer going down
// elsewhere closes. With the field, typing finds by words in any order (a name, a note, a provider).
//
//   data.modelList   [{ id, label, note, provider, keyMode, isDefault }]
//   data.model       the id of the one chosen
//   config.isDisabled, disabledReason   it does not open, and its title says why
//   onEvent('modelChoose', { model })   the id of a model chosen
//
// An observer: its words, and those of the panel it draws, follow the language shown.
export const AgentModelSelect = observer(function AgentModelSelect({ data = {}, config = {}, onEvent }) {
	const modelList = data.modelList ?? [];
	const rootRef = useRef(null);
	const anchorRef = useRef(null);
	const [isOpen, isOpenSet] = useState(false);
	const selected = modelList.find((model) => model.id === data.model);
	const isDisabled = config.isDisabled === true || modelList.length === 0;

	// a pointer going down outside it closes it
	useEffect(() => {
		if (!isOpen) return undefined;
		const pointerDownHandle = (event) => {
			if (!rootRef.current?.contains(event.target)) isOpenSet(false);
		};
		document.addEventListener('pointerdown', pointerDownHandle, true);
		return () => document.removeEventListener('pointerdown', pointerDownHandle, true);
	}, [isOpen]);

	const close = () => {
		isOpenSet(false);
		anchorRef.current?.focus({ preventScroll: true });
	};
	const label = selected ? agentModelLabelGet(selected) : w('No model');
	const title = isDisabled
		? (config.disabledReason || w('The service lists no model to choose'))
		: selected?.note ? w('The model asked: {model} ({note}). Click to choose another', { model: label, note: selected.note })
			: w('The model asked: {model}. Click to choose another', { model: label });
	return (
		<span ref={rootRef} className="ai-agent-model">
			<button
				ref={anchorRef}
				type="button"
				className="doc-button ai-agent-model-button"
				aria-haspopup="listbox"
				aria-expanded={isOpen}
				aria-label={w('Model: {model}', { model: label })}
				title={title}
				disabled={isDisabled}
				onClick={() => isOpenSet(!isOpen)}
			>
				<span className="ai-agent-model-button-label">{label}</span>
				<ChevronsUpDown className="ai-agent-model-button-chevron" size={12} aria-hidden="true" />
			</button>
			{isOpen ? (
				<AnchoredPopover anchorRef={anchorRef} className="doc-popover ai-agent-model-panel not-prose" isShownFirst>
					<AgentModelPanel
						modelList={modelList}
						model={data.model}
						close={close}
						choose={(model) => {
							close();
							if (model !== data.model) onEvent?.('modelChoose', { model });
						}}
					/>
				</AnchoredPopover>
			) : null}
		</span>
	);
});

// what the panel lists and takes: the field when the models are many, the groups, the keys
function AgentModelPanel({ modelList, model, choose, close }) {
	const [text, textSet] = useState('');
	const groupList = agentModelGroupListBuild(modelList, text);
	const rowList = groupList.flatMap((group) => group.modelList);
	const [indexActive, indexActiveSet] = useState(() => Math.max(0, rowList.findIndex((one) => one.id === model)));
	const listRef = useRef(null);
	const focusRef = useRef(null);
	const isSearchOffered = modelList.length >= AGENT_MODEL_SEARCH_COUNT_MIN;
	const isGrouped = agentModelProviderCountGet(modelList) > 1;

	// the keys go to the field, or to the list where there is none
	useEffect(() => {
		focusRef.current?.focus({ preventScroll: true });
	}, []);
	// the row highlighted kept in view, by scrolling the list only
	useEffect(() => {
		const list = listRef.current;
		const row = list?.querySelector('[data-active]');
		if (!list || !row) return;
		if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
		else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
	}, [indexActive, text]);

	const keyDownHandle = (event) => {
		if (event.nativeEvent?.isComposing) return;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (rowList.length) indexActiveSet((indexActive + (event.key === 'ArrowDown' ? 1 : -1) + rowList.length) % rowList.length);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			if (rowList[indexActive]) choose(rowList[indexActive].id);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			// first the text typed, then the panel
			if (text) {
				textSet('');
				indexActiveSet(0);
			} else close();
		}
	};
	let index = -1;
	return (
		<div className="ai-agent-model-body" onKeyDown={keyDownHandle}>
			{isSearchOffered ? (
				<label className="doc-search-field ai-agent-model-find">
					<Search size={12} className="doc-search-field-icon" aria-hidden="true" />
					<input
						ref={focusRef}
						className="doc-search-field-input"
						type="search"
						value={text}
						placeholder={w('Find a model')}
						aria-label={w('Find a model by its name, its note or its provider')}
						spellCheck={false}
						autoComplete="off"
						onChange={(event) => {
							textSet(event.target.value);
							indexActiveSet(0);
						}}
					/>
				</label>
			) : null}
			<div
				ref={isSearchOffered ? listRef : (node) => { listRef.current = node; focusRef.current = node; }}
				className="ai-agent-model-list"
				role="listbox"
				aria-label={w('Models')}
				tabIndex={isSearchOffered ? undefined : -1}
			>
				{rowList.length === 0 ? <div className="doc-search-none">{w('No model is named so.')}</div> : null}
				{groupList.map((group) => (
					<div key={group.provider} className="ai-agent-model-group" role="group" aria-label={group.provider || w('Models')}>
						{isGrouped ? <div className="ai-agent-model-group-title">{group.provider || w('Other')}</div> : null}
						{group.modelList.map((one) => {
							index += 1;
							const indexOfRow = index;
							const isChosen = one.id === model;
							return (
								<div
									key={one.id}
									className="doc-search-result ai-agent-model-row"
									role="option"
									aria-selected={isChosen}
									data-active={indexOfRow === indexActive ? '' : undefined}
									title={[agentModelLabelGet(one), one.note, one.keyMode === AGENT_KEY_MODE_CALLER ? w('asked with a key of your own') : ''].filter(Boolean).join('\n')}
									onPointerMove={() => { if (indexOfRow !== indexActive) indexActiveSet(indexOfRow); }}
									// the pointer going down: the focus stays where it is (the field), and the row is chosen
									onPointerDown={(event) => event.preventDefault()}
									onClick={() => choose(one.id)}
								>
									<Check className="ai-agent-model-row-check" size={13} aria-hidden="true" data-shown={isChosen ? '' : undefined} />
									<span className="ai-agent-model-row-text">
										<span className="ai-agent-model-row-label">{agentModelLabelGet(one)}</span>
										{one.note ? <span className="ai-agent-model-row-note">{one.note}</span> : null}
									</span>
									{one.keyMode === AGENT_KEY_MODE_CALLER ? <span className="doc-badge-outline ai-agent-model-row-key">{w('your key')}</span> : null}
								</div>
							);
						})}
					</div>
				))}
			</div>
		</div>
	);
}
