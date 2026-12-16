import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { makeAutoObservable } from 'mobx';
import { Copy, Download, Expand, ImageDown } from '../../../../main/frontend/UICommon.js';
import { BlockPopupSurface } from '../../../../main/comp-doc/popup/BlockPopupSurface.jsx';
import { useDocStores } from '../../../../main/frontend/src/store/context.js';
import { useCompStateStore } from '../../../../main/comp-doc/registry/use-comp-state.js';
import { compDefinitionNormalize, compIdResolve } from '../../../../main/comp-doc/registry/comp-registry.js';
import { yamlParse, yamlStringify } from '../../../../main/frontend/src/lib/yaml.js';
import { useDocLanguage } from '../../../../built-in/comp-mdx/multi-lang/MultiLangContext.jsx';
import { DiagramCopyStore } from '../card-diagram/DiagramERStore.js';
import { cardDiagramNodeRegistry } from '../card-diagram/card-diagram-node-registry.js';
import { animationCapture, animationCaptureCopy, animationCaptureDownload } from '../card-diagram-animation/AnimationCapture.js';
import { SwitchStore } from './SwitchStore.js';
import { SwitchCanvas } from './SwitchCanvas.jsx';
import { SwitchSceneEditor } from './SwitchSceneEditor.jsx';
import { SwitchPathBar } from './SwitchPathBar.jsx';
import { SwitchSceneEdit } from './SwitchSceneEdit.jsx';
import { switchRegistryBuild } from './SwitchNodeKinds.jsx';
import { switchDocNormalize, switchPathNormalize, switchPathViewRead, switchProviderFromDoc } from './SwitchData.js';
import { switchMountProviderBuild, switchProviderCompose } from './SwitchMount.js';
import { switchDocWordsApply, switchWordsChangedOf, switchWordsFromOfText, switchWordsRead, switchWordsText } from './SwitchWords.js';
import { switchDocLanguageMerge, switchLanguageListRead, switchSceneLanguageMapOf, switchSourceLanguageApply } from './SwitchLanguage.js';
import '../card-diagram-animation/CardDiagramAnimation.css';
import './CardDiagramSwitch.css';

// the names a resolver of registered components answers with, for a diagram of a block
export function useSwitchResolve() {
	const { compById, sourceStore } = useDocStores();
	return useMemo(() => (name, placement) => {
		const definition = compDefinitionNormalize(compById[compIdResolve(sourceStore.configDoc, name)]);
		return definition?.placementList?.includes(placement) ? definition.expose?.[placement] : undefined;
	}, [compById, sourceStore]);
}

// the store of a switching viewport, given its scenes: one per block, its scenes
// replaced when the provider changes. it is the block's, not the mount's
// (useCompStateStore): the block mounted again (the document entering or leaving edit
// mode renders another body, the reader coming back) finds its scenes measured, its
// camera and the scene the reader was at, and paints them in its first frame. a provider
// made again with the same signature is taken without reading the scenes again
// depthMax: how deep scenes inside cards are drawn in this block (the presentation's depthMax).
// the component's config (switchConfigDefineList) is read from config.compConfig
// cameraInitial: the camera of the scene it opens on, for a store made now (a block drawn again where
// its host had it last); a store kept across mounts keeps its own
export function useSwitchStore({ provider, registry, pathInitial, scope, config, depthMax, cameraInitial }) {
	const resolve = useSwitchResolve();
	const store = useCompStateStore(config, 'switch', () => new SwitchStore({ provider, registry, resolve, pathInitial, scope, cameraInitial }));
	useEffect(() => { if (depthMax !== undefined) store.depthRenderMaxSet(depthMax); }, [store, depthMax]);
	const titleAlign = config?.compConfig?.SceneTitleAlign;
	useEffect(() => { store.titleAlignSet(titleAlign); }, [store, titleAlign]);
	useEffect(() => {
		if (store.provider === provider) return;
		if (provider.signature !== undefined && provider.signature === store.provider?.signature) store.providerAdopt(provider);
		else store.providerSet(provider);
	}, [store, provider]);
	return store;
}

// The mounts of a document (card-diagram-flexible-switch.md#sources-of-scenes), read from the asset
// store as a reference block reads its item, and the one provider of the viewport made of them:
//   { isReading, provider, entryList: [{ mount, provider?, spec?, message }] }
// Without mounts, the document's provider as it is. A mount whose item cannot be read, or is not a
// document of scenes, is an entry with its message: a scene at its path says it, the rest works
const SWITCH_MOUNT_LIST_NONE = [];
// language: what the block's words are read in, for the words of a mounted document written in several
export function useSwitchMounts(load, language = '') {
	const { assetStore } = useDocStores();
	const mountList = load.spec?.mountList ?? SWITCH_MOUNT_LIST_NONE;
	const refList = useMemo(() => mountList.map(mount => ({ ...mount.from.asset, message: '' })), [mountList]);
	useEffect(() => { for (const ref of refList) void assetStore?.refLoad?.(ref); }, [assetStore, refList]);
	const resultList = refList.map(ref => (assetStore?.refQuery ? assetStore.refQuery(ref) : { status: 'error', message: 'This page has no asset store to read the scenes from.' }));
	const isReading = resultList.some(result => result.status === 'loading');
	// what each mount stands on: its text when read, the reason when not
	const key = resultList.map((result, index) => (result.status === 'done' ? `${refList[index].store}/${result.item?.itemId}@${result.versionId}` : `${result.status}:${result.message}`)).join('|');
	// a document mounted keeps its words apart too (SwitchWords.js): its words item read, its nodes showing them
	const wordsRefList = useMemo(() => resultList.map(result => (result.status === 'done' && result.version?.isText ? switchWordsFromOfText(result.version.text)?.asset ?? null : null)), [key]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => { for (const ref of wordsRefList) if (ref) void assetStore?.refLoad?.(ref); }, [assetStore, wordsRefList]);
	const wordsResultList = wordsRefList.map(ref => (ref && assetStore?.refQuery ? assetStore.refQuery(ref) : null));
	const isWordsReading = wordsResultList.some(result => result?.status === 'loading');
	const wordsKey = wordsResultList.map(result => (result?.status === 'done' ? `${result.item?.itemId}@${result.versionId}` : result?.status ?? '')).join('|');
	return useMemo(() => {
		if (!mountList.length || !load.provider) return { isReading: false, provider: load.provider, entryList: [] };
		if (isReading || isWordsReading) return { isReading: true, provider: null, entryList: [] };
		const entryList = mountList.map((mount, index) => {
			const result = resultList[index];
			if (result.status !== 'done') return { mount, message: `The scenes of ${mount.path} cannot be read: ${result.message || 'the asset item is not there.'}` };
			if (!result.version?.isText) return { mount, message: `The scenes of ${mount.path} cannot be read: the asset item holds no text.` };
			return { mount, ...switchMountProviderBuild(mount, switchSourceLanguageApply(switchSourceWordsApply(result.version.text, wordsOfResult(wordsResultList[index]).words), language)) };
		});
		return { isReading: false, entryList, provider: switchProviderCompose({ own: load.provider, mountList: entryList, signature: `${load.provider.signature ?? ''}\u0000${key}\u0000${wordsKey}\u0000${language}` }) };
	}, [load, key, wordsKey, isReading, isWordsReading, language]); // eslint-disable-line react-hooks/exhaustive-deps
}

// the words of a words item read (SwitchWords.js): { words, message }; words null while there are none to show
function wordsOfResult(result) {
	if (!result) return { words: null, message: '' };
	if (result.status !== 'done') return { words: null, message: result.status === 'loading' ? '' : `The words of the scenes cannot be read: ${result.message || 'the asset item is not there.'}` };
	if (!result.version?.isText) return { words: null, message: 'The words of the scenes cannot be read: the asset item holds no text.' };
	try {
		return { words: switchWordsRead(result.version.text), message: '' };
	} catch (error) {
		return { words: null, message: `The words of the scenes cannot be read: ${String(error?.message ?? error)}` };
	}
}

// a document's text with the words of its item shown by the nodes naming them (the text as it is without them)
function switchSourceWordsApply(text, words) {
	if (!words) return text;
	try {
		return yamlStringify(switchDocWordsApply(yamlParse(text), words), { aliasDuplicateObjects: false });
	} catch {
		return text;
	}
}

// The words item of a document (wordsFrom: SwitchWords.js), read as a mount is: { ref, itemId, words, isReading,
// message, key }. The words are made once per version of the item, so what is built of them stays the same between
// renderings
export function useSwitchWords(text) {
	const { assetStore } = useDocStores();
	const from = useMemo(() => switchWordsFromOfText(text), [text]);
	const ref = from?.asset ?? null;
	const refKey = ref ? `${ref.store}/${ref.itemId || ref.name}` : '';
	useEffect(() => { if (ref) void assetStore?.refLoad?.(ref); }, [assetStore, refKey]); // eslint-disable-line react-hooks/exhaustive-deps
	const result = ref ? (assetStore?.refQuery ? assetStore.refQuery(ref) : { status: 'error', message: 'This page has no asset store to read the words from.' }) : null;
	const versionKey = result?.status === 'done' ? `${result.item?.itemId}@${result.versionId}@${result.version?.hash ?? ''}` : result?.status ?? '';
	return useMemo(() => {
		if (!ref) return { ref: null, itemId: '', words: null, isReading: false, message: '', key: '' };
		const read = wordsOfResult(result);
		return { ref, itemId: result?.item?.itemId ?? ref.itemId, words: read.words, isReading: result?.status === 'loading', message: read.message, key: versionKey };
	}, [refKey, versionKey]); // eslint-disable-line react-hooks/exhaustive-deps
}

// The language a block of scenes is read in (SwitchLanguage.js): the reader's choice, kept with the block while the page
// is open, else the language of the page, else the first of the document's languageList
class SwitchLanguageStore {
	chosen = '';

	constructor() {
		makeAutoObservable(this, {}, { autoBind: true });
	}

	chosenSet(language) {
		this.chosen = String(language ?? '');
	}
}

// the languages of a document's text: { languageList, sceneLanguageMap } (SwitchLanguage.js); none for a text that is no
// document (its reader says why)
function switchLanguagesOfText(text) {
	try {
		const doc = yamlParse(text);
		const languageList = switchLanguageListRead(doc?.languageList);
		return { languageList, sceneLanguageMap: languageList.length ? switchSceneLanguageMapOf(doc) : new Map() };
	} catch {
		return { languageList: [], sceneLanguageMap: new Map() };
	}
}

// the words typed on nodes naming a key, written into the words item before the document is: { code, message }
async function switchWordsSave(assetStore, wordsLoad, sourceBefore, rawAfter) {
	let changed;
	try {
		changed = switchWordsChangedOf(yamlParse(sourceBefore), yamlParse(rawAfter), wordsLoad.words ?? {});
	} catch {
		return { code: 0 };
	}
	const keyList = Object.keys(changed);
	if (!keyList.length) return { code: 0 };
	if (!wordsLoad.words) return { code: -1, message: wordsLoad.message || 'The words item of the scenes is not read: the words typed are not written.' };
	if (!assetStore?.itemUpdate) return { code: -1, message: 'This page cannot write the words item of the scenes.' };
	const text = switchWordsText({ ...wordsLoad.words, ...changed }, wordsLoad.words);
	const written = await assetStore.itemUpdate(wordsLoad.ref.store, wordsLoad.itemId, { text }, undefined, `words typed on the canvas: ${keyList.join(', ')}`);
	return written?.code === 0 ? { code: 0 } : { code: -1, message: `The words were not written: ${written?.message || 'the words item could not be written.'}` };
}

function switchScrollFreeze(element) {
	const restoreList = [...element.querySelectorAll('.doc-switch-stack-scroll')].map((scroll) => {
		const top = scroll.scrollTop;
		const list = scroll.firstElementChild;
		list.style.transform = `translateY(${-top}px)`;
		scroll.style.overflow = 'hidden';
		scroll.scrollTop = 0;
		return () => {
			list.style.transform = '';
			scroll.style.overflow = '';
			scroll.scrollTop = top;
		};
	});
	return () => restoreList.forEach((restore) => restore());
}

// the toolbar's picture button of a switching viewport: the scene as it stands now
export function switchCaptureActionBuild({ store, rootRef, titleGet }) {
	const nameGet = (format) => `${(titleGet() || 'scene').replace(/[\\/:*?"<>|\s]+/g, '-')}-${store.pathCurrent.replace(/\//g, '_').replace(/^_/, '')}.${format}`;
	const run = (format, isDownload) => {
		const element = rootRef.current?.querySelector('.react-flow');
		if (!element) return;
		const formatLabel = format.toUpperCase();
		store.captureHintSet('working', 'Making the picture…');
		// a picture is made of a copy of the html, which has no scroll position: while
		// it is made, a scrolled area holds its place by a transform
		const scrollRestore = switchScrollFreeze(element);
		const blobPromise = animationCapture(element, format).finally(scrollRestore);
		const donePromise = isDownload
			? blobPromise.then((blob) => {
				animationCaptureDownload(blob, nameGet(format));
				return `Download started: ${nameGet(format)}`;
			})
			: animationCaptureCopy(blobPromise, format).then(() => `Copied as ${formatLabel}`);
		donePromise.then(
			(text) => store.captureHintSet('done', text),
			(error) => store.captureHintSet('failed', `Could not ${isDownload ? 'download' : 'copy'} the ${formatLabel}: ${String(error?.message ?? error)}`),
		);
	};
	return {
		id: 'capture',
		label: 'Copy or download the scene as a picture',
		Icon: ImageDown,
		menuItemList: [
			{ id: 'copy-png', label: 'Copy as PNG', Icon: Copy, onClick: () => run('png', false) },
			{ id: 'copy-svg', label: 'Copy as SVG', Icon: Copy, onClick: () => run('svg', false) },
			{ id: 'download-png', label: 'Download PNG', Icon: Download, onClick: () => run('png', true) },
			{ id: 'download-svg', label: 'Download SVG', Icon: Download, onClick: () => run('svg', true) },
		],
	};
}

// A viewport of many scenes (card-diagram-flexible-switch.md): the path bar over one
// canvas. Whoever has scenes makes one of these with a provider: a document
// (CardDiagramSwitch below), or a component generating its scenes from data.
//
//   [path bar]        overview > tables > account     (trailing) ⌕ fit box (end)
//   [react-flow viewport]
// barTrailing: buttons of the host before the viewport's own; barEnd: after them, at the end of the bar
//
// A scene edited in place (SwitchSceneEditor) stands over the canvas, which stays under it: the
// editor is seen once it has drawn, and the canvas is there again the moment the edit ends.
export const SwitchViewport = observer(function SwitchViewport({ store, config, registry, height, isInPopup, rootRef, barTrailing, barEnd }) {
	const edit = store.sceneEditDesc;
	return (
		<figure ref={rootRef} className={`doc-switch doc-switch-${store.scope.replace(/^\.doc-switch-/, '')}${isInPopup ? ' is-popup' : ''}${store.isBoxAdjust ? ' is-box-adjust' : ''}${edit ? ' is-scene-editable' : ''}${edit?.isTitleEditable ? ' is-title-editable' : ''}`} style={{ '--doc-switch-height': `${height}px` }}>
			<SwitchPathBar store={store} trailing={barTrailing} end={barEnd} />
			{store.message ? <p className="doc-switch-message" role="status">{store.message}</p> : null}
			<div className="doc-switch-stage">
				<SwitchCanvas store={store} config={config} registry={registry} />
				{store.sceneEdit ? <SwitchSceneEditor key={store.sceneEdit.token} store={store} config={config} registry={registry} /> : null}
			</div>
		</figure>
	);
});

// what a block of scenes reads its text as: a document of scenes (switchDocNormalize), or, for a
// component generating its scenes from data, whatever its loadBuild makes of the text. answers
// { spec: { root, title?, height?, depthMax? }, provider }, or throws with the reason
function switchDocLoadBuild(source, { sourceRef, onEvent, config }) {
	const spec = switchDocNormalize(source);
	return { spec, provider: switchProviderFromDoc(spec, { onBoxSave: (path, rect) => switchDocBoxSave(sourceRef.current, path, rect, onEvent, config), signature: source }) };
}

const CardDiagramSwitchBase = observer(function CardDiagramSwitchBase({ data = {}, config = {}, onEvent, registry, loadBuild = switchDocLoadBuild }) {
	const { assetStore } = useDocStores();
	const sourceWritten = data.source || data.raw || '';
	// the words kept apart (wordsFrom: SwitchWords.js) shown by the nodes naming them: what is drawn and edited. While
	// the item is read (or when it cannot be), the copies the document holds are shown
	const wordsLoad = useSwitchWords(sourceWritten);
	// the document with every language of its words (SwitchLanguage.js): what is kept, copied and written
	const sourceAll = useMemo(() => switchSourceWordsApply(sourceWritten, wordsLoad.words), [sourceWritten, wordsLoad.key]); // eslint-disable-line react-hooks/exhaustive-deps
	const { languageList, sceneLanguageMap } = useMemo(() => switchLanguagesOfText(sourceAll), [sourceAll]);
	const languageStore = useCompStateStore(config, 'switchLanguage', () => new SwitchLanguageStore());
	const languagePage = useDocLanguage();
	const languageOf = (code) => (languageList.some((item) => item.id === code) ? code : '');
	const languageLive = languageOf(languageStore.chosen) || languageOf(languagePage) || languageList[0]?.id || '';
	// the visual edit mode: one scene of the document at a time, in the editor of the framework, on the document as
	// drawn (its words of the item, in the language shown as the edit began); on Save the words typed on nodes naming a
	// key are written into the item first, and the words typed into the language they were typed in
	const isVisualEdit = config.isEdit && config.edit?.modeId === 'visual';
	const editLanguageRef = useRef('');
	if (!isVisualEdit) editLanguageRef.current = '';
	else if (!editLanguageRef.current) editLanguageRef.current = languageLive || '-';
	const language = isVisualEdit && editLanguageRef.current !== '-' ? editLanguageRef.current : languageLive;
	// the document shown: its words in the language read
	const source = useMemo(() => switchSourceLanguageApply(sourceAll, language), [sourceAll, language]);
	const instanceId = useId().replace(/[^a-zA-Z0-9]/g, '');
	const rootRef = useRef(null);
	const [copyStore] = useState(() => new DiagramCopyStore());
	// a box adjusted by the reader rewrites the block, where it can be written
	const sourceRef = useRef(sourceAll);
	sourceRef.current = sourceAll;
	const load = useMemo(() => {
		try {
			return loadBuild(source, { sourceRef, onEvent, config, registry });
		} catch (error) {
			return { message: String(error?.message ?? error) };
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [source, loadBuild]);
	const title = data.title || load.spec?.title || 'Scenes';
	// the scenes mounted from elsewhere, read before the viewport is drawn
	const mounted = useSwitchMounts(load, language);
	// what the words typed are found against: the document as the edit began (or as last saved), never the source
	// handed in while editing, which a host may give as the draft (a typed cell whose key the item does not hold
	// would read as unchanged). Taken again once the words are read, if the edit began before
	const editBaseRef = useRef(null);
	if (!isVisualEdit) editBaseRef.current = null;
	else if (!editBaseRef.current || (!editBaseRef.current.isWordsRead && wordsLoad.words)) editBaseRef.current = { source, sourceAll, isWordsRead: !!wordsLoad.words };
	// an edit of the document shown in one language written back into the document of every language: the texts typed go
	// into that language, the others stay (SwitchLanguage.js). The text as it is without languages
	const languageMerge = (raw) => (languageList.length && typeof raw === 'string' ? switchDocLanguageMerge(editBaseRef.current?.sourceAll ?? sourceAll, raw, language) : raw);
	// the draft last reported, and the words read, for a leave that saves without Save
	const draftRef = useRef(null);
	const wordsLoadRef = useRef(wordsLoad);
	wordsLoadRef.current = wordsLoad;
	if (!isVisualEdit) draftRef.current = null;
	const onEventVisual = async (type, payload) => {
		if (type === 'editDraftChange' && typeof payload?.raw === 'string') draftRef.current = payload.raw;
		if (type === 'editSubmitRequest' && wordsLoad.ref && typeof payload?.raw === 'string') {
			const written = await switchWordsSave(assetStore, wordsLoad, editBaseRef.current?.source ?? source, payload.raw);
			if (written.code !== 0) return written;
		}
		const isWritten = (type === 'editSubmitRequest' || type === 'editDraftChange') && typeof payload?.raw === 'string';
		const rawAll = isWritten ? languageMerge(payload.raw) : null;
		const answer = await onEvent?.(type, isWritten ? { ...payload, raw: rawAll } : payload);
		if (type === 'editSubmitRequest' && isWritten && (answer?.code ?? 0) === 0) editBaseRef.current = { source: payload.raw, sourceAll: rawAll, isWordsRead: true };
		return answer;
	};
	// a leave of the session that saves without Save (a click elsewhere in a document, View of the popup): the host asks
	// the editor to complete its draft (config.edit.submitPrepareSet), then writes the draft itself; the words typed are
	// written into their item there, as Save writes them
	const submitPrepareSetOuter = config.edit?.submitPrepareSet;
	const submitPrepareSet = useCallback((handler) => submitPrepareSetOuter?.(async () => {
		const prepared = await handler?.();
		if (prepared && prepared.code !== 0) return prepared;
		const words = wordsLoadRef.current;
		const draft = draftRef.current;
		if (words.ref && typeof draft === 'string' && editBaseRef.current) {
			const written = await switchWordsSave(assetStore, words, editBaseRef.current.source, draft);
			if (written.code !== 0) return written;
			editBaseRef.current = { source: draft, sourceAll: languageMerge(draft), isWordsRead: true };
		}
		return prepared ?? { code: 0 };
	}) ?? (() => {}), [submitPrepareSetOuter, assetStore]);
	const configVisual = isVisualEdit && submitPrepareSetOuter ? { ...config, edit: { ...config.edit, submitPrepareSet } } : config;
	return (
		<BlockPopupSurface config={config} title={title} className="doc-switch-shell not-prose" isToolbarOwn>
			{({ isInPopup, popupOpen }) => (isVisualEdit ? <SwitchSceneEdit data={{ ...data, source, raw: source }} config={configVisual} onEvent={onEventVisual} registry={registry} isInPopup={isInPopup} mounted={mounted} barEnd={<SwitchPopupButton popupOpen={popupOpen} />} /> : load.message ? (
				<div className="doc-er-diagram-message is-error" role="alert">
					<strong>The scenes could not be read.</strong>
					<span>{load.message}</span>
				</div>
			) : mounted.isReading ? (
				<div className="doc-er-diagram-message" role="status"><span>Reading the scenes mounted from elsewhere…</span></div>
			) : (
				<CardDiagramSwitchBody load={{ ...load, provider: mounted.provider }} data={data} config={config} registry={registry} scope={`.doc-switch-${instanceId}`} isInPopup={isInPopup} rootRef={rootRef} title={title} copyStore={copyStore} source={sourceAll} onEvent={onEvent} popupOpen={popupOpen}
					language={language} sceneLanguageMap={sceneLanguageMap} languageChoose={languageStore.chosenSet} />
			))}
		</BlockPopupSurface>
	);
});

// config.at { path, camera }: where the block opens (the scene, and its camera), for a host drawing it
// again where the reader was (its editor ended: card-diagram-flexible-switch.md#editing-a-block-of-scenes);
// config.onSwitchStore(store): the store of the viewport, for a host asking where the reader is
// (pathCurrent, viewportApi.viewportGet()) as the editor opens;
// config.linkOpen(link): a link of a node or a line that is no scene the host takes itself (true: taken), as a
// provider's linkOpen: another figure of the host, a page of its own;
// config.commandListGet(path, target): what can be done in a scene or with a thing of it, said by the host, as
// a provider's commandListGet: the commands a reader is offered there after the provider's
const CardDiagramSwitchBody = observer(function CardDiagramSwitchBody({ load, data, config, registry, scope, isInPopup, rootRef, title, copyStore, source, onEvent, popupOpen, language = '', sceneLanguageMap, languageChoose }) {
	const store = useSwitchStore({ provider: load.provider, registry, pathInitial: data.path ?? config.at?.path ?? load.spec.root, scope, config, depthMax: data.depthMax ?? load.spec.depthMax, cameraInitial: config.at?.camera });
	const onSwitchStore = config.onSwitchStore;
	useEffect(() => { onSwitchStore?.(store); }, [onSwitchStore, store]);
	const linkOpen = config.linkOpen;
	useEffect(() => { store.hostLinkOpen = typeof linkOpen === 'function' ? linkOpen : null; }, [linkOpen, store]);
	const commandListGet = config.commandListGet;
	useEffect(() => { store.hostCommandListGet = typeof commandListGet === 'function' ? commandListGet : null; }, [commandListGet, store]);
	useEffect(() => { store.languageSet(language); }, [store, language]);
	// the languages the scene shown is written in: a switch of them in the bar, where it has more than one
	const sceneLanguageList = sceneLanguageMap?.get(store.sceneCurrent) ?? [];
	const capture = switchCaptureActionBuild({ store, rootRef, titleGet: () => title });
	const heightWritten = Number(data.height ?? config.height ?? load.spec.height);
	const height = Number.isFinite(heightWritten) ? Math.max(240, Math.min(1400, heightWritten)) : 620;
	return (
		<SwitchViewport
			store={store} config={config} registry={registry} height={height} isInPopup={isInPopup} rootRef={rootRef}
			barTrailing={<>
				{sceneLanguageList.length > 1 ? <SwitchLanguageSwitch languageList={sceneLanguageList} language={language} onChoose={languageChoose} /> : null}
				<SwitchBarMenu action={capture} />
				<button type="button" className="doc-button-icon is-panel doc-switch-bar-button" title={copyStore.label} aria-label={copyStore.label} onClick={() => copyStore.copy(source, onEvent)}><Copy size={16} aria-hidden="true" /></button>
			</>}
			barEnd={<SwitchPopupButton popupOpen={popupOpen} />}
		/>
	);
});

// the language the scene is read in, in the bar: a segmented control of the languages the scene is written in (the page's,
// where it gives one; buttons of the same look otherwise)
export function SwitchLanguageSwitch({ languageList, language, onChoose }) {
	const { componentConfig } = useDocStores();
	const SegmentedControl = componentConfig?.SegmentedControl;
	const valueSelected = languageList.some((item) => item.id === language) ? language : languageList[0].id;
	return (
		<span className="doc-switch-language nodrag nopan" role="group" aria-label="The language of the scene">
			{SegmentedControl ? (
				<SegmentedControl
					data={{ valueSelected, segList: languageList.map((item) => ({ value: item.id, labelText: item.label })) }}
					config={{ classNameTrack: 'doc-switch-language-segments', isInitialAnimationEnabled: true, widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') onChoose?.(eventData.valueSelected); }}
				/>
			) : (
				<span className="doc-switch-language-buttons">
					{languageList.map((item) => <button key={item.id} type="button" aria-pressed={item.id === valueSelected} onClick={() => onChoose?.(item.id)}>{item.label}</button>)}
				</span>
			)}
		</span>
	);
}

// the button opening the block in the popup, at the end of the bar of the viewport (BlockPopupSurface isToolbarOwn:
// in sight the whole time, in the look of the bar's buttons, taking no room over the canvas); nothing where the popup
// is not offered, and in the popup
export function SwitchPopupButton({ popupOpen }) {
	if (!popupOpen) return null;
	return (
		<button ref={popupOpen.buttonRef} type="button" className="doc-button-icon is-panel doc-switch-bar-button" title="Open in a popup" aria-label={popupOpen.label} onClick={popupOpen.open}>
			<Expand size={16} aria-hidden="true" />
		</button>
	);
}

// the picture menu, in the bar of the viewport so it stands beside what it pictures
export const SwitchBarMenu = observer(function SwitchBarMenu({ action }) {
	const [isOpen, isOpenSet] = useState(false);
	const { Icon } = action;
	return (
		<span className="doc-switch-bar-menu" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) isOpenSet(false); }}>
			<button type="button" className="doc-button-icon is-panel doc-switch-bar-button" title={action.label} aria-label={action.label} aria-expanded={isOpen} onClick={() => isOpenSet(!isOpen)}><Icon size={16} aria-hidden="true" /></button>
			{isOpen ? (
				<span className="doc-switch-bar-menu-list" role="menu">
					{action.menuItemList.map((item) => {
						const ItemIcon = item.Icon;
						return <button key={item.id} type="button" role="menuitem" onClick={() => { isOpenSet(false); item.onClick(); }}><ItemIcon size={13} aria-hidden="true" /><span>{item.label}</span></button>;
					})}
				</span>
			) : null}
		</span>
	);
});

// the document written again with the box of one scene. inline data is rewritten by
// the page, in reading mode too; an asset-backed block is left as it is, and says so
async function switchDocBoxSave(source, path, rect, onEvent, config) {
	if (config.assetInfo?.isFromAsset) return { code: -1, message: 'The data of this block is an asset: the bounding box holds while the page is open.' };
	const doc = yamlParse(source);
	const { path: scenePath, view } = switchPathViewRead(path);
	const scene = doc.sceneList.find((item) => switchPathNormalize(item.path) === scenePath);
	const holder = view ? scene?.viewList?.find((item) => item.id === view) : scene;
	if (!holder) return { code: 0 };
	const boxNode = holder.diagram?.nodes?.find((node) => node.renderer?.type === 'scene-box');
	if (boxNode) {
		boxNode.position = { x: rect.x, y: rect.y };
		boxNode.size = { width: rect.width, height: rect.height };
	} else {
		holder.box = rect;
	}
	return (await onEvent?.('dataReplaceRequest', { raw: yamlStringify(doc) })) ?? { code: -1, message: 'This block cannot be written.' };
}

// the switching component of a node registry
// loadBuild: how the block reads its text, for a component generating its scenes from data
// (switchDocLoadBuild, a document of scenes, by default)
export function cardDiagramSwitchCompCreate(registry, name, { loadBuild } = {}) {
	const registrySwitch = switchRegistryBuild(registry);
	const CompRender = (props) => <CardDiagramSwitchBase {...props} registry={registrySwitch} loadBuild={loadBuild} />;
	CompRender.displayName = name;
	return CompRender;
}

export const CardDiagramSwitch = cardDiagramSwitchCompCreate(cardDiagramNodeRegistry, 'CardDiagramSwitch');
