import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Download, Eye, EyeOff, GitCommitHorizontal, Pencil, RefreshCw, ScanSearch, Trash2, Users, UserX } from 'lucide-react';
import { docMenuEntryBuild, docMenuSeparatorBuild, timeTextDisplay } from '@wwf971/react-doc';
import { ActionLogPopup, ConfirmForm, FieldForm, RemoteMenu, RemotePopup } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { Fact, FactGrid } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { KIND_BY_ID, countText, placeBuild, shaShort } from './code-format.js';

// What opens over the console: the menu of a thing (its ⋯ and a right click), and the dialogs: the
// one field a thing is added or renamed with, the question before a removal, the log of an action,
// what an entry declares, the problems of a parse. A form is never part of a place: it opens here,
// from the thing it is about. The frame of a dialog, the form of one field, the question before a
// removal and the log of an action are those of every console (remote-console: RemoteDialog.jsx);
// here: what a code service offers.

// ------------------------------------------------------------------------------- menus

export function CodeMenu({ store, go }) {
	return <RemoteMenu store={store} go={go} build={menuBuild} />;
}

function menuBuild(store, menu, go) {
	if (menu.kind === 'repo') {
		const repo = store.repoGet(menu.id);
		const busy = repo && (store.actionOpenOf('repo', repo.repoId) || repo.status === 'adding') ? 'An action is at work on this repository' : '';
		const noZip = repo?.zip ? '' : 'The repository has no zip yet';
		return {
			itemList: [
				docMenuEntryBuild('fetch', RefreshCw, 'Fetch again', { reason: busy, title: 'A new zip takes the place of the one it has' }),
				docMenuEntryBuild('extract', GitCommitHorizontal, 'Take out the latest commit', { reason: busy || noZip, title: `The commit ${repo?.refDefault || 'the default branch'} is at` }),
				docMenuEntryBuild('download', Download, 'Download the zip', { reason: noZip }),
				docMenuEntryBuild('rename', Pencil, 'Rename…'),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: busy, isDanger: true }),
			],
			act: {
				fetch: () => void store.repoFetch(menu.id),
				extract: () => void store.commitExtract(menu.id, ''),
				download: () => void store.repoDownload(menu.id),
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'repo', id: menu.id, name: repo?.name ?? '' }),
				remove: () => store.dialogOpen({ kind: 'remove', thing: 'repo', id: menu.id, label: repo?.name ?? '', says: 'Its zip is removed. The commits taken out of it stay as they are.' }),
			},
		};
	}
	if (menu.kind === 'commit') {
		const commit = store.commitGet(menu.id);
		const parseCount = store.parseListOfCommit(menu.id).length;
		const parsing = store.actionOpenOf('commit', menu.id) ? 'The commit is being parsed' : '';
		return {
			itemList: [
				docMenuEntryBuild('parse', ScanSearch, parseCount ? 'Parse again' : 'Parse', { reason: parsing }),
				docMenuEntryBuild('download', Download, 'Download the zip'),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: parsing || (parseCount ? `${countText(parseCount, 'parse reads', 'parses read')} this commit: remove them first` : ''), isDanger: true }),
			],
			act: {
				parse: () => void store.parseRun(menu.id),
				download: () => void store.commitDownload(menu.id),
				remove: () => store.dialogOpen({ kind: 'remove', thing: 'commit', id: menu.id, label: `${shaShort(commit?.sha)} ${commit?.summary ?? ''}`, says: 'The zip of its files is removed.' }),
			},
		};
	}
	if (menu.kind === 'parse') {
		const parse = store.parseGet(menu.id);
		const libraryCount = store.libraryListOfParse(menu.id).length;
		return {
			itemList: [docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: libraryCount ? `${countText(libraryCount, 'library imports', 'libraries import')} this parse: take it out of them first` : '', isDanger: true })],
			act: { remove: () => store.dialogOpen({ kind: 'remove', thing: 'parse', id: menu.id, label: `the parse of ${shaShort(parse?.commitSha)}`, says: 'What it found is removed. Its commit stays.' }) },
		};
	}
	if (menu.kind === 'library') {
		const library = store.libraryGet(menu.id);
		return {
			itemList: [
				docMenuEntryBuild('rename', Pencil, 'Rename…'),
				docMenuEntryBuild('expose', library?.isExposed ? EyeOff : Eye, library?.isExposed ? 'Keep it to yourself' : 'Expose for deployment'),
				docMenuEntryBuild('share', library?.isShared ? UserX : Users, library?.isShared ? 'Share with other accounts no longer' : 'Share with other accounts', {
					reason: library?.isExposed || library?.isShared ? '' : 'Expose it for deployment first: a library no deployment reads is shared with nobody',
					title: 'A deployment of another account reads it: one of an instance of a template, built under an environment you offer',
				}),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { isDanger: true }),
			],
			act: {
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'library', id: menu.id, name: library?.name ?? '' }),
				expose: () => void store.libraryMetaSet(menu.id, { isExposed: !library?.isExposed }),
				share: () => void store.libraryMetaSet(menu.id, { isShared: !library?.isShared }),
				remove: () => store.dialogOpen({ kind: 'remove', thing: 'library', id: menu.id, label: library?.name ?? '', says: 'Every revision of it is removed. The parses it imports stay.' }),
			},
		};
	}
	if (menu.kind === 'libraryNew') {
		// a library is made at once, with the next free name, and opened: its name is changed later
		const typeList = store.service.data?.libraryTypeList ?? [];
		return {
			itemList: typeList.map((type) => docMenuEntryBuild(type.id, null, type.label, { title: `A library of ${type.label.toLowerCase()}` })),
			act: Object.fromEntries(typeList.map((type) => [type.id, async () => {
				const result = await store.libraryCreate(type.id);
				if (result.code === 0) (menu.go ?? go)(placeBuild('library', result.data.library.libraryId));
			}])),
		};
	}
	if (menu.kind === 'importAdd') {
		const library = store.libraryGet(menu.id);
		const importList = library?.importList ?? [];
		const parseList = store.parseList.filter((parse) => !importList.some((one) => one.parseId === parse.parseId));
		return {
			itemList: parseList.map((parse) => {
				const commit = store.commitGet(parse.commitId);
				const count = parse.countByKind?.[library?.libraryType] ?? 0;
				return docMenuEntryBuild(parse.parseId, null, `${shaShort(parse.commitSha)} · ${commit?.summary ?? ''}`.slice(0, 70), { title: `${countText(count, KIND_BY_ID[library?.libraryType]?.one ?? 'entry', KIND_BY_ID[library?.libraryType]?.many ?? 'entries')}, parsed ${timeTextDisplay(parse.timeCreated)}` });
			}),
			act: Object.fromEntries(parseList.map((parse) => [parse.parseId, () => void store.libraryImportSet(menu.id, [...importList, { parseId: parse.parseId }], library.revision)])),
		};
	}
	return { itemList: [], act: {} };
}

// ----------------------------------------------------------------------------- dialogs

export const CodeDialog = observer(function CodeDialog({ store, go }) {
	const { dialog } = store;
	const kind = dialog?.kind ?? '';
	return (
		<>
			<RemotePopup panelId="remoteCodeRepoAdd" title="Add a repository" isOpen={kind === 'repoAdd'} onClose={store.dialogClose}>
				<RepoAddForm store={store} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteCodeRename" title="Rename" isOpen={kind === 'rename'} onClose={store.dialogClose}>
				<RenameForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteCodeRemove" title="Remove" isOpen={kind === 'remove'} onClose={store.dialogClose}>
				<RemoveForm store={store} dialog={dialog} go={go} />
			</RemotePopup>
			<ActionLogPopup store={store} go={go} panelId="remoteCodeAction" />
			<RemotePopup panelId="remoteCodeEntry" title={kind === 'entry' ? dialog.entry.name : 'Entry'} isOpen={kind === 'entry'} onClose={store.dialogClose} isWide>
				<EntryDetail store={store} entry={dialog?.entry} parseId={dialog?.parseId} />
			</RemotePopup>
			<RemotePopup panelId="remoteCodeProblem" title="Problems of the parse" isOpen={kind === 'problem'} onClose={store.dialogClose} isWide>
				<ProblemList store={store} parseId={dialog?.parseId} />
			</RemotePopup>
		</>
	);
});

const RepoAddForm = observer(function RepoAddForm({ store, go }) {
	const hostList = store.service.data?.originHostList ?? [];
	return (
		<FieldForm
			label="The url of the repository"
			placeholder={`https://${hostList[0] ?? 'github.com'}/owner/name`}
			note={`The service fetches the whole repository from its host and keeps it as one zip. Repositories are fetched from ${hostList.join(', ') || 'the hosts the service allows'}, and must be readable without an account there.`}
			actionLabel="Add"
			onCancel={store.dialogClose}
			onSubmit={async (url) => {
				const result = await store.repoAdd(url);
				// a url added already is that repository: the place of the one it is
				const repoId = result.code === 0 ? result.data.repo.repoId : result.data?.repoId;
				if (repoId) {
					store.dialogClose();
					go(placeBuild('repo', repoId));
					return { code: 0 };
				}
				return result;
			}}
		/>
	);
});

const RenameForm = observer(function RenameForm({ store, dialog }) {
	return (
		<FieldForm
			label="Name" valueStart={dialog.name} actionLabel="Rename" onCancel={store.dialogClose}
			onSubmit={async (name) => {
				const result = dialog.thing === 'repo' ? await store.repoRename(dialog.id, name) : await store.libraryMetaSet(dialog.id, { name });
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
});

// the kinds whose entries keep their declaration as written
const ENTRY_KIND_DECLARED_LIST = ['type', 'auth-kind', 'asset-storage-type'];
const REMOVE_BY_THING = { repo: 'repoDelete', commit: 'commitDelete', parse: 'parseDelete', library: 'libraryDelete' };

function RemoveForm({ store, dialog, go }) {
	return (
		<ConfirmForm
			what={<>Remove <b>{dialog.label}</b>?</>} says={dialog.says} onCancel={store.dialogClose}
			onConfirm={async () => {
				const result = await store[REMOVE_BY_THING[dialog.thing]](dialog.id);
				if (result.code === 0) {
					store.dialogClose();
					go(placeBuild(dialog.thing));
				}
				return result;
			}}
		/>
	);
}

// what one entry declares: where it is in the commit, and what the parser read of it. The whole
// declaration (the yaml of a type as written) is left out of a listing, and read here when asked for.
const EntryDetail = observer(function EntryDetail({ store, entry, parseId }) {
	const [declared, declaredSet] = useState({ data: null, message: '' });
	const parseIdOfEntry = entry.parseId ?? parseId ?? '';
	const data = Object.fromEntries(Object.entries(entry.data ?? {}).filter(([key]) => key !== 'declared'));
	const isDeclaredOffered = ENTRY_KIND_DECLARED_LIST.includes(entry.kind) && parseIdOfEntry && declared.data === null;
	const declaredRead = async () => {
		const result = await store.api.parseEntryList({ parseId: parseIdOfEntry, kind: entry.kind, isDeclaredIncluded: 'true' });
		const found = result.code === 0 ? result.data.entryList.find((one) => one.entryId === entry.entryId) : undefined;
		declaredSet(found ? { data: found.data, message: '' } : { data: null, message: result.message || 'The declaration was not found.' });
	};
	return (
		<div className="doc-console-detail">
			<div className="doc-console-detail-head">
				<span className="doc-console-name">{entry.label || entry.name}</span>
				<span className="doc-console-cell-sub">{KIND_BY_ID[entry.kind]?.one ?? entry.kind}</span>
			</div>
			{entry.description ? <div className="doc-note">{entry.description}</div> : null}
			<FactGrid isSingle>
				<Fact label="Name">{entry.name}</Fact>
				<Fact label="Declared by">{entry.owner?.name} ({entry.owner?.kind})</Fact>
				<Fact label="In the commit at">{entry.path || '/'}</Fact>
				{entry.commitSha ? <Fact label="Of the commit">{shaShort(entry.commitSha)}</Fact> : null}
				{entry.importIndex !== undefined ? <Fact label="From import">{entry.importIndex + 1}</Fact> : null}
			</FactGrid>
			<pre className="doc-console-code">{JSON.stringify(declared.data ?? data, null, 2)}</pre>
			{isDeclaredOffered ? (
				<div className="doc-auth-button-row">
					<span className="doc-note" data-error>{declared.message}</span>
					<button type="button" className="doc-button" onClick={() => void declaredRead()}>Show the declaration as read</button>
				</div>
			) : null}
		</div>
	);
});

const ProblemList = observer(function ProblemList({ store, parseId }) {
	const read = store.parseInfoGet(parseId);
	if (read.state === 'error') return <div className="doc-note" data-error>{read.message}</div>;
	if (!read.problemList) return <div className="doc-status">Reading the problems</div>;
	return (
		<div className="doc-console-detail">
			<div className="doc-note">A manifest that cannot be read is left out, and everything else the commit declares is still found.</div>
			<div className="doc-console-log">
				{read.problemList.map((problem, index) => (
					<div key={index} className="doc-console-log-item">
						<span className="doc-console-cell-main">{problem.path}</span>
						<span className="doc-console-cell-sub">{problem.message}</span>
					</div>
				))}
			</div>
		</div>
	);
});
