import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { observer } from 'mobx-react-lite';
import { ArrowDown, ArrowUp, Trash2, X } from '../../../../main/frontend/UICommon.js';
import { useDocStores } from '../../../../main/frontend/src/store/context.js';
import { cardModelBuild } from './DiagramEditCardModel.js';
import { CheckValue, TextValue, ValueMenu } from './DiagramValueControls.jsx';
import { DiagramColorValue } from './DiagramColorValue.jsx';

// The edit card of the visual editor: the settings of the principal of the
// path (a card, or a line by itself), beside it, as a popup of the edit
// layer (doc-edit-popup), so a click in it is not a click outside the
// editor. From top to bottom: the title, the tabs, the path bar (the host's
// PathBar), and the view of the active tab (DiagramEditCardModel.js): the
// detail of one thing, drawn with the host's PropEditor, or the list of a
// collection, drawn with the PropEditor's draggable items (a drag handle
// and a remove button before every item). A plain form stands in when the
// host injects no PropEditor.
//
// The card stands beside the whole principal (a node; a line: beside its
// label, where it was clicked), never beside the row or cell within it,
// and its top edge is computed from the principal alone:
// the card grows and shrinks downward as its content changes, and never
// moves while the author works in it (../power-platform/comp-diagram-er.md#diagram-er-edit).
// A card of values alone (a draft whose structure is given: DiagramEditCardModel.js) has no
// tabs and no path: its title, a rule, then what may be changed.
//
// card: a card of a focus that is not of the path (a feature of the editor: node-registry.js), as
// { model, anchorRectGet(), close() }: the same component beside another principal.
// headActionList: buttons of its head before the close button, [{ id, label, Icon, act }] (a
// feature of the editor offering to dock the card in a place of its own)
//
// Where it stands is followed at every frame (a pan, a label dragged along its line, a card moved)
// and written on its element, never by drawing it again: drawn again at every frame, all it holds
// (the PropEditor, its column of names measured) was laid out at every frame, and a pan or a drag
// with the card open stuttered (card-diagram-impl.md#the-edit-card-follows-without-drawing)
export const DiagramEditCard = observer(function DiagramEditCard({ editor, onKeyDown, card, headActionList }) {
	const panelRef = useRef(null);
	// the element last placed and where; an element made anew (the card shown again) is hidden from
	// the moment it is attached until the frame places it, so it never shows anywhere else
	const placedRef = useRef({ panel: null, left: null, top: null, maxHeight: null });
	const panelRefSet = useCallback((panel) => {
		panelRef.current = panel;
		if (panel && panel !== placedRef.current.panel) {
			placedRef.current = { panel, left: null, top: null, maxHeight: null };
			panel.style.visibility = 'hidden';
		}
	}, []);
	// the width of an anchor that holds it (the label of a line: holdKey), in units of the canvas
	const heldRef = useRef(null);
	const cardRef = useRef(card);
	cardRef.current = card;
	// placed before the first paint, then at every frame where it has moved
	useLayoutEffect(() => {
		let frame;
		const update = () => {
			let rect = cardRef.current ? cardRef.current.anchorRectGet() : editor.anchorRectGet();
			if (rect?.holdKey) {
				// the words of a label change while its card is open: the card stays where it opened,
				// beside the width the label had then, centred where the label is now (it follows a pan)
				const zoom = rect.zoom || 1;
				const widthCanvas = heldRef.current?.key === rect.holdKey ? heldRef.current.widthCanvas : rect.width / zoom;
				heldRef.current = { key: rect.holdKey, widthCanvas };
				const center = (rect.left + rect.right) / 2;
				rect = { ...rect, left: center - (widthCanvas * zoom) / 2, right: center + (widthCanvas * zoom) / 2, width: widthCanvas * zoom };
			} else heldRef.current = null;
			const panel = panelRef.current;
			const placed = placedRef.current;
			if (rect && panel && placed.panel === panel) {
				const width = panel.offsetWidth;
				const isRight = rect.right + width + 16 <= innerWidth;
				const isLeft = !isRight && rect.left - width - 16 >= 0;
				const left = isRight ? rect.right + 8 : isLeft ? rect.left - width - 8 : rect.left;
				const top = isRight || isLeft ? rect.top : rect.bottom + 8;
				const next = {
					left: Math.round(Math.max(8, Math.min(innerWidth - width - 8, left))),
					top: Math.round(Math.max(8, Math.min(innerHeight - 200, top))),
				};
				next.maxHeight = innerHeight - next.top - 8;
				if (placed.left !== next.left || placed.top !== next.top || placed.maxHeight !== next.maxHeight) {
					panel.style.left = `${next.left}px`;
					panel.style.top = `${next.top}px`;
					panel.style.maxHeight = `${next.maxHeight}px`;
					if (placed.left === null) panel.style.visibility = 'visible';
					placedRef.current = { panel, ...next };
				}
			}
			frame = requestAnimationFrame(update);
		};
		update();
		return () => cancelAnimationFrame(frame);
	}, [editor]);
	const model = card ? card.model : cardModelBuild(editor);
	if (!model) return null;
	// a card the host draws may ask for more room than the fields of the editor take (view.width).
	// Its place (left, top, maxHeight, visibility) is no part of the style drawn: it is the frame's
	const style = model.view?.type === 'host' && model.view.width ? { width: model.view.width } : undefined;
	return createPortal(<section ref={panelRefSet} className={`doc-edit-popup doc-edit-panel doc-vis-card-panel not-prose${model.tabList.length ? '' : ' is-values'}`} style={style} aria-label="Edit card" onKeyDown={onKeyDown}>
		<DiagramEditCardContent editor={editor} model={model} onClose={card?.close ?? editor.clearSelection} headActionList={headActionList} />
	</section>, document.body);
});

// what an edit card holds, wherever it stands: beside its principal (the popup above), or docked
// in a panel of a feature that shows the card of what is selected in a place of its own
export const DiagramEditCardContent = observer(function DiagramEditCardContent({ editor, model, onClose, headActionList = [] }) {
	const { componentConfig } = useDocStores();
	const { store } = editor;
	const PathBar = componentConfig?.PathBar;
	return <>
		<div className="doc-edit-panel-row doc-vis-card-head">
			<strong>{model.title}</strong>
			<span className="doc-vis-card-kind">{model.kindLabel}</span>
			{headActionList.map(({ id, label, Icon, act }) => <button key={id} type="button" className="doc-button-icon" aria-label={label} title={label} onClick={act}><Icon size={13} /></button>)}
			{onClose ? <button type="button" className="doc-button-icon" aria-label="Close" title="Close (Esc)" onClick={onClose}><X size={13} /></button> : null}
		</div>
		{model.tabList.length ? <div className="doc-vis-card-tabs" role="tablist">
			{model.tabList.map(tab => <button key={tab.id} type="button" role="tab" aria-selected={tab.id === model.tabId} className="doc-vis-card-tab" disabled={tab.isDisabled} title={tab.isDisabled ? tab.disabledReason : undefined} onClick={() => (tab.open ? tab.open() : editor.navigate(tab.path))}>{tab.label}</button>)}
		</div> : null}
		{model.segmentList.length ? <div className="doc-vis-card-path doc-path" data-plain="">
			{PathBar
				? <PathBar pathData={{ segments: model.segmentList.map(segment => ({ name: segment.name })) }} onPathSegClicked={index => (model.segmentList[index].open ? model.segmentList[index].open() : editor.navigate(model.segmentList[index].path))} allowEditText={false} appendTrailingSlash={false} height={22} separator="›" />
				: <span className="doc-vis-card-path-plain">{model.segmentList.map((segment, index) => <span key={index}>{index > 0 ? <span className="doc-vis-card-path-separator">›</span> : null}<button type="button" className="doc-vis-card-path-segment" onClick={() => (segment.open ? segment.open() : editor.navigate(segment.path))}>{segment.name}</button></span>)}</span>}
		</div> : <div className="doc-vis-card-rule" />}
		<div className="doc-vis-card-body">
			<DiagramEditCardBody model={model} editor={editor} />
		</div>
		{store.message ? <span role="alert" className="doc-error doc-vis-card-message">{store.message}</span> : null}
	</>;
});

// the view of a model of the edit card (DiagramEditCardModel.js), wherever it is drawn: in the
// card, or in a panel of a feature showing the same properties
export const DiagramEditCardBody = observer(function DiagramEditCardBody({ model, editor }) {
	const { componentConfig } = useDocStores();
	const PropEditor = componentConfig?.PropEditor;
	// what the host draws itself (a line of a draft whose structure is given: config.lineCardGet)
	if (model.view?.type === 'host') return model.view.render();
	return PropEditor
		? <PropEditorView PropEditor={PropEditor} model={model} store={editor.store} editor={editor} />
		: <PlainView model={model} store={editor.store} editor={editor} />;
});

// ---------- the host's PropEditor ----------

const propertyPathBuild = (section, property) => `${section.id}.${property.id}`;

// the PropEditor nodes of a detail view: a group per section, a custom
// item for the note and the actions of a section. A section whose
// properties are in an order the author gives (section.reorder: the entries
// of a card holding a component) has them dragged by a handle before each,
// and a property taken away (property.remove) a remove button beside it
function detailNodeListBuild(sectionList, propertyById) {
	return sectionList.flatMap(section => {
		const children = [];
		if (section.propertyList.length) {
			children.push({
				id: section.id, type: 'group', label: section.label, isCollapsible: false, isChildrenDraggable: Boolean(section.reorder),
				children: section.propertyList.map(property => {
					const propertyId = propertyPathBuild(section, property);
					propertyById[propertyId] = propertyMetaBuild(propertyId, property);
					const leadingControlList = [
						...(section.reorder ? [{ id: 'drag', type: 'drag', title: 'Drag to move it', ariaLabel: `Move ${property.label}` }] : []),
						...(property.remove ? [{ id: 'remove', type: 'action', iconName: 'delete', kind: 'danger', title: property.removeTitle ?? `Remove ${property.label}`, ariaLabel: `Remove ${property.label}` }] : []),
					];
					return { id: property.id, type: 'property', propertyId, ...(leadingControlList.length ? { leadingControlList } : {}) };
				}),
			});
		}
		const restList = [
			...(section.note ? [{ id: `${section.id}-note`, type: 'custom', compName: 'note', data: { text: section.note } }] : []),
			...(section.actionList.length ? [{ id: `${section.id}-actions`, type: 'custom', compName: 'actions', data: { actionList: section.actionList } }] : []),
		];
		// a section of actions alone keeps its heading: its note and actions under it
		if (!section.propertyList.length && section.label && restList.length) return [{ id: section.id, type: 'group', label: section.label, isCollapsible: false, children: restList }];
		children.push(...restList);
		return children;
	});
}

// the PropEditor nodes of a list view: one group whose children are the
// items, each with a drag handle and a remove button before it, then the
// note, the add action and the sections under the list. A list whose items
// are taken out rather than removed (itemOut: the things selected at once)
// has a button taking one out in the place of both
function listNodeListBuild(view, propertyById) {
	const reorderTitle = view.isReorderable ? 'Drag to reorder' : view.reorderReason;
	const controlListOf = item => (view.itemOut
		? [{ id: 'remove', type: 'action', iconCompName: 'iconOut', title: `${view.itemOut.label} ${item.name}`, ariaLabel: `${view.itemOut.label} ${item.name}` }]
		: [
			{ id: 'drag', type: 'drag', title: reorderTitle, ariaLabel: `Reorder ${item.name}`, isDisabled: !view.isReorderable },
			{ id: 'remove', type: 'action', iconName: 'delete', kind: 'danger', title: item.isRemovable ? `Remove ${item.name}` : item.removeReason, ariaLabel: `Remove ${item.name}`, isDisabled: !item.isRemovable },
		]);
	return [
		{
			id: view.id, type: 'group', label: view.label, isCollapsible: false, isChildrenDraggable: view.isReorderable,
			children: view.itemList.map(item => ({ id: item.id, type: 'custom', compName: 'listItem', data: item, leadingControlList: controlListOf(item) })),
		},
		...(view.note ? [{ id: `${view.id}-note`, type: 'custom', compName: 'note', data: { text: view.note } }] : []),
		...(view.add || view.actionList ? [{ id: `${view.id}-actions`, type: 'custom', compName: 'actions', data: { actionList: [...(view.add ? [view.add] : []), ...(view.actionList ?? [])] } }] : []),
		...detailNodeListBuild(view.sectionList ?? [], propertyById),
	];
}

// the button taking an item out of a list (itemOut)
const IconOut = props => <X {...props} />;

function propertyMetaBuild(id, property) {
	const meta = { id, label: property.label, value: property.value, isReadOnly: property.isReadOnly === true };
	switch (property.kind) {
		case 'bool': return { ...meta, valueType: 'bool', displayType: 'checkbox' };
		case 'number': return { ...meta, valueType: 'number', min: property.min, max: property.max, step: property.step };
		// a color: the swatches of the framework and a picker (DiagramColorValue.jsx), one look for every color of the card
		case 'color': return { ...meta, valueType: 'custom', valueCompName: 'color', valueConfig: { label: property.label, swatchList: property.swatchList, isDefaultOffered: property.isDefaultOffered, defaultLabel: property.defaultLabel, isNoneOffered: property.isNoneOffered, set: property.set } };
		case 'enum': {
			const optionList = property.values.map(value => ({ id: value, label: property.valueLabels?.[value] ?? (value || 'None') }));
			const isShort = optionList.length <= 3 && optionList.every(option => option.label.length <= 10);
			return isShort
				? { ...meta, valueType: 'enum', optionList }
				: { ...meta, valueType: 'custom', valueCompName: 'menu', valueConfig: { values: property.values, valueLabels: property.valueLabels ?? {}, isSearchable: property.isSearchable === true, label: property.label } };
		}
		default:
			return property.isMultiline
				? { ...meta, valueType: 'custom', valueCompName: 'textMultiline', valueConfig: { label: property.label } }
				: { ...meta, valueType: 'text', valueConfig: { placeholder: property.placeholder ?? '' } };
	}
}

const MenuValueComp = observer(function MenuValueComp({ data, config, itemRef }) {
	return <ValueMenu label={config.label} value={data ?? ''} values={config.values} valueLabels={config.valueLabels} isSearchable={config.isSearchable} isLocked={config.isReadOnly} className="doc-vis-card-menu" onChange={value => itemRef.onValueChangeAttempt?.(value)} />;
});

// set by the property itself: a color picked by dragging passes the groupKey of its picking
const ColorValueComp = observer(function ColorValueComp({ data, config }) {
	return <DiagramColorValue label={config.label} value={data ?? ''} swatchList={config.swatchList} isDefaultOffered={config.isDefaultOffered} defaultLabel={config.defaultLabel} isNoneOffered={config.isNoneOffered} isLocked={config.isReadOnly} onChange={(value, option) => config.set(value, option)} />;
});

// a text of several lines in a card: written when it is left (as a text of one line of the card is),
// one step of the history. Written at every keystroke, the card drawn again by each write took the
// control's words and caret from under it: each key typed replaced what was typed before
const TextMultilineComp = observer(function TextMultilineComp({ data, config, itemRef }) {
	const draftRef = useRef(null);
	const commit = () => {
		const draft = draftRef.current;
		draftRef.current = null;
		if (draft !== null && draft !== (data ?? '')) itemRef.onValueChangeAttempt?.(draft);
	};
	return <TextValue label={config.label} value={data ?? ''} isMultiline isLocked={config.isReadOnly} onChange={(value) => { draftRef.current = value; }} onEnd={commit} />;
});

// the actions of a section: a disabled one keeps its reason as its title
function ActionsComp({ data, config }) {
	return <div className="doc-vis-card-actions">
		{data.actionList.map(action => (
			<button key={action.id} type="button" className={`doc-button${action.kind === 'danger' ? ' is-danger' : ''}`} disabled={config?.isReadOnly || action.isDisabled} title={action.isDisabled ? action.reason : undefined} onClick={() => action.act()}>{action.label}</button>
		))}
	</div>;
}

function NoteComp({ data }) {
	return <p className="doc-note doc-vis-card-note">{data.text}</p>;
}

// one item of a list view: its name, a badge and a sub line; a click opens
// its detail. is-selected follows the path, so it can never be stale
const ListItemComp = observer(function ListItemComp({ data, editor }) {
	// an item of a card of a feature says itself what a click opens (open); one that opens nothing is only shown
	return <button type="button" className={`doc-vis-list-item${data.isSelected ? ' is-selected' : ''}`} disabled={!data.open && !data.path} onClick={() => (data.open ? data.open() : editor.navigate(data.path))}>
		<span className="doc-vis-list-main"><span className="doc-vis-list-name">{data.name || '(empty)'}</span>{data.badge ? <span className="doc-badge doc-vis-list-badge">{data.badge}</span> : null}</span>
		{data.sub ? <span className="doc-vis-list-sub">{data.sub}</span> : null}
	</button>;
});

const PropEditorView = observer(function PropEditorView({ PropEditor, model, store, editor }) {
	const [dragStateByGroupPath, dragStateSet] = useState({});
	const { view } = model;
	const propertyById = {};
	const panelList = view.type === 'list' ? listNodeListBuild(view, propertyById) : detailNodeListBuild(view.sectionList, propertyById);
	// the properties of the sections of either view (a list may have sections under it)
	const propertyByPath = useMemo(() => {
		const map = new Map();
		for (const section of view.sectionList ?? []) for (const property of section.propertyList) map.set(propertyPathBuild(section, property), property);
		return map;
	}, [view]);
	const compByName = useMemo(() => ({
		menu: MenuValueComp, textMultiline: TextMultilineComp, color: ColorValueComp, actions: ActionsComp, note: NoteComp, iconOut: IconOut,
		listItem: props => <ListItemComp {...props} editor={editor} />,
	}), [editor]);
	return <PropEditor
		data={{ panelList, propertyById, dragStateByGroupPath }}
		config={{ width: '100%', getComp: name => compByName[name] ?? null, isLevelTopShown: false, isGroupCollapsible: false, isReadOnly: editor.isLocked, keyColWidth: 'min', keyColMinWidth: 72 }}
		onEvent={(type, eventData) => {
			if (type === 'propertyChangeAttempt') {
				const property = propertyByPath.get(eventData.propertyPath);
				if (!property) return { code: -1, message: 'Unknown property.' };
				const isChanged = property.set(eventData.valueNext);
				return isChanged ? { code: 0 } : { code: -1, message: store.message || 'The change was not applied.' };
			}
			if (view.type !== 'list') {
				// a section in an order of its own: its properties dragged (as the items of a list), and
				// one taken away (its remove button)
				const sectionOf = groupPath => view.sectionList.find(section => section.reorder && (groupPath === section.id || String(groupPath).endsWith(`.${section.id}`) || String(groupPath).endsWith(`/${section.id}`)));
				if (type === 'propertyDirectDragStart' && sectionOf(eventData.groupPath)) dragStateSet({ [eventData.groupPath]: { isDragging: true, itemIdDragged: eventData.itemId, indexFrom: eventData.indexFrom, indexDrop: eventData.indexFrom } });
				else if (type === 'propertyDirectDragPreview') dragStateSet(previous => previous[eventData.groupPath] ? { [eventData.groupPath]: { ...previous[eventData.groupPath], indexDrop: eventData.indexDrop } } : previous);
				else if (type === 'propertyDirectDragDrop') {
					const state = dragStateByGroupPath[eventData.groupPath];
					const section = sectionOf(eventData.groupPath);
					if (state && section) {
						const indexTo = state.indexDrop > state.indexFrom ? state.indexDrop - 1 : state.indexDrop;
						if (indexTo !== state.indexFrom) section.reorder.move(state.indexFrom, indexTo);
					}
					dragStateSet({});
				} else if (type === 'propertyDirectDragClear') dragStateSet({});
				else if (type === 'propertyDirectItemAction' && eventData.actionId === 'remove') {
					for (const section of view.sectionList) section.propertyList.find(property => property.id === eventData.itemId && property.remove)?.remove();
				}
				return { code: 0 };
			}
			// the list: its items dragged (the PropEditor reports the drag, the
			// card keeps its state and moves the item on drop) and removed
			if (type === 'propertyDirectDragStart') dragStateSet({ [eventData.groupPath]: { isDragging: true, itemIdDragged: eventData.itemId, indexFrom: eventData.indexFrom, indexDrop: eventData.indexFrom } });
			else if (type === 'propertyDirectDragPreview') dragStateSet(previous => previous[eventData.groupPath] ? { [eventData.groupPath]: { ...previous[eventData.groupPath], indexDrop: eventData.indexDrop } } : previous);
			else if (type === 'propertyDirectDragDrop') {
				const state = dragStateByGroupPath[eventData.groupPath];
				if (state) {
					const indexTo = state.indexDrop > state.indexFrom ? state.indexDrop - 1 : state.indexDrop;
					if (indexTo !== state.indexFrom) view.move(state.indexFrom, indexTo);
				}
				dragStateSet({});
			} else if (type === 'propertyDirectDragClear') dragStateSet({});
			else if (type === 'propertyDirectItemAction' && eventData.actionId === 'remove') view.remove(eventData.itemId);
			return { code: 0 };
		}}
	/>;
});

// ---------- the plain form, without PropEditor ----------

const PlainView = observer(function PlainView({ model, store, editor }) {
	const { view } = model;
	if (view.type === 'list') {
		return <div className="doc-vis-card-section">
			<div className="doc-vis-card-section-label">{view.label}</div>
			<div className="doc-vis-list">
				{view.itemList.map((item, index) => <div key={item.id} className="doc-vis-list-row">
					{view.itemOut ? <button type="button" className="doc-button-icon" title={`${view.itemOut.label} ${item.name}`} aria-label={`${view.itemOut.label} ${item.name}`} onClick={() => view.remove(item.id)}><X size={12} /></button> : <>
						<button type="button" className="doc-button-icon" title={view.isReorderable ? 'Move up' : view.reorderReason} aria-label={`Move ${item.name} up`} disabled={editor.isLocked || !view.isReorderable || index === 0} onClick={() => view.move(index, index - 1)}><ArrowUp size={12} /></button>
						<button type="button" className="doc-button-icon" title={view.isReorderable ? 'Move down' : view.reorderReason} aria-label={`Move ${item.name} down`} disabled={editor.isLocked || !view.isReorderable || index === view.itemList.length - 1} onClick={() => view.move(index, index + 1)}><ArrowDown size={12} /></button>
						<button type="button" className="doc-button-icon" title={item.isRemovable ? `Remove ${item.name}` : item.removeReason} aria-label={`Remove ${item.name}`} disabled={editor.isLocked || !item.isRemovable} onClick={() => view.remove(item.id)}><Trash2 size={12} /></button>
					</>}
					<ListItemComp data={item} editor={editor} />
				</div>)}
			</div>
			{view.note ? <p className="doc-note doc-vis-card-note">{view.note}</p> : null}
			{view.add || view.actionList ? <ActionsComp data={{ actionList: [...(view.add ? [view.add] : []), ...(view.actionList ?? [])] }} config={{ isReadOnly: editor.isLocked }} /> : null}
			{view.sectionList?.length ? <PlainSectionList sectionList={view.sectionList} editor={editor} /> : null}
		</div>;
	}
	return <PlainSectionList sectionList={view.sectionList} editor={editor} />;
});

// the sections of a view, in the plain form
const PlainSectionList = observer(function PlainSectionList({ sectionList, editor }) {
	return <>
		{sectionList.map(section => <div key={section.id} className="doc-vis-card-section">
			{section.label ? <div className="doc-vis-card-section-label">{section.label}</div> : null}
			{section.propertyList.map((property, index) => (section.reorder || property.remove
				// a section in an order of its own: each property moved up or down, or taken away, beside it
				? <div key={property.id} className="doc-vis-list-row">
					{section.reorder ? <>
						<button type="button" className="doc-button-icon" title="Move up" aria-label={`Move ${property.label} up`} disabled={editor.isLocked || index === 0} onClick={() => section.reorder.move(index, index - 1)}><ArrowUp size={12} /></button>
						<button type="button" className="doc-button-icon" title="Move down" aria-label={`Move ${property.label} down`} disabled={editor.isLocked || index === section.propertyList.length - 1} onClick={() => section.reorder.move(index, index + 1)}><ArrowDown size={12} /></button>
					</> : null}
					{property.remove ? <button type="button" className="doc-button-icon" title={property.removeTitle ?? `Remove ${property.label}`} aria-label={`Remove ${property.label}`} disabled={editor.isLocked} onClick={() => property.remove()}><Trash2 size={12} /></button> : null}
					<PlainProperty property={property} isLocked={editor.isLocked || property.isReadOnly === true} />
				</div>
				: <PlainProperty key={property.id} property={property} isLocked={editor.isLocked || property.isReadOnly === true} />))}
			{section.note ? <p className="doc-note doc-vis-card-note">{section.note}</p> : null}
			{section.actionList.length ? <ActionsComp data={{ actionList: section.actionList }} config={{ isReadOnly: editor.isLocked }} /> : null}
		</div>)}
	</>;
});

function PlainProperty({ property, isLocked }) {
	// a number dragged sideways, typed or stepped: the host's number value (react-comp-misc NumValue);
	// the browser's number input only where a host gives none
	const NumValue = useDocStores().componentConfig?.NumValue;
	let control;
	if (property.kind === 'bool') control = <CheckValue label="" isChecked={Boolean(property.value)} isLocked={isLocked} onChange={property.set} />;
	else if (property.kind === 'enum') control = <ValueMenu label={property.label} value={property.value} values={property.values} valueLabels={property.valueLabels} isSearchable={property.isSearchable} isLocked={isLocked} onChange={property.set} />;
	else if (property.kind === 'number') control = NumValue
		? <NumValue data={{ value: property.value }} config={{ min: property.min, max: property.max, step: property.step ?? 1, isDisabled: isLocked || property.isReadOnly === true, align: 'right' }} onEvent={(type, data) => { if (type === 'valueChangeAttempt') property.set(data.value); }} />
		: <input type="number" className="doc-vis-card-number" value={property.value} min={property.min} max={property.max} step={property.step} disabled={isLocked} onChange={event => property.set(Number(event.target.value))} />;
	else if (property.kind === 'color') control = <DiagramColorValue label={property.label} value={property.value} swatchList={property.swatchList} isDefaultOffered={property.isDefaultOffered} defaultLabel={property.defaultLabel} isNoneOffered={property.isNoneOffered} isLocked={isLocked} onChange={property.set} />;
	else control = <TextValue key={`${property.id}:${property.isReadOnly}`} label={property.label} value={String(property.value ?? '')} isLocked={isLocked} isMultiline={property.isMultiline} placeholder={property.placeholder} onChange={property.set} />;
	return <label className="doc-vis-field"><span className="doc-vis-field-label">{property.label}</span>{control}</label>;
}
