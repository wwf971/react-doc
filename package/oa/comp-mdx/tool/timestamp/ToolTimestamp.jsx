import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { CalendarClock, ChevronDown, CircleHelp, RotateCw, X } from '../../../../../main/frontend/UICommon.js';
import { useCompStateStore } from '../../../../../main/comp-doc/registry/use-comp-state.js';
import { AnchoredPopover } from '../../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { DocMenu, docMenuEntryBuild } from '../../../../../main/comp-doc/edit/DocMenu.jsx';
import { EditActions } from '../../../../../main/comp-doc/edit/EditActions.jsx';
import { EditFloatingPanel } from '../../../../../main/comp-doc/edit/EditFloatingPanel.jsx';
import { ValueMenu } from '../../../../cloud-dev-vis/comp-mdx/card-diagram/DiagramValueControls.jsx';
import { DateView, NumValue, SegmentedControl } from '../../oa-external.js';
import { oaPreferenceGet } from '../../time/oa-config.js';
import { oaTimeFormat, oaTimeSpanCreate, oaZoneText } from '../../time/oa-time.js';
import { OaToolFrame, OaToolOption, OaToolResult, OaToolSection } from '../OaTool.jsx';
import {
	TOOL_TIMESTAMP_UNIT_LIST, TOOL_ZONE_MINUTE_LIST, toolMomentDayText, toolMomentFields, toolMomentIso, toolMomentPageText, toolMomentRelativeText, toolMomentRfc2822,
	toolMomentText, toolTimestampSettingRawBuild, toolTimestampSettingRead, toolTimestampText, toolTimestampUnitOf, toolZoneIanaNameList, toolZoneLabel,
	toolZoneLocalName, toolZoneOffsetAt, toolZoneOffsetOfParts, toolZoneOffsetParts, toolZoneOfKey,
} from './tool-timestamp.js';
import { TOOL_TIMESTAMP_PATTERN_LIST, TOOL_TIMESTAMP_TOKEN_LEGEND } from './tool-timestamp-pattern.js';
import { ToolTimestampStore } from './ToolTimestampStore.js';

// The converter between a time and a unix timestamp (doc/tool-timestamp.md), a tool of oa: a timestamp
// or a time typed (or a day and a clock picked), read, and the moment it is written in every common form,
// each copied by its button. What is typed is never written into the document: it stays while the page
// does (ToolTimestampStore, the component state of the block). What the block keeps is the zone the tool
// is set to (zone: +09 in its yaml): in its mode Zone (the Edit button of the block; a card of a diagram
// being edited keeps it open in place) the zone chosen is the block's, reported as its draft; read, the
// zone chosen is for this view only, and the tool comes back to the block's.
//
//   Type   one field takes either: a number is a timestamp, its unit guessed by its digits (Unit: or
//          chosen); a text is a time, recognized among the common patterns, or read by a pattern written
//          (Pattern). A text read two ways offers each (Read as); what is taken for what it does not say
//          is said under it (no zone written: read in +09), and why a text is not read
//   Pick   a day on the calendar, its hour, minute, second and millisecond dragged, typed or stepped
//   Zone   what a time writing none is read in, and what the moment is shown in (with UTC): this
//          browser's, an offset (hours stepped, then :00, :30 or :45), or a zone by its name
const INPUT_MODE_LIST = Object.freeze([
	{ value: 'type', label: 'Type' },
	{ value: 'pick', label: 'Pick' },
]);
const READ_MODE_LIST = Object.freeze([
	{ value: 'recognize', label: 'Recognize' },
	{ value: 'pattern', label: 'Pattern' },
]);
const UNIT_SEGMENT_LIST = Object.freeze([{ value: 'auto', label: 'Auto' }, ...TOOL_TIMESTAMP_UNIT_LIST.map((unit) => ({ value: unit.id, label: unit.short }))]);
const PICK_CLOCK_LIST = Object.freeze([
	{ part: 'hour', label: 'Hour', max: 23 },
	{ part: 'minute', label: 'Minute', max: 59 },
	{ part: 'second', label: 'Second', max: 59 },
	{ part: 'milli', label: 'Millisecond', max: 999 },
]);
// how a zone is set: this browser's, an offset from UTC, a zone of the database by its name
const ZONE_KIND_LIST = Object.freeze([
	{ value: 'local', label: 'This browser' },
	{ value: 'offset', label: 'Offset' },
	{ value: 'iana', label: 'By name' },
]);
const ZONE_MINUTE_SEGMENT_LIST = TOOL_ZONE_MINUTE_LIST.map((minutes) => ({ value: minutes, label: `:${String(minutes).padStart(2, '0')}` }));
const ZONE_NAME_COMMON_LIST = ['UTC', 'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Kolkata', 'Australia/Adelaide', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles'];

const segmentValueOf = (payload) => payload?.valueSelected ?? payload?.value ?? payload;
const pad = (value) => String(value).padStart(2, '0');

export const ToolTimestamp = observer(function ToolTimestamp({ data = {}, config = {}, onEvent }) {
	const setting = toolTimestampSettingRead(data);
	const store = useCompStateStore(config, 'toolTimestamp', () => new ToolTimestampStore({ zoneKey: setting.zoneKey }));
	const preference = oaPreferenceGet(config);
	const isEdit = config.isEdit === true;
	const isInPlace = config.edit?.isInPlace === true;
	const session = config.edit?.session ?? {};
	const isLocked = session.status === 'submitting';
	const settingRaw = () => toolTimestampSettingRawBuild({ zoneKey: store.zoneKey });
	// the zone of the block: the tool starts at it, comes back to it as the document enters or leaves edit
	// mode, and follows it when it changes (saved, written by a card of a diagram, undone)
	useEffect(() => {
		store.zoneKeySet(setting.zoneKey);
	}, [store, setting.zoneKey, isEdit]);
	// a zone chosen: the block's while its mode is open (the draft of the block, or written at once by
	// the card of a diagram holding it), else for this view only
	const zoneChoose = (zoneKey) => {
		if (isLocked) return;
		store.zoneKeySet(zoneKey);
		if (isEdit) void onEvent?.('editDraftChange', { lang: 'yaml', raw: toolTimestampSettingRawBuild({ zoneKey }) });
	};
	// now, a second at a time: nothing typed shows it, and how far a moment is from it
	useEffect(() => {
		store.nowTick();
		const timer = setInterval(store.nowTick, 1000);
		return () => clearInterval(timer);
	}, [store]);
	const moment = store.moment;
	const zone = store.zone;
	return (
		<OaToolFrame Icon={CalendarClock} title="Time ⇄ Unix timestamp" className="tool-timestamp"
			headEnd={(
				<span className="nodrag nopan" title="Type a timestamp or a time, or pick a day and a clock">
					<SegmentedControl data={{ valueSelected: store.inputMode, segList: INPUT_MODE_LIST }} config={{ widthModeSegment: 'auto' }}
						onEvent={(type, payload) => { if (type === 'valueSelectedChange') store.inputModeSet(segmentValueOf(payload)); }} />
				</span>
			)}>
			{store.inputMode === 'type' ? <ToolTimestampType store={store} /> : <ToolTimestampPick store={store} weekStart={preference.TimeWeekStart} />}
			<ToolTimestampZone store={store} zoneKeySaved={setting.zoneKey} problem={setting.problem} isEdit={isEdit} onChoose={zoneChoose} />
			<OaToolSection label="Unix timestamp">
				{TOOL_TIMESTAMP_UNIT_LIST.map((unit) => (
					<OaToolResult key={unit.id} label={unit.label} value={moment === null ? '' : toolTimestampText(moment, unit.id)}
						isMarked={store.inputMode === 'type' && store.reading?.kind === 'number' && store.reading.unitId === unit.id} />
				))}
			</OaToolSection>
			<ToolTimestampTime moment={moment} zone={zone} nowMs={store.nowMs} clock={preference.TimeClock} />
			{isEdit && !isInPlace ? (
				<EditFloatingPanel label="Time ⇄ Unix timestamp"
					head={<span className="oa-tool-edit-note">Its zone is kept in the block: {toolZoneLabel(toolZoneOfKey(store.zoneKey))}</span>}
					actions={<EditActions status={session.status} message={session.message}
						onSubmit={() => { if (!isLocked) void onEvent?.('editSubmitRequest', { lang: 'yaml', raw: settingRaw() }); }}
						onCancel={() => { if (!isLocked) void onEvent?.('editCancelRequest'); }} />} />
			) : null}
		</OaToolFrame>
	);
});

// typing: the field, how the text is read, what was taken for what it does not say
const ToolTimestampType = observer(function ToolTimestampType({ store }) {
	const { readingList, message } = store.result;
	const reading = store.reading;
	const isNumber = reading?.kind === 'number';
	const noteList = store.isTextEmpty
		? [{ text: 'Nothing typed: the moment now, as it goes.', tone: '' }]
		: message
			? [{ text: message, tone: 'error' }]
			: [...(reading?.warningList ?? []).map((text) => ({ text, tone: 'warning' })), ...(reading?.noteList ?? []).map((text) => ({ text, tone: '' }))];
	const unitReason = store.isTextEmpty ? 'Type a number to choose its unit' : !isNumber && store.readMode === 'pattern' ? 'A pattern reads a time; X and x in it read a timestamp' : !isNumber ? 'The text is not read as a number' : '';
	return (
		<>
			<span className="oa-tool-field-row">
				<input className="oa-tool-field nodrag nopan" value={store.text} spellCheck={false} autoComplete="off"
					placeholder="1796873696, 2026-12-10 12:34, Dec 10 2026 3 PM, 令和8年12月10日"
					aria-label="A unix timestamp or a time" onChange={(event) => store.textSet(event.target.value)} />
				{store.text ? (
					<button type="button" className="oa-card-copy nodrag" title="Clear" aria-label="Clear" onClick={() => store.textSet('')}><X aria-hidden="true" /></button>
				) : <span className="oa-card-copy-slot" />}
			</span>
			<OaToolOption label="Read as" title={readingList.length > 1 ? 'The text reads more than one way: choose one' : ''}>
				{readingList.length ? readingList.map((one) => (
					<button key={one.id} type="button" className="oa-tool-chip nodrag" aria-pressed={one === reading}
						title={one === reading ? 'Read this way' : 'Read it this way'} onClick={() => store.readingChoose(one.id)}>
						{readingList.length > 1 && one.kind === 'number' ? `Timestamp, ${toolTimestampUnitOf(one.unitId)?.short ?? ''}` : one.label}
						{readingList.length > 1 ? <small>{toolMomentText(toolMomentFields(one.ns, store.zone)).replace(/:\d\d(?:\.\d+)? (?=[+-])/, ' ')}</small> : one.unitReason ? <small>{one.unitReason}</small> : null}
					</button>
				)) : <span className="oa-tool-pattern-text">{store.isTextEmpty ? 'now' : '—'}</span>}
			</OaToolOption>
			<div className="oa-tool-note-list" role="status">
				{noteList.map((note, index) => <span key={index} className="oa-tool-note" data-tone={note.tone || undefined}>{note.text}</span>)}
			</div>
			<OaToolOption label="Read by" title="Recognize: the common patterns tried, and a number as a timestamp · Pattern: the pattern you write">
				<span className="nodrag nopan">
					<SegmentedControl data={{ valueSelected: store.readMode, segList: READ_MODE_LIST }} config={{ widthModeSegment: 'auto' }}
						onEvent={(type, payload) => { if (type === 'valueSelectedChange') store.readModeSet(segmentValueOf(payload)); }} />
				</span>
			</OaToolOption>
			<OaToolOption label="Pattern">
				{store.readMode === 'pattern' ? <ToolTimestampPatternField store={store} /> : (
					<>
						<span className="oa-tool-pattern-text">{reading?.pattern || (isNumber ? 'a number: a timestamp' : '—')}</span>
						{reading?.pattern ? (
							<button type="button" className="oa-tool-chip nodrag" title="Read by this pattern, to change it" onClick={() => store.patternTake(reading.pattern)}>Change…</button>
						) : null}
					</>
				)}
			</OaToolOption>
			<OaToolOption label="Unit" title={unitReason || 'What a number typed counts: Auto guesses by its digits (up to 11: seconds, 14: milliseconds, 17: microseconds)'}>
				<span className="nodrag nopan">
					<SegmentedControl data={{ valueSelected: store.unitId, segList: UNIT_SEGMENT_LIST }} config={{ widthModeSegment: 'auto', isDisabled: Boolean(unitReason) }}
						onEvent={(type, payload) => { if (type === 'valueSelectedChange') store.unitIdSet(segmentValueOf(payload)); }} />
				</span>
			</OaToolOption>
		</>
	);
});

// the pattern written: its field, the legend of its letters, the common patterns to start from
const ToolTimestampPatternField = observer(function ToolTimestampPatternField({ store }) {
	const legendButtonRef = useRef(null);
	const commonButtonRef = useRef(null);
	const [isLegendOpen, isLegendOpenSet] = useState(false);
	const [commonPoint, commonPointSet] = useState(null);
	const commonOpen = () => {
		const rect = commonButtonRef.current?.getBoundingClientRect();
		if (rect) commonPointSet({ x: rect.left, y: rect.bottom + 2 });
	};
	return (
		<>
			<span className="oa-tool-field-row is-small">
				<input className="oa-tool-field nodrag nopan" value={store.pattern} spellCheck={false} autoComplete="off" aria-label="The pattern the text is read by"
					placeholder="YYYY-MM-DD HH:mm:ss" onChange={(event) => store.patternSet(event.target.value)} />
				<button ref={legendButtonRef} type="button" className="oa-card-copy nodrag" title="The letters of a pattern" aria-label="The letters of a pattern"
					aria-expanded={isLegendOpen} onClick={() => isLegendOpenSet(!isLegendOpen)}><CircleHelp aria-hidden="true" /></button>
			</span>
			<button ref={commonButtonRef} type="button" className="oa-tool-chip nodrag" aria-haspopup="menu" aria-expanded={Boolean(commonPoint)} onClick={commonOpen}>
				Common<ChevronDown aria-hidden="true" />
			</button>
			{isLegendOpen ? <ToolTimestampLegend anchorRef={legendButtonRef} onClose={() => isLegendOpenSet(false)} /> : null}
			{commonPoint ? (
				<DocMenu point={commonPoint} anchorElement={commonButtonRef.current} minWidth={320}
					itemList={TOOL_TIMESTAMP_PATTERN_LIST.map((one) => docMenuEntryBuild(one.id, null, `${one.label}: ${one.pattern}`, { title: `e.g. ${one.example}` }))}
					onChoose={(id) => { const one = TOOL_TIMESTAMP_PATTERN_LIST.find((preset) => preset.id === id); if (one) store.patternSet(one.pattern); commonPointSet(null); }}
					onClose={() => commonPointSet(null)} />
			) : null}
		</>
	);
});

// the letters a pattern is written with, under the ? beside it; a pointer going down elsewhere or Escape
// closes it
function ToolTimestampLegend({ anchorRef, onClose }) {
	const ref = useRef(null);
	useEffect(() => {
		const pointerDown = (event) => {
			if (ref.current?.contains(event.target) || anchorRef.current?.contains(event.target)) return;
			onClose();
		};
		const keyDown = (event) => { if (event.key === 'Escape') onClose(); };
		document.addEventListener('pointerdown', pointerDown, true);
		document.addEventListener('keydown', keyDown, true);
		return () => {
			document.removeEventListener('pointerdown', pointerDown, true);
			document.removeEventListener('keydown', keyDown, true);
		};
	}, [anchorRef, onClose]);
	return (
		<AnchoredPopover anchorRef={anchorRef} isTracked className="oa-tool-legend doc-edit-popup nodrag nopan">
			<div ref={ref} role="dialog" aria-label="The letters of a pattern">
				<div className="oa-tool-legend-grid not-prose">
					{TOOL_TIMESTAMP_TOKEN_LEGEND.map((one) => [
						<span key={`${one.token}-token`} className="oa-tool-legend-token">{one.token}</span>,
						<span key={`${one.token}-label`} className="oa-tool-legend-label">{one.label}</span>,
					])}
				</div>
			</div>
		</AnchoredPopover>
	);
}

// picking: a day on the calendar, its clock, now
const ToolTimestampPick = observer(function ToolTimestampPick({ store, weekStart }) {
	const dateObj = store.pickDate ? { year: Number(store.pickDate.slice(0, 4)), month: Number(store.pickDate.slice(5, 7)), day: Number(store.pickDate.slice(8, 10)) } : null;
	const clockValueOf = { hour: store.pickHour, minute: store.pickMinute, second: store.pickSecond, milli: store.pickMilli };
	return (
		<div className="oa-tool-pick">
			<span className="nodrag nopan">
				<DateView
					data={{ visibleYear: store.visibleYear, visibleMonth: store.visibleMonth, selectionMode: 'single', firstDayOfWeek: weekStart === 'sunday' ? 'sunday' : 'monday', selectedDates: dateObj ? [dateObj] : [] }}
					onDataChangeRequest={(type, params) => {
						if (type === 'navigate-month') store.monthMove(params.monthDelta);
						if (type === 'selection-change' && params.clickedDate) store.pickDateSet(`${String(params.clickedDate.year).padStart(4, '0')}-${pad(params.clickedDate.month)}-${pad(params.clickedDate.day)}`);
					}} />
			</span>
			<div className="oa-tool-pick-side">
				{PICK_CLOCK_LIST.map((one) => (
					<OaToolOption key={one.part} label={one.label}>
						<span className="nodrag nopan">
							<NumValue data={{ value: clockValueOf[one.part] }} config={{ min: 0, max: one.max, step: 1, align: 'right' }}
								onEvent={(type, data) => { if (type === 'valueChangeAttempt') store.pickClockSet(one.part, data.value); }} />
						</span>
					</OaToolOption>
				))}
				<OaToolOption label="">
					<button type="button" className="oa-tool-chip nodrag" onClick={store.pickNow}>Now</button>
				</OaToolOption>
			</div>
		</div>
	);
});

// The zone, set in two rows of one height whatever is chosen: how it is set (this browser's, an offset,
// a name), then the zone itself: an offset by its hours (dragged, typed or stepped, -12 to +14) and the
// minutes after them (:00, :30 for India or Adelaide, :45 for Nepal), or a name of the database
// (searched: its summer time followed). Read, a zone chosen other than the block's says which the block
// keeps, and goes back to it.
const ToolTimestampZone = observer(function ToolTimestampZone({ store, zoneKeySaved, problem, isEdit, onChoose }) {
	const zone = toolZoneOfKey(store.zoneKey) ?? { kind: 'local' };
	const offsetNow = toolZoneOffsetAt(zone, store.nowMs);
	const kindChoose = (kind) => {
		if (kind === zone.kind) return;
		if (kind === 'local') onChoose('local');
		if (kind === 'offset') onChoose(oaZoneText(offsetNow));
		if (kind === 'iana') onChoose(toolZoneLocalName() || 'UTC');
	};
	const parts = toolZoneOffsetParts(zone.kind === 'offset' ? zone.minutes : offsetNow);
	const isDiffering = !isEdit && store.zoneKey !== zoneKeySaved;
	const savedLabel = toolZoneLabel(toolZoneOfKey(zoneKeySaved));
	const titleOf = isEdit ? 'The zone the block is set to: kept in the document' : `For this view; the block is set to ${savedLabel} (Edit the block to set it)`;
	return (
		<>
			<OaToolOption label="Zone" title={titleOf}>
				{isDiffering ? (
					<button type="button" className="oa-tool-chip nodrag" title={`Back to the zone the block is set to: ${savedLabel}`} onClick={() => onChoose(zoneKeySaved)}>
						<RotateCw aria-hidden="true" />{zoneKeySaved === 'local' ? 'This browser' : zoneKeySaved}
					</button>
				) : null}
				<span className="nodrag nopan">
					<SegmentedControl data={{ valueSelected: zone.kind, segList: ZONE_KIND_LIST }} config={{ widthModeSegment: 'auto' }}
						onEvent={(type, payload) => { if (type === 'valueSelectedChange') kindChoose(segmentValueOf(payload)); }} />
				</span>
			</OaToolOption>
			{zone.kind === 'offset' ? (
				<OaToolOption label="Offset from UTC" title="Hours from UTC, an hour at a time, then the minutes after them">
					<span className="nodrag nopan">
						<NumValue data={{ value: parts.hours }} config={{ min: -12, max: 14, step: 1, align: 'right', unitText: 'h' }}
							onEvent={(type, payload) => { if (type === 'valueChangeAttempt') onChoose(oaZoneText(toolZoneOffsetOfParts(payload.value, parts.minutes, parts.sign))); }} />
					</span>
					<span className="nodrag nopan">
						<SegmentedControl data={{ valueSelected: parts.minutes, segList: ZONE_MINUTE_SEGMENT_LIST }} config={{ widthModeSegment: 'auto' }}
							onEvent={(type, payload) => { if (type === 'valueSelectedChange') onChoose(oaZoneText(toolZoneOffsetOfParts(parts.hours, segmentValueOf(payload), parts.sign))); }} />
					</span>
					<strong className="oa-tool-zone-text">{oaZoneText(zone.minutes)}</strong>
				</OaToolOption>
			) : zone.kind === 'iana' ? (
				<OaToolOption label="Name" title="A zone of the time zone database: its offset at each moment, summer time followed">
					<ValueMenu label="The zone" value={zone.name} values={toolZoneIanaNameList()} commonList={ZONE_NAME_COMMON_LIST} isSearchable onChange={onChoose} />
					<span className="oa-tool-pattern-text">now {oaZoneText(offsetNow)}</span>
				</OaToolOption>
			) : (
				<OaToolOption label="This browser">
					<span className="oa-tool-pattern-text">{problem || `${toolZoneLocalName() || 'its zone'}, now ${oaZoneText(offsetNow)}`}</span>
				</OaToolOption>
			)}
		</>
	);
});

// the moment as a time: in the zone, in UTC, in the common forms, how far from now
function ToolTimestampTime({ moment, zone, nowMs, clock }) {
	const fields = moment === null ? null : toolMomentFields(moment, zone);
	const fieldsUtc = moment === null ? null : toolMomentFields(moment, { kind: 'offset', minutes: 0 });
	const words = fields ? oaTimeFormat(oaTimeSpanCreate({ granularity: 'minute', date: `${String(fields.year).padStart(4, '0')}-${pad(fields.month)}-${pad(fields.day)}`, start: fields.hour * 60 + fields.minute, zone: fields.offset }), { layout: 'long', clock }) : '';
	return (
		<OaToolSection label="Time">
			<OaToolResult label={zone.kind === 'local' ? 'Here' : 'In the zone'} title={toolZoneLabel(zone)} value={fields ? toolMomentText(fields) : ''} />
			<OaToolResult label="UTC" value={fieldsUtc ? toolMomentText(fieldsUtc) : ''} />
			<OaToolResult label="ISO 8601" value={fields ? toolMomentIso(fields) : ''} />
			<OaToolResult label="ISO 8601, UTC" value={fieldsUtc ? toolMomentIso(fieldsUtc) : ''} />
			<OaToolResult label="RFC 2822" value={fields ? toolMomentRfc2822(fields) : ''} />
			<OaToolResult label="react-doc" title="How react-doc names a moment: to the hundredth of a second, the zone in whole hours" value={fields ? toolMomentPageText(fields) : ''} />
			<OaToolResult label="In words" value={words} />
			<OaToolResult label="From now" value={moment === null ? '' : toolMomentRelativeText(moment, nowMs)} />
			<OaToolResult label="Day" value={fields ? toolMomentDayText(fields) : ''} />
		</OaToolSection>
	);
}
