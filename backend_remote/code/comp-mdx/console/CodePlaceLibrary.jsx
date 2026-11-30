import { useRef } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowDown, ArrowUp, CircleAlert, X } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { KIND_BY_ID, KIND_LIST, countText, placeBuild, shaShort } from './code-format.js';
import { parseLabelGet } from './CodeNav.js';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { AddButton, PlaceHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, CellTwoLine, Fact, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { ParseTable } from './CodePlaceSource.jsx';

// The places of the console that hold what was read of the source: the parses, one parse (its
// entries, a kind at a time), the libraries, one library (its imports in their order, and what they
// resolve to).

const OWNER_WORD_BY_KIND = { main: 'main project', package: 'package', docPage: 'doc page' };

// ------------------------------------------------------------------------------ parses

export const PlaceParseList = observer(function PlaceParseList({ store, go }) {
	return (
		<div className="doc-console-place">
			<PlaceHead title="Parses" says="What of react-doc a commit declares, read by the parser and kept as it was read. A commit is parsed on its own page; parsed again, it has a second parse." />
			<ParseTable store={store} go={go} tableId="parse" rowList={store.parseList} isCommitShown emptyText="No parse yet. Open a commit and parse it." />
		</div>
	);
});

// what a row of each kind says beside its name and its owner
const ENTRY_COLUMN_BY_KIND = {
	package: [
		{ id: 'role', label: 'What', width: 200, render: (entry) => <CellText text={entry.data.isMain ? `main project ${entry.data.version || ''}`.trim() : entry.data.isDocPage ? 'package, with documents' : 'package'} isMuted /> },
		{ id: 'need', label: 'Needs', width: 220, render: (entry) => <CellText text={(entry.data.packageDependList ?? []).map((one) => one.name ?? one.dir).join(', ')} /> },
	],
	'doc-page': [{ id: 'title', label: 'Title', width: 260, render: (entry) => <CellText text={entry.data.title} /> }],
	'comp-mdx': [
		{ id: 'tag', label: 'Tag', width: 190, render: (entry) => <CellTwoLine main={entry.data.tagName} sub={(entry.data.tagNameAliasList ?? []).length ? `also ${entry.data.tagNameAliasList.join(', ')}` : ''} /> },
		{ id: 'module', label: 'Module', width: 300, render: (entry) => <CellText text={entry.data.isBuiltIn ? 'in the code of the main project' : entry.data.entryPath} isMuted={Boolean(entry.data.isBuiltIn)} /> },
	],
	type: [
		{ id: 'what', label: 'What', width: 150, render: (entry) => <CellText text={entry.data.isItemKind ? 'kind of data items' : entry.data.isObjectFrontend ? 'frontend object type' : entry.data.typeKind === 'relation' ? 'relation type' : 'object type'} isMuted={!entry.data.isObjectFrontend} /> },
		{ id: 'extend', label: 'Below', width: 200, render: (entry) => <CellText text={(entry.data.extendList ?? []).join(', ')} /> },
		{ id: 'mode', label: 'Modes', width: 70, align: 'right', render: (entry) => <CellNumber text={entry.data.modeList?.length ? String(entry.data.modeList.length) : ''} title={(entry.data.modeList ?? []).map((mode) => mode.label ?? mode.id).join(', ')} /> },
	],
	'auth-kind': [{ id: 'type', label: 'Its providers are of the type', width: 260, render: (entry) => <CellText text={entry.data.typeId} /> }],
	'asset-storage-type': [{ id: 'extend', label: 'Below', width: 160, render: (entry) => <CellText text={entry.data.extends} /> }],
	'service-template': [
		{ id: 'kind', label: 'Kind', width: 90, render: (entry) => <CellText text={entry.data.templateKind} isMuted /> },
		{ id: 'version', label: 'Version', width: 140, render: (entry) => <CellNumber text={entry.data.versionId} /> },
	],
};

export function entryColumnListBuild(kind) {
	return [
		{ id: 'name', label: 'Name', width: 280, render: (entry) => <CellTwoLine main={entry.name} sub={entry.label !== entry.name ? entry.label : entry.description} title={entry.description} /> },
		...(ENTRY_COLUMN_BY_KIND[kind] ?? []),
		{ id: 'owner', label: 'Declared by', width: 190, render: (entry) => <CellTwoLine main={entry.owner?.name} sub={OWNER_WORD_BY_KIND[entry.owner?.kind] ?? entry.owner?.kind} /> },
	];
}

// one parse: the entries it found, one kind at a time. The kind is part of the place, so a kind of
// a parse is a link.
export const PlaceParse = observer(function PlaceParse({ store, go, parseId, kind }) {
	const parse = store.parseGet(parseId);
	if (!parse) return null;
	const commit = store.commitGet(parse.commitId);
	const read = store.entryListGet(parseId, kind);
	const segList = KIND_LIST.map((one) => ({ value: one.id, label: `${one.label} ${parse.countByKind?.[one.id] ?? 0}` }));
	return (
		<div className="doc-console-place">
			<PlaceHead title={`Parse of ${parseLabelGet(store, parse)}`} says={commit ? commit.summary : ''}>
				{parse.problemCount ? (
					<button type="button" className="doc-button" title="The manifests the parser could not read" onClick={() => store.dialogOpen({ kind: 'problem', parseId })}>
						<CircleAlert size={12} aria-hidden="true" /><span>{countText(parse.problemCount, 'problem', 'problems')}</span>
					</button>
				) : null}
			</PlaceHead>
			<div className="doc-fact-grid">
				<Fact label="Commit"><button type="button" className="doc-console-link" onClick={() => go(placeBuild('commit', parse.commitId))}>{shaShort(parse.commitSha)}</button></Fact>
				<Fact label="Parser" title="the version of the parser that read it: a newer parser may find more">{parse.parserVersion}</Fact>
				<Fact label="Parsed">{timeTextDisplay(parse.timeCreated)}</Fact>
				<Fact label="Imported by">{countText(store.libraryListOfParse(parseId).length, 'library', 'libraries')}</Fact>
			</div>
			<div className="doc-console-section">
				<SegmentedControl
					data={{ valueSelected: kind, segList }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') go(placeBuild('parse', parseId, [eventData.valueSelected])); }}
				/>
			</div>
			{read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : (
				<RemoteTable
					store={store} tableId={`entry:${kind}`} columnList={entryColumnListBuild(kind)} rowList={read.entryList ?? []} rowIdGet={(entry) => entry.entryId}
					emptyText={read.state === 'loading' ? 'Reading the entries' : `The commit declares no ${KIND_BY_ID[kind]?.one ?? kind}.`}
					onRowClick={(entry) => store.dialogOpen({ kind: 'entry', entry, parseId })}
				/>
			)}
		</div>
	);
});

// --------------------------------------------------------------------------- libraries

export const PlaceLibraryList = observer(function PlaceLibraryList({ store, go }) {
	const addRef = useRef(null);
	const typeLabelGet = (id) => store.service.data?.libraryTypeList?.find((one) => one.id === id)?.label ?? id;
	const columnList = [
		{ id: 'name', label: 'Library', width: 280, render: (library) => <CellTwoLine main={library.name} sub={library.note} /> },
		{ id: 'type', label: 'Holds', width: 140, render: (library) => <CellText text={typeLabelGet(library.libraryType)} /> },
		{ id: 'import', label: 'Imports', width: 90, align: 'right', render: (library) => <CellNumber text={String(library.importList.length)} /> },
		{ id: 'entry', label: 'Entries', width: 90, align: 'right', render: (library) => <CellNumber text={String(library.entryCount)} /> },
		{ id: 'revision', label: 'Revision', width: 90, align: 'right', render: (library) => <CellNumber text={String(library.revision)} /> },
		{ id: 'expose', label: 'For deployment', width: 130, render: (library) => (library.isExposed ? <StatusBadge status="done" label={library.isShared ? 'shared' : 'exposed'} title={library.isShared ? 'Deployments of this account read it, and those of other accounts built under an environment offered to them' : 'A deployment of this account may read this library'} /> : <CellText text="not exposed" isMuted />) },
		{ id: 'time', label: 'Changed', width: 130, render: (library) => <CellNumber text={timeShort(library.timeUpdated)} /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title="Libraries" says="What a deployment takes: the entries of one kind, gathered from parses in an order, a later import taking the place of an earlier one of the same name.">
				<span ref={addRef}>
					<AddButton
						label="New library" title="A new library, of a kind chosen next"
						onClick={() => store.menuOpen({ kind: 'libraryNew', point: menuPointOf(addRef.current), go })}
					/>
				</span>
			</PlaceHead>
			<RemoteTable
				store={store} tableId="library" columnList={columnList} rowList={store.libraryList} rowIdGet={(library) => library.libraryId}
				emptyText="No library yet. Make one, then import a parse into it."
				onRowClick={(library) => go(placeBuild('library', library.libraryId))}
				onRowMenu={(library, point) => store.menuOpen({ kind: 'library', id: library.libraryId, point })}
			/>
		</div>
	);
});

// one library: its imports in their order (each a parse, moved and taken out in place), and the
// entries they resolve to, each saying which import it is of.
export const PlaceLibrary = observer(function PlaceLibrary({ store, go, libraryId }) {
	const library = store.libraryGet(libraryId);
	const addRef = useRef(null);
	if (!library) return null;
	const read = store.libraryContentGet(libraryId);
	const content = read.content;
	const importList = library.importList;
	const importSet = (list) => void store.libraryImportSet(libraryId, list, library.revision);
	const importMove = (index, step) => {
		const list = [...importList];
		[list[index], list[index + step]] = [list[index + step], list[index]];
		importSet(list);
	};
	const overrideNameSet = new Set((content?.overrideList ?? []).map((one) => one.name));
	const typeLabel = store.service.data?.libraryTypeList?.find((one) => one.id === library.libraryType)?.label ?? library.libraryType;
	const parseUnusedList = store.parseList.filter((parse) => !importList.some((one) => one.parseId === parse.parseId));
	const columnList = [
		...entryColumnListBuild(library.libraryType),
		{
			id: 'from', label: 'From import', width: 170,
			render: (entry) => (
				<CellTwoLine
					main={`${entry.importIndex + 1} · ${shaShort(entry.commitSha)}`}
					sub={overrideNameSet.has(entry.name) ? 'took the place of an earlier import' : ''}
				/>
			),
		},
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title={library.name} says={library.note}>
				<button
					type="button" className="doc-button" aria-pressed={library.isExposed} data-primary={library.isExposed ? '' : undefined}
					title={library.isExposed ? 'A deployment may read this library: click to keep it to yourself again' : 'Let a deployment read this library'}
					onClick={() => void store.libraryMetaSet(libraryId, { isExposed: !library.isExposed })}
				>
					{library.isExposed ? 'Exposed' : 'Expose'}
				</button>
				<button
					type="button" className="doc-button" aria-pressed={library.isShared} data-primary={library.isShared ? '' : undefined} disabled={!library.isExposed && !library.isShared}
					title={!library.isExposed && !library.isShared ? 'Expose it for deployment first: a library no deployment reads is shared with nobody'
						: library.isShared ? 'Deployments of other accounts read this library (instances of a template, under an environment you offer): click to share it no longer'
							: 'Let deployments of other accounts read this library: those of the instances of a template, built under an environment you offer'}
					onClick={() => void store.libraryMetaSet(libraryId, { isShared: !library.isShared })}
				>
					{library.isShared ? 'Shared' : 'Share'}
				</button>
			</PlaceHead>
			<div className="doc-fact-grid">
				<Fact label="Holds">{typeLabel}</Fact>
				<Fact label="Entries">{library.entryCount}</Fact>
				<Fact label="Revision" title="every change of its imports is a revision, kept as it was resolved">{library.revision}</Fact>
				<Fact label="Same name" title="an import of a later place takes the place of one of the same name">later import wins</Fact>
				<Fact label="Changed">{timeTextDisplay(library.timeUpdated)}</Fact>
			</div>
			<div className="doc-console-section">
				<span className="doc-console-section-title">Imports</span>
				<span className="doc-console-section-says">read from the first to the last</span>
				<span ref={addRef}>
					<AddButton
						label="Import a parse" isDisabled={parseUnusedList.length === 0}
						title={parseUnusedList.length === 0 ? 'Every parse of the account is imported already: parse a commit first' : 'Add a parse at the end of the imports'}
						onClick={() => store.menuOpen({ kind: 'importAdd', id: libraryId, point: menuPointOf(addRef.current) })}
					/>
				</span>
			</div>
			<div className="doc-console-list">
				{importList.length === 0 ? <div className="doc-console-list-empty">Nothing is imported yet: the library holds nothing.</div> : null}
				{importList.map((item, index) => {
					const parse = store.parseGet(item.parseId);
					const commit = parse ? store.commitGet(parse.commitId) : undefined;
					const given = content?.importList?.[index];
					return (
						<div key={item.parseId} className="doc-console-list-row">
							<span className="doc-console-list-index">{index + 1}</span>
							<button type="button" className="doc-console-list-main" title="Open this parse" onClick={() => go(placeBuild('parse', item.parseId, [library.libraryType]))}>
								<span className="doc-console-cell-main">{commit?.summary || shaShort(parse?.commitSha)}</span>
								<span className="doc-console-cell-sub">{shaShort(parse?.commitSha)} · parser {parse?.parserVersion ?? '?'}{item.ownerNameList ? ` · only of ${item.ownerNameList.join(', ')}` : ''}{item.nameList ? ` · ${countText(item.nameList.length, 'name', 'names')} named` : ''}</span>
							</button>
							<span className="doc-console-list-side">{given && given.parseId === item.parseId ? countText(given.entryCount, 'entry', 'entries') : ''}</span>
							<span className="doc-console-list-act">
								<button type="button" className="doc-console-row-menu" title="Earlier: what comes after it takes its place" aria-label="Move earlier" disabled={index === 0} onClick={() => importMove(index, -1)}><ArrowUp size={14} aria-hidden="true" /></button>
								<button type="button" className="doc-console-row-menu" title="Later: it takes the place of what comes before" aria-label="Move later" disabled={index === importList.length - 1} onClick={() => importMove(index, 1)}><ArrowDown size={14} aria-hidden="true" /></button>
								<button type="button" className="doc-console-row-menu" title="Take this import out of the library" aria-label="Take out" onClick={() => importSet(importList.filter((_one, at) => at !== index))}><X size={14} aria-hidden="true" /></button>
							</span>
						</div>
					);
				})}
			</div>
			<div className="doc-console-section">
				<span className="doc-console-section-title">What it holds</span>
				<span className="doc-console-section-says">{content ? `${countText(content.entryList.length, 'entry', 'entries')} at revision ${content.revision}` : ''}</span>
			</div>
			{read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : (
				<RemoteTable
					store={store} tableId={`library:${library.libraryType}`} columnList={columnList} rowList={content?.entryList ?? []} rowIdGet={(entry) => entry.name}
					emptyText={read.state === 'loading' && !content ? 'Reading the library' : 'The library holds nothing.'}
					onRowClick={(entry) => store.dialogOpen({ kind: 'entry', entry })}
				/>
			)}
		</div>
	);
});
