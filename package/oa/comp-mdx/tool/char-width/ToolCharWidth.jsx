import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ALargeSmall, ArrowRightLeft, X } from '../../../../../main/frontend/UICommon.js';
import { useCompStateStore } from '../../../../../main/comp-doc/registry/use-comp-state.js';
import { AnchoredPopover } from '../../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { OaCardCopy } from '../../oa-card/OaCard.jsx';
import { SegmentedControl } from '../../oa-external.js';
import { OaToolFrame, OaToolOption, OaToolSection } from '../OaTool.jsx';
import {
	TOOL_CHAR_WIDTH_DIRECTION_LIST, TOOL_CHAR_WIDTH_GROUP_LIST, TOOL_CHAR_WIDTH_UNICODE_VERSION, toolCharWidthGroupOf, toolCharWidthPairList, toolCharWidthSummary,
} from './tool-char-width.js';
import { ToolCharWidthStore } from './ToolCharWidthStore.js';

// The converter between 全角 and 半角 (doc/tool-char-width.md), a tool of oa: a text written to full width
// or to half width, by the groups of pairs switched on (each chip shows what it does in the direction
// chosen), the squares (㍼ 昭和, ㌔ キロ) kept, unfolded or joined; the result with every character changed
// marked (its hover says what it was), copied whole, or taken as the text to go back the other way.
// Nothing of it is written into the document (ToolCharWidthStore, the component state of the block).
const DIRECTION_SEGMENT_LIST = TOOL_CHAR_WIDTH_DIRECTION_LIST.map((one) => ({ value: one.id, label: one.label }));
const SQUARE_SEGMENT_LIST_BY_GROUP = Object.freeze({
	era: [{ value: 'keep', label: 'Keep' }, { value: 'unfold', label: '㍼ → 昭和' }, { value: 'join', label: '昭和 → ㍼' }],
	square: [{ value: 'keep', label: 'Keep' }, { value: 'unfold', label: '㌔ → キロ' }, { value: 'join', label: 'キロ → ㌔' }],
});

const segmentValueOf = (payload) => payload?.valueSelected ?? payload?.value ?? payload;

export const ToolCharWidth = observer(function ToolCharWidth({ config = {} }) {
	const store = useCompStateStore(config, 'toolCharWidth', () => new ToolCharWidthStore());
	const result = store.result;
	const noteList = [];
	if (store.text) noteList.push({ text: toolCharWidthSummary(result), tone: '' });
	if (result.keptList.length) noteList.push({ text: `${result.keptList.join(' ')}: no half-width form, kept`, tone: '' });
	if (store.setting.modeByGroup.square === 'join') noteList.push({ text: 'A word joins inside a longer one too: トンネル → ㌧ネル', tone: 'warning' });
	return (
		<OaToolFrame Icon={ALargeSmall} title="全角 ⇄ 半角" className="tool-char-width"
			headEnd={(
				<span className="nodrag nopan" title="To full width (全角) or to half width (半角)">
					<SegmentedControl data={{ valueSelected: store.direction, segList: DIRECTION_SEGMENT_LIST }} config={{ widthModeSegment: 'auto' }}
						onEvent={(type, payload) => { if (type === 'valueSelectedChange') store.directionSet(segmentValueOf(payload)); }} />
				</span>
			)}>
			<span className="oa-tool-text-box">
				<textarea className="oa-tool-text nodrag nopan" value={store.text} spellCheck={false} rows={3} aria-label="The text to convert"
					placeholder="ﾃｷｽﾄ、ＡＢＣ１２３、昭和（株）、㌔…" onChange={(event) => store.textSet(event.target.value)} />
				{store.text ? (
					<button type="button" className="oa-card-copy nodrag" title="Clear" aria-label="Clear" onClick={() => store.textSet('')}><X aria-hidden="true" /></button>
				) : null}
			</span>
			<OaToolOption label="Pairs">
				{store.groupToggleList.map((group) => <ToolCharWidthGroupChip key={group.id} store={store} group={group} />)}
				<ToolCharWidthPairListButton />
			</OaToolOption>
			{['era', 'square'].map((groupId) => (
				<OaToolOption key={groupId} label={toolCharWidthGroupOf(groupId).label}>
					<span className="nodrag nopan">
						<SegmentedControl data={{ valueSelected: store.setting.modeByGroup[groupId] ?? 'keep', segList: SQUARE_SEGMENT_LIST_BY_GROUP[groupId] }} config={{ widthModeSegment: 'auto' }}
							onEvent={(type, payload) => { if (type === 'valueSelectedChange') store.squareModeSet(groupId, segmentValueOf(payload)); }} />
					</span>
				</OaToolOption>
			))}
			<OaToolSection label="Result" headEnd={(
				<>
					<button type="button" className="oa-tool-chip nodrag" disabled={!result.text} title="Take the result as the text, and write it the other way"
						onClick={store.resultTake}><ArrowRightLeft aria-hidden="true" />Use as the text</button>
					{result.text ? <OaCardCopy text={result.text} label="Copy the result" /> : <span className="oa-card-copy-slot" />}
				</>
			)}>
				<div className="oa-tool-text is-result" role="status" aria-label="The text converted">
					{result.text ? result.segmentList.map((segment, index) => (segment.from === undefined ? segment.text : (
						<mark key={index} className="oa-tool-mark" title={`${segment.from} → ${segment.text} (${toolCharWidthGroupOf(segment.groupId)?.label.toLowerCase()})`}>{segment.text}</mark>
					))) : <span className="oa-tool-text-empty">The text, written {store.direction === 'full' ? 'to full width' : 'to half width'}, with every character changed marked.</span>}
				</div>
				<div className="oa-tool-note-list">
					{noteList.map((note, index) => <span key={index} className="oa-tool-note" data-tone={note.tone || undefined}>{note.text}</span>)}
				</div>
			</OaToolSection>
		</OaToolFrame>
	);
});

// a group switched on or off, saying what it does in the direction chosen (A → Ａ, Ａ → A)
const ToolCharWidthGroupChip = observer(function ToolCharWidthGroupChip({ store, group }) {
	const [fullForm, halfForm] = group.example;
	const example = group.kind === 'unfold' ? '① → 1, ㎏ → kg' : store.direction === 'full' ? `${halfForm} → ${fullForm}` : `${fullForm} → ${halfForm}`;
	const isOn = store.isGroupOn(group.id);
	return (
		<button type="button" className="oa-tool-chip nodrag" aria-pressed={isOn} title={`${isOn ? 'Written' : 'Not written'}: ${group.label.toLowerCase()} (${toolCharWidthPairList(group.id).length || 'every'} pair${toolCharWidthPairList(group.id).length === 1 ? '' : 's'}); click to ${isOn ? 'leave them' : 'write them'}`}
			onClick={() => store.groupToggle(group.id)}>
			{group.label}<small>{example}</small>
		</button>
	);
});

// every pair the converter knows, group by group, in a popover under the button
function ToolCharWidthPairListButton() {
	const buttonRef = useRef(null);
	const popoverRef = useRef(null);
	const [isOpen, isOpenSet] = useState(false);
	useEffect(() => {
		if (!isOpen) return undefined;
		const pointerDown = (event) => {
			if (popoverRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
			isOpenSet(false);
		};
		const keyDown = (event) => { if (event.key === 'Escape') isOpenSet(false); };
		document.addEventListener('pointerdown', pointerDown, true);
		document.addEventListener('keydown', keyDown, true);
		return () => {
			document.removeEventListener('pointerdown', pointerDown, true);
			document.removeEventListener('keydown', keyDown, true);
		};
	}, [isOpen]);
	return (
		<>
			<button ref={buttonRef} type="button" className="oa-tool-chip nodrag" aria-expanded={isOpen} onClick={() => isOpenSet(!isOpen)}>All pairs…</button>
			{isOpen ? (
				<AnchoredPopover anchorRef={buttonRef} isTracked className="oa-tool-legend is-pair-list doc-edit-popup nodrag nopan">
					<div ref={popoverRef} role="dialog" aria-label="Every pair of 全角 and 半角" className="not-prose">
						{TOOL_CHAR_WIDTH_GROUP_LIST.filter((group) => toolCharWidthPairList(group.id).length).map((group) => (
							<div key={group.id} className="oa-tool-pair-group">
								<span className="oa-tool-pair-group-label">{group.label}<small>{toolCharWidthPairList(group.id).length} pairs</small></span>
								<span className="oa-tool-pair-list">
									{toolCharWidthPairList(group.id).map(([first, second]) => (
										<span key={first} className="oa-tool-pair">{pairShown(first)}<small>{pairShown(second)}</small></span>
									))}
								</span>
							</div>
						))}
						<p className="oa-tool-note">From Unicode {TOOL_CHAR_WIDTH_UNICODE_VERSION}. Hiragana has no half-width form: written to half width, it is the half-width katakana (が → ｶﾞ).</p>
					</div>
				</AnchoredPopover>
			) : null}
		</>
	);
}

// a character that cannot be seen (a space) by its name
function pairShown(text) {
	if (text === '　') return '全角スペース';
	if (text === ' ') return 'space';
	if (text === 'ㅤ' || text === 'ﾠ') return 'Hangul filler';
	return text;
}
