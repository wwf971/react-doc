import { makeAutoObservable, runInAction, untracked } from 'mobx';
import type { DocSourceStore } from './DocSourceStore.js';
import { buildPageTreeModel } from '../lib/page-tree.js';
import { sidePanelItemPathRouteGet } from '../lib/side-panel-item-path.js';
import { PORTAL_PARAM_AT, PORTAL_PARAM_ID } from '../lib/doc-portal.js';
import { textLocalizedGet } from '../lib/text-localized.js';
import { compDefinitionNormalize, compIdResolve, compInputNormalize } from '../../../comp-doc/registry/comp-registry.js';
import { compDefinitionGet } from '../../../comp-doc/registry/comp-definition.js';

// upper store layer: view state and navigation.
// current doc, url sync, link dropdown state, search dialog state.
// content itself is asked from the lower DocSourceStore.

export type RouteMode = 'query' | 'memory';
type NavigationHistoryMode = 'push' | 'replace' | 'skip';
// text: display text in the current language; textLocalized: the item label
// as authored, kept so the entry follows later language changes.
// place: where the reader was in the document when the entry was left, by
// its structure (doc_page_impl_nav.md#reading-places); brought back when the
// history returns to the entry
type NavigationHistoryEntry = {
  hash: string;
  route: string;
  text: string;
  textLocalized: unknown;
  place?: ReadingPlace;
};
// a reading place (lib/doc-reading-place.js): the section, the block at the
// reading line and the offset into it, the scroll offset as a last resort
export type ReadingPlace = Record<string, any>;
type NavigationSnapshot = {
  requestVersion: number;
  route: string;
  itemId: string;
  docPath: string;
  // the doc page the document belongs to ('' for an inline item)
  docPageAlias: string;
  hash: string;
};
type NavigationRuntime = {
  getSnapshot: () => NavigationSnapshot;
  subscribe: (listener: (snapshot: NavigationSnapshot) => void) => () => void;
  isTargetCurrent: (
    target: string,
    options?: { fragmentMode?: 'exact' | 'ignore' },
  ) => boolean;
};
type PartIndexFloatingLayout = {
  left: number;
  top: number;
  width: number;
};
// what the right column shows beside the document: the headings of the
// page, the hosted index of the part, or the backlinks of the document
export type TocContentMode = 'page' | 'part' | 'backlink';
// a place inside the document finer than a fragment, asked for by a
// navigation and applied once the body is rendered
// (doc_page_impl_nav_backlink.md#going-to-a-backlink): the reference a
// backlink stands for, found by its target text and its line
export type NavigationFocus = {
  kind: 'link';
  // the target as written in the document (data-doc-link-target of its link)
  target: string;
  // the line of the reference, when it is written in the document's own
  // Markdown, and the line of the root-level block holding it
  sourceLine?: number;
  blockLine: number;
  // where inside the component of the block the reference is (a card of a diagram: node:{id}),
  // for the component to reveal it (placeReveal); absent for a reference of the text
  part?: string;
  // the nearest heading above it: where to go when the reference itself is
  // not found (the document changed since the index was read)
  heading?: string;
};

export class DocStore {
  sourceStore: DocSourceStore;
  routeMode: RouteMode;
  compById: Record<string, any>;
  onInvalidBrowserRoute?: (data: { routeFallback: string; routeInvalid: string }) => void;
  compByIdVersion = 0;
  languagePage = '';
  languageSelectedByContentPath: Record<string, string> = {};
  tocContentMode: TocContentMode = 'part';
  partIndexDisplayModeByPartId: Record<string, 'docked' | 'floating'> = {};
  partIndexFloatingLayoutByPartId: Record<string, PartIndexFloatingLayout> = {};
  partIndexLanguageSelectedByPartId: Record<string, string> = {};

  routeCurrentPath = '';
  itemCurrentId = '';
  docCurrentPath = '';
  docCurrentHash = '';
  // the place inside the document the last navigation asked for beyond its
  // fragment; undefined after every navigation that did not ask for one
  docCurrentFocus: NavigationFocus | undefined = undefined;
  // the reading place the last navigation brings back
  // (doc_page_impl_nav.md#reading-places): the place of the history entry
  // returned to, or the latest place of a document opened again by a link;
  // undefined when it brings none back (then its fragment, its focus or the top)
  docCurrentPlace: ReadingPlace | undefined = undefined;
  // content path -> the place the reader left that document at, the latest
  // one: what a link to it brings back
  readingPlaceByContentPath: Record<string, ReadingPlace> = {};
  // reads the place of the body shown, given by the view (DocPageView): the
  // store records it on the history entry being left, before the page changes
  readingPlaceReader: (() => { pathContent: string; place: ReadingPlace } | undefined) | undefined = undefined;
  // the sticky head of the page (toolbar and path bar, DocPageHead) stands at
  // the top of the page while the document scrolls under it
  pageHeadIsStuck = false;
  // Path/hash values do not change when the user selects the current index
  // destination again. Keep a separate request signal so the view can repeat
  // the requested top reset or fragment alignment and highlight.
  navigationRequestVersion = 0;
  // the document whose body is mounted: another one shows its loading mark first,
  // painted before its components start mounting (DocPageView)
  docBodyPathMounted = '';
  navigationListenerSet = new Set<(snapshot: NavigationSnapshot) => void>();
  navigationSnapshotCurrent: NavigationSnapshot = Object.freeze({
    requestVersion: 0,
    route: '',
    itemId: '',
    docPath: '',
    docPageAlias: '',
    hash: '',
  });
  navigationRuntime: NavigationRuntime;
  navigationError = '';
  navigationHistoryEntryList: NavigationHistoryEntry[] = [];
  navigationHistoryIndex = -1;
  // id of the DocLink whose candidate dropdown is open; only one at a time
  linkDropdownOpenId = '';
  // horizontal offset (px) of the document toolbar when it is wider than the
  // page column; the toolbar has no scrollbar and moves by the mouse wheel
  // (ScrollHorizontal of the host), clamped by it on every resize
  toolbarScrollLeft = 0;
  searchQuery = '';
  // matcher output; searchResults derives the displayed rows from it
  searchResultsRaw: any[] = [];
  isSearchRunning = false;

  constructor(sourceStore: DocSourceStore, options?: {
    routeMode?: RouteMode;
    compById?: Record<string, any>;
    language?: string;
    onInvalidBrowserRoute?: (data: { routeFallback: string; routeInvalid: string }) => void;
  }) {
    this.sourceStore = sourceStore;
    this.routeMode = options?.routeMode ?? 'query';
    this.compById = options?.compById ?? {};
    this.onInvalidBrowserRoute = options?.onInvalidBrowserRoute;
    this.languagePage = languageNormalize(options?.language);
    this.navigationRuntime = Object.freeze({
      getSnapshot: () => this.navigationSnapshotCurrent,
      subscribe: (listener) => this.navigationSubscribe(listener),
      isTargetCurrent: (target, matchOptions) => (
        this.navigationTargetIsCurrent(target, matchOptions)
      ),
    });
    makeAutoObservable(this, {
      compById: false,
      navigationListenerSet: false,
      navigationRuntime: false,
      navigationSnapshotCurrent: false,
      onInvalidBrowserRoute: false,
      readingPlaceReader: false,
    });
  }

  docBodyPathMountedSet(path: string) {
    this.docBodyPathMounted = path;
  }

  readingPlaceReaderSet(reader: (() => { pathContent: string; place: ReadingPlace } | undefined) | undefined) {
    this.readingPlaceReader = reader;
  }

  pageHeadIsStuckSet(isStuck: boolean) {
    if (this.pageHeadIsStuck !== isStuck) this.pageHeadIsStuck = isStuck;
  }

  get contentCurrentPath(): string {
    return this.itemCurrent?.type === 'inline' ? this.routeCurrentPath : this.docCurrentPath;
  }

  // the doc page the current document belongs to (its alias in the
  // workspace, doc_page_impl_source.md#the-workspace); '' for an inline
  // item or before navigation. the local doc page of a link written in the
  // page itself (the search, the toolbar), where no document says
  get docPageCurrentAlias(): string {
    return this.sourceStore.docPageAliasOfPath(this.docCurrentPath);
  }

  get languageListCurrent(): string[] {
    return this.sourceStore.compiledByPath[this.contentCurrentPath]?.languageList ?? [];
  }

  get languageSelected(): string {
    const languageList = this.languageListCurrent;
    if (languageList.length === 0) return '';
    const languageSaved = this.languageSelectedByContentPath[this.contentCurrentPath];
    if (languageList.includes(languageSaved)) return languageSaved;
    const languageDocument = languageNormalize(
      this.sourceStore.compiledByPath[this.contentCurrentPath]?.language,
    );
    if (languageList.includes(languageDocument)) return languageDocument;
    if (languageList.includes(this.languagePage)) return this.languagePage;
    return languageList[0];
  }

  // language of the visible document content. side-panel labels and the
  // document body select localized text with it.
  get languageDisplay(): string {
    return this.languageSelected
      || languageNormalize(this.sourceStore.compiledByPath[this.contentCurrentPath]?.language)
      || this.languagePage;
  }

  // textLocalized: a string or a language mapping (lib/text-localized.js)
  textDisplayGet(textLocalized: unknown): { language: string; text: string } {
    return textLocalizedGet(textLocalized, this.languageDisplay);
  }

  itemTextGet(item: any): string {
    return this.textDisplayGet(item?.textLocalized ?? item?.text).text;
  }

  // built again only when what it shows changed (a title, a document added or
  // moved, the side panel), not on every write of a document, which replaces
  // the manifest for a content hash the tree does not show (manifestKey); every
  // node of the side panel is drawn from it
  get treeModel() {
    void this.compByIdVersion;
    void this.sourceStore.manifestKey;
    const configDoc = this.sourceStore.configDoc;
    return untracked(() => buildPageTreeModel(
      configDoc,
      this.sourceStore.fileManifest,
      this.compById,
    ));
  }

  // the title of the site, as the header of the layout shows it (a string: a
  // new configuration with the same title draws nothing again)
  get siteTitle(): string {
    return this.sourceStore.configDoc.siteTitle ?? 'Docs';
  }

  get treePage() {
    return this.treeModel.treePage;
  }

  get itemCurrent(): any {
    return this.treeModel.itemById.get(this.itemCurrentId);
  }

  get partCurrent(): any {
    const partId = this.itemCurrent?.partId;
    return partId ? this.treeModel.partById.get(partId) : undefined;
  }

  get isPartIndexEnabled(): boolean {
    return this.sourceStore.configDoc.partIndex?.isEnabled !== false;
  }

  get tocContentModeCurrent(): TocContentMode {
    return this.tocContentMode;
  }

  get partIndexDisplayModeCurrent(): 'docked' | 'floating' {
    const partId = this.partCurrent?.id;
    return partId ? this.partIndexDisplayModeByPartId[partId] ?? 'docked' : 'docked';
  }

  get partIndexFloatingLayoutCurrent(): PartIndexFloatingLayout | undefined {
    const partId = this.partCurrent?.id;
    return partId ? this.partIndexFloatingLayoutByPartId[partId] : undefined;
  }

  get isPartIndexFloatingEnabled(): boolean {
    return this.sourceStore.configDoc.partIndex?.isFloatingEnabled !== false;
  }

  get partIndexQueryCurrent(): any {
    const indexRef = this.partCurrent?.index;
    if (!this.isPartIndexEnabled || !indexRef?.docId || !indexRef?.componentId) return undefined;
    return this.componentQuery(indexRef.docId, indexRef.componentId);
  }

  // languages authored in the hosted index of the current part
  get partIndexLanguageListCurrent(): string[] {
    const result = this.partIndexQueryCurrent;
    return result?.status === 'done' ? result.component.languageList ?? [] : [];
  }

  // language of the hosted index of the current part. independent of the
  // visible document: the selection saved for the part, then the frontmatter
  // language of the index document, then the page language, then the first
  // language authored in the index.
  get partIndexLanguageCurrent(): string {
    const result = this.partIndexQueryCurrent;
    if (result?.status !== 'done') return '';
    const languageDocument = languageNormalize(this.sourceStore.compiledByPath[result.docPath]?.language);
    const languageList = this.partIndexLanguageListCurrent;
    if (languageList.length === 0) return languageDocument || this.languagePage;
    const languageSaved = this.partIndexLanguageSelectedByPartId[this.partCurrent.id];
    if (languageList.includes(languageSaved)) return languageSaved;
    if (languageList.includes(languageDocument)) return languageDocument;
    if (languageList.includes(this.languagePage)) return this.languagePage;
    return languageList[0];
  }

  // what "/" opens: the item homeItem names by its path in the side panel,
  // else the item of homeDoc, else the first item
  // (doc_page_impl_side_panel.md#the-home-of-the-page)
  get routeHome(): string {
    const homeItem = this.sourceStore.configDoc.homeItem;
    if (typeof homeItem === 'string' && homeItem.trim() !== '') {
      const { route, message } = sidePanelItemPathRouteGet(this.treeModel, homeItem);
      if (route) return route;
      homeItemProblemWarn(homeItem, message);
    }
    const homeDoc = this.sourceStore.configDoc.homeDoc;
    const routeHomeDoc = homeDoc ? this.routeForDoc(homeDoc) : '';
    return routeHomeDoc || this.treeModel.items[0]?.route || '';
  }

  get isNavigationBackAvailable(): boolean {
    return this.navigationHistoryIndex > 0;
  }

  get isNavigationForwardAvailable(): boolean {
    return this.navigationHistoryIndex >= 0
      && this.navigationHistoryIndex < this.navigationHistoryEntryList.length - 1;
  }

  get navigationBackEntry(): NavigationHistoryEntry | undefined {
    return this.isNavigationBackAvailable
      ? this.navigationEntryDisplayGet(this.navigationHistoryEntryList[this.navigationHistoryIndex - 1])
      : undefined;
  }

  get navigationForwardEntry(): NavigationHistoryEntry | undefined {
    return this.isNavigationForwardAvailable
      ? this.navigationEntryDisplayGet(this.navigationHistoryEntryList[this.navigationHistoryIndex + 1])
      : undefined;
  }

  get navigationUpEntry(): NavigationHistoryEntry | undefined {
    const item = this.treeModel.itemAboveById.get(this.itemCurrentId);
    return item ? this.navigationEntryDisplayGet(this.navigationEntryCreate(item, '')) : undefined;
  }

  get isNavigationUpAvailable(): boolean {
    return this.navigationUpEntry !== undefined;
  }

  init() {
    let pathInitial = this.routeHome;
    let hashInitial = '';
    let isBrowserRouteInvalid = false;
    if (this.routeMode === 'query') {
      const param = new URLSearchParams(window.location.search).get('doc');
      if (param) {
        if (this.routeResolve(param)) {
          pathInitial = param;
          hashInitial = window.location.hash.slice(1);
        } else {
          isBrowserRouteInvalid = true;
          this.onInvalidBrowserRoute?.({ routeFallback: this.routeHome, routeInvalid: param });
        }
      }
      window.addEventListener('popstate', this.onPopState);
    }
    this.navigate(pathInitial, hashInitial, {
      isFromHistory: isBrowserRouteInvalid,
      isReplaceUrl: true,
    });
  }

  dispose() {
    if (this.routeMode === 'query') window.removeEventListener('popstate', this.onPopState);
    this.navigationListenerSet.clear();
  }

  replaceSourceData(sourceData: { configDoc: any; fileManifest: any[] }) {
    const routePrevious = this.routeCurrentPath;
    const hashPrevious = this.docCurrentHash;
    const itemPrevious = routePrevious ? this.routeResolve(routePrevious) : undefined;
    this.sourceStore.replaceSourceData(sourceData);
    const routeNext = this.routeAfterReplaceGet(routePrevious, itemPrevious);
    // a source reload is not a navigation request: the reader keeps the
    // position in the document while its new text is compiled
    this.navigate(routeNext, hashPrevious, {
      historyMode: 'replace',
      isReplaceUrl: true,
      isRequestVersionKept: true,
    });
  }

  // the route kept over a source reload. an item without an explicit id has
  // an id from its position in the tree: after the tree changed (an item
  // moved), the same route can be another item; the reader then stays on
  // the document they were reading, wherever its item is now.
  private routeAfterReplaceGet(routePrevious: string, itemPrevious: any): string {
    if (!routePrevious) return this.routeHome;
    const itemNext = this.routeResolve(routePrevious);
    const isSameItem = itemNext && (!itemPrevious?.docPath || itemNext.docPath === itemPrevious.docPath);
    if (isSameItem) return routePrevious;
    const routeDoc = itemPrevious?.docPath ? this.routeForDoc(itemPrevious.docPath) : '';
    if (routeDoc) return routeDoc;
    return itemNext ? routePrevious : this.routeHome;
  }

  replaceCompById(compById: Record<string, any>) {
    for (const key of Object.keys(this.compById)) delete this.compById[key];
    Object.assign(this.compById, compById);
    this.compByIdVersion += 1;
  }

  setLanguagePage(language: unknown) {
    this.languagePage = languageNormalize(language);
  }

  setLanguageSelected(language: string): boolean {
    if (!this.languageListCurrent.includes(language) || !this.contentCurrentPath) return false;
    this.languageSelectedByContentPath[this.contentCurrentPath] = language;
    return true;
  }

  tocContentModeSet(mode: TocContentMode): boolean {
    if (mode !== 'page' && mode !== 'part' && mode !== 'backlink') return false;
    this.tocContentMode = mode;
    return true;
  }

  partIndexDisplayModeSet(mode: 'docked' | 'floating'): boolean {
    const partId = this.partCurrent?.id;
    if (!partId || (mode !== 'docked' && mode !== 'floating')) return false;
    if (mode === 'floating' && !this.isPartIndexFloatingEnabled) return false;
    this.partIndexDisplayModeByPartId[partId] = mode;
    return true;
  }

  partIndexFloatingLayoutSet(layout: PartIndexFloatingLayout): boolean {
    const partId = this.partCurrent?.id;
    if (
      !partId
      || !Number.isFinite(layout.left)
      || !Number.isFinite(layout.top)
      || !Number.isFinite(layout.width)
      || layout.width <= 0
    ) return false;
    this.partIndexFloatingLayoutByPartId[partId] = {
      left: layout.left,
      top: layout.top,
      width: layout.width,
    };
    return true;
  }

  partIndexLanguageSet(language: string): boolean {
    const partId = this.partCurrent?.id;
    if (!partId || !this.partIndexLanguageListCurrent.includes(language)) return false;
    this.partIndexLanguageSelectedByPartId[partId] = language;
    return true;
  }

  async partIndexLoadCurrent(): Promise<void> {
    const indexRef = this.partCurrent?.index;
    if (!this.isPartIndexEnabled || !indexRef?.docId || !indexRef?.componentId) return;
    await this.componentLoad(indexRef.docId);
  }

  async componentLoad(docId: string): Promise<void> {
    const item = this.treeModel.itemById.get(docId);
    if (item?.docPath) await this.sourceStore.loadDoc(item.docPath);
  }

  componentQuery(docId: string, componentId: string): any {
    const item = this.treeModel.itemById.get(docId);
    if (!item?.docPath) {
      return { status: 'error', message: `Part index document id not found: ${docId}` };
    }
    return this.componentQueryByPath(item.docPath, componentId);
  }

  // component data reference target: "{document target}#{component id}".
  // the document part accepts every document-link form; an empty document
  // part ("#component-id") means the referencing document itself.
  compDataRefQuery(target: unknown, fromPath: string): any {
    const resolved = this.compDataRefDocResolve(target, fromPath);
    if (resolved.message) return { status: 'error', message: resolved.message };
    const result = this.componentQueryByPath(resolved.docPath, resolved.componentId);
    const resultBase = {
      componentId: resolved.componentId,
      docPath: resolved.docPath,
      target,
      warning: resolved.warning,
    };
    if (result.status !== 'done') return { ...resultBase, ...result };
    return {
      ...resultBase,
      ...result,
      data: compInputNormalize(result.definition, result.component.input).data,
    };
  }

  async compDataRefLoad(target: unknown, fromPath: string): Promise<void> {
    const resolved = this.compDataRefDocResolve(target, fromPath);
    if (resolved.message) return;
    await this.sourceStore.loadDoc(resolved.docPath);
  }

  // shared by document links and component data references, so both accept
  // the same target forms: "@first/{itemId}" resolves through the side-panel
  // tree, every other form through DocSourceStore.resolveLink().
  docTargetResolve(target: string, fromPath: string): { targetList: any[]; hash: string; param?: Record<string, string>; warning?: string } {
    const treeLink = this.resolveTreeLink(target);
    if (treeLink) {
      return {
        targetList: [{
          internalPath: treeLink.target.docPath,
          name: this.itemTextGet(treeLink.target),
          title: this.itemTextGet(treeLink.target),
          navigationTarget: treeLink.target.route,
        }],
        hash: treeLink.hash,
      };
    }
    const { targets, hash, param, warning } = this.sourceStore.resolveLink(target, fromPath);
    return { targetList: targets, hash, param, warning };
  }

  private compDataRefDocResolve(target: unknown, fromPath: string): {
    componentId: string;
    docPath: string;
    message: string;
    warning: string;
  } {
    const resolved = { componentId: '', docPath: '', message: '', warning: '' };
    if (typeof target !== 'string' || target.trim() === '') {
      resolved.message = 'dataRef must be a non-empty string such as "a.md#component-id".';
      return resolved;
    }
    const { path, hash } = splitTarget(target.trim());
    resolved.componentId = hash;
    if (!hash) {
      resolved.message = `dataRef needs a component id after "#": ${target}`;
      return resolved;
    }
    if (!path) {
      resolved.docPath = fromPath;
      if (!fromPath) resolved.message = `dataRef has no document part and no referencing document: ${target}`;
      return resolved;
    }
    const { targetList } = this.docTargetResolve(path, fromPath);
    if (targetList.length === 0 || !targetList[0].internalPath) {
      resolved.message = `Referenced document not found in source: ${path}`;
      return resolved;
    }
    resolved.docPath = targetList[0].internalPath;
    if (targetList.length > 1) {
      resolved.warning = `"${path}" matches ${targetList.length} documents; using the first one in source order. `
        + `Matches: ${targetList.map((item) => item.internalPath).join(', ')}`;
    }
    return resolved;
  }

  private componentQueryByPath(docPath: string, componentId: string): any {
    const result = this.sourceStore.componentGet(docPath, componentId);
    if (result.status !== 'done') return result;
    const component = result.component;
    const compId = compIdResolve(this.sourceStore.configDoc, component.compName);
    const definition = compDefinitionNormalize(compDefinitionGet(this.compById, compId));
    if (!definition) {
      return {
        status: 'error',
        message: `Referenced component is not registered: ${component.compName}`,
      };
    }
    return {
      status: 'done',
      compId,
      component,
      componentType: definition.componentType ?? '',
      definition,
      docPath,
    };
  }

  onPopState = (event: PopStateEvent) => {
    const param = new URLSearchParams(window.location.search).get('doc');
    const hash = window.location.hash.slice(1);
    if (!param) return;
    // the page still shows the entry being left: its place is recorded first
    this.readingPlaceRecord();
    if (!this.routeResolve(param)) {
      this.navigate(this.routeHome, '', { historyMode: 'replace', isFromHistory: true });
      this.onInvalidBrowserRoute?.({ routeFallback: this.routeHome, routeInvalid: param });
      return;
    }

    const indexHistory = event.state?.docNavigationHistoryIndex;
    if (
      Number.isInteger(indexHistory)
      && indexHistory >= 0
      && indexHistory < this.navigationHistoryEntryList.length
      && this.navigationHistoryEntryList[indexHistory]?.route === param
    ) {
      this.navigationHistoryIndex = indexHistory;
      this.navigationHistoryEntryList[indexHistory] = {
        ...this.navigationHistoryEntryList[indexHistory],
        hash,
      };
      this.navigate(param, hash, {
        historyMode: 'skip',
        isFromHistory: true,
        place: this.navigationHistoryEntryList[indexHistory].place,
      });
      return;
    }

    if (param !== this.routeCurrentPath || hash !== this.docCurrentHash) {
      this.navigate(param, hash, { isFromHistory: true });
    }
  };

  // target can be a sidebar item route or a source path '~page:root/xx/a.md'
  // (a local path ~root/xx/a.md is one of the current doc page, else of
  // the only doc page with that root). A document path resolves to the
  // first matching sidebar item in tree order.
  navigate(target: string, hashExtra?: string, options?: {
    historyMode?: NavigationHistoryMode;
    isReplaceUrl?: boolean;
    isFromHistory?: boolean;
    // do not ask the view to reapply the destination (top reset, fragment
    // alignment); used when only the source text was reloaded
    isRequestVersionKept?: boolean;
    // a place finer than the fragment to go to once the body is rendered
    // (doc_page_impl_nav_backlink.md#going-to-a-backlink)
    focus?: NavigationFocus;
    // the reading place to bring back (a history entry's); without it, a
    // navigation to another document with neither fragment nor focus brings
    // back the latest place of that document (doc_page_impl_nav.md#reading-places)
    place?: ReadingPlace;
  }) {
    const indexHash = target.indexOf('#');
    const path = indexHash >= 0 ? target.slice(0, indexHash) : target;
    const hash = hashExtra || (indexHash >= 0 ? target.slice(indexHash + 1) : '');
    const item = this.routeResolve(path);
    if (!item) {
      this.navigationError = this.sourceStore.entryByInternalPath.has(path)
        ? `The document exists in the source but is not included in the side panel: ${path}`
        : `Navigation target was not found: ${path}`;
      this.linkDropdownOpenId = '';
      return false;
    }

    // the place of the document being left, while the page still shows it (a
    // move in the history records it itself, before the history index moves)
    if (!options?.isFromHistory) this.readingPlaceRecord();
    const contentPathNext = item.type === 'inline' ? item.route : (item.docPath ?? '');
    const isContentChanged = contentPathNext !== this.contentCurrentPath;

    this.routeCurrentPath = item.route;
    this.itemCurrentId = item.id;
    this.docCurrentPath = item.docPath ?? '';
    this.docCurrentHash = hash;
    this.docCurrentFocus = options?.focus;
    this.docCurrentPlace = options?.place ?? (
      !options?.isFromHistory && !hash && !options?.focus && isContentChanged
        ? this.readingPlaceByContentPath[contentPathNext]
        : undefined
    );
    if (!options?.isRequestVersionKept) this.navigationRequestVersion += 1;
    this.navigationError = '';
    this.linkDropdownOpenId = '';

    const isHistoryChanged = this.navigationHistoryApply(
      this.navigationEntryCreate(item, hash),
      options?.historyMode ?? 'push',
    );

    if (this.routeMode === 'query' && !options?.isFromHistory) {
      const url = this.toBrowserHref(item.route) + (hash ? `#${hash}` : '');
      const state = {
        ...window.history.state,
        docNavigationHistoryIndex: this.navigationHistoryIndex,
      };
      if (options?.isReplaceUrl || !isHistoryChanged) window.history.replaceState(state, '', url);
      else window.history.pushState(state, '', url);
    }
    if (item.docPath) void this.sourceStore.loadDoc(item.docPath);
    else if (item.type === 'inline') {
      void this.sourceStore.loadInline(item.route, item.inlineContent, item.inlineFormat);
    }
    this.navigationPublish();
    return true;
  }

  navigationSubscribe(listener: (snapshot: NavigationSnapshot) => void): () => void {
    this.navigationListenerSet.add(listener);
    return () => {
      this.navigationListenerSet.delete(listener);
    };
  }

  navigationTargetIsCurrent(
    target: string,
    options?: { fragmentMode?: 'exact' | 'ignore' },
  ): boolean {
    const { path, hash } = splitTarget(target);
    const item = this.routeResolve(path);
    if (!item) return false;
    const isDocumentCurrent = item.docPath
      ? item.docPath === this.docCurrentPath
      : item.route === this.routeCurrentPath;
    if (!isDocumentCurrent || options?.fragmentMode === 'ignore') return isDocumentCurrent;
    return hash === this.docCurrentHash;
  }

  navigationBack(): boolean {
    if (!this.isNavigationBackAvailable) return false;
    if (this.routeMode === 'query') {
      window.history.back();
      return true;
    }
    return this.navigationHistoryMove(this.navigationHistoryIndex - 1);
  }

  navigationForward(): boolean {
    if (!this.isNavigationForwardAvailable) return false;
    if (this.routeMode === 'query') {
      window.history.forward();
      return true;
    }
    return this.navigationHistoryMove(this.navigationHistoryIndex + 1);
  }

  navigationUp(): boolean {
    const entry = this.navigationUpEntry;
    return entry ? this.navigate(entry.route) : false;
  }

  routeForDoc(internalPath: string): string {
    const itemId = this.treeModel.itemIdsByDocPath.get(this.docPathFullGet(internalPath))?.[0];
    return itemId ? this.treeModel.itemById.get(itemId)?.route ?? '' : '';
  }

  resolveTreeLink(target: string): { target: any; hash: string } | undefined {
    const { path, hash } = splitTarget(target);
    if (!path.startsWith('@first/')) return undefined;
    const nodeId = decodeURIComponent(path.slice('@first/'.length));
    const item = this.treeModel.itemFirstDocByNodeId.get(nodeId);
    return item ? { target: item, hash } : undefined;
  }

  isDocNavigable(internalPath: string): boolean {
    return this.routeForDoc(internalPath) !== '';
  }

  clearNavigationError() {
    this.navigationError = '';
  }

  private routeResolve(path: string): any {
    if (path.startsWith('@first/')) {
      const nodeId = decodeURIComponent(path.slice('@first/'.length));
      return this.treeModel.itemFirstDocByNodeId.get(nodeId);
    }
    const itemDirect = this.treeModel.itemByRoute.get(path);
    if (itemDirect) return itemDirect;
    const itemId = this.treeModel.itemIdsByDocPath.get(this.docPathFullGet(path))?.[0];
    return itemId ? this.treeModel.itemById.get(itemId) : undefined;
  }

  // a document path as the navigation knows it: a local source path (an
  // older url, a link written in the page) in the full form of the current
  // doc page when it has the document, else of the doc page that has it
  docPathFullGet(path: string): string {
    const pathFull = this.sourceStore.pathFullGet(path, this.docCurrentPath);
    if (this.treeModel.itemIdsByDocPath.has(pathFull)) return pathFull;
    const pathAny = this.sourceStore.pathFullGet(path);
    return this.treeModel.itemIdsByDocPath.has(pathAny) ? pathAny : pathFull;
  }

  toBrowserHref(internalPath: string): string {
    const indexHash = internalPath.indexOf('#');
    const path = indexHash >= 0 ? internalPath.slice(0, indexHash) : internalPath;
    const hash = indexHash >= 0 ? internalPath.slice(indexHash) : '';
    const route = this.routeResolve(path)?.route ?? path;
    if (this.routeMode !== 'query') return route + hash;
    const url = new URL(window.location.href);
    // an address of a document is one of the documents: what names a portal of its own, and
    // the place inside it, is no part of it (doc_page_impl_portal.md#the-address)
    url.searchParams.delete(PORTAL_PARAM_ID);
    url.searchParams.delete(PORTAL_PARAM_AT);
    url.searchParams.set('doc', route);
    url.hash = hash;
    return `${url.pathname}${url.search}${url.hash}`;
  }

  // the component of the registry a name means (a tag name, or an id): { compId, definition },
  // or undefined. read with the registry (compByIdVersion), so what asks follows it
  compFind(compName: string): { compId: string; definition: any } | undefined {
    void this.compByIdVersion;
    const compId = compIdResolve(this.sourceStore.configDoc, compName);
    for (const id of [compId, compName]) {
      const definition = compDefinitionNormalize(compDefinitionGet(this.compById, id));
      if (definition) return { compId: id, definition };
    }
    return undefined;
  }

  // what opening the documents of a doc page shows: the home of the page for the main doc
  // page, else the first item whose document is of that doc page ('' when it has none)
  routeOfDocPageGet(docPageAlias: string): string {
    if (!docPageAlias || docPageAlias === this.sourceStore.docPageAliasMain) return this.routeHome;
    const item = this.treeModel.items.find((one: any) => one.docPath && this.sourceStore.docPageAliasOfPath(one.docPath) === docPageAlias);
    return item?.route ?? '';
  }

  setLinkDropdownOpen(id: string) {
    this.linkDropdownOpenId = id;
  }

  toolbarScrollLeftSet(scrollLeft: number) {
    this.toolbarScrollLeft = Math.max(0, Number(scrollLeft) || 0);
  }

  setSearchQuery(query: string) {
    this.searchQuery = query;
    this.isSearchRunning = true;
    void this.sourceStore.searchDocs(query).then((results) => {
      runInAction(() => {
        // ignore stale results from an outdated query
        if (this.searchQuery !== query) return;
        this.searchResultsRaw = results;
        this.isSearchRunning = false;
      });
    });
  }

  // page rows are labeled and routed through the side-panel tree, in the
  // current display language
  get searchResults(): any[] {
    const treeModel = this.treeModel;
    return this.searchResultsRaw.map((result) => {
      const indexHash = typeof result.url === 'string' ? result.url.indexOf('#') : -1;
      const path = indexHash >= 0 ? result.url.slice(0, indexHash) : result.url;
      const hash = indexHash >= 0 ? result.url.slice(indexHash) : '';
      const itemDirect = typeof path === 'string' ? treeModel.itemByRoute.get(path) : undefined;
      const itemId = typeof path === 'string' ? treeModel.itemIdsByDocPath.get(path)?.[0] : undefined;
      const item = itemDirect ?? (itemId ? treeModel.itemById.get(itemId) : undefined);
      if (!item) return result;
      return {
        ...result,
        url: `${item.route}${hash}`,
        ...(result.type === 'page' ? { content: this.itemTextGet(item) || result.content } : {}),
      };
    });
  }

  private navigationEntryCreate(item: any, hash: string): NavigationHistoryEntry {
    return {
      hash,
      route: item.route,
      text: item.text || item.route,
      textLocalized: item.textLocalized ?? item.text,
    };
  }

  private navigationEntryDisplayGet(entry: NavigationHistoryEntry | undefined): NavigationHistoryEntry | undefined {
    if (!entry) return undefined;
    return { ...entry, text: this.textDisplayGet(entry.textLocalized).text || entry.route };
  }

  private navigationHistoryApply(entry: NavigationHistoryEntry, mode: NavigationHistoryMode): boolean {
    if (mode === 'skip') return false;
    if (mode === 'replace') {
      if (this.navigationHistoryIndex < 0) {
        this.navigationHistoryEntryList = [entry];
        this.navigationHistoryIndex = 0;
      } else {
        this.navigationHistoryEntryList[this.navigationHistoryIndex] = entry;
      }
      return true;
    }

    const entryCurrent = this.navigationHistoryEntryList[this.navigationHistoryIndex];
    if (entryCurrent?.route === entry.route && entryCurrent.hash === entry.hash) return false;

    this.navigationHistoryEntryList.splice(this.navigationHistoryIndex + 1);
    this.navigationHistoryEntryList.push(entry);
    if (this.navigationHistoryEntryList.length > 200) {
      this.navigationHistoryEntryList.shift();
    }
    this.navigationHistoryIndex = this.navigationHistoryEntryList.length - 1;
    return true;
  }

  private navigationPublish() {
    const snapshot = Object.freeze({
      requestVersion: this.navigationRequestVersion,
      route: this.routeCurrentPath,
      itemId: this.itemCurrentId,
      docPath: this.docCurrentPath,
      docPageAlias: this.docPageCurrentAlias,
      hash: this.docCurrentHash,
    });
    this.navigationSnapshotCurrent = snapshot;
    for (const listener of [...this.navigationListenerSet]) {
      try {
        listener(snapshot);
      } catch (error) {
        console.error('Hosted index navigation listener failed.', error);
      }
    }
  }

  // the place the reader is at in the document shown, recorded on the current
  // history entry and as the latest place of that document; nothing when the
  // view has no body of that document to read it from
  private readingPlaceRecord() {
    const read = this.readingPlaceReader?.();
    if (!read || read.pathContent !== this.contentCurrentPath) return;
    const entry = this.navigationHistoryEntryList[this.navigationHistoryIndex];
    if (entry && entry.route === this.routeCurrentPath) {
      this.navigationHistoryEntryList[this.navigationHistoryIndex] = { ...entry, place: read.place };
    }
    this.readingPlaceByContentPath[read.pathContent] = read.place;
  }

  private navigationHistoryMove(index: number): boolean {
    const indexPrevious = this.navigationHistoryIndex;
    const entry = this.navigationHistoryEntryList[index];
    if (!entry) return false;
    this.readingPlaceRecord();
    this.navigationHistoryIndex = index;
    const isNavigated = this.navigate(entry.route, entry.hash, {
      historyMode: 'skip',
      isFromHistory: true,
      place: entry.place,
    });
    if (!isNavigated) this.navigationHistoryIndex = indexPrevious;
    return isNavigated;
  }
}

// a homeItem naming no item: said once per path and reason (routeHome is read often),
// and the page opens homeDoc or the first item instead
const homeItemProblemSaidSet = new Set<string>();
function homeItemProblemWarn(homeItem: string, message: string) {
  const key = `${homeItem}\n${message}`;
  if (homeItemProblemSaidSet.has(key)) return;
  homeItemProblemSaidSet.add(key);
  console.warn(`[doc-nav] homeItem "${homeItem}" opens nothing: ${message}; the page opens homeDoc or the first item instead`);
}

function splitTarget(target: string): { path: string; hash: string } {
  const indexHash = target.indexOf('#');
  return indexHash < 0
    ? { path: target, hash: '' }
    : { path: target.slice(0, indexHash), hash: target.slice(indexHash + 1) };
}

function languageNormalize(language: unknown): string {
  return typeof language === 'string' ? language.trim() : '';
}
