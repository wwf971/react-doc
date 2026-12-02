import { useLayoutEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
	ArrowRight, ArrowUpLeft, Clapperboard, Copy, Ellipsis, FileQuestion, Folder, FolderPlus, GitBranch, GraduationCap, Layers, LayoutDashboard, LayoutGrid, Lock, Pencil, Plus,
	SquareDashedMousePointer, Trash2, Workflow,
} from 'lucide-react';
import { EditValueInline, ObjectFrontendMode, PortalSwitcher } from '@wwf971/react-doc';
import {
	DeskBar, DeskBarDivider, DeskBarSpace, DeskBarTitle, DeskDocPageButton, DeskGitChip, DeskIconGrid, DeskNameField, DeskPath, DeskShell, DeskSide, DeskSideNote, DeskSideTitle, DeskSideTree,
	DeskTable, deskDropPropsGet, deskTitleMenuOpen,
} from '@wwf971/react-comp-misc/mui/desk';
import { SearchField } from '@wwf971/react-comp-misc/mui';
import { PageModeSwitch, viewModeListOf } from '@wwf971/react-comp-misc/mui/PageModeSwitch.jsx';
import { OrderSwitch } from '@wwf971/react-comp-misc/mui/OrderSwitch.jsx';
import { hostSet } from '@wwf971/react-comp-misc/mui/host.js';
import {
	Alert, Box, Button, Card, CardActionArea, CardContent, Chip, Divider, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Snackbar, Stack, ToggleButton, Tooltip, Typography,
} from '@wwf971/react-comp-misc/mui/material.js';
import { useMigDocConsole } from '../../MigDocConsoleStore.js';
import { MIGDOC_ROOT, migDocOverviewPathGet, migDocTutorialPathGet } from '../../migdoc-console-model.js';
import { MIGDOC_KIND_LIST, migDocKindGet } from '../../migdoc-kind.js';
import './MigDocPortalConsole.css';

// the field a name is typed in where it stands, which the desk takes from its page (@react-comp-misc/mui/README.md#the-host)
hostSet({ EditValueInline });

// what a place holds, each figure as an icon or one a row
const CONSOLE_VIEW_MODE_LIST = viewModeListOf('Each figure as an icon', 'One figure a row, in columns');

// The portal Console of the object Diagrams (../../README.md#the-console): the figures explaining
// db-migration-tool as an app for whoever makes them, in the look of cv's portal Desk and built of the
// same parts (the desk of react-comp-misc's Material UI kit, @react-comp-misc/mui/README.md#the-desk):
//
//   ┌ [▣ Console⌄] │ Diagrams 6 figures [⌕ find] [Edit] [+ New ⌄]          [Tutorial] [Doc page] ┐
//   ├──────────────┬────────────────────────────────────────────────────────────────────────────┤
//   │ Every fig. 6 │ Every figure › Main › Check                                                 │
//   │ PARTITIONS   │ Check                           [New folder] [+ New ⌄]   [≣ | ▦]            │
//   │ ▾ Main     5 │ ┌──────────────────────────────────────────────────────────────────────┐  │
//   │   Overview   │ │ what the place holds: a table (list) or tiles (icons); a figure drawn │  │
//   │   Tutorial   │ │ by its component, edited in place while Edit is on                    │  │
//   │   ▸ Check  2 │ └──────────────────────────────────────────────────────────────────────┘  │
//   │ ▸ Playground │                                                                            │
//   └──────────────┴────────────────────────────────────────────────────────────────────────────┘
//
// A click enters (a partition, a folder, a figure); the place is the address of the portal, so Back and
// Forward are the browser's. Filing and naming need no Edit, as in cv's Desk; Edit is whether a figure
// is changed where it is drawn. Its words are English: it is for whoever makes the figures.

const KIND_ICON_BY_ID = { animation: Clapperboard, canvas: SquareDashedMousePointer, scenes: Layers, mermaid: Workflow, tutorial: GraduationCap };

// the icon of a place: a folder, the overview, the tutorial, a figure of its kind
function placeIconGet(place, size) {
	if (place.level === 'folder') return <Folder size={size} className="desk-kit-folder-icon" aria-hidden="true" />;
	if (place.meta?.isOverview) return <LayoutDashboard size={size} aria-hidden="true" />;
	const Icon = KIND_ICON_BY_ID[place.kind] ?? FileQuestion;
	return <Icon size={size} aria-hidden="true" />;
}

function placeToneGet(place) {
	if (place.level === 'folder') return 'folder';
	if (place.meta?.isOverview) return 'slate';
	return migDocKindGet(place.kind)?.tone;
}

const countText = (count) => `${count} item${count === 1 ? '' : 's'}`;

export const MigDocPortalConsole = observer(function MigDocPortalConsole({ config = {} }) {
	const store = useMigDocConsole(config);
	const portal = config.portal;
	const service = config.objectFrontend;
	if (!portal || !service) return <p className="doc-error">MigDocPortalConsole is the component of a portal of the object Diagrams.</p>;
	return (
		<DeskShell className="migdoc-console" device={portal.device} lang="en"
			bar={<ConsoleBar store={store} />}
			side={<ConsoleSide store={store} />}
			after={(
				<Snackbar open={Boolean(store.message)} autoHideDuration={6000} onClose={() => store.messageClear()} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
					<Alert severity="warning" onClose={() => store.messageClear()}>{store.message}</Alert>
				</Snackbar>
			)}>
			{store.find.trim() ? <ConsoleFound store={store} /> : <ConsolePlace store={store} />}
		</DeskShell>
	);
});

// ---------- the bar ----------

const ConsoleBar = observer(function ConsoleBar({ store }) {
	const { portal, service } = store;
	const isWritable = service.isWritable;
	const tutorialId = `${service.ref}/tutorial`;
	return (
		<DeskBar>
			<PortalSwitcher />
			<DeskBarDivider />
			<DeskBarTitle title={service.object.name || 'Diagrams'} count={countText(store.console.countGet(MIGDOC_ROOT))} />
			<SearchField className="desk-kit-find" fullWidth={false} value={store.find} onChange={(text) => store.findSet(text)} placeholder="Find a figure" label="Find a figure by its name, its path, its kind or its folder" />
			<Tooltip title={isWritable ? 'Whether a figure is changed where it is drawn: its editor over it' : service.writeUnavailableReason}>
				<span>
					<ToggleButton size="small" value="edit" selected={portal.isEditing} disabled={!isWritable} onChange={() => portal.editSet(!portal.isEditing)}>
						<Pencil size={13} /><Box component="span" sx={{ ml: 0.75 }}>{portal.isEditing ? 'Editing' : 'Edit'}</Box>
					</ToggleButton>
				</span>
			</Tooltip>
			<NewFigureButton store={store} variant="contained" />
			<DeskBarSpace />
			<Tooltip title="The tutorial as whoever uses db-migration-tool sees it">
				<Button variant="text" startIcon={<GraduationCap size={14} />} onClick={() => portal.open(tutorialId, { at: store.partition ? `/${store.partition}` : '' })}>Tutorial</Button>
			</Tooltip>
			<DeskDocPageButton label="Doc page" title="Leave the app for the pages of its doc page" onClick={() => portal.docOpen()} />
		</DeskBar>
	);
});

// New: a figure of a kind, made at once in the place shown (its folder), named by default and typed there
const NewFigureButton = observer(function NewFigureButton({ store, variant = 'outlined', parentPath }) {
	const [anchor, anchorSet] = useState(null);
	const problem = store.writeProblemGet(store.console.placeGet(parentPath ?? store.placeShown?.path)?.partition || store.partitionDefault);
	return (
		<>
			<Tooltip title={problem || 'A new figure here: an animation, a canvas or a canvas of scenes'}>
				<span><Button variant={variant} disabled={Boolean(problem)} startIcon={<Plus size={14} />} onClick={(event) => anchorSet(event.currentTarget)} aria-haspopup="menu">New</Button></span>
			</Tooltip>
			<Menu open={Boolean(anchor)} anchorEl={anchor} onClose={() => anchorSet(null)} slotProps={{ paper: { className: 'desk-kit-menu' } }}>
				{MIGDOC_KIND_LIST.filter((kind) => kind.isCreatable).map((kind) => {
					const Icon = KIND_ICON_BY_ID[kind.id];
					return (
						<MenuItem key={kind.id} onClick={() => { anchorSet(null); void store.figureCreate(kind.id, parentPath); }}>
							<ListItemIcon><Icon size={14} /></ListItemIcon>
							<ListItemText primary={kind.label} secondary={kind.description ?? `drawn by ${kind.comp}`} slotProps={{ secondary: { sx: { fontSize: 11 } } }} />
						</MenuItem>
					);
				})}
			</Menu>
		</>
	);
});

// ---------- the side: the partitions, their overview, tutorial and folders ----------

function dropPropsGet(store, path) {
	return deskDropPropsGet({
		isActive: store.dragPathList.length > 0,
		isOver: store.dropOverPath === path,
		isTaken: () => store.dropIsTaken(path),
		onOver: () => store.dropOverSet(path),
		onLeave: () => { if (store.dropOverPath === path) store.dropOverSet(''); },
		onDrop: () => store.dropOn(path),
	});
}

// the folders of a place at the left, each under the one it lies in, each taking what is dragged (worked
// out in the render of the observer: what is dragged is the store's state)
function sideFolderNodeListGet(store, parentPath) {
	const console_ = store.console;
	return console_.childListGet(parentPath).filter((place) => place.level === 'folder').map((folder) => ({
		path: folder.path, label: folder.label, icon: placeIconGet(folder, 14), count: console_.countGet(folder.path), isNameDefault: folder.meta.isNameDefault,
		dropProps: dropPropsGet(store, folder.path),
		childList: sideFolderNodeListGet(store, folder.path),
	}));
}

const ConsoleSide = observer(function ConsoleSide({ store }) {
	const { console: console_ } = store;
	const pathShown = store.placeShown?.path ?? MIGDOC_ROOT;
	// the place lit at the left: the place shown, or for a figure the place it lies in (the overview and
	// the tutorial have rows of their own)
	const shown = store.placeShown;
	const pathSelected = shown?.level === 'item' && !shown.meta.isOverview && !shown.meta.isTutorial ? shown.parentPath : pathShown;
	const partitionNodeList = console_.partitionList.map((partition) => {
		const pinnedList = [console_.placeGet(migDocOverviewPathGet(partition.partition)), console_.placeGet(migDocTutorialPathGet(partition.partition))].filter(Boolean)
			.map((place) => ({ path: place.path, label: place.label, icon: placeIconGet(place, 14) }));
		return {
			path: partition.path,
			label: partition.label,
			icon: partition.meta.isGitIgnored ? <Lock size={15} /> : <GitBranch size={15} />,
			secondary: partition.meta.isGitIgnored ? 'kept out of git' : undefined,
			count: console_.countGet(partition.path),
			dropProps: dropPropsGet(store, partition.path),
			childList: [...pinnedList, ...sideFolderNodeListGet(store, partition.path)],
		};
	});
	const go = (path) => store.go(path);
	return (
		<DeskSide label="Partitions and folders">
			<DeskSideTree nodeList={[{ path: MIGDOC_ROOT, label: 'Every figure', icon: <LayoutGrid size={15} />, count: console_.countGet(MIGDOC_ROOT) }]} pathSelected={pathShown} onGo={go} />
			<DeskSideTitle>Partitions</DeskSideTitle>
			<DeskSideTree nodeList={partitionNodeList} pathSelected={pathSelected} onGo={go} />
			{console_.partitionList.length === 0 ? <DeskSideNote>{store.service.object.status === 'loading' ? 'Reading the object…' : 'The type declares no partition.'}</DeskSideNote> : null}
		</DeskSide>
	);
});

// ---------- the place shown ----------

const ConsolePlace = observer(function ConsolePlace({ store }) {
	const place = store.place;
	return (
		<>
			<DeskPath stepList={store.ancestorList.map((one) => ({ path: one.path, label: one.label, dropProps: dropPropsGet(store, one.path) }))} onGo={(path) => store.go(path)}
				label="Where this is in the object" />
			{!place ? (
				<Alert severity="warning" action={<Button color="inherit" variant="text" onClick={() => store.go(store.placeShown?.path ?? MIGDOC_ROOT)}>Go to {store.placeShown?.label ?? 'every figure'}</Button>}>
					Nothing of the object is at {store.path}.
				</Alert>
			) : place.level === 'root' ? <ConsoleRoot store={store} />
				: place.level === 'item' ? <ConsoleFigure store={store} place={place} />
					: <ConsoleFolder store={store} place={place} />}
		</>
	);
});

const ConsoleRoot = observer(function ConsoleRoot({ store }) {
	const { console: console_ } = store;
	return (
		<>
			<Typography variant="h5">Every figure</Typography>
			<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
				The figures explaining db-migration-tool, by where they come from: a partition each, holding its overview, its tutorial and its figures, filed in folders as you like.
			</Typography>
			<div className="desk-kit-card-grid">
				{console_.partitionList.map((partition) => (
					<Card key={partition.path}>
						<CardActionArea onClick={() => store.go(partition.path)}>
							<CardContent>
								<Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
									{partition.meta.isGitIgnored ? <Lock size={16} /> : <GitBranch size={16} />}
									<Typography variant="h6" noWrap>{partition.label}</Typography>
									<span className="desk-kit-space" />
									<DeskGitChip isGitIgnored={partition.meta.isGitIgnored} label={partition.meta.isGitIgnored ? 'kept out of git' : 'tracked by git'} />
								</Stack>
								<Typography variant="body2" color="text.secondary" sx={{ minHeight: '2.6em' }}>{partition.meta.description || `the partition ${partition.partition}`}</Typography>
								<Typography className="desk-kit-card-list" variant="body2" color="text.secondary" sx={{ mt: 1 }}>{countText(console_.countGet(partition.path))}</Typography>
							</CardContent>
						</CardActionArea>
					</Card>
				))}
			</div>
			<Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 3, mb: 1 }}>
				<Typography variant="subtitle2">Every figure</Typography>
				<span className="desk-kit-space" />
				<ConsoleOrderSwitch store={store} isWhereShown />
			</Stack>
			<ConsoleTable store={store} placeList={store.rootListOrdered(console_.itemList)} isWhereShown isRootList />
		</>
	);
});

// a partition or a folder: what it holds, in its order, filed by dragging, as a list or as icons
const ConsoleFolder = observer(function ConsoleFolder({ store, place }) {
	const [menuPoint, menuPointSet] = useState(null);
	const { console: console_ } = store;
	const childList = store.placeListOrdered(console_.childListGet(place.path));
	const isFolder = place.level === 'folder';
	const problem = store.writeProblemGet(place.partition);
	const overview = console_.placeGet(migDocOverviewPathGet(place.partition));
	const tutorial = console_.placeGet(migDocTutorialPathGet(place.partition));
	return (
		<>
			<Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
				{isFolder ? <Folder size={20} className="desk-kit-folder-icon" aria-hidden="true" /> : null}
				{isFolder ? (
					<Typography variant="h5" component="div" onContextMenu={(event) => deskTitleMenuOpen(event, menuPointSet)}><ConsoleName store={store} place={place} className="desk-kit-title-name" /></Typography>
				) : <Typography variant="h5">{place.label}</Typography>}
				{isFolder ? (
					<IconButton size="small" aria-label="What can be done with this folder" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); menuPointSet({ x: rect.left, y: rect.bottom + 4 }); }}><Ellipsis size={15} /></IconButton>
				) : <DeskGitChip isGitIgnored={place.meta.isGitIgnored} label={place.meta.isGitIgnored ? 'kept out of git' : 'tracked by git'} />}
				<span className="desk-kit-space" />
				<Tooltip title={problem || (isFolder ? 'A folder in this folder, to keep figures together' : 'A folder in this partition, to keep figures together')}>
					<span><Button disabled={Boolean(problem)} startIcon={<FolderPlus size={14} />} onClick={() => void store.folderCreate(place.path)}>New folder</Button></span>
				</Tooltip>
				<NewFigureButton store={store} parentPath={place.path} />
				<ConsoleOrderSwitch store={store} />
				<PageModeSwitch isIconOnly className="desk-kit-view-switch" value={store.view} onChange={(view) => store.viewSet(view)} label="How what it holds is drawn" modeList={CONSOLE_VIEW_MODE_LIST} />
			</Stack>
			{!isFolder ? (
				<Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{place.meta.description}</Typography>
			) : null}
			{!isFolder && (!overview || !tutorial) ? (
				<Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
					{!overview ? <Tooltip title={problem || 'A canvas of scenes showing the figures of this partition together, brought there by hand'}><span><Button size="small" disabled={Boolean(problem)} startIcon={<LayoutDashboard size={14} />} onClick={() => void store.partItemCreate(place.partition, 'overview')}>Make its overview</Button></span></Tooltip> : null}
					{!tutorial ? <Tooltip title={problem || 'Chapters in order, each its words and a figure: what db-migration-tool shows as its tutorial'}><span><Button size="small" disabled={Boolean(problem)} startIcon={<GraduationCap size={14} />} onClick={() => void store.partItemCreate(place.partition, 'tutorial')}>Make its tutorial</Button></span></Tooltip> : null}
				</Stack>
			) : null}
			{childList.length === 0
				? <Alert severity="info">{isFolder ? 'This folder is empty: drag figures onto it, here or at the left, or make one with New.' : 'Nothing yet: New makes the first figure.'}</Alert>
				: store.view === 'icon' ? <ConsoleIcons store={store} placeList={childList} parentPath={place.path} /> : <ConsoleTable store={store} placeList={childList} parentPath={place.path} />}
			{isFolder ? <ConsoleEntryMenu store={store} place={place} point={menuPoint} onClose={() => menuPointSet(null)} isOpenHidden /> : null}
		</>
	);
});

// one figure: its name typed where it is shown, its kind and path, the figure drawn by its component
const ConsoleFigure = observer(function ConsoleFigure({ store, place }) {
	const [menuPoint, menuPointSet] = useState(null);
	const { portal, service } = store;
	const [box, boxSet] = useState(null);
	const height = useBoxHeight(box);
	const kind = migDocKindGet(place.kind);
	return (
		<>
			<Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
				<span className="migdoc-console-title-icon" data-tone={placeToneGet(place)}>{placeIconGet(place, 18)}</span>
				<Typography variant="h5" component="div" onContextMenu={(event) => deskTitleMenuOpen(event, menuPointSet)}><ConsoleName store={store} place={place} className="desk-kit-title-name" /></Typography>
				<IconButton size="small" aria-label="What can be done with this figure" onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); menuPointSet({ x: rect.left, y: rect.bottom + 4 }); }}><Ellipsis size={15} /></IconButton>
				<Chip label={place.meta.isOverview ? 'Overview' : kind?.label ?? place.kind} />
				<Typography className="migdoc-console-path" variant="body2" color="text.secondary">{place.path}</Typography>
			</Stack>
			<div ref={boxSet} className="migdoc-console-figure" data-kind={place.kind}>
				{height > 0 ? (
					<ObjectFrontendMode object={service.ref} mode="figure" param={{ item: place.path, height: Math.max(320, height - 60), isStripKept: true }} docState={portal.docState} instanceKey={`console:${place.path}`} />
				) : null}
			</div>
			<ConsoleEntryMenu store={store} place={place} point={menuPoint} onClose={() => menuPointSet(null)} isOpenHidden />
		</>
	);
});

// the height a box is given by the layout (its element, once drawn), followed while the window changes
function useBoxHeight(element) {
	const [height, heightSet] = useState(0);
	useLayoutEffect(() => {
		if (!element) return undefined;
		const measure = () => heightSet(Math.round(element.getBoundingClientRect().height));
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [element]);
	return height;
}

const ConsoleFound = observer(function ConsoleFound({ store }) {
	const placeList = store.rootListOrdered(store.findList);
	const text = store.find.trim();
	return (
		<>
			<Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
				<Typography variant="h5">Found</Typography>
				<span className="desk-kit-space" />
				{placeList.length > 1 ? <ConsoleOrderSwitch store={store} isWhereShown /> : null}
			</Stack>
			<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
				{placeList.length === 0 ? `No figure holds “${text}”.` : `${placeList.length === 1 ? "1 figure" : `${placeList.length} figures`} holding “${text}”`}
			</Typography>
			{placeList.length > 0 ? <ConsoleTable store={store} placeList={placeList} isWhereShown isRootList onChoose={() => store.findSet('')} /> : null}
		</>
	);
});

// ---------- names, the menu of a thing ----------

const ConsoleName = observer(function ConsoleName({ store, place, className }) {
	if (!store.nameIsTyped(place)) return <span className={place.meta?.isNameDefault && place.level === 'folder' ? 'desk-kit-name-default' : undefined}>{place.label}</span>;
	const isFocusedInitial = store.namingPath === place.path;
	const isFolder = place.level === 'folder';
	return (
		<DeskNameField className={className} isFocusedInitial={isFocusedInitial}
			// the name as shown, so a click places the caret in it: a figure without a name of its own is shown by
			// its path's last part, given to type from (left as it is, nothing is written)
			value={isFolder ? (place.meta.isNameDefault ? '' : place.label) : place.item.name || place.label}
			placeholder={place.label}
			label={isFolder ? 'Name of the folder' : 'Name of the figure'}
			title={isFolder ? 'Its name, typed here: Enter keeps it, Esc puts it back' : 'Its name, typed here: Enter keeps it, Esc puts it back. Its path stays as it is'}
			onCommit={(name) => void (isFolder ? store.folderRename(place.path, name) : store.figureRename(place.path, name))}
			onEnd={() => { if (store.namingPath === place.path) store.namingSet(''); }} />
	);
});

const ConsoleEntryMenu = observer(function ConsoleEntryMenu({ store, place, point, onClose, isOpenHidden = false }) {
	if (!point || !place) return null;
	const problem = store.writeProblemGet(place.partition);
	const parent = store.console.placeGet(place.parentPath);
	const isInFolder = parent?.level === 'folder';
	const isFigure = place.level === 'item' && migDocKindGet(place.kind)?.isFigure;
	const choose = (action) => { onClose(); action(); };
	return (
		<Menu open anchorReference="anchorPosition" anchorPosition={{ top: point.y, left: point.x }} onClose={onClose} disableRestoreFocus slotProps={{ paper: { className: 'desk-kit-menu' } }}>
			{isOpenHidden ? null : <MenuItem onClick={() => choose(() => store.go(place.path))}><ListItemIcon><ArrowRight size={14} /></ListItemIcon>Open</MenuItem>}
			{/* renamed where it is shown (its row, its icon, the title of its page): never opened for it */}
			<MenuItem disabled={Boolean(problem)} onClick={() => choose(() => store.namingSet(place.path))}><ListItemIcon><Pencil size={14} /></ListItemIcon>Rename</MenuItem>
			{isFigure ? (
				<MenuItem disabled={Boolean(problem)} onClick={() => choose(() => void store.figureDuplicate(place.path))}>
					<ListItemIcon><Copy size={14} /></ListItemIcon>
					<ListItemText primary="Duplicate" secondary="a copy beside it, named at once" slotProps={{ secondary: { sx: { fontSize: 11 } } }} />
				</MenuItem>
			) : null}
			{isInFolder ? <MenuItem disabled={Boolean(problem)} onClick={() => choose(() => void store.move([place.path], { parentPath: parent.parentPath }))}><ListItemIcon><ArrowUpLeft size={14} /></ListItemIcon>Move out of {parent.label}</MenuItem> : null}
			<Divider />
			{place.level === 'folder' ? (
				<MenuItem disabled={Boolean(problem)} onClick={() => choose(() => void store.folderRemove(place.path))} sx={{ color: 'error.main' }}>
					<ListItemIcon sx={{ color: 'inherit' }}><Trash2 size={14} /></ListItemIcon>
					<ListItemText primary="Delete folder" secondary={store.console.countGet(place.path) > 0 ? 'what it holds stays here' : undefined} slotProps={{ secondary: { sx: { fontSize: 11 } } }} />
				</MenuItem>
			) : (
				<MenuItem disabled={Boolean(problem)} onClick={() => choose(() => void store.figureRemove(place.path))} sx={{ color: 'error.main' }}>
					<ListItemIcon sx={{ color: 'inherit' }}><Trash2 size={14} /></ListItemIcon>
					<ListItemText primary="Delete" secondary="its item deleted, its versions kept by the asset store" slotProps={{ secondary: { sx: { fontSize: 11 } } }} />
				</MenuItem>
			)}
		</Menu>
	);
});

// ---------- what a place holds: its order, the table, the icons ----------

// the order of a list: its own (given by dragging, lexorank) or by a column, remembered in the browser
const ConsoleOrderSwitch = observer(function ConsoleOrderSwitch({ store, isWhereShown = false }) {
	return (
		<OrderSwitch value={store.orderGet({ isWhereShown })} onChange={(order) => store.orderSet(order)} modeList={store.orderModeListGet({ isWhereShown })}
			label="How the figures are ordered" menuClassName="desk-kit-menu" />
	);
});

const TABLE_COLUMN_LIST = [
	{ id: 'name', label: 'Name', width: 300 },
	{ id: 'kind', label: 'Kind', width: 150 },
	{ id: 'where', label: 'Where', width: 200 },
	{ id: 'path', label: 'Path', width: 280 },
];

// what a place holds (parentPath), or every figure and what is found (isRootList: their own order, rankRoot).
// Rows are put between rows in the order given by dragging (lexorank, written as few as can be), and
// dragged onto a folder row or a place at the left in any order
const ConsoleTable = observer(function ConsoleTable({ store, placeList, parentPath = '', isWhereShown = false, isRootList = false, onChoose }) {
	const [menu, menuSet] = useState(null);
	const isWritable = !store.writeProblemGet(parentPath ? store.console.placeGet(parentPath)?.partition : '') && !store.namingPath;
	const isArranged = isWritable && Boolean(parentPath);
	const isReorderAllowed = isWritable && (isArranged || isRootList) && store.orderIsRank({ isWhereShown: isRootList });
	const byPath = new Map(placeList.map((place) => [place.path, place]));
	return (
		<DeskTable
			rowList={placeList}
			rowIdOf={(place) => place.path}
			columnList={TABLE_COLUMN_LIST.filter((column) => isWhereShown || column.id !== 'where')}
			cellComp={ConsoleCell}
			context={{ store }}
			isReorderAllowed={isReorderAllowed}
			isDragAllowed={isWritable}
			rowDropIntoCheck={isArranged ? (rowId, rowIdList) => byPath.get(rowId)?.level === 'folder' && store.moveProblemGet(rowIdList, rowId) === '' : undefined}
			onRowClick={(rowId) => {
				if (store.namingPath === rowId) return { code: 0 };
				onChoose?.();
				store.go(rowId);
				return undefined;
			}}
			onRowContextMenu={(rowId, point) => menuSet({ path: rowId, point })}
			onRowDragStart={(rowIdList) => store.dragSet(rowIdList)}
			onRowDragEnd={() => store.dragSet([])}
			onRowDropInto={(rowIdList, targetRowId) => store.move(rowIdList, { parentPath: targetRowId })}
			onRowReorder={(rowIdList, index) => (isRootList ? store.rootMove(placeList.map((place) => place.path), rowIdList, index) : store.move(rowIdList, { parentPath, index }))}>
			<ConsoleEntryMenu store={store} place={menu ? byPath.get(menu.path) : undefined} point={menu?.point} onClose={() => menuSet(null)} />
		</DeskTable>
	);
});

const ConsoleCell = observer(function ConsoleCell({ data, colId }) {
	const { row, context } = data ?? {};
	if (!row) return null;
	const { store } = context;
	if (colId === 'name') {
		const isNaming = store.namingPath === row.path && store.nameIsTyped(row);
		return (
			<span className="desk-kit-cell-name">
				<span className="migdoc-console-cell-icon" data-tone={placeToneGet(row)}>{placeIconGet(row, 14)}</span>
				{isNaming ? <ConsoleName store={store} place={row} /> : <span className={row.meta?.isNameDefault && row.level === 'folder' ? 'desk-kit-name-default' : undefined}>{row.label}</span>}
			</span>
		);
	}
	if (colId === 'kind') {
		if (row.level === 'folder') return <span className="desk-kit-cell-muted">{`Folder · ${countText(store.console.countGet(row.path))}`}</span>;
		return <span className="desk-kit-cell-muted">{row.meta.isOverview ? 'Overview' : row.meta.kindLabel}</span>;
	}
	if (colId === 'where') {
		const wayList = store.console.ancestorListGet(row.path).filter((place) => place.level === 'partition' || place.level === 'folder');
		return <span className="desk-kit-cell-muted">{wayList.map((place) => place.label).join(' › ')}</span>;
	}
	if (row.level === 'folder') return null;
	return <span className="desk-kit-cell-muted" title={row.path}>{row.path}</span>;
});

const ConsoleIcons = observer(function ConsoleIcons({ store, placeList, parentPath }) {
	const [menu, menuSet] = useState(null);
	const byPath = new Map(placeList.map((place) => [place.path, place]));
	const isFilable = !store.writeProblemGet(placeList[0]?.partition) && !store.namingPath;
	return (
		<>
			<DeskIconGrid
				label="What this place holds"
				itemList={placeList.map((place) => ({
					id: place.path,
					label: place.label,
					icon: placeIconGet(place, place.level === 'folder' ? 44 : 30),
					tone: placeToneGet(place),
					detail: place.level === 'folder' ? countText(store.console.countGet(place.path)) : place.meta.isOverview ? 'Overview' : place.meta.kindLabel,
					isNameDefault: place.level === 'folder' && place.meta.isNameDefault,
					// worked out here, in the render of the observer: the name being typed, what a folder takes while dragging
					nameNode: store.namingPath === place.path && store.nameIsTyped(place) ? <ConsoleName store={store} place={place} /> : undefined,
					dropProps: place.level === 'folder' ? dropPropsGet(store, place.path) : undefined,
				}))}
				onOpen={(id) => { if (store.namingPath !== id) store.go(id); }}
				onContextMenu={(id, point) => menuSet({ path: id, point })}
				onDragStart={isFilable ? (idList) => store.dragSet(idList) : undefined}
				onDragEnd={() => store.dragSet([])}
				isReorderAllowed={isFilable && store.orderIsRank()}
				onReorder={(idList, index) => store.move(idList, { parentPath, index })}
			/>
			<ConsoleEntryMenu store={store} place={menu ? byPath.get(menu.path) : undefined} point={menu?.point} onClose={() => menuSet(null)} />
		</>
	);
});
