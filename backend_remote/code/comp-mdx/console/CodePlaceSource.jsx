import { observer } from 'mobx-react-lite';
import { ChevronRight, File, FileSymlink, Folder, FolderGit2, GitBranch, GitCommitHorizontal, Library, ListChecks, Plus, ScanSearch, Tag } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { ACTION_LABEL_BY_KIND, countByKindText, countText, placeBuild, shaShort, sizeText } from './code-format.js';
import { SECTION_BY_ID, parseKindDefaultGet } from './CodeNav.js';
import { CellNumber, CellText, CellTwoLine, CodeTable, Fact, StatusBadge } from './CodeTable.jsx';

// The places of the console that hold source: the service as a whole (how its resources hold
// together), the repositories, one repository (what can be taken out of it), the commits, one
// commit (its files, one folder at a time, and its parses). Each place draws the state of the
// console (CodeStore) and asks it for what a click does; where the reader is belongs to the
// console (go).

const timeShort = (text) => timeTextDisplay(text, { isYearShown: false });
// the ref a commit was taken out by: a branch or a tag as it is, a sha shortened
const refText = (ref) => (/^[0-9a-f]{40}$/.test(ref ?? '') ? shaShort(ref) : ref ?? '');

// ------------------------------------------------------------------------- the service

const CHAIN_LIST = [
	{ id: 'repo', Icon: FolderGit2, says: 'a git repository, kept as one zip of its .git folder', next: 'a commit is taken out of it' },
	{ id: 'commit', Icon: GitCommitHorizontal, says: 'the files of one commit, kept as one zip', next: 'a parse reads it' },
	{ id: 'parse', Icon: ScanSearch, says: 'what of react-doc a commit declares, kept as it was read', next: 'a library imports it' },
	{ id: 'library', Icon: Library, says: 'the entries of one kind a deployment takes, by name', next: '' },
];

// the top of the console: the four kinds of resources as a chain, each with how many the account
// holds, and what happened last. It says how things hold together before any list is read.
export const PlaceRoot = observer(function PlaceRoot({ store, go }) {
	const countBySection = { repo: store.repoList.length, commit: store.commitList.length, parse: store.parseList.length, library: store.libraryList.length };
	return (
		<div className="remote-code-root">
			<div className="remote-code-chain" role="list" aria-label="The resources of the service">
				{CHAIN_LIST.map((link) => (
					<div key={link.id} className="remote-code-chain-step" role="listitem">
						<button type="button" className="remote-code-chain-node" onClick={() => go(placeBuild(link.id))}>
							<span className="remote-code-chain-icon"><link.Icon size={18} aria-hidden="true" /></span>
							<span className="remote-code-chain-name">{SECTION_BY_ID[link.id].label}</span>
							<span className="remote-code-chain-count">{countBySection[link.id]}</span>
							<span className="remote-code-chain-says">{link.says}</span>
						</button>
						{link.next ? (
							<span className="remote-code-chain-link">
								<span className="remote-code-chain-line" aria-hidden="true" />
								<span className="remote-code-chain-word">{link.next}</span>
								<ChevronRight size={14} aria-hidden="true" />
							</span>
						) : null}
					</div>
				))}
			</div>
			<div className="remote-code-root-note">
				A repository is fetched anew or removed at any time: a commit taken out of it stands alone and only remembers where it came from. A parse holds its commit, and a library the parses it imports.
			</div>
			<div className="remote-code-section-head">
				<span className="remote-code-section-title"><ListChecks size={14} aria-hidden="true" />Latest actions</span>
				<button type="button" className="remote-code-link" onClick={() => go(placeBuild('action'))}>All actions</button>
			</div>
			<ActionTable store={store} tableId="rootAction" rowList={store.actionList.slice(0, 8)} emptyText="Nothing was done yet. Add a repository to begin." />
		</div>
	);
});

export const ActionTable = observer(function ActionTable({ store, tableId, rowList, emptyText }) {
	const columnList = [
		{ id: 'kind', label: 'Action', width: 190, render: (action) => <CellTwoLine main={ACTION_LABEL_BY_KIND[action.kind] ?? action.kind} sub={action.label} /> },
		{ id: 'status', label: 'State', width: 110, render: (action) => <StatusBadge status={action.status} title={action.message} /> },
		{ id: 'message', label: 'What it says', width: 340, render: (action) => <CellText text={action.message || action.logList[action.logList.length - 1]?.text || ''} isMuted={!action.message} /> },
		{ id: 'time', label: 'Started', width: 130, render: (action) => <CellNumber text={timeShort(action.timeStarted || action.timeCreated)} /> },
	];
	return (
		<CodeTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(action) => action.actionId} emptyText={emptyText}
			onRowClick={(action) => store.dialogOpen({ kind: 'actionLog', actionId: action.actionId })}
		/>
	);
});

export const PlaceActionList = observer(function PlaceActionList({ store }) {
	return (
		<div className="remote-code-place">
			<PlaceHead title="Actions" says="What the service was asked to do that takes longer than a request: a repository fetched, a commit taken out, a commit parsed. A click shows the log of one." />
			<ActionTable store={store} tableId="action" rowList={store.actionList} emptyText="Nothing was done yet." />
		</div>
	);
});

// the first lines of a place: what it is, what it is for, and the one thing added there
export function PlaceHead({ title, says, children }) {
	return (
		<div className="remote-code-place-head">
			<div className="remote-code-place-title">
				<span className="remote-code-place-name">{title}</span>
				{children}
			</div>
			{says ? <div className="remote-code-place-says">{says}</div> : null}
		</div>
	);
}

export function AddButton({ label, title, onClick, isDisabled = false }) {
	return (
		<button type="button" className="doc-button remote-code-add" title={title} disabled={isDisabled} onClick={onClick}>
			<Plus size={12} aria-hidden="true" /><span>{label}</span>
		</button>
	);
}

// ------------------------------------------------------------------------ repositories

function repoStateOf(store, repo) {
	const action = store.actionOpenOf('repo', repo.repoId);
	if (action) return { status: 'running', label: ACTION_LABEL_BY_KIND[action.kind] === 'Take out a commit' ? 'taking out' : 'fetching' };
	if (repo.status === 'failed') return { status: 'failed', label: 'not fetched' };
	if (repo.status === 'adding') return { status: 'adding', label: 'fetching' };
	return { status: 'ready', label: 'ready' };
}

export const PlaceRepoList = observer(function PlaceRepoList({ store, go }) {
	const columnList = [
		{ id: 'name', label: 'Repository', width: 300, render: (repo) => <CellTwoLine main={repo.name} sub={repo.origin?.url} /> },
		{ id: 'state', label: 'State', width: 120, render: (repo) => { const state = repoStateOf(store, repo); return <StatusBadge status={state.status} label={state.label} title={repo.message} />; } },
		{ id: 'head', label: 'Default branch', width: 210, render: (repo) => (repo.headSha ? <CellTwoLine main={repo.refDefault || '(none)'} sub={`at ${shaShort(repo.headSha)}`} /> : <CellText text={repo.message || ''} isMuted />) },
		{ id: 'size', label: 'Zip', width: 90, align: 'right', render: (repo) => <CellNumber text={repo.zip ? sizeText(repo.zip.size) : ''} /> },
		{ id: 'time', label: 'Fetched', width: 130, render: (repo) => <CellNumber text={repo.zip ? timeShort(repo.zip.timeFetched) : ''} /> },
	];
	return (
		<div className="remote-code-place">
			<PlaceHead title="Repositories" says="Git repositories, each kept as one zip of its .git folder. A fetch puts a new zip in the place of the one before.">
				<AddButton label="Add a repository" title="Add a repository by its url" onClick={() => store.dialogOpen({ kind: 'repoAdd' })} />
			</PlaceHead>
			<CodeTable
				store={store} tableId="repo" columnList={columnList} rowList={store.repoList} rowIdGet={(repo) => repo.repoId}
				emptyText="No repository yet. Add one by its url."
				onRowClick={(repo) => go(placeBuild('repo', repo.repoId))}
				onRowMenu={(repo, point) => store.menuOpen({ kind: 'repo', id: repo.repoId, point })}
			/>
		</div>
	);
});

// one repository: what it is, and what can be taken out of it. A row is a commit the zip holds
// (the branches and tags, then the latest commits of the default branch): a click takes it out, or
// opens it when the account holds it already.
export const PlaceRepo = observer(function PlaceRepo({ store, go, repoId }) {
	const repo = store.repoGet(repoId);
	if (!repo) return null;
	const state = repoStateOf(store, repo);
	const isBusy = state.status !== 'ready';
	const rowList = [
		...repo.refList.map((ref) => ({ id: `ref:${ref.kind}:${ref.name}`, sha: ref.sha, name: ref.name, refKind: ref.kind, summary: '', time: '', authorName: '' })),
		...repo.commitRecentList.map((commit) => ({ id: `commit:${commit.sha}`, sha: commit.sha, name: '', refKind: '', summary: commit.summary, time: commit.time, authorName: commit.authorName })),
	];
	const summaryBySha = new Map(repo.commitRecentList.map((commit) => [commit.sha, commit]));
	const columnList = [
		{
			id: 'what', label: 'Branch, tag or commit', width: 330,
			render: (row) => {
				const Icon = row.refKind === 'tag' ? Tag : row.refKind === 'branch' ? GitBranch : GitCommitHorizontal;
				const brief = summaryBySha.get(row.sha);
				return (
					<span className="remote-code-cell-icon">
						<Icon size={14} aria-hidden="true" />
						<CellTwoLine main={row.name || row.summary || shaShort(row.sha)} sub={row.name ? brief?.summary ?? '' : row.authorName} />
					</span>
				);
			},
		},
		{ id: 'sha', label: 'Commit', width: 110, render: (row) => <CellNumber text={shaShort(row.sha)} title={row.sha} /> },
		{ id: 'time', label: 'Made', width: 130, render: (row) => <CellNumber text={timeShort(row.time || summaryBySha.get(row.sha)?.time || '')} /> },
		{
			id: 'held', label: 'In the service', width: 150,
			render: (row) => (store.commitOfShaGet(row.sha) ? <StatusBadge status="done" label="taken out" title="The account holds this commit: a click opens it" /> : <CellText text={isBusy ? '' : 'click to take out'} isMuted />),
		},
	];
	const rowActivate = (row) => {
		const commit = store.commitOfShaGet(row.sha);
		if (commit) go(placeBuild('commit', commit.commitId));
		else if (!isBusy) void store.commitExtract(repoId, row.sha);
	};
	return (
		<div className="remote-code-place">
			<PlaceHead title={repo.name} says={repo.origin?.url}>
				<StatusBadge status={state.status} label={state.label} title={repo.message} />
				<button type="button" className="doc-button" disabled={isBusy} title={isBusy ? 'An action is at work on this repository' : 'Fetch it from its url again: a new zip takes the place of this one'} onClick={() => void store.repoFetch(repoId)}>Fetch again</button>
			</PlaceHead>
			{repo.status === 'failed' ? <div className="doc-note" data-error>{repo.message || 'The repository could not be fetched.'}</div> : null}
			<div className="remote-code-fact-grid">
				<Fact label="Default branch">{repo.refDefault || '—'}</Fact>
				<Fact label="Zip">{repo.zip ? sizeText(repo.zip.size) : '—'}</Fact>
				<Fact label="Fetched">{repo.zip ? timeTextDisplay(repo.zip.timeFetched) : '—'}</Fact>
				<Fact label="Branches and tags">{repo.refCount}</Fact>
				<Fact label="History" title={repo.isShallow ? `only the last ${repo.depth} commits of each branch were fetched` : 'every commit of every branch'}>{repo.isShallow ? `the last ${repo.depth}` : 'whole'}</Fact>
				<Fact label="Added">{timeTextDisplay(repo.timeCreated)}</Fact>
			</div>
			<div className="remote-code-section-head">
				<span className="remote-code-section-title">What can be taken out</span>
				<span className="remote-code-section-says">its branches and tags, then the latest commits of {repo.refDefault || 'the default branch'}</span>
			</div>
			<CodeTable
				store={store} tableId="repoRef" columnList={columnList} rowList={rowList}
				emptyText={repo.zip ? 'The repository has no commit.' : 'The repository has no zip yet.'}
				onRowClick={rowActivate}
			/>
		</div>
	);
});

// ----------------------------------------------------------------------------- commits

export const PlaceCommitList = observer(function PlaceCommitList({ store, go }) {
	const columnList = [
		{ id: 'commit', label: 'Commit', width: 340, render: (commit) => <CellTwoLine main={commit.summary || shaShort(commit.sha)} sub={`${shaShort(commit.sha)} · ${commit.authorName}`} title={commit.message} /> },
		{ id: 'time', label: 'Made', width: 130, render: (commit) => <CellNumber text={timeShort(commit.time)} /> },
		{
			id: 'source', label: 'Taken out of', width: 200,
			render: (commit) => <CellTwoLine main={commit.source?.repoName || '—'} sub={store.repoGet(commit.source?.repoId) ? refText(commit.source?.ref) : 'the repository was removed'} title={commit.source?.url} />,
		},
		{ id: 'files', label: 'Files', width: 80, align: 'right', render: (commit) => <CellNumber text={String(commit.fileCount)} title={`${sizeText(commit.size)} unzipped`} /> },
		{ id: 'size', label: 'Zip', width: 90, align: 'right', render: (commit) => <CellNumber text={sizeText(commit.zipSize)} /> },
		{
			id: 'parse', label: 'Parses', width: 110,
			render: (commit) => {
				if (store.actionOpenOf('commit', commit.commitId)) return <StatusBadge status="running" label="parsing" />;
				const count = store.parseListOfCommit(commit.commitId).length;
				return <CellText text={count ? countText(count, 'parse', 'parses') : 'not parsed'} isMuted={!count} />;
			},
		},
	];
	return (
		<div className="remote-code-place">
			<PlaceHead title="Commits" says="The files of one commit each, kept as one zip. A commit is taken out of a repository, on the page of that repository." />
			<CodeTable
				store={store} tableId="commit" columnList={columnList} rowList={store.commitList} rowIdGet={(commit) => commit.commitId}
				emptyText="No commit yet. Open a repository and take one out."
				onRowClick={(commit) => go(placeBuild('commit', commit.commitId))}
				onRowMenu={(commit, point) => store.menuOpen({ kind: 'commit', id: commit.commitId, point })}
			/>
		</div>
	);
});

const FILE_ICON_BY_KIND = { dir: Folder, file: File, link: FileSymlink, submodule: FolderGit2 };
const FILE_WORD_BY_KIND = { dir: 'folder', file: 'file', link: 'link', submodule: 'submodule' };
const COMMIT_VIEW_LIST = [{ value: 'file', label: 'Files' }, { value: 'parse', label: 'Parses' }];

// one commit: its files one folder at a time (the folder is the place: the path bar walks it), or
// its parses. The view is a state of the console, kept while the reader walks the folders.
export const PlaceCommit = observer(function PlaceCommit({ store, go, commitId, pathList, view, viewSet }) {
	const commit = store.commitGet(commitId);
	if (!commit) return null;
	const parseList = store.parseListOfCommit(commitId);
	const isParsing = Boolean(store.actionOpenOf('commit', commitId));
	const viewShown = pathList.length > 0 ? 'file' : view;
	return (
		<div className="remote-code-place">
			<PlaceHead title={commit.summary || shaShort(commit.sha)} says={`${commit.sha} · ${commit.authorName} · ${timeTextDisplay(commit.time)}`}>
				<button type="button" className="doc-button" disabled={isParsing} title={isParsing ? 'The commit is being parsed' : 'Read what of react-doc this commit declares: a parse of its own each time'} onClick={() => void store.parseRun(commitId)}>
					{isParsing ? 'Parsing' : parseList.length ? 'Parse again' : 'Parse'}
				</button>
			</PlaceHead>
			<div className="remote-code-fact-grid">
				<Fact label="Taken out of" title={commit.source?.url}>{commit.source?.repoName || '—'}{store.repoGet(commit.source?.repoId) ? '' : ' (removed)'}</Fact>
				<Fact label="Ref" title={commit.source?.ref}>{refText(commit.source?.ref) || '—'}</Fact>
				<Fact label="Files">{commit.fileCount}</Fact>
				<Fact label="Size" title="its files unzipped, and its zip">{sizeText(commit.size)} · zip {sizeText(commit.zipSize)}</Fact>
				<Fact label="Taken out">{timeTextDisplay(commit.timeCreated)}</Fact>
				<Fact label="Parses">{parseList.length}</Fact>
			</div>
			<div className="remote-code-section-head">
				<SegmentedControl
					data={{ valueSelected: viewShown, segList: COMMIT_VIEW_LIST.map((one) => (one.value === 'parse' ? { ...one, label: `Parses ${parseList.length}` } : one)) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => {
						if (eventType !== 'valueSelectedChange') return;
						viewSet(eventData.valueSelected);
						if (pathList.length > 0) go(placeBuild('commit', commitId));
					}}
				/>
				{viewShown === 'file' ? <span className="remote-code-section-says">/{pathList.join('/')}</span> : null}
			</div>
			{viewShown === 'file'
				? <CommitFileTable store={store} go={go} commitId={commitId} pathList={pathList} />
				: <ParseTable store={store} go={go} tableId="commitParse" rowList={parseList} emptyText="Not parsed yet. Parse it to see what of react-doc it declares." />}
		</div>
	);
});

const CommitFileTable = observer(function CommitFileTable({ store, go, commitId, pathList }) {
	const read = store.fileListGet(commitId, pathList.join('/'));
	const columnList = [
		{
			id: 'name', label: 'Name', width: 380,
			render: (item) => {
				const Icon = FILE_ICON_BY_KIND[item.kind] ?? File;
				return <span className="remote-code-cell-icon" data-kind={item.kind}><Icon size={14} aria-hidden="true" /><CellText text={item.name} /></span>;
			},
		},
		{ id: 'kind', label: 'Kind', width: 110, render: (item) => <CellText text={FILE_WORD_BY_KIND[item.kind] ?? item.kind} isMuted /> },
		{ id: 'count', label: 'Files below', width: 110, align: 'right', render: (item) => <CellNumber text={item.kind === 'dir' ? String(item.fileCount) : ''} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (item) => <CellNumber text={item.kind === 'submodule' ? '' : sizeText(item.size)} /> },
	];
	if (read.state === 'error') return <div className="doc-note" data-error>{read.message}</div>;
	return (
		<CodeTable
			store={store} tableId="commitFile" columnList={columnList} rowList={read.itemList ?? []} rowIdGet={(item) => item.name}
			emptyText={read.state === 'loading' ? 'Reading the folder' : 'The folder is empty.'}
			onRowClick={(item) => { if (item.kind === 'dir') go(placeBuild('commit', commitId, [...pathList, item.name])); }}
		/>
	);
});

// the parses of the account, or of one commit
export const ParseTable = observer(function ParseTable({ store, go, tableId, rowList, emptyText, isCommitShown = false }) {
	const columnList = [
		...(isCommitShown ? [{
			id: 'commit', label: 'Commit', width: 300,
			render: (parse) => { const commit = store.commitGet(parse.commitId); return <CellTwoLine main={commit?.summary || shaShort(parse.commitSha)} sub={shaShort(parse.commitSha)} />; },
		}] : []),
		{ id: 'found', label: 'What it found', width: 330, render: (parse) => <CellText text={countByKindText(parse.countByKind)} /> },
		{ id: 'problem', label: 'Problems', width: 100, align: 'right', render: (parse) => <CellNumber text={parse.problemCount ? String(parse.problemCount) : ''} title="manifests that could not be read" /> },
		{ id: 'parser', label: 'Parser', width: 80, align: 'right', render: (parse) => <CellNumber text={String(parse.parserVersion)} title="the version of the parser that read it" /> },
		{ id: 'time', label: 'Parsed', width: 130, render: (parse) => <CellNumber text={timeShort(parse.timeCreated)} /> },
		{
			id: 'library', label: 'Imported by', width: 150,
			render: (parse) => { const count = store.libraryListOfParse(parse.parseId).length; return <CellText text={count ? countText(count, 'library', 'libraries') : ''} isMuted />; },
		},
	];
	return (
		<CodeTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(parse) => parse.parseId} emptyText={emptyText}
			onRowClick={(parse) => go(placeBuild('parse', parse.parseId, [parseKindDefaultGet(parse)]))}
			onRowMenu={(parse, point) => store.menuOpen({ kind: 'parse', id: parse.parseId, point })}
		/>
	);
});
