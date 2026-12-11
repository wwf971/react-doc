import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowLeft, ArrowRight, ArrowUp, ChevronRight, Search } from '../../../../main/frontend/UICommon.js';
import { diagramSearchRegexBuild } from '../card-diagram/DiagramSearch.js';
import { diagramSearchHighlightClear, diagramSearchHighlightSet } from '../card-diagram/DiagramSearchHighlight.js';
import { AnchoredPopover } from '../../../../main/comp-doc/popup/AnchoredPopover.jsx';
import { ScrollHorizontal } from '../../../../main/comp-doc/scroll/ScrollHorizontal.jsx';
import './PathNavBar.css';

// The path bar of a path-based view (card-diagram-flexible-switch.md#the-path-bar): back, forward
// and up, then one button per segment of the path shown, a click switching to it; the chevron
// before a segment lists the places beside it, the last chevron the places below. A path wider
// than its place does not wrap and has no scrollbar: a strip moved by the wheel or a drag
// (ScrollHorizontal). The switch layer draws its bar with it (SwitchPathBar.jsx); any other view
// of a tree of paths may too, with a nav of PathNav.js.
//
//   nav            what it walks (PathNav.js: pathNavBuild, or a store answering the same)
//   noun           { one, many }: what a place is called in the titles ('scene', 'scenes'); words
//                  without a noun when absent
//   isHeld         the bar goes nowhere (an unsaved edit elsewhere): its path is greyed out
//   pathEnd        after the last segment, before the menu of what is below (the views of a scene)
//   trailing       at the right: the buttons of the host
//   itemRender     how an item of a menu is drawn (item) => node; its label by default
//   rootIcon       an icon component drawn for the root segment instead of its words (a house for the
//                  top of a tree of folders, which has no name of its own); its words stay its title
//   className      added to the bar's own (doc-switch-bar)
//   menuSearchMin  a menu holding at least this many places has a search at its top (PATH_NAV_MENU_SEARCH_MIN
//                  by default; 0: every menu, Infinity: none): see PathNavMenu
export const PathNavBar = observer(function PathNavBar({ nav, noun, isHeld = false, pathEnd, trailing, itemRender, rootIcon: RootIcon, className = '', label = 'Path', menuSearchMin = PATH_NAV_MENU_SEARCH_MIN }) {
	const word = { ...pathNavWordBuild(noun), searchMin: menuSearchMin };
	const current = nav.pathCurrent;
	const childList = nav.childListGet(current);
	// the segment of the place shown, with what follows it, stays in sight
	const scroll = nav.pathScroll;
	const stripRef = useRef(null);
	useLayoutEffect(() => {
		const strip = stripRef.current;
		const segment = strip?.querySelector('[aria-current="page"]')?.closest('.doc-switch-path-item');
		if (!segment) return;
		scroll.reveal(segment.offsetLeft, strip.offsetWidth - segment.offsetLeft);
		scroll.reveal(segment.offsetLeft, segment.offsetWidth);
	}, [scroll, current, scroll.widthOuter, scroll.widthInner]);
	const labelUp = nav.pathUp ? nav.labelGet(nav.pathUp) : '';
	return (
		<div className={`doc-switch-bar not-prose${isHeld ? ' is-editing' : ''}${className ? ` ${className}` : ''}`}>
			<button type="button" className="doc-button-icon is-panel doc-switch-bar-button is-back" title={word.back} aria-label={word.back} disabled={isHeld || !nav.isBackPossible} onClick={nav.back}>
				<ArrowLeft size={16} aria-hidden="true" />
			</button>
			<button type="button" className="doc-button-icon is-panel doc-switch-bar-button is-forward" title={word.forward} aria-label={word.forward} disabled={isHeld || !nav.isForwardPossible} onClick={nav.forward}>
				<ArrowRight size={16} aria-hidden="true" />
			</button>
			<button type="button" className="doc-button-icon is-panel doc-switch-bar-button is-up" title={labelUp ? `Up to ${labelUp}` : 'Up one level'} aria-label="Up one level" disabled={isHeld || !nav.pathUp} onClick={nav.up}>
				<ArrowUp size={16} aria-hidden="true" />
			</button>
			<ScrollHorizontal store={scroll} className="doc-switch-path" innerClassName="doc-switch-path-list" innerRef={stripRef} innerProps={{ role: 'navigation', 'aria-label': label }}>
				{nav.pathChain.map((path, index) => {
					const isIcon = Boolean(RootIcon) && index === 0 && path === nav.root;
					return (
						<span key={path} className="doc-switch-path-item">
							{index > 0 ? <PathNavSibling nav={nav} path={path} word={word} itemRender={itemRender} /> : null}
							<button type="button" className={`doc-switch-path-segment${isIcon ? ' is-icon' : ''}`} aria-current={path === current ? 'page' : undefined} aria-label={isIcon ? nav.labelGet(path) : undefined} title={nav.labelGet(path)} onClick={() => void nav.pathSet(path)}>
								{isIcon ? <RootIcon size={15} aria-hidden="true" /> : <PathNavWords text={nav.labelGet(path)} />}
							</button>
						</span>
					);
				})}
				{pathEnd}
				{childList.length > 0 ? <PathNavChildren nav={nav} childList={childList} word={word} itemRender={itemRender} /> : null}
			</ScrollHorizontal>
			{trailing ? <span className="doc-switch-bar-trailing">{trailing}</span> : null}
		</div>
	);
});

// the words of a segment over a hidden copy of them in bold, in one cell: a segment is as wide shown or not,
// so going to a place moves no segment after it (its words bold) nor before it
function PathNavWords({ text }) {
	return <span className="doc-switch-path-segment-words"><span>{text}</span><span aria-hidden="true">{text}</span></span>;
}

// the titles of the bar: with the noun of a place, or in words that need none
function pathNavWordBuild(noun) {
	if (!noun) return { back: 'Back', forward: 'Forward', beside: 'What lies beside this one', below: 'What lies below this one', many: 'places' };
	return { back: `Back to the previous ${noun.one}`, forward: `Forward to the ${noun.one} left`, beside: `The ${noun.many} beside this one`, below: `The ${noun.many} below this one`, many: noun.many };
}

// a menu holding at least this many places has a search at its top
export const PATH_NAV_MENU_SEARCH_MIN = 12;

// the words of a place a search of a menu looks in: its label, its description, the words of its labelItemList
export const pathNavItemWordList = (item) => [item.label, item.description, ...(item.labelItemList ?? []).filter((part) => part?.type === 'text').map((part) => part.text)]
	.filter((one) => typeof one === 'string' && one !== '');

// the places of a menu whose words hold what is typed (the rule of the framework's search: no case, the words anywhere)
export function pathNavMenuSearch(itemList, text) {
	const regex = text ? diagramSearchRegexBuild({ text }) : null;
	return regex ? itemList.filter((item) => pathNavItemWordList(item).some((one) => regex.test(one))) : itemList;
}

// isSearched: a search is on, its words are lit in the item (data-search, read by the highlight)
function PathNavMenuItem({ nav, item, isCurrent, itemRender, onGo, isSearched = false }) {
	return (
		<button type="button" aria-label={item.label} data-current={isCurrent ? '' : undefined} data-search={isSearched ? '' : undefined} onClick={() => { onGo(); void nav.pathSet(item.path); }}>
			{itemRender ? itemRender(item) : <span>{item.label}</span>}
			{item.description ? <em>{item.description}</em> : null}
		</button>
	);
}

// A menu of places at a chevron: it closes on a choice (its items), when the focus leaves it and on Escape.
// Holding at least word.searchMin places, it has a search at its top, which takes the focus as it opens:
// what is typed narrows the places to those whose words hold it (pathNavMenuSearch), lit where they hold it
// with the highlight of the framework's search (DiagramSearchHighlight.js: yellow, the items untouched, so
// an item drawn of a labelItemList is lit as one of words). The menu keeps the height it opened with while
// it is searched. Down goes from the field into the places, the arrows from place to place, Enter in the
// field opens the first; Escape empties the field, then closes the menu
function PathNavMenu({ isOpen, ...props }) {
	return isOpen ? <PathNavMenuOpen {...props} /> : null;
}

function PathNavMenuOpen({ anchorRef, itemList, renderItem, word, onClose }) {
	const ownerId = useId();
	const listRef = useRef(null);
	const [text, textSet] = useState('');
	const [listHeight, listHeightSet] = useState(null);
	const isSearchable = itemList.length >= word.searchMin;
	const shownList = pathNavMenuSearch(itemList, text);
	// the list is mounted once the menu is shown (isShownFirst): measured as it comes
	const listRefSet = (element) => {
		listRef.current = element;
		if (element && isSearchable && listHeight === null) listHeightSet(element.offsetHeight);
	};
	useLayoutEffect(() => { diagramSearchHighlightSet(ownerId, listRef.current, text ? { text } : null); }, [ownerId, text, shownList.length]);
	useEffect(() => () => diagramSearchHighlightClear(ownerId), [ownerId]);
	const buttonList = () => [...(listRef.current?.querySelectorAll(':scope > button') ?? [])];
	const close = (isFocusBack) => { onClose(); if (isFocusBack) anchorRef.current?.focus(); };
	return (
		<AnchoredPopover anchorRef={anchorRef} className={`doc-switch-path-menu${isSearchable ? ' is-searchable' : ''}`} isShownFirst={isSearchable}
			onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== anchorRef.current) close(false); }}
			onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); close(true); } }}>
			{isSearchable ? (
				<label className="doc-search-field doc-switch-path-menu-search">
					<Search size={12} className="doc-search-field-icon" aria-hidden="true" />
					<input className="doc-search-field-input" type="search" value={text} placeholder={`Search the ${word.many}`} aria-label={`Search the ${word.many}`} autoFocus
						onChange={(event) => textSet(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'ArrowDown') { event.preventDefault(); buttonList()[0]?.focus(); }
							else if (event.key === 'Enter' && shownList.length > 0) { event.preventDefault(); buttonList()[0]?.click(); }
							else if (event.key === 'Escape' && text) { event.stopPropagation(); textSet(''); }
						}} />
					{text ? <span className="doc-switch-path-menu-count">{shownList.length} / {itemList.length}</span> : null}
				</label>
			) : null}
			<div ref={listRefSet} className="doc-switch-path-menu-list" style={listHeight ? { height: listHeight } : undefined}
				onKeyDown={(event) => {
					if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
					const list = buttonList();
					const index = list.indexOf(event.target);
					if (index < 0) return;
					event.preventDefault();
					const next = index + (event.key === 'ArrowDown' ? 1 : -1);
					if (next >= 0 && next < list.length) list[next].focus();
					else if (next < 0) listRef.current?.parentElement?.querySelector('.doc-switch-path-menu-search input')?.focus();
				}}>
				{shownList.map((item) => renderItem(item, Boolean(text)))}
				{shownList.length === 0 ? <span className="doc-switch-path-menu-none">No {word.many} hold “{text.trim()}”</span> : null}
			</div>
		</AnchoredPopover>
	);
}

const pathNavMenuBlur = (isOpenSet) => (event) => {
	if (!event.relatedTarget?.closest?.('.doc-switch-path-menu')) isOpenSet(false);
};

// the chevron before a segment: the places beside it, when there are others
const PathNavSibling = observer(function PathNavSibling({ nav, path, word, itemRender }) {
	const ref = useRef(null);
	const [isOpen, isOpenSet] = useState(false);
	const siblingList = nav.siblingListGet(path);
	if (siblingList.length <= 1) return <ChevronRight size={13} className="doc-switch-path-gap" aria-hidden="true" />;
	return (
		<>
			<button ref={ref} type="button" className="doc-switch-path-chevron" title={word.beside} aria-label={`List ${word.beside.charAt(0).toLowerCase()}${word.beside.slice(1)}`} aria-expanded={isOpen} onClick={() => isOpenSet(!isOpen)} onBlur={pathNavMenuBlur(isOpenSet)}>
				<ChevronRight size={13} aria-hidden="true" />
			</button>
			<PathNavMenu anchorRef={ref} isOpen={isOpen} itemList={siblingList} word={word} onClose={() => isOpenSet(false)}
				renderItem={(item, isSearched) => <PathNavMenuItem key={item.path} nav={nav} item={item} isCurrent={item.path === path} itemRender={itemRender} isSearched={isSearched} onGo={() => isOpenSet(false)} />} />
		</>
	);
});

// the way further down from the place shown: what lies below it, in the same menu
const PathNavChildren = observer(function PathNavChildren({ nav, childList, word, itemRender }) {
	const ref = useRef(null);
	const [isOpen, isOpenSet] = useState(false);
	return (
		<span className="doc-switch-path-item">
			<button ref={ref} type="button" className="doc-switch-path-chevron is-more" title={word.below} aria-label={`List ${word.below.charAt(0).toLowerCase()}${word.below.slice(1)}`} aria-expanded={isOpen} onClick={() => isOpenSet(!isOpen)} onBlur={pathNavMenuBlur(isOpenSet)}>
				<ChevronRight size={13} aria-hidden="true" />
				<span>{childList.length}</span>
			</button>
			<PathNavMenu anchorRef={ref} isOpen={isOpen} itemList={childList} word={word} onClose={() => isOpenSet(false)}
				renderItem={(item, isSearched) => <PathNavMenuItem key={item.path} nav={nav} item={item} itemRender={itemRender} isSearched={isSearched} onGo={() => isOpenSet(false)} />} />
		</span>
	);
});
