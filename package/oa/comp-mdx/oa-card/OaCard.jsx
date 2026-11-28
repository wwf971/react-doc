import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ExternalLink, MapPin, Plus, TriangleAlert, UserRound, Users } from '../../../../main/frontend/UICommon.js';
import { CellValue } from '../../../../main/comp-doc/cell/CellValue.jsx';
import { EditButtonGroup } from '../../../../main/comp-doc/edit/EditButtonGroup.jsx';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { DocEditBlockFloatContext } from '../../../../main/comp-doc/edit/DocEditDocContext.js';
import { OaStatus } from '../status/OaStatus.jsx';
import { oaCardEntryListOf, oaCardListOf, oaCardTimeShownOf, oaCardValueIsSet } from './oa-card-data.js';
import './OaCard.css';

// The look every card of the package shares (doc/README.md#how-a-card-is-made): a tile with the mark
// of the kind, beside it the title with the button joining it, under the title the lines of the kind;
// the description, when written, under them across the card. One face, the sans-serif of the page,
// for every value (a time, a number, a passcode): figures in tabular digits, never a monospace face.
// Sized in em: in a document at the size of its text, in a card of a card diagram at the size of the
// cards around it (--doc-card-font-size, given by the card holding it).
//
//   kind         its data-kind (reservation, instance, course, event): what its css may tell apart
//   tone         the accent of the mark and of Join: zoom (the blue of Zoom), teams, googleMeet, meeting,
//                course, event
//   Icon         the mark of the kind; isMarkLogo: a brand's mark in its own colors (a white tile)
//   familyLabelList   where the kind stands in its hierarchy, over the title (Meeting › Instance): the
//                service is the mark, so the card reads Meeting, Instance, Zoom from its words and its mark
//   title        what stands as the title: a text, or the field typing it
//   joinUrl      the link of Join; none, no button. It does nothing while the card is edited
//   status       what stands beside the title as its status (OaStatus), or nothing
//   description  what stands as the description, or nothing
//   children     the lines of the kind
//   edit         while it is edited (OaCardEdit.jsx), what only editing draws, floating: nothing moves
//                  add    { title, open(event), isMenuOpen, isAlways }: the + of a card edited in place
//                         (a card of a diagram, of a timetable), the values not written yet. Outside the
//                         card, never over its words: in the row over the top edge of a card of a diagram
//                         (where the card holding it floats what is its component's, after the group of
//                         the card), else over its top edge at its right end. Shown the whole
//                         time (isAlways: the card alone, or the card selected in a diagram), else while
//                         the card is worked with (the pointer on it, something in it focused) or its
//                         menu is open. (A card edited in a block of a document has it in the bar of the
//                         block: OaCardEdit.jsx)
//                  link   { isOpen, open(), field }: Join a button typing the link, in a field floating
//                         under it (under the title when there is no Join yet)
export function OaCard({ kind, tone = 'zoom', Icon, isMarkLogo = false, familyLabelList = null, title, joinUrl = '', isEditing = false, status = null, description = null, children, edit = null }) {
	const cardRef = useRef(null);
	const joinRef = useRef(null);
	const titleRowRef = useRef(null);
	const link = edit?.link;
	const worked = useCardWorked(Boolean(edit?.add));
	const floatElement = useContext(DocEditBlockFloatContext);
	const addGroup = edit?.add ? <EditButtonGroup actionList={[{ id: 'add', Icon: Plus, title: edit.add.title, act: edit.add.open }]} ariaLabel="Add a value" /> : null;
	const isAddShown = Boolean(edit?.add) && (edit.add.isAlways || worked.isWorked || edit.add.isMenuOpen);
	return (
		<div ref={cardRef} className="oa-card not-prose" data-kind={kind} data-tone={tone} data-editing={isEditing ? '' : undefined} {...worked.handlers}>
			<div className="oa-card-head">
				<span className={`oa-card-tile${isMarkLogo ? ' is-logo' : ''}`} aria-hidden="true"><Icon /></span>
				<div className="oa-card-main">
					{familyLabelList?.length ? (
						<span className="oa-card-family">
							{familyLabelList.map((label, index) => <span key={label}>{index ? <span className="oa-card-family-rule" aria-hidden="true">›</span> : null}{label}</span>)}
						</span>
					) : null}
					<div ref={titleRowRef} className="oa-card-title-row">
						<span className="oa-card-title">{title}</span>
						{status}
						{joinUrl && link ? (
							<button ref={joinRef} type="button" className="oa-card-join nodrag" title={`The link: ${joinUrl}. A click types it`}
								onClick={(event) => { event.stopPropagation(); link.open(); }}>
								Join<ExternalLink aria-hidden="true" />
							</button>
						) : joinUrl ? (
							<a className="oa-card-join" href={joinUrl} target="_blank" rel="noopener noreferrer" title={joinUrl}
								tabIndex={isEditing ? -1 : undefined} aria-disabled={isEditing || undefined}>
								Join<ExternalLink aria-hidden="true" />
							</a>
						) : null}
					</div>
					{children}
				</div>
			</div>
			{description ? <div className="oa-card-description">{description}</div> : null}
			{link?.isOpen ? (
				<AnchoredPopover anchorRef={joinUrl ? joinRef : titleRowRef} isTracked isShownFirst className="oa-card-link-popover nodrag nopan">
					<span className="oa-card-link-name">Link</span>
					{link.field}
				</AnchoredPopover>
			) : null}
			{isAddShown && floatElement ? createPortal(<span className="oa-card-add doc-edit-popup">{addGroup}</span>, floatElement) : null}
			{isAddShown && !floatElement ? (
				<AnchoredPopover anchorRef={cardRef} placement="over-end" isTracked className="oa-card-add doc-edit-popup nodrag nopan">
					{addGroup}
				</AnchoredPopover>
			) : null}
		</div>
	);
}

// whether a card is worked with: the pointer on it (kept a moment after it leaves, so it can reach
// what floats outside the card), or something in it focused
function useCardWorked(isWatched) {
	const [isHovered, isHoveredSet] = useState(false);
	const [isFocused, isFocusedSet] = useState(false);
	const timerRef = useRef(0);
	useEffect(() => () => clearTimeout(timerRef.current), []);
	if (!isWatched) return { isWorked: false, handlers: {} };
	return {
		isWorked: isHovered || isFocused,
		handlers: {
			onPointerEnter: () => { clearTimeout(timerRef.current); isHoveredSet(true); },
			onPointerLeave: () => { clearTimeout(timerRef.current); timerRef.current = setTimeout(() => isHoveredSet(false), 400); },
			onFocus: () => isFocusedSet(true),
			onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) isFocusedSet(false); },
		},
	};
}

// the line of a card's time: the time in its format (or the field typing it), how long it is, and,
// for a time that cannot be read, a mark saying why (it is shown as written)
//   shown        { text, lengthText, message } (oa-card-data.js: oaCardTimeShownOf)
//   field        what stands in the place of the time while it is edited, else nothing
//   isShown      whether the time stands at all (written, or just added)
export function OaCardTime({ shown, field = null, isShown = true, children = null }) {
	if (!isShown && !children) return null;
	return (
		<div className="oa-card-line">
			{isShown ? (
				<span className="oa-card-when" title={shown.rangeText && !field ? `${shown.text}: ${shown.rangeText}` : undefined}>
					{shown.message && !field ? <span className="oa-card-warning" title={`Not read as a time: ${shown.message}`}><TriangleAlert aria-hidden="true" /></span> : null}
					{field ?? shown.text}
				</span>
			) : null}
			{isShown && shown.lengthText ? <span className="oa-card-length">{shown.lengthText}</span> : null}
			{children}
		</div>
	);
}

// a line of a value with its mark: who (people), where (place). isShown: whether it stands (written, or
// just added); field: what stands in its place while it is edited, else the text
export function OaCardValueLine({ Icon, text, field = null, isShown = true, className = '' }) {
	if (!isShown) return null;
	return (
		<div className={`oa-card-line${className ? ` ${className}` : ''}`}>
			<span className="oa-card-person"><Icon aria-hidden="true" />{field ?? text}</span>
		</div>
	);
}

// the entries of a list as read (people): one chip each, as they are edited (OaCardEdit.jsx: listRender)
export function OaCardChipList({ nameList }) {
	return (
		<span className="oa-card-chip-list">
			{nameList.map((name, index) => <span key={`${index}-${name}`} className="oa-card-chip">{name}</span>)}
		</span>
	);
}

export const OaCardPeopleIcon = Users;
export const OaCardPlaceIcon = MapPin;

// which values of a card stand: those written (edit.isShown while it is edited: just added too)
export function oaCardIsShownOf(card, edit) {
	return edit?.isShown ?? ((id) => oaCardValueIsSet(card[id]));
}

// what stands beside the title for the status of a card of a kind with one: the pill, editable while
// the card is (valueRender), else read; nothing when it has no change yet
export function oaCardStatusDrawn({ kind, card, valueRender, isShown }) {
	const field = kind.fieldList.find((one) => one.kind === 'status');
	if (!field || !isShown(field.id)) return null;
	return valueRender ? valueRender(field.id) : <OaStatus history={card[field.id]} statusList={field.statusList} />;
}

// the lines of the people and the place of an event, as they stand
export function OaCardEventLines({ kind, card, valueRender, isShown }) {
	const has = (id) => kind.fieldList.some((field) => field.id === id);
	return (
		<>
			{has('people') ? <OaCardValueLine Icon={Users} text={<OaCardChipList nameList={oaCardListOf(card.people)} />} isShown={isShown('people')} field={valueRender ? valueRender('people') : null} /> : null}
			{has('place') ? <OaCardValueLine Icon={MapPin} text={card.place} isShown={isShown('place')} field={valueRender ? valueRender('place') : null} /> : null}
		</>
	);
}

// ---------- the entries (oa-card-data.js: a card is its entries) ----------

const OA_CARD_LINE_ICON_BY_NAME = { people: Users, place: MapPin, teacher: UserRound };

// a link as a card shows it: its address without the scheme, the end cut by the card (css)
const oaCardLinkTextOf = (url) => String(url ?? '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');

// what a button copies of a value: a number its digits (812 3456 7890 typed as 81234567890), else as written
const oaCardCopyTextOf = (field, value) => (field?.id === 'meetingId' ? String(value).replace(/\D/g, '') || String(value) : String(value));

// The entries of a card, in their order: the time (its line), a mark and a value across the card (who,
// where), a label and its value at the right of its row (a number, a passcode, a link, an entry of its
// own: main/diagram-design-design.md principle 14), each as its field says (oa-card-data.js: row). One
// grid, so the labels of the rows stand in one column. Read, an entry with no text is not drawn; edited,
// every entry stands, its value typed where it stands (valueRender for a standard one, entry.valueRender
// and entry.keyRender for one of its own), and the editor gives each row what it does with it:
//   entry      { keyRender(entry, label), valueRender(entry), rowPropsOf(entry, index), dropIndex, rowEndOf(entry) }
//              rowPropsOf: what the row element takes (its handlers, its data-entry-key); dropIndex: where
//              a row dragged would go (a line drawn before that row, after the last at its length)
export function OaCardEntryList({ kind, card, preference, isShown, valueRender = null, entry: entryEdit = null }) {
	const fieldById = Object.fromEntries(kind.fieldList.map((field) => [field.id, field]));
	const valueOf = (entry) => (entry.fieldId ? card[entry.fieldId] : entry.value);
	const entryList = oaCardEntryListOf(kind, card, isShown).filter((entry) => entryEdit || oaCardValueIsSet(valueOf(entry)));
	if (!entryList.length && !entryEdit) return null;
	// a row copied somewhere: every label and value keeps the copy button's slot, so their values end at one edge
	const isCopiedOf = (entry) => Boolean(entry.fieldId && fieldById[entry.fieldId]?.isCopied && oaCardValueIsSet(valueOf(entry)));
	const hasCopy = entryList.some(isCopiedOf);
	const drop = (index) => (entryEdit && entryEdit.dropIndex === index ? <div key={`drop-${index}`} className="oa-card-entry-drop" aria-hidden="true" /> : null);
	return (
		<div className="oa-card-entry-list">
			{entryList.map((entry, index) => {
				const field = entry.fieldId ? fieldById[entry.fieldId] : null;
				const row = field?.row ?? 'pair';
				const rowProps = entryEdit?.rowPropsOf?.(entry, index) ?? {};
				const value = valueOf(entry);
				let content;
				if (row === 'time') {
					const shown = oaCardTimeShownOf(card, preference);
					content = (
						<>
							<span className="oa-card-when" title={shown.rangeText && !valueRender ? `${shown.text}: ${shown.rangeText}` : undefined}>
								{shown.message && !valueRender ? <span className="oa-card-warning" title={`Not read as a time: ${shown.message}`}><TriangleAlert aria-hidden="true" /></span> : null}
								{valueRender ? valueRender(field.id) : shown.text}
							</span>
							{shown.lengthText ? <span className="oa-card-length">{shown.lengthText}</span> : null}
						</>
					);
				} else if (row === 'line') {
					const Icon = OA_CARD_LINE_ICON_BY_NAME[field.iconName] ?? Users;
					content = <span className="oa-card-person"><Icon aria-hidden="true" />{valueRender ? valueRender(field.id) : field.kind === 'list' ? <OaCardChipList nameList={oaCardListOf(value)} /> : value}</span>;
				} else {
					// its name as written (ID, パスコード), the field's label for a key that is the field's id; a key
					// written as a program writes one (meetingId, kept from a card of another kind) with its words apart
					const label = field && entry.key === field.id ? field.label : entry.key.replace(/([a-z])([A-Z])/g, '$1 $2');
					const shownValue = field ? kind.normalizeMore?.(field.id, String(value ?? '')) ?? String(value ?? '') : String(value ?? '');
					const valueDrawn = field
						? (valueRender ? valueRender(field.id) : field.display === 'link' ? <a className="oa-card-entry-link" href={shownValue} target="_blank" rel="noopener noreferrer" title={shownValue} onClick={(event) => event.stopPropagation()}>{oaCardLinkTextOf(shownValue)}</a> : <span className="oa-card-code">{shownValue}</span>)
						: (entryEdit ? entryEdit.valueRender(entry) : <span className="oa-card-code">{shownValue}</span>);
					content = (
						<>
							<span className="oa-card-entry-key">{entryEdit ? entryEdit.keyRender(entry, label) : label}</span>
							<span className="oa-card-entry-value">
								{valueDrawn}
								{isCopiedOf(entry) ? <OaCardCopy text={oaCardCopyTextOf(field, shownValue)} label={`Copy the ${label.toLowerCase()}`} /> : hasCopy ? <span className="oa-card-copy-slot" aria-hidden="true" /> : null}
							</span>
						</>
					);
				}
				return [
					drop(index),
					<div key={`entry-${entry.key}`} className="oa-card-entry" data-row={row} data-entry-index={index} {...rowProps}>
						{content}
						{entryEdit?.rowEndOf?.(entry, index) ?? null}
					</div>,
				];
			})}
			{drop(entryList.length)}
		</div>
	);
}

// Every card of the package drawn from its kind (doc/README.md#how-a-card-is-made): its mark, where it
// stands in its hierarchy, its title, its status, Join (kind.joinUrlOf), its entries, its description.
// valueRender(id): what stands in the place of a value while it is edited (OaCardEdit.jsx); edit: what
// editing adds (OaCard, OaCardEntryList). mark: { Mark, isLogo } (a brand's mark in its own colors)
export function OaCardKindRender({ kind, mark, card, valueRender, cellText, preference, isEditing = false, edit = null }) {
	const isShown = oaCardIsShownOf(card, edit);
	return (
		<OaCard kind={kind.name} tone={kind.tone ?? 'event'} Icon={mark.Mark} isMarkLogo={mark.isLogo === true} familyLabelList={kind.familyLabelList ?? null}
			isEditing={isEditing} joinUrl={kind.joinUrlOf?.(card) ?? ''} edit={edit}
			title={valueRender ? valueRender('title') : card.title || kind.titleDefault || kind.label}
			status={oaCardStatusDrawn({ kind, card, valueRender, isShown })}
			description={isShown('description') ? (valueRender ? valueRender('description') : <CellValue cell={cellText} text={card.description} />) : null}>
			<OaCardEntryList kind={kind} card={card} preference={preference} isShown={isShown} valueRender={valueRender} entry={edit?.entry ?? null} />
		</OaCard>
	);
}

// a value to type in the app, with the button copying it
export function OaCardCopy({ text, label }) {
	const [isCopied, isCopiedSet] = useState(false);
	const copy = async (event) => {
		event.stopPropagation();
		try {
			await navigator.clipboard.writeText(text);
			isCopiedSet(true);
			setTimeout(() => isCopiedSet(false), 1200);
		} catch {
			// a page without the clipboard: nothing to say, the value is there to select
		}
	};
	return (
		<button type="button" className="oa-card-copy nodrag" title={label} aria-label={label} onClick={copy}>
			{isCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
		</button>
	);
}
