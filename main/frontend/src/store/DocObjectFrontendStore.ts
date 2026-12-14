import { sourcePathBuild, sourceRootObjectBuild } from '../lib/doc-source-path.js';
import { computed, makeAutoObservable, observable, reaction, runInAction, type IComputedValue } from 'mobx';
import { parse as yamlParse } from 'yaml';
import {
  OBJECT_FRONTEND_LIST_NAME, OBJECT_FRONTEND_ROLE_ENTRY, OBJECT_FRONTEND_TYPE_ROOT,
  objectFrontendAssetListMerge, objectFrontendEntryParse, objectFrontendListCovers, objectFrontendIdOfRefGet, objectFrontendModeChoose,
  objectFrontendModeListResolve, objectFrontendParamMerge, objectFrontendRefBuild, objectFrontendAssetNamingRead,
  objectFrontendAssetIndexBuild, objectFrontendAssetPathComplete, objectFrontendAssetRefResolve, objectFrontendAssetSearch,
  objectFrontendKindListResolve, objectFrontendDocListBuild, objectFrontendPartitionListBuild, objectFrontendPartitionListResolve, objectFrontendPartitionOf,
  objectFrontendInnerCompleteDefault, objectFrontendInnerModeGet, objectFrontendInnerResolveDefault, objectFrontendRefSplit,
} from '../lib/doc-object-frontend.js';
import { objectFrontendKindItemCheck, objectFrontendKindProblemText, OBJECT_FRONTEND_KIND_ROOT } from '../lib/doc-object-frontend-kind.js';
import { objectFrontendServiceBuild } from '../../../comp-doc/object-frontend/object-frontend-service.js';
import { ASSET_STORE_ID_LOCAL } from '../lib/doc-asset-ref.js';
import { assetVersionIdResolve, assetVersionListOf } from '../lib/doc-asset-version.js';
import { portalDeclareListOfObjectGet, portalDeclareListResolve } from '../lib/doc-portal.js';

// the layer as a provider of documents of the source (DocSourceStore.docProvidedSet)
export const OBJECT_FRONTEND_DOC_PROVIDER_ID = 'frontend';
// the namespace of an object in a source path: ~${frontend.id:…}
export const OBJECT_FRONTEND_DOC_NAMESPACE = 'frontend';

// The frontend object service layer of the page (design: doc_page_impl_obj_frontend.md).
//
// A frontend object is an object of the object registry whose data the page
// keeps itself: a "service" run in the page, its objects as free as the
// types the doc pages declare for them. What it is made of, and who is the
// truth of what:
//
//   the doc page's yaml     object-frontend.yaml: that the object exists (objectList
//                           [{ id, entry }]), and the types (typeList, with their modes)
//   the entry asset         what the object is: name, type, description, its assets
//                           ({ key, kind, itemId }), metadata
//   its other assets        its data, each declaring the object (owner.ref)
//
// The store holds what the development server read of the yaml files
// (config) and joins it with the asset store's index and the entry data it
// loads: objectGet(id) is the object as the files say now, with what does
// not agree (an asset listed and gone, an asset declaring the object and
// not listed: a stray, an entry no doc page lists: an orphan). It never
// keeps the objects' data itself: the asset store does.
//
//   config            the declarations of the doc pages (GET object-frontend/config)
//   write             the one structural write in progress (create, delete, an asset added ...)
//   settings          the state of the Frontend objects tab: the object chosen, the
//                     creation form, a question open
//   overrideByKey     the mode and parameters a block switched to without writing
//                     its document (a built page, or a switch asked not to be kept)
//
// The other layers: the asset store (DocAssetStore) for every byte, the
// object registry (DocObjectStore) for the types (a doc page's types are
// defined through this layer's provider, doc-object-provider-frontend.js)
// and for telling it that the objects changed.

// remoteStore: the storage points the page drives (DocAssetRemoteStore), set once it is created:
// the partitions an object keeps at a remote point, read and written by the page itself
type Stores = { assetStore: any; objectStore?: any; configStore?: any; sourceStore?: any; navStore?: any; remoteStore?: any };

export type ObjectFrontendMode = {
  id: string; label: string; description: string; category: string; comp: string; param: Record<string, any>;
  isDefault: boolean; typeId: string;
  // the parameter taking an inner path, of a mode showing one thing of its object
  pathParam?: string;
};

// what an inner path names in an object (innerResolve)
export type ObjectFrontendInner = {
  status: 'found' | 'missing' | 'deleted' | 'unknown' | 'loading';
  // the inner path as it is kept, how the thing is named for a reader, a line saying more
  path: string; label: string; detail: string;
  // its kind (an asset's kind, or what the type calls it), its value as text when it is one
  kind: string; text?: string;
  // a type of its own below frontend.inner, when the type of the object declares one
  typeId?: string;
  // a string kept as it is, which a token naming it types in place (the type's objectInner value),
  // kept with the styles of its words when isValueStyled
  value?: string; isValueStyled?: boolean;
  asset?: ObjectFrontendAsset;
  message: string;
};

// isNew: nothing is at the path yet, and choosing it names a thing to be made there (a new
// value of a profile): written as any reference, and made where its card is (the view of its
// type in the context panel)
export type ObjectFrontendInnerCandidate = { kind: 'dir' | 'item'; path: string; label: string; detail: string; isNew?: boolean };

export type ObjectFrontendAsset = {
  key: string;
  kind: string;
  itemId: string;
  // how people and the object's modes find it (doc_page_impl_obj_frontend.md#naming-and-finding-the-assets)
  name?: string;
  pathList?: string[];
  // the item list holding its record: its folder in the item folder ('' the top), null for the
  // entry (doc_page_impl_obj_frontend.md#the-item-lists)
  listGroupPath: string | null;
  // the partition it lies in ('' none): the first folder of its place, when the object has such a
  // partition (doc_page_impl_obj_frontend.md#partitions)
  partition: string;
  // the asset item as the index knows it; undefined when the store has none
  item: any;
  status: 'found' | 'missing' | 'deleted';
  // the asset declares this object (owner.ref)
  isOwnerMatch: boolean;
  // it lies in the object's folder; false for one lying elsewhere in the store (or an object
  // without a folder of its own, which has no such place)
  isInFolder: boolean;
};

export type ObjectFrontendState = {
  id: string;
  ref: string;
  docPageAlias: string;
  entryItemId: string;
  status: 'loading' | 'found' | 'missing' | 'error';
  message: string;
  name: string;
  typeId: string;
  description: string;
  metadata: Record<string, any>;
  assetList: ObjectFrontendAsset[];
  // the assets by key, path, name, id, and the folders their paths imply
  // (objectFrontendAssetIndexBuild); what an asset reference resolves against
  assetIndex: any;
  // assets declaring the object that its entry does not list
  strayList: any[];
  // items found in its folder that its entry does not list and that do not declare it: put
  // there without the layer knowing (doc_page_impl_obj_frontend.md#what-disagrees)
  unknownList: any[];
  // assets it lists that lie outside its folder
  outsideList: ObjectFrontendAsset[];
  // the folders inside its item folder, with how many items they hold
  groupList: { groupPath: string; count: number }[];
  // the folders its items are split into: declared by its type, then those found with an item list
  // ({ id, label, description, isGitIgnored, isDeclared, isPresent })
  partitionList: any[];
  problemList: string[];
  // the entry asset item (folder, groupPath, versions)
  entryItem: any;
};

export class DocObjectFrontendStore {
  stores: Stores;
  config = { status: 'idle' as 'idle' | 'loading' | 'done' | 'error', message: '', docPageList: [] as any[] };
  write = { status: 'idle' as 'idle' | 'submitting' | 'error', route: '', id: '', message: '' };
  // the writes asked and not answered yet, one after another (writeRun)
  writeQueue: Promise<unknown> = Promise.resolve();
  settings = {
    // the kind chosen for an item coming in, by its id
    kindByItem: {} as Record<string, string>,
    idSelected: '',
    createDocPageAlias: '',
    createTypeId: '',
    createName: '',
    // a question asked in its row: delete the object (deleteObject) or one of its assets (assetRemove:{key})
    confirm: '' as string,
    // the asset a search of the chosen object's assets marked
    assetKeySelected: '',
    // the storage point chosen in the row of a partition asked to change its storage ('' the one it has)
    storagePointChosen: '',
    // moving a partition away from a storage point of the page: what that point held stays there
    isSourceKept: false,
    // the partition chosen as the target of a copy ('' the first that can take one)
    partitionCopyTarget: '',
    // what the last copy of a partition answered, by the partition copied
    partitionCopyMessage: '',
    // the last check of an object's data against its kinds (kindCheckRun): what does not fit
    kindCheck: { id: '', status: 'idle' as 'idle' | 'running' | 'done', countChecked: 0, resultList: [] as { key: string; name: string; kindId: string; message: string }[] },
  };
  overrideByKey = observable.map<string, { mode?: string; param?: Record<string, any> }>({}, { deep: false });
  // the sessions of the asset search uis (ObjectFrontendAssetSearchPanel), by the ui's key
  assetSearchSessionByKey = new Map<string, ObjectFrontendAssetSearchSession>();
  unsubscribe: (() => void) | undefined;
  // what ends the registration of the objects' documents and of their navigation route
  docDisposeList: (() => void)[] = [];
  configPromise: Promise<void> | undefined;
  // the object as the files say now, by id: worked out only when what it is made of
  // changed (the declarations, its entry, the index of the assets), not when the data
  // of an asset arrives. every read of a mode goes through it, many times per render
  objectStateById = new Map<string, IComputedValue<ObjectFrontendState>>();
  // the data of an asset as last parsed, by object id
  assetDataById = new Map<string, { text: string; data?: any; message?: string; kindProblemList?: { path: string; message: string }[] }>();
  // the assets asked for in this tick, read together
  loadRefByKey = new Map<string, any>();
  // the heavy parts of the modes that have their turn, and those waiting for it: a document
  // of many blocks mounts one per frame, so it is painted and answers meanwhile. a block is
  // known by its key (the block, not the mount): the mounts holding it are counted, and it
  // keeps its turn for a frame after the last one left, so the same block mounted again (the
  // document entering or leaving edit mode renders another body) draws at once
  blockDrawIdSet = observable.set<string>();
  blockDrawQueue: string[] = [];
  blockDrawFrameId: number | undefined;
  blockDrawHolderCountById = new Map<string, number>();

  constructor(stores: Stores) {
    this.stores = stores;
    makeAutoObservable(this, {
      stores: false,
      overrideByKey: false,
      assetSearchSessionByKey: false,
      innerServiceByRef: false,
      unsubscribe: false,
      docDisposeList: false,
      configPromise: false,
      objectStateById: false,
      assetDataById: false,
      loadRefByKey: false,
      blockDrawIdSet: false,
      blockDrawQueue: false,
      blockDrawFrameId: false,
      blockDrawHolderCountById: false,
      writeQueue: false,
      config: observable.ref,
    });
  }

  // the declarations are read once the asset store knows its backend; a
  // change of a file on disk (the page's own write, an editor) reads them again
  init() {
    const { assetStore } = this.stores;
    if (!assetStore.backend) return;
    void (assetStore.startPromise ?? Promise.resolve()).then(() => this.configLoad());
    assetStore.folderOwnerHandlerSet?.('frontend', {
      kindListGet: (ownerRef: string) => this.kindListGet(ownerRef),
      labelGet: (ownerRef: string) => {
        const state = this.objectGet(ownerRef);
        return state.name || ownerRef;
      },
      itemMove: (input: any) => this.folderOwnerItemMove(input),
    });
    this.unsubscribe = assetStore.subscribe?.((change: any) => {
      if (change?.isObjectFrontendChanged || change?.isStoreChanged) void this.configLoad();
    });
    const { sourceStore, navStore } = this.stores;
    // the documents of the objects are registered with the source, again whenever they change
    if (sourceStore?.docProvidedSet) this.docDisposeList.push(reaction(() => this.docProvided, (provided) => sourceStore.docProvidedSet(OBJECT_FRONTEND_DOC_PROVIDER_ID, provided), { fireImmediately: true }));
    // a link to one of them from outside its object is opened by this layer's api
    navStore?.ownerApiSet(OBJECT_FRONTEND_DOC_PROVIDER_ID, 'object-frontend/doc/open');
  }

  dispose() {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    for (const dispose of this.docDisposeList) dispose();
    this.docDisposeList = [];
    this.stores.sourceStore?.docProvidedSet?.(OBJECT_FRONTEND_DOC_PROVIDER_ID, undefined);
  }

  // ---------- the documents of the objects (doc_page_impl_obj_frontend.md#documents-of-an-object) ----------

  // what the layer registers with the source: one entry per asset that is a document (a kind
  // its type declares isDoc, an item in Markdown), under the root of its object,
  // ${frontend.id:{id}}, at its document path (objectFrontendDocRelPathBuild); and what each
  // root answers to, its id and its name
  get docProvided(): { entryList: any[]; rootObjectList: any[] } {
    const entryList: any[] = [];
    const rootObjectList: any[] = [];
    const { assetStore } = this.stores;
    for (const decl of this.declList) {
      const state = this.objectGet(decl.id);
      if (state.status !== 'found') continue;
      const { docList } = objectFrontendDocListBuild(state.assetList.filter((asset) => asset.status === 'found'), this.kindListGet(state.ref) ?? [], (asset: any) => asset.item?.lang);
      if (docList.length === 0) continue;
      const rootAlias = sourceRootObjectBuild(OBJECT_FRONTEND_DOC_NAMESPACE, state.id);
      rootObjectList.push({ namespace: OBJECT_FRONTEND_DOC_NAMESPACE, id: state.id, name: state.name, rootAlias, docPageAlias: state.docPageAlias });
      for (const { asset, relPath } of docList) {
        const head = asset.item.versionList?.find((version: any) => version.versionId === asset.item.versionIdHead);
        const refAsset = { store: ASSET_STORE_ID_LOCAL, itemId: asset.itemId, versionId: 'head' };
        entryList.push({
          docPageAlias: state.docPageAlias,
          rootAlias,
          relPath,
          name: relPath.split('/').pop(),
          ext: asset.item.lang,
          title: asset.name || asset.key,
          internalPath: sourcePathBuild(rootAlias, relPath, state.docPageAlias),
          collect: 'referenced',
          contentHash: head?.hash ?? asset.item.versionIdHead,
          owner: { providerId: OBJECT_FRONTEND_DOC_PROVIDER_ID, ref: state.ref, key: asset.key },
          load: async () => {
            await assetStore.refLoad(refAsset);
            const query = assetStore.refQuery(refAsset);
            if (query.status !== 'done' || !query.version?.isText) throw new Error(query.message || `the asset ${asset.key} of ${state.ref} cannot be read`);
            return query.version.text;
          },
        });
      }
    }
    return { entryList, rootObjectList };
  }

  // the source path of the document of an asset: ~{docPage}:${frontend.id:{id}}/{document path},
  // '' when the asset is not a registered document
  docPathGet(idOrRef: string, assetRef: string): string {
    const state = this.objectGet(idOrRef);
    const key = this.assetResolve(idOrRef, assetRef).asset?.key;
    if (!key) return '';
    return this.docProvided.entryList.find((entry) => entry.owner.ref === state.ref && entry.owner.key === key)?.internalPath ?? '';
  }

  // the home document of an object: the document its entry names (metadata.docHome, an asset
  // reference), which shows the object to a reader arriving from outside it and takes where
  // they were going (doc_page_impl_obj_frontend.md#the-home-document). '' when it names none
  docHomePathGet(idOrRef: string): string {
    const state = this.objectGet(idOrRef);
    const home = state.status === 'found' ? String(state.metadata?.docHome ?? '') : '';
    return home ? this.docPathGet(idOrRef, home) : '';
  }

  // what following a link to a document of an object from outside it opens: the home document
  // of the object, told where the reader was going (arrival), or the document itself when the
  // object has no home. the answer of the api object-frontend/doc/open, which the navigation
  // calls for a target this layer registered (doc_page_impl_nav.md#routing-a-navigation)
  docOpenPlanGet(request: { target: string; hash?: string }): { target: string; hash: string; arrival?: { target: string; hash: string; key: string; ref: string } } | undefined {
    const owner = this.stores.sourceStore?.docOwnerGet?.(request.target);
    if (owner?.providerId !== OBJECT_FRONTEND_DOC_PROVIDER_ID) return undefined;
    const pathHome = this.docHomePathGet(owner.ref);
    if (!pathHome || pathHome === request.target) return { target: request.target, hash: request.hash ?? '' };
    return { target: pathHome, hash: '', arrival: { target: request.target, hash: request.hash ?? '', key: owner.key, ref: owner.ref } };
  }

  configLoad(): Promise<void> {
    const backend = this.stores.assetStore.backend;
    if (!backend?.objectFrontendConfigGet) return Promise.resolve();
    if (this.configPromise) return this.configPromise;
    runInAction(() => {
      this.config = { ...this.config, status: this.config.status === 'done' ? 'done' : 'loading' };
    });
    this.configPromise = backend.objectFrontendConfigGet().then((result: any) => {
      this.configAccept(result.code === 0
        ? { status: 'done', message: '', docPageList: result.data?.docPageList ?? [] }
        : { status: 'error', message: result.message, docPageList: this.config.docPageList });
    }).finally(() => {
      this.configPromise = undefined;
    });
    return this.configPromise;
  }

  // the declarations as read: kept as they are when nothing changed, so
  // what depends on them (the provider's version, the object registry's
  // answers) is asked again only when the files said something new
  private configAccept(config: DocObjectFrontendStore['config']) {
    const isSame = config.status === this.config.status && config.message === this.config.message
      && JSON.stringify(config.docPageList) === JSON.stringify(this.config.docPageList);
    if (isSame) return;
    runInAction(() => {
      this.config = config;
    });
    this.stores.objectStore?.changed('frontend');
  }

  // the declarations as a write of the development server answered them
  configAcceptFromWrite(config: { docPageList?: any[] }) {
    this.configAccept({ status: 'done', message: '', docPageList: config?.docPageList ?? [] });
  }

  // ---------- the declarations ----------

  get isAvailable(): boolean {
    return this.stores.assetStore.backendKind !== 'none' && this.config.status !== 'error';
  }

  get unavailableReason(): string {
    if (this.stores.assetStore.backendKind === 'none') return this.stores.assetStore.unavailableReason;
    if (this.config.status === 'error') return `The declarations of the frontend objects were not read: ${this.config.message}`;
    return '';
  }

  get writeUnavailableReason(): string {
    return this.stores.assetStore.writeUnavailableReason;
  }

  // why this object cannot be written: as the page, or as the read-only doc page holding it (a
  // package). an object with a partition a storage point of the page holds can be written there
  // whatever the page is (a built page too), so it is writable while one of those is; a write
  // into another partition then says its own reason
  writeUnavailableReasonOf(idOrRef: string): string {
    const id = objectFrontendIdOfRefGet(idOrRef);
    const docPage = this.docPageList.find((one: any) => one.alias === this.declGet(id)?.docPageAlias);
    if (docPage?.isReadOnly) return `the objects of the package ${docPage.alias} are read-only`;
    const reason = this.writeUnavailableReason;
    if (!reason) return '';
    const { remoteStore } = this.stores;
    const ref = objectFrontendRefBuild(id);
    const isRemoteWritable = (this.declGet(id)?.partitionStorageList ?? []).some((bind: any) => bind.driverPlace === 'page' && remoteStore?.partitionWriteUnavailableReasonGet(ref, bind.partition) === '');
    return isRemoteWritable ? '' : reason;
  }

  // why one partition of an object cannot be written now ('' when it can): the storage point of
  // the page holding it (not signed in, out of reach), or the page for a partition in its folders
  partitionWriteUnavailableReasonGet(idOrRef: string, partition: string): string {
    const id = objectFrontendIdOfRefGet(idOrRef);
    const docPage = this.docPageList.find((one: any) => one.alias === this.declGet(id)?.docPageAlias);
    if (docPage?.isReadOnly) return `the objects of the package ${docPage.alias} are read-only`;
    const { remoteStore } = this.stores;
    const bind = (this.declGet(id)?.partitionStorageList ?? []).find((one: any) => one.partition === partition);
    if (bind?.driverPlace === 'page') return remoteStore?.partitionWriteUnavailableReasonGet(objectFrontendRefBuild(id), partition) ?? 'the page has no driver of its storage point';
    // a partition not made yet that its type binds to a point of the page: making it writes the
    // folder of the object (the bind), and then asks that point
    const storage = bind ? undefined : this.objectGet(id).partitionList.find((one: any) => one.id === partition)?.storage;
    if (storage?.driverPlace === 'page') {
      if (this.writeUnavailableReason) return this.writeUnavailableReason;
      if (!remoteStore) return 'the page has no driver of its storage point';
      const point = remoteStore.pointGet(storage.pointId, this.declGet(id)?.docPageAlias ?? '');
      // the point cannot be asked, or its session is of a link that only reads
      return remoteStore.pointUnavailableReasonGet(point).message || remoteStore.pointWriteUnavailableReasonGet?.(point) || '';
    }
    return this.writeUnavailableReason;
  }

  get docPageList(): any[] {
    return this.config.docPageList;
  }

  // the declared types that are types of a frontend object, in the order they are read
  // (doc_page_impl_type.md#declaring-a-type: the registry holds them, this layer reads their modes)
  get typeDeclaredList(): any[] {
    return (this.stores.objectStore?.typeDeclaredList ?? []).filter((type: any) => this.typeIsFrontend(type.id));
  }

  // the components the modes of a type name that no registered component answers to
  typeCompMissingListGet(typeId: string): string[] {
    const objectStore = this.stores.objectStore;
    if (!objectStore?.compIsKnown) return [];
    return [...new Set(this.modeListGet(typeId).map((mode: any) => mode.comp))].filter((comp: any) => !objectStore.compIsKnown(comp)) as string[];
  }

  // the types the layer offers for new objects: the root, then the declared ones
  get typeOfferList(): { id: string; label: string; docPageAlias: string }[] {
    return [
      { id: OBJECT_FRONTEND_TYPE_ROOT, label: this.typeLabelGet(OBJECT_FRONTEND_TYPE_ROOT), docPageAlias: '' },
      ...this.typeDeclaredList.map((type) => ({ id: type.id, label: type.label, docPageAlias: type.definedBy?.alias ?? type.definedBy?.name ?? '' })),
    ];
  }

  get problemList(): { alias: string; file: string; message: string }[] {
    return (this.stores.objectStore?.typeDeclaredProblemList ?? []).concat(this.config.docPageList.flatMap((docPage: any) => (docPage.problemList ?? []).map((message: string) => ({ alias: docPage.alias, file: docPage.file, message }))));
  }

  get declList(): { id: string; entry: string; docPageAlias: string; dir?: string }[] {
    return this.config.docPageList.flatMap((docPage: any) => docPage.objectList ?? []);
  }

  typeLabelGet(typeId: string): string {
    return this.stores.objectStore?.typeLabelGet(typeId) ?? this.typeDeclaredList.find((type) => type.id === typeId)?.label ?? typeId;
  }

  // the modes of a type: its own, then its ancestors' (the type registry's order)
  modeListGet(typeId: string): ObjectFrontendMode[] {
    const modeListByType: Record<string, any[]> = {};
    for (const type of this.typeDeclaredList) modeListByType[type.id] = type.modeList ?? [];
    const registry = this.stores.objectStore?.typeRegistry;
    const ancestorList = registry?.typeGet(typeId) ? registry.ancestorListGet(typeId) : [OBJECT_FRONTEND_TYPE_ROOT];
    return objectFrontendModeListResolve(typeId, ancestorList, modeListByType) as ObjectFrontendMode[];
  }

  // ---------- portals (doc_page_impl_portal.md) ----------

  // the portals a type declares for its objects: its own, then its ancestors' (as its modes)
  portalListOfTypeGet(typeId: string): any[] {
    const portalListByType: Record<string, any[]> = {};
    for (const type of this.typeDeclaredList) portalListByType[type.id] = type.portalList ?? [];
    const registry = this.stores.objectStore?.typeRegistry;
    const ancestorList = registry?.typeGet(typeId) ? registry.ancestorListGet(typeId) : [];
    return portalDeclareListResolve(typeId, ancestorList, portalListByType);
  }

  // what the objects provide to the portal registry: per object the portals of its type as it
  // adjusts them, and its own (portal.yaml of its folder):
  //   { provideList: [{ providerRef, providerKind, providerLabel, docPageAlias, portalList }],
  //     problemList: [{ alias, ref, message }], isLoading }
  // an object's type is said by its entry, so the entry of every object is read where some type
  // declares a portal; where none does, only of the objects declaring portals themselves
  get portalProvide(): { provideList: any[]; problemList: { alias: string; ref: string; message: string }[]; isLoading: boolean } {
    const provideList: any[] = [];
    const problemList: { alias: string; ref: string; message: string }[] = [];
    let isLoading = this.config.status === 'idle' || this.config.status === 'loading';
    const isTypeProviding = this.typeDeclaredList.some((type: any) => (type.portalList ?? []).length > 0);
    for (const decl of this.declList as any[]) {
      if (!isTypeProviding && !decl.portalList) continue;
      const state = this.objectGet(decl.id);
      if (state.status === 'loading') {
        isLoading = true;
        continue;
      }
      if (state.status !== 'found') continue;
      const provided = portalDeclareListOfObjectGet(this.portalListOfTypeGet(state.typeId), decl.portalList);
      for (const message of provided.problemList) problemList.push({ alias: decl.docPageAlias, ref: state.ref, message: `${state.name || state.id}: ${message}` });
      if (provided.portalList.length === 0) continue;
      provideList.push({ providerRef: state.ref, providerKind: 'objectFrontend', providerLabel: state.name || state.id, docPageAlias: decl.docPageAlias, portalList: provided.portalList });
    }
    return { provideList, problemList, isLoading };
  }

  // whether the type is a frontend object type (frontend.object or below it)
  typeIsFrontend(typeId: string): boolean {
    if (typeId === OBJECT_FRONTEND_TYPE_ROOT) return true;
    const registry = this.stores.objectStore?.typeRegistry;
    return registry ? registry.isAssignable(typeId, OBJECT_FRONTEND_TYPE_ROOT) : this.typeDeclaredList.some((type) => type.id === typeId);
  }

  // ---------- the objects ----------

  declGet(id: string) {
    return this.declList.find((decl) => decl.id === id);
  }

  // the object as the files say now. read in an observer, it asks the asset
  // store for the entry's data when it is not loaded yet (later, not while
  // rendering), the way the object registry resolves a reference
  objectGet(idOrRef: string): ObjectFrontendState {
    const id = objectFrontendIdOfRefGet(idOrRef);
    if (!id) return { ...this.objectStateBaseBuild(id), status: 'error', message: `${idOrRef || '(empty)'} names no frontend object: frontend:{id}` };
    let state = this.objectStateById.get(id);
    if (!state) {
      state = computed(() => this.objectStateBuild(id), { keepAlive: true });
      this.objectStateById.set(id, state);
    }
    return state.get();
  }

  private objectStateBaseBuild(id: string): ObjectFrontendState {
    const ref = objectFrontendRefBuild(id);
    return {
      id, ref, docPageAlias: '', entryItemId: '', status: 'loading', message: '', name: '', typeId: OBJECT_FRONTEND_TYPE_ROOT,
      description: '', metadata: {}, assetList: [], assetIndex: objectFrontendAssetIndexBuild([]), strayList: [], unknownList: [], outsideList: [], groupList: [], partitionList: [], problemList: [], entryItem: undefined,
    };
  }

  private objectStateBuild(id: string): ObjectFrontendState {
    const ref = objectFrontendRefBuild(id);
    const base = this.objectStateBaseBuild(id);
    if (this.config.status === 'idle' || (this.config.status === 'loading' && this.declList.length === 0)) return base;
    const decl = this.declGet(id);
    if (!decl) return { ...base, status: 'missing', message: `no doc page holds the frontend object ${id} (a folder in .doc-page/object-frontend/, or a line of object-frontend.yaml)` };
    const { assetStore } = this.stores;
    const refEntry = { store: ASSET_STORE_ID_LOCAL, itemId: decl.entry, versionId: 'head' };
    const query = assetStore.refQuery(refEntry);
    const stateBase = { ...base, docPageAlias: decl.docPageAlias, entryItemId: decl.entry };
    if (query.status === 'loading') {
      this.loadSchedule(refEntry);
      return stateBase;
    }
    if (query.status === 'error') return { ...stateBase, status: 'error', message: `its entry asset ${decl.entry}: ${query.message}` };
    const entryItem = query.item;
    if (entryItem.isDeleted) return { ...stateBase, entryItem, status: 'missing', message: `its entry asset ${decl.entry} is deleted` };
    if (!query.version?.isText) return { ...stateBase, entryItem, status: 'error', message: `its entry asset ${decl.entry} is not text` };
    const { entry, problemList } = objectFrontendEntryParse(query.version.text);
    if (entryItem.owner?.ref !== ref || entryItem.owner?.role !== OBJECT_FRONTEND_ROLE_ENTRY) {
      problemList.push(`the entry asset does not declare the object (owner: { ref: ${ref}, role: entry })`);
    }
    if (!this.typeIsFrontend(entry.type)) problemList.push(`the type ${entry.type} is not a frontend object type: it is drawn as ${OBJECT_FRONTEND_TYPE_ROOT}`);
    // the records: of the entry (an object without a folder of its own, or one written before item
    // lists), then of the item lists the server read in its folder
    // (a partition a storage point of the page holds keeps its records at the point: they are
    // read by the remote half of the storage layer and join the lists here)
    const { remoteStore } = this.stores;
    const listList = [...(decl.listList ?? []), ...(remoteStore?.listListOfGet(ref) ?? [])];
    const merged = objectFrontendAssetListMerge(entry.assetList, listList);
    const partitionDeclaredList = this.partitionListOfTypeGet(entry.type);
    const groupPathInFolderList = assetStore.itemList.filter((item: any) => item.folderOwner?.ref === ref && !item.isDeleted && item.itemId !== decl.entry).map((item: any) => item.groupPath ?? '');
    // each partition with the storage point holding it (doc_page_impl_asset_storage.md): what its
    // partition.yaml says, read with the declarations; the point its type declares for one not made
    // yet; file-tree otherwise
    const bindList: any[] = decl.partitionStorageList ?? [];
    const partitionList = (decl.dir
      ? objectFrontendPartitionListBuild(partitionDeclaredList, listList.map((list: any) => list.groupPath), groupPathInFolderList, bindList.map((one) => one.partition))
      : []
    ).map((partition: any) => {
      const bind = bindList.find((one) => one.partition === partition.id)
        ?? (!partition.isPresent && partition.storagePoint ? { pointId: partition.storagePoint, typeId: assetStore.storagePointGet?.(partition.storagePoint, decl.docPageAlias)?.typeId ?? '' } : undefined);
      const storage = assetStore.storageOfBindGet?.(bind, decl.docPageAlias) ?? { pointId: 'file-tree', typeId: 'file-tree', isAvailable: true, unavailableReason: '', pointIdClaimed: '', apiSetList: [] };
      // a partition of a point of the page: what the page read of it, and whether it can be asked now
      const remote = storage.driverPlace === 'page' ? remoteStore?.partitionGet(ref, partition.id) : undefined;
      if (remote) {
        // notify: the channel of its point, where its config asks for one; changeElsewhere: the last
        // change another tab, device or program made, as the point told it
        const notify = remoteStore.partitionNotifyGet?.(ref, partition.id);
        storage.remote = {
          status: remote.status, message: remote.message, isFromCache: remote.isFromCache, isRefreshing: remote.isRefreshing,
          timeChecked: remote.timeChecked, timeFetched: remote.timeFetched, revision: remote.revision, itemCount: remote.itemList.length,
          notify: notify ? { status: notify.status, message: notify.message, timeOpened: notify.timeOpened } : undefined,
          changeElsewhere: remote.changeElsewhere,
        };
      } else if (storage.driverPlace === 'page' && remoteStore) {
        // not made yet, and its type binds it to a point of the page: what that point would say now
        const reason = remoteStore.pointUnavailableReasonGet(remoteStore.pointGet(storage.pointId, decl.docPageAlias));
        storage.remote = {
          status: reason.code === 0 ? 'absent' : reason.code === -7 ? 'authRequired' : 'error',
          message: reason.code === 0 ? `not made yet: the first write makes it at ${storage.label}, or claims what that point holds for this object` : reason.message,
          isFromCache: false, isRefreshing: false, timeChecked: 0, timeFetched: 0, revision: 0, itemCount: 0,
        };
      }
      return { ...partition, storage };
    });
    for (const partition of partitionList) {
      const remoteStatus = partition.storage.remote?.status;
      if (remoteStatus === 'forbidden' || remoteStatus === 'error') problemList.push(`the partition ${partition.id}: ${partition.storage.remote.message}`);
      if (partition.storage.unavailableReason) problemList.push(`the partition ${partition.id}: ${partition.storage.unavailableReason}`);
      else if (partition.storage.pointIdClaimed) problemList.push(`the partition ${partition.id} names the storage point ${partition.storage.pointId}, which is gone: it is read through ${partition.storage.pointIdClaimed}; set its storage to keep it so`);
    }
    // a type declaring partitions keeps every asset in one of them (doc_page_impl_obj_frontend.md#partitions)
    if (decl.dir && partitionDeclaredList?.length) {
      const outsideCount = groupPathInFolderList.filter((groupPath: string) => !partitionDeclaredList.some((one: any) => groupPath === one.id || groupPath.startsWith(`${one.id}/`))).length;
      if (outsideCount > 0) problemList.push(`${outsideCount} asset(s) lie outside the partitions of its type (${partitionDeclaredList.map((one: any) => one.id).join(', ')}): move them into one`);
    }
    problemList.push(...merged.problemList);
    if (decl.dir && entry.assetList.length > 0) {
      problemList.push(`its entry lists ${entry.assetList.length} asset(s), the place of the list before item lists: "react-doc migrate" moves them to item-list.yaml`);
    }
    const assetList: ObjectFrontendAsset[] = merged.assetList.map((asset: any) => {
      const item = assetStore.itemGet(ASSET_STORE_ID_LOCAL, asset.itemId);
      return {
        ...asset,
        item,
        status: !item ? 'missing' : item.isDeleted ? 'deleted' : 'found',
        isOwnerMatch: item?.owner?.ref === ref,
        isInFolder: item?.folderOwner?.ref === ref,
        partition: item?.folderOwner?.ref === ref ? objectFrontendPartitionOf(partitionList, item.groupPath) : '',
      };
    });
    // a record kept in a list away from its item: a folder kept out of git would then keep a
    // record of nothing, or leave a record behind in a list git keeps
    for (const asset of assetList) {
      if (asset.listGroupPath === null || !asset.isInFolder || objectFrontendListCovers(asset.listGroupPath, asset.item?.groupPath ?? '')) continue;
      problemList.push(`${asset.name || asset.key} lies in ${asset.item.groupPath || 'the top'}, and is recorded in ${asset.listGroupPath}/${OBJECT_FRONTEND_LIST_NAME}, a list of another folder: Move it to bring the record along`);
    }
    const assetIndex = objectFrontendAssetIndexBuild(assetList);
    problemList.push(...assetIndex.problemList);
    const itemIdListed = new Set([decl.entry, ...merged.assetList.map((asset: any) => asset.itemId)]);
    const strayList = assetStore.itemList.filter((item: any) => item.owner?.ref === ref && !item.isDeleted && !itemIdListed.has(item.itemId));
    const itemInFolderList = assetStore.itemList.filter((item: any) => item.folderOwner?.ref === ref);
    const unknownList = itemInFolderList.filter((item: any) => item.owner?.ref !== ref && !item.isDeleted && !itemIdListed.has(item.itemId));
    const outsideList = decl.dir ? assetList.filter((asset: any) => asset.status === 'found' && !asset.isInFolder) : [];
    const countByGroup = new Map<string, number>();
    for (const item of itemInFolderList) countByGroup.set(item.groupPath ?? '', (countByGroup.get(item.groupPath ?? '') ?? 0) + 1);
    const groupList = [...countByGroup.entries()].map(([groupPath, count]) => ({ groupPath, count })).sort((a, b) => a.groupPath.localeCompare(b.groupPath));
    return {
      ...stateBase,
      status: 'found',
      entryItem,
      name: entry.name,
      typeId: this.typeIsFrontend(entry.type) ? entry.type : OBJECT_FRONTEND_TYPE_ROOT,
      description: entry.description,
      metadata: entry.metadata,
      assetList,
      assetIndex,
      strayList,
      unknownList,
      outsideList,
      groupList,
      partitionList,
      problemList,
    };
  }

  // the entry assets no doc page lists any more: declared with role entry, not deleted
  get orphanEntryList(): { id: string; item: any }[] {
    const idSet = new Set(this.declList.map((decl) => decl.id));
    const list: { id: string; item: any }[] = [];
    for (const item of this.stores.assetStore.itemList) {
      if (item.isDeleted || item.owner?.role !== OBJECT_FRONTEND_ROLE_ENTRY) continue;
      const id = objectFrontendIdOfRefGet(item.owner.ref);
      if (id && item.owner.ref.startsWith('frontend:') && !idSet.has(id)) list.push({ id, item });
    }
    return list;
  }

  // ---------- finding the assets of an object ----------
  // (doc_page_impl_obj_frontend.md#naming-and-finding-the-assets) an asset
  // reference is a path (/book/sci-fi/dune), a key (book-1, key:book-1), a
  // name (name:Dune) or an id (id:w5j…); every read below takes one

  // what an asset reference names in an object: { status: found | missing |
  // deleted | unknown | loading, asset?, by, message }. missing and deleted
  // say which asset the object lists, so a mode can tell its reader what is gone
  assetResolve(idOrRef: string, assetRef: string): { status: string; asset?: ObjectFrontendAsset; by: string; message: string } {
    const state = this.objectGet(idOrRef);
    if (state.status !== 'found') return { status: state.status === 'loading' ? 'loading' : 'unknown', by: '', message: state.message };
    return objectFrontendAssetRefResolve(state.assetIndex, assetRef);
  }

  // the assets of an object found by words, the object search's way (kind:, name:, path:, key:, id:)
  assetSearch(idOrRef: string, text: string, options: { kindList?: string[]; limit?: number } = {}) {
    const state = this.objectGet(idOrRef);
    if (state.status !== 'found') return { tokenList: [], hitList: [], isTruncated: false, status: state.status, message: state.message };
    return { ...objectFrontendAssetSearch(state.assetList, text, options), status: 'found', message: '' };
  }

  // the candidates completing a typed path in an object: the folders and
  // assets of the folder typed so far
  assetComplete(idOrRef: string, text: string, options: { kindList?: string[]; base?: string } = {}) {
    const state = this.objectGet(idOrRef);
    if (state.status !== 'found') return [];
    return objectFrontendAssetPathComplete(state.assetIndex, text, options);
  }

  // the session of a search ui of the assets of one object, by the ui's key
  assetSearchSessionGet(key: string, options: { object: string; kindList?: string[] }): ObjectFrontendAssetSearchSession {
    let session = this.assetSearchSessionByKey.get(key);
    if (!session) {
      session = new ObjectFrontendAssetSearchSession(this, options.object, options.kindList ?? []);
      this.assetSearchSessionByKey.set(key, session);
    } else if (session.object !== options.object) {
      session.objectSet(options.object);
    }
    return session;
  }

  // the data of one asset of an object, by an asset reference: { status, text, object, versionId, assetStatus };
  // asks the asset store for it when it is not loaded yet. an asset the object
  // lists and the store lacks is an error saying so (assetStatus missing | deleted).
  // option.versionId: a version of it (its id or its alias, doc_page_impl_asset.md#version-aliases);
  // absent: its head (#versions-of-an-asset)
  assetTextGet(idOrRef: string, assetRef: string, option: { versionId?: string } = {}): { status: 'loading' | 'done' | 'error'; message: string; text: string; item?: any; versionId?: string; asset?: ObjectFrontendAsset; assetStatus?: string } {
    const resolved = this.assetResolve(idOrRef, assetRef);
    if (resolved.status === 'loading') return { status: 'loading', message: '', text: '' };
    if (resolved.status !== 'found') return { status: 'error', message: resolved.message, text: '', asset: resolved.asset, assetStatus: resolved.status };
    const asset = resolved.asset!;
    const key = asset.key;
    const versionIdSaid = String(option?.versionId ?? '') || 'head';
    // a version the item does not have, when the item is known: said at once
    const itemKnown = this.stores.assetStore.itemGet(ASSET_STORE_ID_LOCAL, asset.itemId);
    if (versionIdSaid !== 'head' && itemKnown && !assetVersionIdResolve(itemKnown.versionList, itemKnown.versionIdHead, versionIdSaid)) {
      return { status: 'error', message: `the asset ${key} has no version ${versionIdSaid}`, text: '', item: itemKnown, asset, assetStatus: 'found' };
    }
    const refAsset = { store: ASSET_STORE_ID_LOCAL, itemId: asset.itemId, versionId: versionIdSaid };
    const query = this.stores.assetStore.refQuery(refAsset);
    if (query.status === 'loading') {
      this.loadSchedule(refAsset);
      return { status: 'loading', message: '', text: '' };
    }
    if (query.status === 'error') return { status: 'error', message: query.message, text: '' };
    if (!query.version?.isText) return { status: 'error', message: `the asset ${key} is not text`, text: '', item: query.item, asset };
    return { status: 'done', message: resolved.message, text: query.version.text, item: query.item, versionId: query.versionId, asset, assetStatus: 'found' };
  }

  // the data of one asset read as yaml (or json), by an asset reference: what
  // assetTextGet answers and { data }. parsed once per text of the asset: the same
  // data comes back until the asset changes, so it is to be read and not changed
  assetDataGet(idOrRef: string, assetRef: string, option: { versionId?: string } = {}) {
    const result = this.assetTextGet(idOrRef, assetRef, option);
    if (result.status !== 'done') return { ...result, data: undefined };
    // one parse per version read: the head and a version read beside it keep theirs
    const cacheKey = `${result.item.itemId}\u0000${result.versionId ?? ''}`;
    let parsed = this.assetDataById.get(cacheKey);
    if (parsed?.text !== result.text) {
      try {
        parsed = { text: result.text, data: yamlParse(result.text) };
      } catch (error) {
        parsed = { text: result.text, message: String((error as any)?.message ?? error) };
      }
      this.assetDataById.set(cacheKey, parsed);
    }
    if (parsed.message !== undefined) return { ...result, status: 'error' as const, message: `the asset ${assetRef} is not yaml: ${parsed.message}`, data: undefined, kindProblemList: [] };
    // what of the data does not fit the kind of the asset ([] when it fits, or its kind has no
    // schema): checked once per text, the data still answered, since a reader draws what it can
    if (parsed.kindProblemList === undefined) {
      const kind = this.kindOfGet(idOrRef, result.asset?.kind ?? '');
      parsed.kindProblemList = kind ? objectFrontendKindItemCheck(kind.content, { lang: result.item?.lang, data: parsed.data, isDataGiven: true }) : [];
    }
    return { ...result, data: parsed.data, kindProblemList: parsed.kindProblemList };
  }

  // what a render asks for together is read together, by the asset store's steps,
  // so the blocks waiting for it are drawn per step and not per asset
  private loadSchedule(ref: any) {
    const isFirst = this.loadRefByKey.size === 0;
    this.loadRefByKey.set(`${ref.store}\u0000${ref.itemId}\u0000${ref.versionId}`, ref);
    if (!isFirst) return;
    queueMicrotask(() => {
      const refList = [...this.loadRefByKey.values()];
      this.loadRefByKey.clear();
      void this.stores.assetStore.refListLoad(refList);
    });
  }

  // ---------- the turns of the blocks to draw ----------

  // a mode asks for its turn when what it draws is ready to mount, and answers when it
  // leaves; the frame between two blocks is what the browser paints and takes input in
  blockDrawIs(blockId: string): boolean {
    return this.blockDrawIdSet.has(blockId);
  }

  blockDrawAsk(blockId: string): () => void {
    this.blockDrawHolderCountById.set(blockId, (this.blockDrawHolderCountById.get(blockId) ?? 0) + 1);
    if (!this.blockDrawIdSet.has(blockId) && !this.blockDrawQueue.includes(blockId)) {
      this.blockDrawQueue.push(blockId);
      this.blockDrawNextSchedule();
    }
    return () => {
      const count = (this.blockDrawHolderCountById.get(blockId) ?? 1) - 1;
      this.blockDrawHolderCountById.set(blockId, count);
      if (count > 0) return;
      requestAnimationFrame(() => {
        if ((this.blockDrawHolderCountById.get(blockId) ?? 0) > 0) return;
        this.blockDrawHolderCountById.delete(blockId);
        this.blockDrawQueue = this.blockDrawQueue.filter((id) => id !== blockId);
        runInAction(() => this.blockDrawIdSet.delete(blockId));
      });
    };
  }

  private blockDrawNextSchedule() {
    if (this.blockDrawFrameId !== undefined) return;
    this.blockDrawFrameId = requestAnimationFrame(() => {
      this.blockDrawFrameId = undefined;
      const blockId = this.blockDrawQueue.shift();
      if (blockId !== undefined) runInAction(() => this.blockDrawIdSet.add(blockId));
      if (this.blockDrawQueue.length > 0) this.blockDrawNextSchedule();
    });
  }

  // ---------- writes ----------

  // a structural write on the development server; the asset items it
  // wrote and the declarations as they are now come back with the answer
  // (the backend of the asset store routes it: a write about a partition a storage point of the
  // page holds is done by the page against that point, any other by the development server,
  // which a built page has none of).
  // The writes go one after another, in the order they were asked: a write asked while another is
  // written waits for it, never refused, so a page may ask for several at once (an application making
  // a set of things together, each answered when it is written). Each is made from what the one before
  // it left (the keys it took, the items it wrote), as if they had been asked one after another
  writeRun(route: string, body: Record<string, any>): Promise<{ code: number; data?: any; message: string }> {
    const run = this.writeQueue.then(() => this.writeRunOne(route, body));
    this.writeQueue = run.catch(() => undefined);
    return run;
  }

  private async writeRunOne(route: string, body: Record<string, any>): Promise<{ code: number; data?: any; message: string }> {
    const { assetStore } = this.stores;
    if (!assetStore.backend) return { code: -1, message: assetStore.writeUnavailableReason };
    runInAction(() => {
      this.write = { status: 'submitting', route, id: String(body.id ?? ''), message: '' };
    });
    const result = await assetStore.backend.objectFrontendWrite(route, body);
    runInAction(() => {
      if (result.code !== 0) {
        this.write = { status: 'error', route, id: String(body.id ?? ''), message: result.message || 'the change was not written' };
        return;
      }
      this.write = { status: 'idle', route: '', id: '', message: '' };
      assetStore.itemListAccept(ASSET_STORE_ID_LOCAL, result.data?.itemList ?? []);
    });
    if (result.code === 0 && result.data?.config) this.configAccept({ status: 'done', message: '', docPageList: result.data.config.docPageList ?? [] });
    if (result.code === 0) this.stores.objectStore?.changed('frontend');
    return { code: result.code, data: result.data, message: result.message ?? '' };
  }

  // a failure said before anything is written (a path that does not read), where the writes say theirs
  writeMessageSet(id: string, message: string) {
    this.write = { status: 'error', route: '', id, message };
  }

  settingsAssetSelect(key: string) {
    this.settings.assetKeySelected = this.settings.assetKeySelected === key ? '' : key;
  }

  writeMessageClear() {
    if (this.write.status === 'error') this.write = { status: 'idle', route: '', id: '', message: '' };
  }

  create(input: { docPageAlias: string; typeId: string; name: string; description?: string }) {
    return this.writeRun('create', input);
  }

  delete(id: string, isAssetKept = false) {
    return this.writeRun('delete', { id, isAssetKept });
  }

  register(docPageAlias: string, entry: string) {
    return this.writeRun('register', { docPageAlias, entry });
  }

  metaSet(id: string, change: { name?: string; description?: string; typeId?: string; metadata?: Record<string, any> }) {
    return this.writeRun('meta/set', { id, ...change });
  }

  // the data: a text, or bytes (a file: with its media type and extension, the metadata of its
  // version, and where a storage with two places for bytes should keep them), or an upload in
  // parts completed at the point of the partition (partitionUploadGet): { uploadId, size, contentType? }
  assetCreate(id: string, input: {
    key?: string; kind?: string; name?: string; pathList?: string[]; lang?: string; text?: string; bytes?: Uint8Array;
    upload?: { uploadId: string; size: number; contentType?: string };
    contentType?: string; fileExt?: string; versionMetadata?: Record<string, unknown>; storagePreference?: string;
    note?: string; saveMode?: string; groupPath?: string; partition?: string;
  }) {
    return this.writeRun('asset/create', { id, ...input });
  }

  // how an asset is named and indexed: its name (null removes it), its
  // paths (replaced whole), its kind; a path of another asset is refused
  assetMetaSet(id: string, key: string, change: { name?: string | null; pathList?: string[]; kind?: string }) {
    return this.writeRun('asset/meta/set', { id, key, ...change });
  }

  assetRemove(id: string, key: string, isAssetKept = false) {
    return this.writeRun('asset/remove', { id, key, isAssetKept });
  }

  // the one door for an item coming in: from elsewhere, a stray, or of unknown source. the type
  // of the object decides (#what-a-type-accepts)
  assetAttach(id: string, itemId: string, input: { key?: string; kind?: string; name?: string; pathList?: string[]; groupPath?: string; isOwnerReplaced?: boolean } = {}) {
    return this.writeRun('asset/attach', { id, itemId, ...input });
  }

  // an item of its folder that it does not list sent away, kept in the store or deleted softly
  itemSendAway(id: string, itemId: string, input: { isAssetKept: boolean; folder?: string; groupPath?: string }) {
    return this.writeRun('asset/remove', { id, itemId, ...input });
  }

  // where a listed asset lies on disk, inside the folder of the object: its key, name and paths stay
  assetMove(id: string, key: string, groupPath: string) {
    return this.writeRun('asset/move', { id, key, groupPath });
  }

  // a folder inside the item folder renamed or moved, with what it holds
  assetGroupMove(id: string, groupFrom: string, groupTo: string) {
    return this.writeRun('asset/group/move', { id, groupFrom, groupTo });
  }

  // the kinds of data items the type of an object holds, each with what its declaration says
  // ({ id, kindId, label, content, declaredBy, isOwn, groupPath, … }); undefined: any
  // (doc_page_impl_type.md#kinds-of-data-items)
  kindListGet(idOrRef: string): any[] | undefined {
    const state = this.objectGet(idOrRef);
    return state.status === 'found' ? this.kindListOfTypeGet(state.typeId) : undefined;
  }

  kindListOfTypeGet(typeId: string): any[] | undefined {
    return objectFrontendKindListResolve(typeId, this.typeDeclaredList);
  }

  // one kind an object holds, by its name there
  kindOfGet(idOrRef: string, name: string): any | undefined {
    return this.kindListGet(idOrRef)?.find((one: any) => one.id === name);
  }

  // the kinds the types keep to themselves (isInternal): held by their declaring type, registered nowhere
  get kindInternalList(): any[] {
    const byId = new Map<string, any>();
    for (const type of this.typeDeclaredList) {
      for (const kind of type.kindList ?? []) if (kind.isInternal && kind.isOwn && !byId.has(kind.kindId)) byId.set(kind.kindId, kind);
    }
    return [...byId.values()];
  }

  // the kinds the types declare: types of the registry below frontend.item, each with its content
  // and the type declaring it; heldByList: the types holding it (its declaring type among them
  // unless it only offers it)
  get kindDeclaredList(): any[] {
    const typeList = this.stores.objectStore?.typeDeclaredList ?? [];
    const kindList = typeList.filter((type: any) => typeof type.declaredBy === 'string' && type.extendList?.length > 0
      && (this.stores.objectStore?.typeRegistry?.isAssignable(type.id, OBJECT_FRONTEND_KIND_ROOT) ?? true));
    return kindList.map((kind: any) => ({
      ...kind,
      // a type holding it by inheritance (its kindList an ancestor's) holds it too
      heldByList: this.typeDeclaredList.flatMap((type: any) => {
        const hold = (this.kindListOfTypeGet(type.id) ?? []).find((one: any) => one.kindId === kind.id);
        return hold ? [{ typeId: type.id, name: hold.id }] : [];
      }),
    }));
  }

  // the partitions a type declares; undefined: none
  partitionListOfTypeGet(typeId: string): any[] | undefined {
    return objectFrontendPartitionListResolve(typeId, this.typeDeclaredList);
  }

  // the apis of partitions, every object has them (doc_page_impl_obj_frontend.md#the-apis-of-partitions)
  //   storagePoint   the point it is bound to; absent: the one its type declares, else file-tree
  partitionCreate(id: string, partition: string, storagePoint?: string) {
    return this.writeRun('partition/create', storagePoint ? { id, partition, storagePoint } : { id, partition });
  }

  // the storage of a whole partition changed to another point: its items written by the type of
  // that point, nothing of the object's records changed (doc_page_impl_asset_storage.md
  // #changing-the-storage-of-a-partition)
  //   isSourceKept   moving away from a point of the page: what that point held stays there, as
  //                  a copy no object reads (it can be claimed again, or removed at the point)
  async partitionStorageSet(id: string, partition: string, storagePoint: string, options: { isSourceKept?: boolean } = {}) {
    runInAction(() => {
      this.settings.partitionCopyMessage = '';
    });
    this.stores.remoteStore?.transferClear?.();
    const result = await this.writeRun('partition/storage/set', { id, partition, storagePoint, ...(options.isSourceKept ? { isSourceKept: true } : {}) });
    void this.stores.assetStore.statusLoad?.();
    return result;
  }

  // a partition a storage point of the page holds, asked again whether it changed elsewhere
  partitionRefresh(idOrRef: string, partition: string): Promise<void> {
    return this.stores.remoteStore?.partitionRefresh(objectFrontendRefBuild(objectFrontendIdOfRefGet(idOrRef)), partition) ?? Promise.resolve();
  }

  // what the storage point of a partition told of it (the api set notify): the state of its channel,
  // the id this page names itself with, and the notifications about the partition, newest first;
  // undefined where the point tells nothing
  partitionNotifyGet(idOrRef: string, partition: string): any {
    return this.stores.remoteStore?.partitionNotifyGet?.(objectFrontendRefBuild(objectFrontendIdOfRefGet(idOrRef)), partition);
  }

  // the uploads in parts of a partition (the api set upload), where its storage point has them:
  // what the runner of an upload is given (lib/doc-asset-upload.js); undefined where it has none
  partitionUploadGet(idOrRef: string, partition: string): Record<string, any> | undefined {
    return this.stores.remoteStore?.partitionUploadGet?.(objectFrontendRefBuild(objectFrontendIdOfRefGet(idOrRef)), partition);
  }

  // the storage point of the page a partition of an object is held by, or the one its type binds
  // it to when it is not made yet; undefined for a partition in the folders of the page
  private partitionPointGet(idOrRef: string, partition: string): any | undefined {
    const { remoteStore } = this.stores;
    const id = objectFrontendIdOfRefGet(idOrRef);
    const bind = (this.declGet(id)?.partitionStorageList ?? []).find((one: any) => one.partition === partition);
    const pointId = bind?.pointId ?? this.objectGet(id).partitionList.find((one: any) => one.id === partition)?.storage?.pointId ?? '';
    return pointId ? remoteStore?.pointGet(pointId, this.declGet(id)?.docPageAlias ?? '') : undefined;
  }

  // the auth provider the storage point of a partition names (frontend:{id}): whose session reads
  // and writes the partition, and what a component asks the auth layer about for it (who is signed
  // in, what a link gives). '' for a partition no point of the page holds
  partitionProviderRefGet(idOrRef: string, partition: string): string {
    return this.stores.remoteStore?.providerRefOfPointGet(this.partitionPointGet(idOrRef, partition)) ?? '';
  }

  // why a partition of an object cannot itself be changed now (renamed, removed, held at another
  // storage point) though it may be written ('' when it can): its storage point is asked through
  // a link, and the partitions of an account are changed by a person signed in alone
  // (doc_page_impl_auth.md#a-session-of-a-link). a control that stays visible is greyed with it
  partitionChangeUnavailableReasonGet(idOrRef: string, partition: string): string {
    const point = this.partitionPointGet(idOrRef, partition);
    return point ? this.stores.remoteStore?.pointPartitionChangeUnavailableReasonGet?.(point) ?? '' : '';
  }

  // the sign-in dialog of the auth provider the storage point of a partition names: true once signed in
  partitionSignIn(idOrRef: string, partition: string): Promise<boolean> {
    const { remoteStore } = this.stores;
    const point = this.partitionPointGet(idOrRef, partition);
    const providerRef = remoteStore?.providerRefOfPointGet(point) ?? '';
    const authStore = remoteStore?.stores?.authStore;
    if (!providerRef || !authStore) return Promise.resolve(false);
    return authStore.signInOpen(providerRef, { reason: `The partition ${partition} is held by the storage point ${point.label || point.id}.` });
  }

  // the assets of a partition copied into another partition, of the same object or of another
  // one: new assets with the same content (the head of each text asset), keys and names; a key
  // or a path the target has already gets out of the way (a number after the key; the path left
  // out). a path starting with the partition it comes from starts with the one it goes to.
  // answers { countCopied, skipList: [{ key, reason }] }
  async partitionCopy(id: string, partitionFrom: string, target: { id?: string; partition: string; storagePoint?: string }): Promise<{ code: number; data?: any; message: string }> {
    const idTo = target.id || id;
    const partitionTo = String(target.partition ?? '');
    if (idTo === id && partitionFrom === partitionTo) return { code: -1, message: 'a partition is copied into another partition' };
    const stateFrom = this.objectGet(id);
    const stateTo = this.objectGet(idTo);
    if (stateFrom.status !== 'found' || stateTo.status !== 'found') return { code: -1, message: stateFrom.message || stateTo.message || 'the object is not loaded' };
    const { assetStore } = this.stores;
    const partitionOfTarget = stateTo.partitionList.find((one: any) => one.id === partitionTo);
    if (!partitionOfTarget?.isPresent) {
      const created = await this.partitionCreate(idTo, partitionTo, target.storagePoint);
      if (created.code !== 0) return created;
    }
    const assetList = stateFrom.assetList.filter((asset) => asset.partition === partitionFrom && asset.status === 'found');
    const skipList: { key: string; reason: string }[] = [];
    let countCopied = 0;
    for (const asset of assetList) {
      const refHead = { store: ASSET_STORE_ID_LOCAL, itemId: asset.itemId, versionId: 'head' };
      await assetStore.refLoad(refHead);
      const query = assetStore.refQuery(refHead);
      if (query.status !== 'done' || !query.version?.isText) {
        skipList.push({ key: asset.key, reason: query.status === 'done' ? 'its data is not text' : query.message || 'its data was not read' });
        continue;
      }
      const assetListTo = this.objectGet(idTo).assetList;
      let key = asset.key;
      for (let index = 2; assetListTo.some((one) => one.key === key); index++) key = `${asset.key}-${index}`;
      const pathList = (asset.pathList ?? [])
        .map((path: string) => (path === `/${partitionFrom}` || path.startsWith(`/${partitionFrom}/`) ? `/${partitionTo}${path.slice(partitionFrom.length + 1)}` : path))
        .filter((path: string) => objectFrontendAssetNamingRead(assetListTo, '', { pathList: [path] }).message === '');
      const groupPath = String(asset.item?.groupPath ?? '').split('/').slice(1).join('/');
      const result = await this.writeRun('asset/create', {
        id: idTo, key, kind: asset.kind, ...(asset.name ? { name: asset.name } : {}), ...(pathList.length > 0 ? { pathList } : {}),
        lang: asset.item?.lang ?? 'yaml', text: query.version.text ?? '', partition: partitionTo, groupPath,
        note: `copied from ${partitionFrom} of ${stateFrom.name || id}`,
      });
      if (result.code !== 0) skipList.push({ key: asset.key, reason: result.message });
      else countCopied += 1;
    }
    return { code: 0, data: { countCopied, skipList }, message: skipList.length > 0 ? `${countCopied} copied, ${skipList.length} left out` : '' };
  }

  // what the pack files of a partition keep dead is dropped
  async partitionCompact(id: string, partition: string) {
    const result = await this.writeRun('partition/compact', { id, partition });
    void this.stores.assetStore.statusLoad?.();
    return result;
  }

  // the storage points an object may bind a partition to: those its doc page sees
  storagePointListGet(id: string): any[] {
    const decl = this.declList.find((one: any) => one.id === id);
    return this.stores.assetStore.storagePointListOfDocPageGet?.(decl?.docPageAlias ?? '') ?? [];
  }

  partitionRename(id: string, partitionFrom: string, partitionTo: string) {
    return this.writeRun('partition/rename', { id, partitionFrom, partitionTo });
  }

  partitionDelete(id: string, partition: string) {
    return this.writeRun('partition/delete', { id, partition });
  }

  // the answer of this layer to a move of the asset store touching the folder of an object
  // (doc_page_impl_asset.md#moving-an-item): into an object through its door, out through its
  // removal, inside it as a place on disk; an item of another object is taken from it
  folderOwnerItemMove(input: { item: any; folder: string; groupPath: string; kind?: string; ownerFrom?: string; ownerTo?: string }) {
    const { item, folder, groupPath, kind, ownerFrom, ownerTo } = input;
    if (item.owner?.role === OBJECT_FRONTEND_ROLE_ENTRY) return Promise.resolve({ code: -1, message: 'the entry of an object stays at the top of its folder' });
    const place = groupPath.trim() === '' ? undefined : groupPath;
    if (ownerTo && ownerTo === ownerFrom) {
      const id = objectFrontendIdOfRefGet(ownerTo);
      const asset = this.objectGet(id).assetList?.find((one: any) => one.itemId === item.itemId);
      if (!asset) return Promise.resolve({ code: -1, message: 'the object does not list this item: adopt it first (the Frontend objects tab)' });
      return this.assetMove(id, asset.key, groupPath);
    }
    if (ownerTo) {
      const isOwnerReplaced = Boolean(item.owner) && item.owner.ref !== ownerTo;
      return this.assetAttach(objectFrontendIdOfRefGet(ownerTo), item.itemId, { kind: kind || undefined, groupPath: place, isOwnerReplaced });
    }
    return this.itemSendAway(objectFrontendIdOfRefGet(ownerFrom!), item.itemId, { isAssetKept: true, folder, groupPath });
  }

  // the data of one asset replaced, by the asset's save mode: an ordinary
  // write of the asset store, which the object does not need to know of
  // the bytes of the head of an asset (a file, an image), read when asked: for a download. an
  // asset of a partition a point of the page holds is read through that point (its cache first);
  // any other through the asset store (the development server, or the snapshot of a build)
  //   answers { code, message, data: { bytes, contentType, fileExt, size } }
  async assetBytesGet(idOrRef: string, assetRef: string): Promise<{ code: number; message: string; data?: any }> {
    const resolved = this.assetResolve(idOrRef, assetRef);
    if (resolved.status !== 'found') return { code: -3, message: resolved.message || `the object has no asset ${assetRef}` };
    const asset = resolved.asset!;
    const { assetStore, remoteStore } = this.stores;
    if (remoteStore?.itemIs(asset.itemId)) return remoteStore.versionBytesGet(asset.itemId, 'head');
    const item = assetStore.itemGet(ASSET_STORE_ID_LOCAL, asset.itemId);
    const url = assetStore.dataUrlGet(ASSET_STORE_ID_LOCAL, asset.itemId, 'head');
    try {
      let bytes: Uint8Array;
      if (url) {
        const response = await fetch(url);
        if (!response.ok) return { code: -1, message: `the bytes of ${asset.key} were not read (${response.status})` };
        bytes = new Uint8Array(await response.arrayBuffer());
      } else {
        // a build keeps a text version as its text, with no url of its own
        const refAsset = { store: ASSET_STORE_ID_LOCAL, itemId: asset.itemId, versionId: 'head' };
        await assetStore.refLoad(refAsset);
        const query = assetStore.refQuery(refAsset);
        if (!query.version?.isText) return { code: -1, message: query.message || `the bytes of ${asset.key} cannot be read here` };
        bytes = new TextEncoder().encode(query.version.text);
      }
      return { code: 0, message: '', data: { bytes, contentType: item?.contentType ?? '', fileExt: item?.fileExt ?? '', size: bytes.length } };
    } catch (error) {
      return { code: -9, message: `the bytes of ${asset.key} were not read (${String((error as any)?.message ?? error)})` };
    }
  }

  // the versions of an asset as a list shows them, the first first: [{ versionId, number, alias,
  // time, note, isLocked, isHead, size }] (doc-asset-version.js); [] while its item is not loaded
  assetVersionList(idOrRef: string, assetRef: string): ReturnType<typeof assetVersionListOf> {
    const resolved = this.assetResolve(idOrRef, assetRef);
    if (resolved.status !== 'found') return [];
    const item = this.stores.assetStore.itemGet(ASSET_STORE_ID_LOCAL, resolved.asset!.itemId) ?? resolved.asset!.item;
    return item ? assetVersionListOf(item) : [];
  }

  // one write of the versions of an asset (checkout, lock, alias, delete), named by its id or its
  // alias: the answered item replaces the loaded one, so the modes reading it draw it again
  private async assetVersionWrite(idOrRef: string, assetRef: string, write: (itemId: string) => Promise<any>): Promise<{ code: number; message: string }> {
    const resolved = this.assetResolve(idOrRef, assetRef);
    if (resolved.status !== 'found') return { code: -1, message: resolved.message || `the object has no asset ${assetRef}` };
    const result = await write(resolved.asset!.itemId);
    return { code: result.code, message: result.message ?? '' };
  }

  // the head moved to a version: what every reader of the asset reads from then on
  assetVersionCheckout(idOrRef: string, assetRef: string, versionId: string) {
    return this.assetVersionWrite(idOrRef, assetRef, (itemId) => this.stores.assetStore.versionCheckout(ASSET_STORE_ID_LOCAL, itemId, versionId));
  }

  // a version locked (not rewritten in place, not deleted) or unlocked
  assetVersionLockSet(idOrRef: string, assetRef: string, versionId: string, isLocked: boolean) {
    return this.assetVersionWrite(idOrRef, assetRef, (itemId) => this.stores.assetStore.versionLockSet(ASSET_STORE_ID_LOCAL, itemId, versionId, isLocked === true));
  }

  // the alias of a version; '' removes it
  assetVersionAliasSet(idOrRef: string, assetRef: string, versionId: string, alias: string) {
    return this.assetVersionWrite(idOrRef, assetRef, (itemId) => this.stores.assetStore.versionAliasSet(ASSET_STORE_ID_LOCAL, itemId, versionId, String(alias ?? '')));
  }

  // a version that is not the head removed
  assetVersionDelete(idOrRef: string, assetRef: string, versionId: string) {
    return this.assetVersionWrite(idOrRef, assetRef, (itemId) => this.stores.assetStore.versionDelete(ASSET_STORE_ID_LOCAL, itemId, versionId));
  }

  // the head of an asset written. option: a note (a string, as before), or { note?, mode? }: mode
  // inPlace rewrites the head (refused by the store on a locked head), newVersion makes a version
  // from it, the head from then on; absent: the save mode of its item. data.versionId: the head
  // written. what is written fits the kind of the asset, or is not written
  async assetWrite(idOrRef: string, assetRef: string, text: string, option: string | { note?: string; mode?: string } = ''): Promise<{ code: number; message: string; data?: { versionId: string } }> {
    const note = typeof option === 'string' ? option : String(option?.note ?? '');
    const mode = typeof option === 'string' ? undefined : option?.mode;
    if (mode !== undefined && mode !== 'inPlace' && mode !== 'newVersion') return { code: -1, message: `an asset is written in place or as a new version (mode inPlace | newVersion), not ${String(mode)}` };
    const state = this.objectGet(idOrRef);
    const resolved = this.assetResolve(idOrRef, assetRef);
    if (resolved.status !== 'found') return { code: -1, message: resolved.message || `the object has no asset ${assetRef}` };
    const asset = resolved.asset!;
    const key = asset.key;
    // what is written fits the kind of the asset, or is not written (its data against the schema)
    const kind = this.kindOfGet(state.ref, asset.kind);
    if (kind) {
      const problemList = objectFrontendKindItemCheck(kind.content, { lang: asset.item?.lang, text });
      if (problemList.length > 0) return { code: -1, message: `${asset.name || key} is not written: it does not fit its kind ${kind.kindId}: ${objectFrontendKindProblemText(problemList)}` };
    }
    const { assetStore } = this.stores;
    await assetStore.refLoad({ store: ASSET_STORE_ID_LOCAL, itemId: asset.itemId, versionId: 'head' });
    const result = await assetStore.itemUpdate(ASSET_STORE_ID_LOCAL, asset.itemId, { text }, mode as any, note || `${key} of ${state.name || state.id}`);
    if (result.code !== 0) return { code: result.code, message: result.message };
    const versionId = (result as any).data?.version?.versionId ?? (result as any).data?.item?.versionIdHead ?? '';
    return { code: 0, message: '', data: { versionId } };
  }

  // the metadata of the object written into its entry, a key at a time
  metadataSet(idOrRef: string, patch: Record<string, any>) {
    const state = this.objectGet(idOrRef);
    if (state.status !== 'found') return Promise.resolve({ code: -1, message: state.message || 'the object is not loaded' });
    const metadata = { ...state.metadata };
    for (const [key, value] of Object.entries(patch ?? {})) {
      if (value === null || value === undefined) delete metadata[key];
      else metadata[key] = value;
    }
    return this.metaSet(state.id, { metadata });
  }

  // ---------- what a block switched to without writing its document ----------

  overrideGet(key: string) {
    return this.overrideByKey.get(key);
  }

  overrideSet(key: string, change: { mode?: string; param?: Record<string, any> } | undefined) {
    runInAction(() => {
      if (!change) this.overrideByKey.delete(key);
      else this.overrideByKey.set(key, { ...this.overrideByKey.get(key), ...change });
    });
  }

  // the mode a block draws and the parameters its component receives: the
  // block's own choice (or what it switched to), else the type's default
  modeResolve(state: ObjectFrontendState, modeIdAsked: string, paramBlock: Record<string, any>) {
    const modeList = this.modeListGet(state.typeId);
    const mode = objectFrontendModeChoose(modeList, modeIdAsked);
    return { modeList, mode, param: objectFrontendParamMerge(mode?.param, paramBlock) };
  }

  // ---------- things inside an object: inner paths ----------
  // (doc_page_impl_obj_frontend.md#things-inside-an-object-inner-paths) an inner path names one
  // thing inside an object that the object can show: by default one of its assets, by an asset
  // reference; a type whose things are not its assets (the values of a profile) has a component
  // answering for them (expose.objectInner)

  // what answers for the inner paths of a type: the component exposing objectInner for the
  // nearest type; undefined when none does, and the layer reads the paths of the assets
  innerProviderGet(typeId: string): { compId: string; resolve?: (input: any) => any; complete?: (input: any) => any; valueWrite?: (input: any) => any } | undefined {
    const objectStore = this.stores.objectStore;
    const registry = objectStore?.typeRegistry;
    if (!registry || !objectStore.compExposeListGet) return undefined;
    let best: { compId: string; value: any; distance: number } | undefined;
    for (const { compId, value } of objectStore.compExposeListGet('objectInner')) {
      for (const typeIdOne of value.typeList ?? []) {
        const distance = registry.rankGet([typeId], typeIdOne);
        if (distance !== undefined && (!best || distance < best.distance)) best = { compId, value, distance };
      }
    }
    return best ? { compId: best.compId, resolve: best.value.resolve, complete: best.value.complete, valueWrite: best.value.valueWrite } : undefined;
  }

  // the api of a mode for an object, without a block: what a component answering for the inner
  // paths of its type reads the object with
  innerServiceByRef = new Map<string, any>();
  innerServiceGet(ref: string) {
    let service = this.innerServiceByRef.get(ref);
    if (!service) {
      service = objectFrontendServiceBuild({
        objectFrontendStore: this, ref, modeList: [], param: {},
        blockSwitch: () => Promise.resolve({ code: -1, message: 'an inner path is answered without a block to switch' }),
      } as any);
      this.innerServiceByRef.set(ref, service);
    }
    return service;
  }

  private assetKindLabelOfGet(idOrRef: string) {
    const kindList = this.kindListGet(idOrRef) ?? [];
    return (kind: string) => kindList.find((one: any) => one.id === kind)?.label ?? kind;
  }

  // what an inner path names in an object, with its status: found, missing or deleted (an
  // asset the object lists, gone from the store), unknown (nothing answers to it), loading
  innerResolve(idOrRef: string, innerPath: string): ObjectFrontendInner {
    const state = this.objectGet(idOrRef);
    const path = String(innerPath ?? '').trim();
    const base = { path, label: path, detail: '', kind: '' };
    if (state.status !== 'found') return { ...base, status: state.status === 'loading' ? 'loading' : 'unknown', message: state.message };
    if (path === '') return { ...base, status: 'unknown', message: 'an inner path names something inside the object' };
    const provider = this.innerProviderGet(state.typeId);
    if (!provider?.resolve) return objectFrontendInnerResolveDefault(state.assetIndex, path, this.assetKindLabelOfGet(state.ref)) as ObjectFrontendInner;
    try {
      const answer = provider.resolve({ service: this.innerServiceGet(state.ref), path }) ?? {};
      return {
        status: ['found', 'missing', 'deleted', 'loading'].includes(answer.status) ? answer.status : 'unknown',
        path: String(answer.path ?? path),
        label: String(answer.label ?? path),
        detail: String(answer.detail ?? ''),
        kind: String(answer.kind ?? ''),
        ...(answer.text === undefined || answer.text === null ? {} : { text: String(answer.text) }),
        ...(typeof answer.typeId === 'string' && answer.typeId ? { typeId: answer.typeId } : {}),
        // a string kept as it is, typed where a token names it, when the type also keeps a value typed
        ...(typeof answer.value === 'string' && provider.valueWrite ? { value: answer.value, isValueStyled: answer.isValueStyled === true } : {}),
        message: String(answer.message ?? ''),
      };
    } catch (error: any) {
      console.warn(`[doc-object-frontend] ${provider.compId}: objectInner.resolve failed`, error);
      return { ...base, status: 'unknown', message: String(error?.message ?? error) };
    }
  }

  // a value typed where a token names a string kept inside an object (doc_page_impl_obj.md#a-value-inside-an-object):
  // kept by the type of the object (objectInner.valueWrite). { code, message }
  async innerValueWrite(idOrRef: string, innerPath: string, text: string): Promise<{ code: number; message: string }> {
    const state = this.objectGet(idOrRef);
    if (state.status !== 'found') return { code: -1, message: state.message || `${idOrRef} is not found` };
    const provider = this.innerProviderGet(state.typeId);
    if (!provider?.valueWrite) return { code: -1, message: `the type ${state.typeId} keeps no value typed inside its objects` };
    try {
      const result = await provider.valueWrite({ service: this.innerServiceGet(state.ref), path: String(innerPath ?? '').trim(), text: String(text ?? '') });
      const code = typeof result?.code === 'number' ? result.code : 0;
      return { code, message: String(result?.message ?? '') };
    } catch (error: any) {
      console.warn(`[doc-object-frontend] ${provider.compId}: objectInner.valueWrite failed`, error);
      return { code: -1, message: String(error?.message ?? error) };
    }
  }

  // the candidates completing a typed inner path: the folders (their path ends with "/", typing
  // goes on inside) and the things of the folder typed so far. read in an observer, it follows
  // the object; loading while the object is not read yet
  innerComplete(idOrRef: string, text: string): { status: 'done' | 'loading'; itemList: ObjectFrontendInnerCandidate[]; message: string } {
    const state = this.objectGet(idOrRef);
    if (state.status === 'loading') return { status: 'loading', itemList: [], message: '' };
    if (state.status !== 'found') return { status: 'done', itemList: [], message: state.message };
    const provider = this.innerProviderGet(state.typeId);
    if (!provider?.complete) {
      return { status: 'done', itemList: objectFrontendInnerCompleteDefault(state.assetIndex, text, this.assetKindLabelOfGet(state.ref)) as ObjectFrontendInnerCandidate[], message: '' };
    }
    try {
      const answer = provider.complete({ service: this.innerServiceGet(state.ref), text: String(text ?? '') });
      const list = Array.isArray(answer) ? answer : answer?.itemList ?? [];
      return {
        status: !Array.isArray(answer) && answer?.status === 'loading' ? 'loading' : 'done',
        itemList: list.filter((item: any) => item && typeof item.path === 'string').map((item: any) => ({
          kind: item.kind === 'dir' ? 'dir' : 'item', path: item.path, label: String(item.label ?? item.path), detail: String(item.detail ?? ''),
          ...(item.isNew === true && item.kind !== 'dir' ? { isNew: true } : {}),
        })),
        message: String((!Array.isArray(answer) && answer?.message) || ''),
      };
    } catch (error: any) {
      console.warn(`[doc-object-frontend] ${provider.compId}: objectInner.complete failed`, error);
      return { status: 'done', itemList: [], message: String(error?.message ?? error) };
    }
  }

  // the mode of a type showing one thing of its object, and the block that shows the thing an
  // inner path names: { object, mode, param: { [pathParam]: path } }; undefined when the type
  // declares no such mode
  innerModeGet(typeId: string): ObjectFrontendMode | undefined {
    return objectFrontendInnerModeGet(this.modeListGet(typeId)) as ObjectFrontendMode | undefined;
  }

  innerBlockGet(idOrRef: string, innerPath: string): { object: string; mode: string; param: Record<string, any> } | undefined {
    const state = this.objectGet(objectFrontendRefSplit(idOrRef).ref || idOrRef);
    if (state.status !== 'found') return undefined;
    const mode = this.innerModeGet(state.typeId);
    return mode?.pathParam ? { object: state.ref, mode: mode.id, param: { [mode.pathParam]: innerPath } } : undefined;
  }

  // going to what an inner path names: its document when it is one, through the routes of the
  // navigation (so the home document of its object answers a reader coming from outside), else
  // the object in the Frontend objects tab
  innerOpen(idOrRef: string, innerPath: string): boolean {
    const { id } = objectFrontendRefSplit(idOrRef);
    const inner = this.innerResolve(id, innerPath);
    const docPath = inner.asset ? this.docPathGet(id, inner.asset.key) : '';
    const { navStore } = this.stores;
    if (docPath && navStore?.request) {
      void navStore.request({ target: docPath, hash: '', fromPath: '', param: {} });
      return true;
    }
    return this.settingsOpen(id);
  }

  // ---------- the Frontend objects tab ----------

  settingsSelect(id: string) {
    this.settings.idSelected = this.settings.idSelected === id ? '' : id;
    this.settings.confirm = '';
    this.settings.assetKeySelected = '';
    this.writeMessageClear();
  }

  settingsOpen(id = '') {
    const { configStore } = this.stores;
    if (!configStore) return false;
    runInAction(() => {
      configStore.settingsOpenSet(true);
      configStore.settingsTabIdSet('objectFrontend');
      if (id) this.settings.idSelected = id;
    });
    return true;
  }

  settingsCreateSet(change: Partial<{ createDocPageAlias: string; createTypeId: string; createName: string }>) {
    Object.assign(this.settings, change);
  }

  // every data item of an object whose kind is data with a schema, read and checked against it:
  // what does not fit, by asset (the settings tab asks; a mode reads assetDataGet().kindProblemList)
  async kindCheckRun(id: string) {
    const state = this.objectGet(id);
    if (state.status !== 'found') return;
    const kindList = this.kindListGet(id) ?? [];
    const assetList = state.assetList.filter((asset: any) => asset.status === 'found' && kindList.find((kind: any) => kind.id === asset.kind)?.content?.form === 'data');
    this.settings.kindCheck = { id, status: 'running', countChecked: 0, resultList: [] };
    await this.stores.assetStore.refListLoad(assetList.map((asset: any) => ({ store: ASSET_STORE_ID_LOCAL, itemId: asset.itemId, versionId: 'head' })));
    const resultList: { key: string; name: string; kindId: string; message: string }[] = [];
    for (const asset of assetList) {
      const kind = kindList.find((one: any) => one.id === asset.kind);
      const read = this.assetDataGet(id, asset.key);
      if (read.status === 'error') resultList.push({ key: asset.key, name: asset.name ?? '', kindId: kind.kindId, message: read.message });
      else if (read.status === 'done' && read.kindProblemList.length > 0) resultList.push({ key: asset.key, name: asset.name ?? '', kindId: kind.kindId, message: objectFrontendKindProblemText(read.kindProblemList) });
    }
    runInAction(() => {
      this.settings.kindCheck = { id, status: 'done', countChecked: assetList.length, resultList };
    });
  }

  settingsKindSet(itemId: string, kind: string) {
    this.settings.kindByItem = { ...this.settings.kindByItem, [itemId]: kind };
  }

  settingsConfirmSet(confirm: string) {
    this.settings.confirm = confirm;
    this.settings.storagePointChosen = '';
    // a choice made for one move is not carried into the next editor that opens
    this.settings.isSourceKept = false;
  }

  settingsStoragePointSet(pointId: string) {
    this.settings.storagePointChosen = pointId;
  }

  settingsSourceKeptSet(isSourceKept: boolean) {
    this.settings.isSourceKept = isSourceKept;
  }

  settingsPartitionCopyTargetSet(partition: string) {
    this.settings.partitionCopyTarget = partition;
  }

  // the copy of a partition asked from its row of the tab: what it answered is said there
  async settingsPartitionCopySubmit(id: string, partitionFrom: string, partitionTo: string) {
    this.settings.partitionCopyMessage = '';
    // the line under the table says what was done last: what a move said before goes
    this.stores.remoteStore?.transferClear?.();
    const result = await this.partitionCopy(id, partitionFrom, { partition: partitionTo });
    runInAction(() => {
      this.settings.confirm = '';
      this.settings.partitionCopyMessage = result.code === 0
        ? `${result.data.countCopied} asset(s) copied into ${partitionTo}${result.data.skipList.length > 0 ? `; left out: ${result.data.skipList.map((one: any) => `${one.key} (${one.reason})`).join(', ')}` : ''}`
        : result.message;
    });
    return result;
  }

  // the doc page a new object goes to: the one chosen, else the first that can hold one
  get settingsCreateDocPageAlias(): string {
    const docPageList = this.docPageList.filter((docPage: any) => !docPage.isDisabled && docPage.assetFolder);
    return docPageList.some((docPage: any) => docPage.alias === this.settings.createDocPageAlias)
      ? this.settings.createDocPageAlias
      : docPageList[0]?.alias ?? '';
  }

  async settingsCreateSubmit() {
    const typeId = this.settings.createTypeId || OBJECT_FRONTEND_TYPE_ROOT;
    const result = await this.create({ docPageAlias: this.settingsCreateDocPageAlias, typeId, name: this.settings.createName.trim() });
    if (result.code === 0) {
      runInAction(() => {
        this.settings.createName = '';
        this.settings.idSelected = result.data?.id ?? '';
      });
    }
    return result;
  }

  // an object created from a block's creation (the insert menu): of a type, named after it
  async createForInsert(typeId: string, docPath: string): Promise<{ code: number; data?: { ref: string }; message: string }> {
    const alias = docPath.startsWith('~') && docPath.includes(':') ? docPath.slice(1, docPath.indexOf(':')) : '';
    const docPage = this.docPageList.find((docPage: any) => docPage.alias === alias && !docPage.isDisabled && docPage.assetFolder)
      ?? this.docPageList.find((docPage: any) => !docPage.isDisabled && docPage.assetFolder);
    if (!docPage) return { code: -1, message: 'no doc page here can hold a frontend object (it needs an asset folder)' };
    const result = await this.create({ docPageAlias: docPage.alias, typeId, name: `New ${this.typeLabelGet(typeId).toLowerCase()}` });
    return result.code === 0 ? { code: 0, message: '', data: { ref: objectFrontendRefBuild(result.data.id) } } : { code: result.code, message: result.message };
  }
}

// the search of the assets of one object as a ui shows it: the text, the
// kinds it is narrowed to, the highlighted row. the result is read from the
// layer on every render (the assets are in memory), so it follows the object
export class ObjectFrontendAssetSearchSession {
  store: DocObjectFrontendStore;
  object: string;
  kindList: string[];
  text = '';
  indexActive = -1;

  constructor(store: DocObjectFrontendStore, object: string, kindList: string[]) {
    this.store = store;
    this.object = object;
    this.kindList = kindList;
    makeAutoObservable(this, { store: false });
  }

  get result() {
    return this.store.assetSearch(this.object, this.text, { kindList: this.kindList, limit: 50 });
  }

  get hitActive() {
    const hitList = this.result.hitList;
    return hitList[this.indexActive] ?? hitList[0];
  }

  objectSet(object: string) {
    this.object = object;
    this.indexActive = -1;
  }

  textSet(text: string) {
    this.text = text;
    this.indexActive = -1;
  }

  kindListSet(kindList: string[]) {
    this.kindList = kindList;
    this.indexActive = -1;
  }

  indexActiveMove(step: number) {
    const count = this.result.hitList.length;
    if (count === 0) return;
    this.indexActive = (this.indexActive + step + count) % count;
  }

  clear() {
    this.text = '';
    this.indexActive = -1;
  }
}
