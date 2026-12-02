import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { DocEditBlockFloatContext, EditButtonGroup, RegisteredComp, compEditModeListGet, compMetaGet, useDocStores } from '@wwf971/react-doc';
import { Pencil, TriangleAlert } from 'lucide-react';
import { migDocKindGet, migDocKindLangOf } from './migdoc-kind.js';
import { migDocTutorialParagraphList, migDocTutorialRead } from './migdoc-tutorial.js';
import './MigDocFigure.css';

// The mode "figure" of the object Diagrams (README.md#a-figure): one figure drawn by the component of
// its kind (CardDiagramAnimation, CardDiagram, CardDiagramSwitch of cloud-dev-vis), reading the text
// of its item as a block of a document reads its own. In a document it is a block
// (ObjectFrontend { mode: figure, param: { item: /main/diagram/migration-check-run } }); the portals draw it with
// ObjectFrontendMode, the console editing it, the tutorial only reading.
//
// Edited where it is drawn, as a card of a diagram hosts a component (cloud-dev-vis CardComp.jsx): while
// the object is editable, the edit modes of its component stand over it (EditButtonGroup); one chosen
// draws the component in it, its bar floating in the strip over the drawing, and what it submits is
// written into the item (a new version of it, by its save mode). What the component writes of itself in
// reading (dataReplaceRequest) is written into the item too, while the page writes.
//
//   param.item         the figure: an asset reference of the object (its path, its key, name:…)
//   param.height       the height of the drawing, in px (560)
//   param.isStripKept  the strip over the drawing keeps its room while nothing is offered there, so that
//                      turning the editing of the object on moves nothing (the console; a reader that
//                      never edits leaves it out)
export const MigDocFigure = observer(function MigDocFigure({ data = {}, config = {} }) {
	const service = config.objectFrontend;
	const { docStore } = useDocStores();
	const [session, sessionSet] = useState(null);
	const [floatElement, floatElementSet] = useState(null);
	const [message, messageSet] = useState('');
	const ref = String(data.param?.item ?? '');
	const height = Number(data.param?.height) > 0 ? Number(data.param.height) : 560;
	const resolved = service && ref ? service.assetResolve(ref) : undefined;
	const asset = resolved?.status === 'found' ? resolved.asset : undefined;
	const kind = asset ? migDocKindGet(asset.kind) : undefined;
	const read = asset ? service.assetTextGet(asset.key) : undefined;
	const found = kind?.comp ? docStore?.compFind(kind.comp) : undefined;
	const meta = found ? compMetaGet(found.definition) : null;
	const editModeList = found && !meta?.isReadOnly ? compEditModeListGet(found.definition).filter((mode) => mode.id !== 'source') : [];
	const isEditable = Boolean(service?.isEditable);
	// a session ends when the object stops being editable (the portal's Edit off) or the figure changes
	useEffect(() => {
		if (!isEditable || !asset) sessionSet(null);
	}, [isEditable, asset?.key]);
	if (!service) return <p className="doc-error">MigDocFigure is a mode of the object Diagrams.</p>;
	if (!ref) return <p className="migdoc-figure-note">No figure is named (param.item).</p>;
	if (!resolved || resolved.status === 'loading') return <p className="migdoc-figure-note" aria-busy="true">Reading the object…</p>;
	if (!asset) return <p className="migdoc-figure-note is-problem"><TriangleAlert size={14} aria-hidden="true" />No figure at {ref}: {resolved.message || resolved.status}.</p>;
	if (asset.kind === 'tutorial') return <MigDocTutorialOutline service={service} asset={asset} />;
	if (!kind?.isFigure) return <p className="migdoc-figure-note is-problem"><TriangleAlert size={14} aria-hidden="true" />{ref} is no figure (a {asset.kind}).</p>;
	if (!read || read.status === 'loading' || read.status === 'idle') return <p className="migdoc-figure-note" aria-busy="true">Reading {asset.name || ref}…</p>;
	if (read.status !== 'done') return <p className="migdoc-figure-note is-problem"><TriangleAlert size={14} aria-hidden="true" />{asset.name || ref} cannot be read: {read.message}.</p>;
	if (!found) return <p className="migdoc-figure-note is-problem"><TriangleAlert size={14} aria-hidden="true" />No component {kind.comp} on this page: the package cloud-dev-vis draws it.</p>;

	const write = async (raw, note) => {
		if (!service.isWritable) return { code: -1, message: service.writeUnavailableReason || 'this page does not write' };
		const written = await service.assetWrite(asset.key, String(raw), note);
		messageSet(written?.code === 0 ? '' : `Not saved: ${written?.message || 'the figure could not be written'}`);
		return written?.code === 0 ? { code: 0 } : { code: -1, message: written?.message || 'not written' };
	};
	// what the component reports: its draft and the end of a session; a write of its data; any other
	// report of the edit domain is answered here, so it never reaches a document around
	const onEventRuntime = async (type, payload = {}) => {
		if (type === 'editDraftChange' && session) {
			if (payload.raw !== undefined) sessionSet({ ...session, draft: payload.raw });
			return { code: 0 };
		}
		if (type === 'editSubmitRequest' && session) {
			const raw = payload.raw ?? session.draft;
			const answer = raw === read.text ? { code: 0 } : await write(raw, `${meta?.label ?? kind.label}: edited in ${session.label}`);
			if (answer.code === 0) sessionSet(null);
			return answer;
		}
		if (type === 'editCancelRequest' && session) {
			sessionSet(null);
			return { code: 0 };
		}
		if (type === 'dataReplaceRequest') {
			if (payload.raw === undefined) return { code: -1, message: 'dataReplaceRequest needs its raw.' };
			return write(payload.raw, `${meta?.label ?? kind.label}: changed while read`);
		}
		if (type === 'blockPropSetRequest') return { code: -1, message: 'A figure has no block: its props are not kept.' };
		if (/^edit[A-Z]/.test(type)) return { code: -1, message: 'Not taken by a figure.' };
		return undefined;
	};
	const raw = session ? session.draft : read.text;
	const configRuntime = {
		instanceId: `migdoc-figure:${asset.key}`,
		docState: service.docState,
		...(session ? {
			isEdit: true,
			edit: {
				modeId: session.modeId, label: meta?.label ?? kind.comp, format: 'md', block: undefined, isSurfaceFloating: false,
				session: { status: 'editing', message: '', textDraft: raw },
				submitPrepareSet: () => () => {},
				receiverSet: () => () => {},
			},
		} : {}),
	};
	const actionList = isEditable && !session ? editModeList.map((mode) => ({
		id: `edit-${mode.id}`,
		Icon: mode.icon ?? Pencil,
		title: `Edit it: ${mode.label}${mode.description ? ` (${mode.description})` : ''}`,
		act: () => sessionSet({ modeId: mode.id, label: mode.label, draft: read.text }),
	})) : [];
	return (
		<div className={`migdoc-figure not-prose${session ? ' is-editing' : ''}`} data-kind={kind.id}>
			{/* over the drawing, one strip: the edit modes offered, or the bar of the editor of the session */}
			{actionList.length || session || data.param?.isStripKept ? (
				<div className="migdoc-figure-over">
					{actionList.length ? <EditButtonGroup actionList={actionList} ariaLabel={`Edit ${asset.name || ref}`} /> : null}
					<div ref={floatElementSet} className="migdoc-figure-float" />
				</div>
			) : null}
			{message ? <p className="migdoc-figure-note is-problem" role="alert"><TriangleAlert size={14} aria-hidden="true" />{message}</p> : null}
			<DocEditBlockFloatContext.Provider value={floatElement}>
				<RegisteredComp key={asset.key} compName={kind.comp} placement="commentBlock"
					input={{ raw, lang: migDocKindLangOf(kind.id), propsAuthored: { height: String(height) } }}
					configRuntime={configRuntime} onEventRuntime={onEventRuntime} />
			</DocEditBlockFloatContext.Provider>
		</div>
	);
});

// a tutorial read in a document or the console: its chapters in order, each with the figure it shows
// (the portal Tutorial shows them one at a time, as db-migration-tool does)
const MigDocTutorialOutline = observer(function MigDocTutorialOutline({ service, asset }) {
	const read = service.assetDataGet(asset.key);
	if (read.status !== 'done') return <p className="migdoc-figure-note" aria-busy={read.status === 'loading'}>{read.status === 'loading' || read.status === 'idle' ? 'Reading the tutorial…' : `The tutorial cannot be read: ${read.message}.`}</p>;
	const tutorial = migDocTutorialRead(read.data);
	return (
		<div className="migdoc-tutorial-outline">
			{tutorial.lead ? <p className="migdoc-tutorial-outline-lead">{tutorial.lead}</p> : null}
			<ol>
				{tutorial.chapterList.map((chapter) => {
					const shown = chapter.show ? service.assetResolve(chapter.show) : undefined;
					return (
						<li key={chapter.id}>
							<strong>{chapter.title}</strong>
							{migDocTutorialParagraphList(chapter.text).slice(0, 1).map((paragraph) => <span key={paragraph} className="migdoc-tutorial-outline-text">{paragraph}</span>)}
							{chapter.show ? (
								<span className={`migdoc-tutorial-outline-show${shown?.status === 'found' ? '' : ' is-problem'}`}>
									{shown?.status === 'found' ? `shows ${shown.asset.name || chapter.show}` : `shows ${chapter.show}: not found`}
								</span>
							) : null}
						</li>
					);
				})}
			</ol>
			{tutorial.problemList.length ? <p className="migdoc-figure-note is-problem"><TriangleAlert size={14} aria-hidden="true" />{tutorial.problemList.join('; ')}</p> : null}
		</div>
	);
});
