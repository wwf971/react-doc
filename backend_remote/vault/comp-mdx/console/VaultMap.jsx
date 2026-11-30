import { useLayoutEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { Archive, Camera, FileText, LayoutGrid, LoaderCircle } from 'lucide-react';
import { countText, rootPlaceBuild, rootStateGet, vaultPlaceBuild, versionShortText } from './vault-format.js';
import { NODE_HEIGHT, nodeLeft, vaultMapLayout } from './vault-map-layout.js';

// How what one vault holds holds together, drawn (doc/README.md#what-holds-what): its workspaces
// in a row, its doc pages in a row below, and a line from a workspace down to every doc page it
// mounts, the line to its main doc page the strong one. The frame around the map is the
// vault: what lies in it is held by it. A node says how many snapshots were taken of it. An
// archived doc page is drawn muted, in its place; one in the trash is not drawn.
//
// Where the nodes stand and how the lines run is computed apart (vault-map-layout.js): laid out,
// never simulated, the lines right-angled, no two of different workspaces on each other.

export const VaultMap = observer(function VaultMap({ store, vault, go }) {
	const wrapRef = useRef(null);
	const [width, widthSet] = useState(0);
	useLayoutEffect(() => {
		const element = wrapRef.current;
		if (!element) return undefined;
		const measure = () => widthSet(Math.floor(element.clientWidth));
		measure();
		const observerResize = new ResizeObserver(measure);
		observerResize.observe(element);
		return () => observerResize.disconnect();
	}, []);
	const workspaceList = store.rootListOf(vault.vaultId, 'workspace');
	const docPageList = store.rootListOf(vault.vaultId, 'docPage').filter((root) => rootStateGet(root) !== 'trashed');
	const layout = width > 0 ? vaultMapLayout({ workspaceList, docPageList, width }) : null;
	const node = (root, index, count, top) => {
		const snapshotCount = store.snapshotListOfRoot(vault.vaultId, root.rootId).length;
		const busy = store.rootBusyReasonGet(root);
		const isArchived = rootStateGet(root) === 'archived';
		const Icon = root.kind === 'workspace' ? LayoutGrid : isArchived ? Archive : FileText;
		const sub = root.kind === 'workspace' ? `mounts ${root.mountList.length}` : [isArchived ? 'archived' : '', versionShortText(root.version), countText(root.fileCount, 'file', 'files')].filter(Boolean).join(' · ');
		return (
			<button
				key={root.rootId} type="button" className="remote-vault-map-node" data-kind={root.kind} data-state={isArchived ? 'archived' : undefined}
				style={{ left: nodeLeft(index, count, width), top }} title={busy || `${root.name}${isArchived ? ' (archived)' : ''}: open it`}
				onClick={() => go(rootPlaceBuild(vault.vaultId, root.kind, root.rootId))}
			>
				<span className="remote-vault-map-icon">{busy ? <LoaderCircle size={15} aria-hidden="true" className="doc-spin" /> : <Icon size={15} aria-hidden="true" />}</span>
				<span className="remote-vault-map-name">{root.name}</span>
				<span className="remote-vault-map-sub">
					{sub}
					{snapshotCount ? <span className="remote-vault-map-snapshot" title={countText(snapshotCount, 'snapshot was taken of it', 'snapshots were taken of it')}><Camera size={10} aria-hidden="true" />{snapshotCount}</span> : null}
				</span>
			</button>
		);
	};
	const more = (count, total, top, section, word) => (
		<button key={`more-${section}`} type="button" className="remote-vault-map-node is-more" style={{ left: nodeLeft(total - 1, total, width), top }} title={`Open the list of the ${word}`} onClick={() => go(vaultPlaceBuild(vault.vaultId, section))}>
			<span className="remote-vault-map-name">+ {count} more</span>
			<span className="remote-vault-map-sub">{word}</span>
		</button>
	);
	return (
		<div ref={wrapRef} className="remote-vault-map" style={{ height: layout ? layout.height : NODE_HEIGHT }}>
			{layout ? (
				<>
					<svg className="remote-vault-map-line" width={width} height={layout.height} aria-hidden="true">
						{layout.pathList.map((line) => (
							<g key={`${line.workspaceIndex}-${line.docPageIndex}`} data-main={line.isMain ? '' : undefined}>
								<path d={line.d} />
								<circle cx={line.toX} cy={line.toY} r={2.5} />
							</g>
						))}
					</svg>
					{layout.workspaceRow.shownList.map((root, index) => node(root, index, layout.workspaceCount, layout.workspaceTop))}
					{layout.workspaceRow.moreCount ? more(layout.workspaceRow.moreCount, layout.workspaceCount, layout.workspaceTop, 'workspace', 'workspaces') : null}
					{layout.docPageRow.shownList.map((root, index) => node(root, index, layout.docPageCount, layout.docPageTop))}
					{layout.docPageRow.moreCount ? more(layout.docPageRow.moreCount, layout.docPageCount, layout.docPageTop, 'doc-page', 'doc pages') : null}
				</>
			) : null}
		</div>
	);
});
