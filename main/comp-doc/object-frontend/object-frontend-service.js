import { stringify as yamlStringify } from 'yaml';

// The api of a mode (design: doc_page_impl_obj_frontend.md#the-entry-component): what the
// component of a mode is given as config.objectFrontend. Built by the entry component for the
// block it draws, by otherGet for a second object a mode reads, and by the layer's store for
// what answers the inner paths of a type (expose.objectInner), which reads its object the same way.
//
// it holds the object as the files say now (getters: a component is an observer and re-renders),
// its assets by any asset reference, and the switches of its block. a component never reaches
// the asset store or the document itself
export function objectFrontendServiceBuild({ objectFrontendStore, ref, mode, modeList, param, paramBlock = {}, blockSwitch, docState, blockKey, navArrival }) {
  const stateGet = () => objectFrontendStore.objectGet(ref);
  return Object.freeze({
    ref,
    get id() { return stateGet().id; },
    get object() { return stateGet(); },
    mode: mode ? { id: mode.id, label: mode.label, category: mode.category, typeId: mode.typeId } : undefined,
    modeList: modeList.map(({ id, label, description, category, typeId }) => ({ id, label, description, category, typeId })),
    param,
    get isWritable() { return objectFrontendStore.writeUnavailableReasonOf(ref) === ''; },
    get writeUnavailableReason() { return objectFrontendStore.writeUnavailableReasonOf(ref); },
    // whether the mode offers what changes the object now: the object can be written, and the
    // document is in edit mode. in reading mode a mode shows its object read-only, without its
    // edit controls (doc_page_impl_obj_frontend.md#reading-and-editing)
    get isEditable() { return objectFrontendStore.writeUnavailableReasonOf(ref) === '' && docState?.isEditing === true; },
    // why not ('' when it is): the reason the object cannot be written, else the document's
    get editUnavailableReason() { return objectFrontendStore.writeUnavailableReasonOf(ref) || (docState?.isEditing ? '' : docState?.editReason ?? 'the document is in reading mode'); },
    // the state of the document the block is in (config.docState)
    docState,
    // the structural write in progress (an asset being created or removed)
    get write() { return objectFrontendStore.write; },
    // every read and write of one asset takes an asset reference: a path
    // (/book/sci-fi/dune), a key (book-1), name:…, id:…
    // (doc_page_impl_obj_frontend.md#naming-and-finding-the-assets)
    assetList: (kind) => stateGet().assetList.filter((asset) => kind === undefined || asset.kind === kind),
    // { status: found | missing | deleted | unknown | loading, asset?, by, message }
    assetResolve: (assetRef) => objectFrontendStore.assetResolve(ref, assetRef),
    assetGet: (assetRef) => objectFrontendStore.assetResolve(ref, assetRef).asset,
    // { tokenList, hitList: [{ asset, score, matchList, pathMatched }] }: the assets found by words
    assetSearch: (text, options) => objectFrontendStore.assetSearch(ref, text, options),
    // [{ kind: folder | asset, path, segment, asset?, assetCount }]: what completes a typed path
    assetComplete: (text, options) => objectFrontendStore.assetComplete(ref, text, options),
    // { status, message, text, asset, assetStatus, versionId } of an asset's head, or of one of its
    // versions: option { versionId } (an id or an alias; doc_page_impl_obj_frontend.md#versions-of-an-asset)
    assetTextGet: (assetRef, option) => objectFrontendStore.assetTextGet(ref, assetRef, option),
    // { status, message, data, asset, assetStatus, versionId } of an asset whose text is yaml (or json)
    // (parsed once per text and shared: to be read, not changed); option { versionId } as above
    assetDataGet: (assetRef, option) => objectFrontendStore.assetDataGet(ref, assetRef, option),
    // the versions of an asset, the first first: [{ versionId, number, alias, time, note, isLocked,
    // isHead, size }]; [] while its item is not loaded
    assetVersionList: (assetRef) => objectFrontendStore.assetVersionList(ref, assetRef),
    // the versions changed, each named by its id or its alias: { code, message }; the asset is read
    // again by whoever draws it. checkout moves the head (what is read and written from then on)
    assetVersionCheckout: (assetRef, versionId) => objectFrontendStore.assetVersionCheckout(ref, assetRef, versionId),
    assetVersionLockSet: (assetRef, versionId, isLocked) => objectFrontendStore.assetVersionLockSet(ref, assetRef, versionId, isLocked),
    assetVersionAliasSet: (assetRef, versionId, alias) => objectFrontendStore.assetVersionAliasSet(ref, assetRef, versionId, alias),
    assetVersionDelete: (assetRef, versionId) => objectFrontendStore.assetVersionDelete(ref, assetRef, versionId),
    // Promise<{ code, message, data: { bytes, contentType, fileExt, size } }>: the bytes of an
    // asset's head, read when asked (a download), wherever the asset is held
    assetBytesGet: (assetRef) => objectFrontendStore.assetBytesGet(ref, assetRef),
    // a new asset: { key?, kind?, name?, pathList?, lang?, text } or { ..., data } (written as yaml),
    // placed in { partition?, groupPath? } (inside the partition; absent: the folder of its kind);
    // { code, data: { key, itemId } }. a path another asset has is refused
    // or { ..., bytes } (a Uint8Array: a file), with { contentType?, fileExt?, versionMetadata?,
    // storagePreference? } (database | objectStorage: where a storage with two places keeps them)
    // or { ..., upload: { uploadId, size, contentType? } }: an upload in parts completed at the point
    // of that partition (partitionUploadGet), its bytes there already
    assetCreate: (input) => objectFrontendStore.assetCreate(stateGet().id, {
      key: input.key,
      kind: input.kind,
      name: input.name,
      pathList: input.pathList,
      lang: input.lang ?? (input.bytes || input.upload ? '' : 'yaml'),
      ...(input.upload
        ? { upload: input.upload, contentType: input.contentType ?? input.upload.contentType, fileExt: input.fileExt }
        : input.bytes instanceof Uint8Array
          ? { bytes: input.bytes, contentType: input.contentType, fileExt: input.fileExt }
          : { text: input.text ?? yamlStringify(input.data ?? {}) }),
      versionMetadata: input.versionMetadata,
      storagePreference: input.storagePreference,
      note: input.note,
      groupPath: input.groupPath,
      partition: input.partition,
    }),
    // the folders the object splits its items into ({ id, label, description, isGitIgnored, isDefault,
    // isDeclared, isPresent, assetCount, storage }): what a mode creating something offers and names; with one,
    // nothing is asked (doc_page_impl_obj_frontend.md#partitions). an asset made without a partition
    // goes to the default one. storage: the storage point holding the partition and what its type
    // promises ({ pointId, typeId, label, typeLabel, place, isContentSearchable, apiSetList,
    // isAvailable, unavailableReason }, doc_page_impl_asset_storage.md): the apis of a mode are the
    // same whatever the point, and a mode reads this to say where the data is
    get partitionList() { return stateGet().partitionList; },
    get partitionDefault() { return stateGet().partitionList.find((one) => one.isDefault); },
    // the storage points the object may bind a partition to, and the storage of a whole partition
    // changed to one of them (its items written by the type of that point; no key, name or path changes)
    get storagePointList() { return objectFrontendStore.storagePointListGet(stateGet().id); },
    // options.isSourceKept: moving away from a storage point of the page, what it held stays there as a copy
    partitionStorageSet: (partition, storagePoint, options) => objectFrontendStore.partitionStorageSet(stateGet().id, partition, storagePoint, options),
    // the assets of a partition made again in another one ({ id?, partition, storagePoint? }; id: another object):
    // { code, data: { countCopied, skipList }, message }
    partitionCopy: (partitionFrom, target) => objectFrontendStore.partitionCopy(stateGet().id, partitionFrom, target),
    // why one partition cannot be written now ('' when it can): the page, for a partition in its folders; the
    // storage point, for one a point of the page holds (nobody signed in, out of reach). such a partition is
    // written on a built page too, so a mode asks per partition, not only isWritable
    partitionWriteUnavailableReasonGet: (partition) => objectFrontendStore.partitionWriteUnavailableReasonGet(ref, partition),
    // why the partition itself cannot be renamed, deleted or held elsewhere now though it may be written ('' when
    // it can): its storage point is asked through a link (doc_page_impl_auth.md#a-session-of-a-link)
    partitionChangeUnavailableReasonGet: (partition) => objectFrontendStore.partitionChangeUnavailableReasonGet(ref, partition),
    // a partition a storage point of the page holds: asked again whether it changed elsewhere; the sign-in
    // dialog of the auth provider its point names (Promise<boolean>: signed in)
    partitionRefresh: (partition) => objectFrontendStore.partitionRefresh(ref, partition),
    partitionSignIn: (partition) => objectFrontendStore.partitionSignIn(ref, partition),
    // the auth provider that storage point names (frontend:{id}; '' for a partition in the folders of the
    // page): what a mode asks the auth layer about, as who is signed in or what a link gives
    // (useDocStores().authStore.sessionAccessGet, doc_page_impl_auth.md#a-session-of-a-link)
    partitionProviderRefGet: (partition) => objectFrontendStore.partitionProviderRefGet(ref, partition),
    // what the storage point of a partition told of it, where its point tells the page of changes
    // (isNotifyEnabled): { status, message, timeOpened, countReceived, clientInstanceId, logList:
    // [{ timeReceived, time, event, revision, itemIdList, actor: { userId, clientInstanceId }, isSelf,
    // handling: self | known | read }] }, newest first; undefined where it tells nothing. the last
    // change made elsewhere is partition.storage.remote.changeElsewhere
    partitionNotifyGet: (partition) => objectFrontendStore.partitionNotifyGet(ref, partition),
    // the uploads in parts of a partition, where the storage point holding it has the api set upload
    // (doc_page_impl_asset_storage.md#uploads-in-parts); null where it has none: a large file then goes
    // as bytes. { pointId, pointLabel, offerGet, begin, partTargetGet, get, complete, abort, list }: what
    // assetUploadTaskCreate of '@wwf971/react-doc' is given; the upload completed is named by
    // assetCreate({ upload: { uploadId, size, contentType } })
    partitionUploadGet: (partition) => objectFrontendStore.partitionUploadGet(ref, partition) ?? null,
    // { code, message }: a partition made (its folder and an empty list; bound to storagePoint, by
    // default the point its type declares for it), renamed (its folder moved with what it holds),
    // deleted (its assets off their lists and deleted softly)
    partitionCreate: (partition, storagePoint) => objectFrontendStore.partitionCreate(stateGet().id, partition, storagePoint),
    partitionRename: (partitionFrom, partitionTo) => objectFrontendStore.partitionRename(stateGet().id, partitionFrom, partitionTo),
    partitionDelete: (partition) => objectFrontendStore.partitionDelete(stateGet().id, partition),
    // the kinds of data items its type holds, each { id (its name here, the kind of a record), kindId (a type
    // of the registry), label, content, declaredBy, isOwn, groupPath, … }; undefined: any
    // (doc_page_impl_type.md#kinds-of-data-items). kindGet: one of them by its name
    get kindList() { return objectFrontendStore.kindListGet(ref); },
    kindGet: (name) => objectFrontendStore.kindOfGet(ref, name),
    // where an asset lies on disk, which nothing else depends on: its folder inside the
    // object's folder ('' the top), or a whole folder renamed
    assetMove: (assetRef, groupPath) => {
      const asset = objectFrontendStore.assetResolve(ref, assetRef).asset;
      return asset ? objectFrontendStore.assetMove(stateGet().id, asset.key, groupPath) : Promise.resolve({ code: -1, message: `the object has no asset ${assetRef}` });
    },
    assetGroupMove: (groupFrom, groupTo) => objectFrontendStore.assetGroupMove(stateGet().id, groupFrom, groupTo),
    // the head of an asset written: text, or data (written as yaml). option: a note, or { note?, mode? }
    // (inPlace | newVersion; absent: the save mode of its item); { code, message, data: { versionId } }.
    // in place onto a locked head is refused, and says so
    assetWrite: (assetRef, textOrData, option) => objectFrontendStore.assetWrite(ref, assetRef, typeof textOrData === 'string' ? textOrData : yamlStringify(textOrData ?? {}), option),
    // how an asset is named and indexed: { name?, pathList?, kind? } (paths replaced whole)
    assetMetaSet: (assetRef, change) => {
      const asset = objectFrontendStore.assetResolve(ref, assetRef).asset;
      return asset ? objectFrontendStore.assetMetaSet(stateGet().id, asset.key, change) : Promise.resolve({ code: -1, message: `the object has no asset ${assetRef}` });
    },
    assetRemove: (assetRef, options = {}) => {
      const asset = objectFrontendStore.assetResolve(ref, assetRef).asset;
      return asset ? objectFrontendStore.assetRemove(stateGet().id, asset.key, options.isAssetKept === true) : Promise.resolve({ code: -1, message: `the object has no asset ${assetRef}` });
    },
    metadataSet: (patch) => objectFrontendStore.metadataSet(ref, patch),
    // a turn to mount something heavy, one block per frame (useObjectFrontendDrawTurn). blockKey
    // is the block, the same in every mount of it (reading and edit mode): a block drawn once
    // draws at once when it is mounted again
    blockKey,
    drawTurnAsk: (id) => objectFrontendStore.blockDrawAsk(id),
    drawTurnIs: (id) => objectFrontendStore.blockDrawIs(id),
    // the block switched to another mode / other parameters: the block's own
    // parameters, changed a key at a time (null removes one) unless isReplaced;
    // { isSaved: false } keeps the switch out of the document
    modeSet: (modeId, options) => blockSwitch({ mode: modeId }, options),
    // both at once: { mode, param } (param replaces the block's own)
    blockSet: (change, options) => blockSwitch({ mode: change.mode, param: change.param }, options),
    paramSet: (paramChange, options = {}) => {
      const paramNext = options.isReplaced ? { ...paramChange } : { ...paramBlock, ...paramChange };
      for (const key of Object.keys(paramNext)) if (paramNext[key] === null || paramNext[key] === undefined) delete paramNext[key];
      return blockSwitch({ param: paramNext }, options);
    },
    open: () => objectFrontendStore.settingsOpen(stateGet().id),
    // the api of another frontend object, for a mode whose data lies in two objects (a CV
    // reading a profile): the same reads and writes, without the switches of a block
    // the documents of the object (doc_page_impl_obj_frontend.md#documents-of-an-object): the
    // source path of the document of an asset ('' when it is not one), and where a reader was
    // going when this block was opened for them: { target, hash, key, version } of a document
    // of this object, undefined otherwise (#the-home-document)
    docPathGet: (assetRef) => objectFrontendStore.docPathGet(ref, assetRef),
    navArrival,
    otherGet: (refOther) => objectFrontendServiceBuild({
      objectFrontendStore,
      ref: refOther,
      modeList: [],
      param: {},
      blockSwitch: () => Promise.resolve({ code: -1, message: 'another object has no block to switch' }),
    }),
  });
}
