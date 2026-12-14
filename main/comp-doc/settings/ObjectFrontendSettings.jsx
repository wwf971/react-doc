import { observer } from 'mobx-react-lite';
import { LoaderCircle } from '../../frontend/UICommon.js';
import { useDocStores } from '../../frontend/src/store/context.js';
import { ASSET_STORE_ID_LOCAL } from '../../frontend/src/lib/doc-asset-ref.js';
import { EditValueInline } from '../edit/EditValueInline.jsx';
import { ObjectFrontendAssetSearchPanel } from '../object-frontend/ObjectFrontendAssetSearchPanel.jsx';
import { objectFrontendAssetPathListParse } from '../../frontend/src/lib/doc-object-frontend.js';
import { objectFrontendKindContentText } from '../../frontend/src/lib/doc-object-frontend-kind.js';
import '../asset/DocAsset.css';
import '../object-frontend/ObjectFrontend.css';
import { timeTextDisplay } from '../../frontend/src/lib/time-text.js';
import './DocSettings.css';

// The "Frontend objects" tab of the settings panel (design:
// doc_page_impl_obj_frontend.md#the-settings-tab): the frontend object
// service layer as the files say now, and its structural changes.
//
//   New object     doc page [page][sub]   type [Frontend object][Reading list]   name [      ]  [Create]
//   Objects (3)    one row per object of every doc page: name, type, doc page, assets, id, state
//     the chosen one (a click on its row; again to close):
//       name, description edited in place; its type, entry asset, folder
//       a search of its assets (names, paths, kinds), a hit marking its row
//       its assets (key, name, paths, kind, object, versions, state): the name and
//         the paths edited in place ("/a, /b"), each [Remove] (asks in its row)
//       the assets declaring it that it does not list [Attach]
//       its metadata, its modes
//       [Delete object]  asks in its row: with its assets, or keeping them
//   Types (2)      what the doc pages declare: id, label, extends, modes, the kinds held, doc page
//   Kinds (5)      the kinds of data items the types declare: id, label, content, declared by (where: its title), held by
//   Problems       of the files, by doc page
//   Orphan entries entry assets no doc page lists: [List it in {doc page}]
//
// rendered by ConfigPanel as a custom full-width item; every state it shows
// is DocObjectFrontendStore's (settings, write). a built page shows, never changes.
export const ObjectFrontendSettings = observer(function ObjectFrontendSettings() {
  const { objectFrontendStore: store } = useDocStores();
  if (!store) return null;
  if (store.stores.assetStore.backendKind === 'none' || store.config.status === 'idle') {
    return <p className="doc-settings-asset-note">{store.unavailableReason || 'The frontend objects are loading.'}</p>;
  }
  const writeReason = store.writeUnavailableReason;
  const isWriting = store.write.status === 'submitting';
  const docPageCreateList = store.docPageList.filter((docPage) => !docPage.isDisabled && docPage.assetFolder);
  const typeIdCreate = store.settings.createTypeId || 'frontend.object';
  return (
    <div className="doc-settings-tab not-prose">
      <p className="doc-note">
        Objects the page keeps itself, in assets of the asset store: each has an entry asset (its name, type and metadata)
        and assets of its own, recorded in item-list.yaml files among them, all in a folder of its own,
        .doc-page/object-frontend/{'{id}--{name}'}, which can be copied to another doc page. Types are declared in type.yaml of
        the doc page, of an object folder, or of a package.
      </p>

      <h3>New object</h3>
      {writeReason ? <p className="doc-note">{writeReason}</p> : (
        <div className="doc-settings-tab-form">
          <span className="doc-settings-tab-label">doc page</span>
          <span className="doc-button-group" role="group" aria-label="Doc page">
            {docPageCreateList.map((docPage) => (
              <button key={docPage.alias} type="button" aria-pressed={docPage.alias === store.settingsCreateDocPageAlias} title={docPage.file} onClick={() => store.settingsCreateSet({ createDocPageAlias: docPage.alias })}>
                {docPage.alias}
              </button>
            ))}
          </span>
          <span className="doc-settings-tab-label">type</span>
          <span className="doc-button-group" role="group" aria-label="Type">
            {store.typeOfferList.map((type) => (
              <button key={type.id} type="button" aria-pressed={type.id === typeIdCreate} title={type.id} onClick={() => store.settingsCreateSet({ createTypeId: type.id })}>
                {type.label}
              </button>
            ))}
          </span>
          <span className="doc-settings-tab-label">name</span>
          <span className="doc-settings-tab-row">
            <EditValueInline value={store.settings.createName} placeholder="(the object's name)" isLocked={isWriting} onCommit={(value) => store.settingsCreateSet({ createName: value })} />
            <button type="button" className="doc-button" data-primary="" disabled={isWriting || !store.settingsCreateDocPageAlias} onClick={() => void store.settingsCreateSubmit()}>
              {isWriting && store.write.route === 'create' ? <LoaderCircle size={12} className="doc-spin" aria-hidden="true" /> : null}
              <span>Create</span>
            </button>
          </span>
        </div>
      )}
      {store.write.status === 'error' && !store.write.id ? <p className="doc-error" role="alert">{store.write.message}</p> : null}

      <h3>Objects ({store.declList.length})</h3>
      {store.declList.length === 0 ? <p className="doc-note">No doc page lists a frontend object yet.</p> : (
        <div className="doc-asset-table-scroll">
          <table className="doc-asset-table">
            <thead>
              <tr><th>name</th><th>type</th><th>doc page</th><th className="doc-asset-version-size">assets</th><th>id</th><th>state</th></tr>
            </thead>
            <tbody>
              {store.declList.map((decl) => {
                const state = store.objectGet(decl.id);
                const issueCount = state.problemList.length + state.strayList.length + state.unknownList.length + state.outsideList.length + state.assetList.filter((asset) => asset.status !== 'found').length;
                return (
                  <tr key={decl.id} className="doc-asset-version" data-selected={store.settings.idSelected === decl.id ? '' : undefined} onClick={() => store.settingsSelect(decl.id)}>
                    <td>{state.name || <span className="doc-asset-muted">(no name)</span>}</td>
                    <td>{store.typeLabelGet(state.typeId)}</td>
                    <td className="doc-asset-muted">{decl.docPageAlias}</td>
                    <td className="doc-asset-muted doc-asset-version-size">{state.assetList.length}</td>
                    <td className="doc-asset-value doc-asset-muted">{decl.id}</td>
                    <td className={state.status !== 'found' || issueCount > 0 ? 'doc-settings-tab-issue' : 'doc-asset-muted'}>
                      {state.status !== 'found' ? state.status : issueCount > 0 ? `${issueCount} to look at` : 'found'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {store.settings.idSelected && store.declGet(store.settings.idSelected) ? <ObjectFrontendDetail id={store.settings.idSelected} /> : null}

      <h3>Types ({store.typeDeclaredList.length})</h3>
      {store.typeDeclaredList.length === 0 ? <p className="doc-note">No type is declared; every object is a Frontend object, drawn in its overview.</p> : (
        <div className="doc-asset-table-scroll">
          <table className="doc-asset-table">
            <thead><tr><th>type</th><th>label</th><th>extends</th><th>modes</th><th>kinds held</th><th>declared in</th></tr></thead>
            <tbody>
              {store.typeDeclaredList.map((type) => (
                <tr key={type.id}>
                  <td className="doc-asset-value">{type.id}</td>
                  <td>{type.label}</td>
                  <td className="doc-asset-muted">{type.extendList.join(', ')}</td>
                  <td>
                    {store.modeListGet(type.id).map((mode) => `${mode.label}${mode.typeId !== type.id ? ' ↑' : ''}`).join(', ')}
                    {store.typeCompMissingListGet(type.id).length > 0 ? <span className="doc-error"> no component: {store.typeCompMissingListGet(type.id).join(', ')}</span> : null}
                  </td>
                  <td><ObjectFrontendKindHeldText kindList={store.kindListOfTypeGet(type.id)} isInherited={!Array.isArray(type.kindList)} /></td>
                  <td className="doc-asset-muted" title={type.definedBy?.file}>{type.definedBy?.alias ?? type.definedBy?.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Kinds ({store.kindDeclaredList.length})</h3>
      <p className="doc-note">
        The kinds of data items, each a type of the registry below Data item: declared by one type ({'{type}.{name}'}), held by any type
        that names it. Its content says what an item of it is, checked when a mode writes one.
      </p>
      {store.kindInternalList.length > 0 ? (
        <p className="doc-note">
          Not registered: {store.kindInternalList.map((kind) => kind.kindId).join(', ')}, each internal to the type declaring it (its own and its
          descendants', checked the same way; marked internal under Types).
        </p>
      ) : null}
      {store.kindDeclaredList.length === 0 ? <p className="doc-note">No type registers a kind; the kinds above are internal, or the objects hold anything.</p> : (
        <div className="doc-asset-table-scroll">
          <table className="doc-asset-table">
            <thead><tr><th>kind</th><th>label</th><th>content</th><th>declared by</th><th>held by</th></tr></thead>
            <tbody>
              {store.kindDeclaredList.map((kind) => (
                <tr key={kind.id}>
                  <td className="doc-asset-value">{kind.id}</td>
                  <td>{kind.label}</td>
                  <td className="doc-asset-muted">{objectFrontendKindContentText(kind.content)}</td>
                  <td className="doc-asset-value doc-asset-muted" title={`declared in ${kind.definedBy?.file ?? ''} (${kind.definedBy?.alias ?? kind.definedBy?.name ?? ''})`}>{kind.declaredBy}</td>
                  <td>
                    {kind.heldByList.length === 0 ? <span className="doc-asset-muted">none: offered to other types</span> : kind.heldByList.map((one, index) => (
                      <span key={one.typeId} title={`held as ${one.name}`}>{index > 0 ? ' · ' : ''}{one.typeId}</span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {store.problemList.length > 0 ? (
        <>
          <h3>Problems</h3>
          <ul className="doc-error doc-settings-tab-list">
            {store.problemList.map((problem, index) => <li key={index}>{problem.alias} · {problem.file}: {problem.message}</li>)}
          </ul>
        </>
      ) : null}

      {store.orphanEntryList.length > 0 ? (
        <>
          <h3>Orphan entries ({store.orphanEntryList.length})</h3>
          <p className="doc-note">Entry assets of objects no doc page lists (their line was removed, or the object was deleted keeping its assets).</p>
          {store.orphanEntryList.map(({ id, item }) => (
            <div key={item.itemId} className="doc-settings-tab-row">
              <span className="doc-asset-value">{id}</span>
              <span className="doc-asset-muted">entry {item.itemId} · {item.groupPath || item.folder}</span>
              {writeReason ? null : docPageCreateList.map((docPage) => (
                <button key={docPage.alias} type="button" className="doc-button" disabled={isWriting} onClick={() => void store.register(docPage.alias, item.itemId)}>
                  List it in {docPage.alias}
                </button>
              ))}
            </div>
          ))}
        </>
      ) : null}
    </div>
  );
});

// an item the object does not list: its kind chosen, it comes in through the door of the
// object, or it is sent away to the default asset folder of the doc page
const ObjectFrontendIncomingRow = observer(function ObjectFrontendIncomingRow({ id, item, isWritable, isWriting, actionLabel, isSentAway = false }) {
  const { objectFrontendStore: store } = useDocStores();
  const kindList = store.kindListGet(id);
  const kind = store.settings.kindByItem?.[item.itemId] ?? '';
  const kindSet = (value) => store.settingsKindSet(item.itemId, value);
  return (
    <div className="doc-settings-tab-row">
      <span className="doc-asset-value">{item.itemId}</span>
      <span className="doc-asset-muted">{item.name || '(no name)'} · {item.lang}{item.owner ? ` · declares ${item.owner.ref}` : ''}{item.groupPath ? ` · ${item.groupPath}` : ''}</span>
      {isWritable ? (
        <>
          {kindList
            ? (
              <select aria-label="Its kind" value={kind} onChange={(event) => kindSet(event.target.value)}>
                <option value="">(kind)</option>
                {kindList.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
              </select>
            )
            : <EditValueInline value={kind} placeholder="(its kind)" onCommit={kindSet} />}
          <button type="button" className="doc-button" disabled={isWriting} onClick={() => void store.assetAttach(id, item.itemId, { kind: kind || undefined, isOwnerReplaced: Boolean(item.owner) && item.owner.ref !== `frontend:${id}` })}>{actionLabel}</button>
          {isSentAway ? <button type="button" className="doc-button" disabled={isWriting} title="to the top of the default asset folder of the doc page; nothing of it changes" onClick={() => void store.itemSendAway(id, item.itemId, { isAssetKept: true })}>Move out</button> : null}
        </>
      ) : null}
    </div>
  );
});

// the object chosen in the table: what its entry says, its assets, what does
// not agree, and its changes
const ObjectFrontendDetail = observer(function ObjectFrontendDetail({ id }) {
  const { objectFrontendStore: store, assetStore, assetRemoteStore, authStore } = useDocStores();
  const transfer = assetRemoteStore?.transfer;
  const state = store.objectGet(id);
  const isWritable = store.writeUnavailableReasonOf(id) === '';
  const isWriting = store.write.status === 'submitting';
  const confirm = store.settings.confirm;
  const modeList = state.status === 'found' ? store.modeListGet(state.typeId) : [];
  const writeMessage = store.write.status === 'error' && store.write.id === id ? store.write.message : '';
  const entryPanelOpen = () => assetStore.panelOpen(ASSET_STORE_ID_LOCAL, state.entryItemId);
  return (
    <div className="doc-settings-tab-detail">
      <div className="doc-asset-fields">
        <span className="doc-asset-muted">name</span>
        <EditValueInline value={state.name} placeholder="(no name)" isLocked={!isWritable || isWriting || state.status !== 'found'} onCommit={(value) => void store.metaSet(id, { name: value })} />
        <span className="doc-asset-muted">description</span>
        <EditValueInline value={state.description} placeholder="(none)" isLocked={!isWritable || isWriting || state.status !== 'found'} onCommit={(value) => void store.metaSet(id, { description: value })} />
        <span className="doc-asset-muted">reference</span>
        <span className="doc-asset-value">{state.ref}</span>
        <span className="doc-asset-muted">type</span>
        <span>{store.typeLabelGet(state.typeId)} <span className="doc-asset-muted">{state.typeId}</span></span>
        <span className="doc-asset-muted">entry asset</span>
        <span>
          <button type="button" className="doc-settings-asset-link" onClick={entryPanelOpen} title="open its asset panel">{state.entryItemId}</button>
          {state.entryItem ? <span className="doc-asset-muted"> · {state.entryItem.folder}{state.entryItem.groupPath ? `/${state.entryItem.groupPath}` : ''}</span> : null}
        </span>
        <span className="doc-asset-muted">modes</span>
        <span>{modeList.map((mode) => `${mode.label} (${mode.category}${mode.isDefault ? ', default' : ''})`).join(' · ') || '—'}</span>
        <span className="doc-asset-muted">kinds</span>
        <span><ObjectFrontendKindHeldText kindList={store.kindListGet(id)} /></span>
      </div>
      {state.status !== 'found' ? <p className="doc-error">{state.message}</p> : null}

      <h4>Partitions ({state.partitionList.length})</h4>
      {state.partitionList.length === 0 ? (
        <p className="doc-note">
          Its type declares no partition, so its assets lie anywhere in its item folder. Declaring at least one is recommended
          (partitionList of the type): what is created goes there, and data kept out of git gets a folder of its own.
        </p>
      ) : (
        <div className="doc-asset-table-scroll">
          <table className="doc-asset-table">
            <thead><tr><th>partition</th><th>label</th><th>storage</th><th className="doc-asset-version-size">assets</th><th aria-label="actions" /></tr></thead>
            <tbody>
              {state.partitionList.map((partition) => {
                const confirmKey = `partitionDelete:${partition.id}`;
                const storageKey = `partitionStorage:${partition.id}`;
                const pointList = store.storagePointListGet(id).filter((point) => point.status === 'ready');
                const pointIdNow = partition.storage.pointIdClaimed ? '' : partition.storage.pointId;
                const pointIdChosen = pointList.some((point) => point.id === store.settings.storagePointChosen) ? store.settings.storagePointChosen : pointIdNow || pointList[0]?.id || '';
                // a partition held by a storage point of the page: what the page read of it, and the session it is read with
                const isOfPage = partition.storage.driverPlace === 'page';
                const remote = partition.storage.remote;
                const providerRef = isOfPage ? String(assetStore.storagePointGet(partition.storage.pointId, state.docPageAlias)?.auth?.provider ?? '') : '';
                // its point is asked through a link (doc_page_impl_auth.md#a-session-of-a-link): what changes the partition
                // itself is greyed with why, and so is making it where the link only reads
                const changeReason = isOfPage ? store.partitionChangeUnavailableReasonGet(id, partition.id) : '';
                const createReason = isOfPage ? assetRemoteStore?.pointWriteUnavailableReasonGet(assetStore.storagePointGet(partition.storage.pointId, state.docPageAlias)) ?? '' : '';
                const copyKey = `partitionCopy:${partition.id}`;
                const copyTargetList = state.partitionList.filter((one) => one.id !== partition.id);
                const copyTarget = copyTargetList.some((one) => one.id === store.settings.partitionCopyTarget) ? store.settings.partitionCopyTarget : copyTargetList[0]?.id ?? '';
                return (
                  <tr key={partition.id}>
                    <td>item/{partition.id}/{partition.isDefault ? <span className="doc-asset-muted"> (default)</span> : null}</td>
                    <td title={partition.isGitIgnored ? 'kept out of git' : 'tracked by git'}>
                      {partition.label}
                      <span className="doc-asset-muted"> · {partition.isGitIgnored ? 'kept out' : 'tracked'}</span>
                      {partition.isDeclared ? '' : <span className="doc-settings-tab-issue"> not declared by its type</span>}
                    </td>
                    <td title={partition.storage.unavailableReason || `${partition.storage.typeLabel}: ${partition.storage.isContentSearchable ? 'plain files, found by a search of the disk' : 'not found by a search of the disk'}`}>
                      {partition.storage.pointId}
                      {partition.storage.unavailableReason ? <span className="doc-settings-tab-issue"> cannot be used</span> : null}
                      {partition.storage.pointIdClaimed ? <span className="doc-settings-tab-issue"> gone, read through {partition.storage.pointIdClaimed}</span> : null}
                      {remote ? (
                        <span className="doc-settings-partition-remote" title={remote.message || (remote.timeChecked ? `the storage point answered at ${timeTextDisplay(remote.timeChecked, { part: 'second' })}` : '')}>
                          <span className="doc-badge-outline" {...(remote.status === 'ready' && !remote.isFromCache ? { 'data-primary': true } : {})} {...(remote.status === 'forbidden' || remote.status === 'error' ? { 'data-error': true } : {})}>
                            {REMOTE_STATUS_TEXT[remote.status] ?? remote.status}{remote.status === 'ready' && remote.isFromCache ? ', from the cache' : ''}
                          </span>
                          {remote.status === 'authRequired' && providerRef ? (
                            <button type="button" className="doc-button" data-primary onClick={() => void authStore?.signInOpen(providerRef, { reason: `The partition ${partition.id} is held by the storage point ${partition.storage.label}.` })}>Sign in</button>
                          ) : (
                            <button type="button" className="doc-button" disabled={remote.isRefreshing || remote.status === 'loading'} title="ask the storage point whether the partition changed" onClick={() => void assetRemoteStore.partitionRefresh(state.ref, partition.id)}>
                              {remote.isRefreshing || remote.status === 'loading' ? 'Reading' : 'Refresh'}
                            </button>
                          )}
                        </span>
                      ) : null}
                    </td>
                    <td className="doc-asset-muted doc-asset-version-size">{partition.isPresent ? partition.assetCount : '—'}</td>
                    <td className="doc-settings-tab-actions">
                      {!isWritable ? null : !partition.isPresent ? (
                        <button
                          type="button"
                          className="doc-button"
                          disabled={isWriting || Boolean(createReason)}
                          title={createReason || (isOfPage
                            ? `bind it to the storage point ${partition.storage.pointId}: a partition of this object the point holds already is claimed with its items, else it is made there`
                            : `make its folder, with an empty item list, held by ${partition.storage.pointId}`)}
                          onClick={() => void store.partitionCreate(id, partition.id)}
                        >
                          {isOfPage ? 'Create or claim' : 'Create'}
                        </button>
                      ) : confirm === storageKey ? (
                        <>
                          <select aria-label={`The storage point of ${partition.id}`} value={pointIdChosen} disabled={isWriting} onChange={(event) => store.settingsStoragePointSet(event.target.value)}>
                            {pointList.map((point) => <option key={point.id} value={point.id}>{point.id}</option>)}
                          </select>
                          {isOfPage ? (
                            <label className="doc-settings-partition-check" title={`unchecked: the partition leaves ${partition.storage.pointId}. checked: what that point holds stays there as a copy no object reads; it can be claimed again later, or removed at the point`}>
                              <input type="checkbox" checked={store.settings.isSourceKept} disabled={isWriting} onChange={(event) => store.settingsSourceKeptSet(event.target.checked)} />
                              <span>keep a copy at {partition.storage.pointId}</span>
                            </label>
                          ) : null}
                          <button
                            type="button"
                            className="doc-button"
                            disabled={isWriting || !pointIdChosen || pointIdChosen === pointIdNow}
                            title={`every item of the partition (${partition.assetCount}) is written by the type of that point, with its history; its keys, names and paths stay`}
                            onClick={() => void store.partitionStorageSet(id, partition.id, pointIdChosen, { isSourceKept: isOfPage && store.settings.isSourceKept }).then((result) => { if (result.code === 0) store.settingsConfirmSet(''); })}
                          >
                            {isOfPage && store.settings.isSourceKept ? 'Copy here' : 'Move'}
                          </button>
                          <button type="button" className="doc-button" onClick={() => store.settingsConfirmSet('')}>Cancel</button>
                        </>
                      ) : confirm === copyKey ? (
                        <>
                          <span className="doc-asset-muted">into</span>
                          <select aria-label={`The partition ${partition.id} is copied into`} value={copyTarget} disabled={isWriting} onChange={(event) => store.settingsPartitionCopyTargetSet(event.target.value)}>
                            {copyTargetList.map((one) => <option key={one.id} value={one.id}>{one.id}{one.isPresent ? '' : ' (made)'}</option>)}
                          </select>
                          <button
                            type="button"
                            className="doc-button"
                            disabled={isWriting || !copyTarget}
                            title="its assets are made again in that partition, with the same content, keys and names; a key or a path that partition's object has already gets out of the way"
                            onClick={() => void store.settingsPartitionCopySubmit(id, partition.id, copyTarget)}
                          >
                            Copy {partition.assetCount} asset(s)
                          </button>
                          <button type="button" className="doc-button" onClick={() => store.settingsConfirmSet('')}>Cancel</button>
                        </>
                      ) : confirm === confirmKey ? (
                        <>
                          <button type="button" className="doc-button" data-danger="" disabled={isWriting} title={isOfPage ? 'the partition is marked deleted at its storage point (it can be restored there), and its bind leaves the folder of the object' : 'its assets off their lists and deleted softly (their files stay), then its folder when empty'} onClick={() => void store.partitionDelete(id, partition.id).then(() => store.settingsConfirmSet(''))}>Delete {partition.assetCount} asset(s)</button>
                          <button type="button" className="doc-button" onClick={() => store.settingsConfirmSet('')}>Cancel</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="doc-button" disabled={isWriting || Boolean(changeReason)} title={changeReason || 'hold this partition at another storage point: in the folders of the doc page, or at a backend the page reaches'} onClick={() => store.settingsConfirmSet(storageKey)}>Storage…</button>
                          <button type="button" className="doc-button" disabled={isWriting || copyTargetList.length === 0 || partition.assetCount === 0} title={copyTargetList.length === 0 ? 'its type declares no other partition to copy into' : 'copy its assets into another partition of this object'} onClick={() => store.settingsConfirmSet(copyKey)}>Copy…</button>
                          <button type="button" className="doc-button" disabled={isWriting || Boolean(changeReason)} title={changeReason || undefined} onClick={() => store.settingsConfirmSet(confirmKey)}>Delete</button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* what moving or copying a partition says: one line of one height, so the tables below stay */}
      <p className="doc-settings-partition-progress" {...(transfer?.status === 'error' ? { 'data-error': true } : {})}>
        {transfer?.status === 'running' ? `${transfer.title}: ${transfer.text}${transfer.countTotal > 0 ? ` (${transfer.countDone} of ${transfer.countTotal} versions)` : ''}`
          : transfer?.status === 'error' ? `${transfer.title}: ${transfer.message}`
            : transfer?.status === 'done' ? `${transfer.title}: ${transfer.text}`
              : store.settings.partitionCopyMessage}
      </p>

      <h4>Assets ({state.assetList.length})</h4>
      {state.assetList.length > 0 ? (
        <ObjectFrontendAssetSearchPanel
          object={state.ref}
          sessionKey={`settings:${id}`}
          placeholder="Find an asset: a name, a path, kind:…"
          onChoose={(hit) => store.settingsAssetSelect(hit.asset.key)}
        />
      ) : null}
      {state.assetList.length === 0 ? <p className="doc-note">No asset yet: the modes of its type create them, or attach one of the store.</p> : (
        <div className="doc-asset-table-scroll">
          <table className="doc-asset-table">
            <thead><tr><th>key</th><th>name</th><th>paths</th><th>kind</th><th>folder</th><th>item</th><th className="doc-asset-version-size">versions</th><th>state</th><th aria-label="actions" /></tr></thead>
            <tbody>
              {state.assetList.map((asset) => {
                const confirmKey = `assetRemove:${asset.key}`;
                const isLocked = !isWritable || isWriting;
                return (
                  <tr key={asset.key} data-selected={store.settings.assetKeySelected === asset.key ? '' : undefined} className="doc-settings-tab-asset-row">
                    <td>{asset.key}</td>
                    <td>
                      <EditValueInline value={asset.name ?? ''} placeholder="(no name)" isLocked={isLocked} onCommit={(value) => void store.assetMetaSet(id, asset.key, { name: value.trim() || null })} />
                    </td>
                    <td>
                      <EditValueInline
                        value={(asset.pathList ?? []).join(', ')}
                        placeholder="(no path)"
                        isLocked={isLocked}
                        onCommit={(value) => {
                          const { pathList, problemList } = objectFrontendAssetPathListParse(value);
                          if (problemList.length > 0) store.writeMessageSet(id, problemList.join('; '));
                          else void store.assetMetaSet(id, asset.key, { pathList });
                        }}
                      />
                    </td>
                    <td className="doc-asset-muted">{asset.kind}</td>
                    <td title="where it lies inside the folder of the object: its key, name and paths do not depend on it">
                      {asset.isInFolder
                        ? <EditValueInline value={asset.item?.groupPath ?? ''} placeholder="(top)" isLocked={isLocked} onCommit={(value) => void store.assetMove(id, asset.key, value.trim())} />
                        : <span className="doc-asset-muted">{asset.item?.folder ?? ''}</span>}
                    </td>
                    <td>
                      <button type="button" className="doc-settings-asset-link" disabled={!asset.item} onClick={() => assetStore.panelOpen(ASSET_STORE_ID_LOCAL, asset.itemId)}>{asset.item?.name || asset.itemId}</button>
                    </td>
                    <td className="doc-asset-muted doc-asset-version-size">{asset.item?.versionList?.length ?? ''}</td>
                    <td className={asset.status !== 'found' || !asset.isOwnerMatch ? 'doc-settings-tab-issue' : 'doc-asset-muted'}>
                      {asset.status}{asset.status === 'found' && !asset.isOwnerMatch ? ', declares no owner' : ''}
                    </td>
                    <td className="doc-settings-tab-actions">
                      {!isWritable ? null : confirm === confirmKey ? (
                        <>
                          <button type="button" className="doc-button" data-danger="" disabled={isWriting} title={`delete the asset ${asset.itemId} (softly: its files stay)`} onClick={() => void store.assetRemove(id, asset.key, false)}>Delete</button>
                          <button type="button" className="doc-button" disabled={isWriting} title="take it out of the object, keep it in the store (its folder moves to the top of the asset folder)" onClick={() => void store.assetRemove(id, asset.key, true)}>Keep in store</button>
                          <button type="button" className="doc-button" onClick={() => store.settingsConfirmSet('')}>Cancel</button>
                        </>
                      ) : (
                        <button type="button" className="doc-button" disabled={isWriting} onClick={() => store.settingsConfirmSet(confirmKey)}>Remove</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {state.assetList.length > 0 && (store.kindListGet(id) ?? []).some((kind) => kind.content?.form === 'data' && kind.content.schema) ? (
        <ObjectFrontendKindCheck id={id} />
      ) : null}
      {state.groupList.length > 1 || state.groupList.some((group) => group.groupPath !== '') ? (
        <>
          <h4>Folders on disk</h4>
          <p className="doc-note">Where the items lie inside its folder, for whoever browses the files. Nothing depends on it: the paths above index the assets on their own.</p>
          {state.groupList.filter((group) => group.groupPath !== '').map((group) => (
            <div key={group.groupPath} className="doc-settings-tab-row">
              <EditValueInline value={group.groupPath} isLocked={!isWritable || isWriting} onCommit={(value) => void store.assetGroupMove(id, group.groupPath, value.trim())} />
              <span className="doc-asset-muted">{group.count} item{group.count === 1 ? '' : 's'}</span>
            </div>
          ))}
        </>
      ) : null}
      {state.outsideList.length > 0 ? (
        <>
          <h4>Listed, lying outside its folder ({state.outsideList.length})</h4>
          {state.outsideList.map((asset) => (
            <div key={asset.key} className="doc-settings-tab-row">
              <span>{asset.name || asset.key}</span>
              <span className="doc-asset-muted">{asset.item?.folder}</span>
              {isWritable ? <button type="button" className="doc-button" disabled={isWriting} onClick={() => void store.assetMove(id, asset.key, '')}>Move in</button> : null}
            </div>
          ))}
        </>
      ) : null}
      {state.strayList.length > 0 ? (
        <>
          <h4>Declaring it, not listed ({state.strayList.length})</h4>
          <p className="doc-note">An entry restored to an older version, or a write that stopped halfway: the item says it belongs here, the list does not.</p>
          {state.strayList.map((item) => (
            <ObjectFrontendIncomingRow key={item.itemId} id={id} item={item} isWritable={isWritable} isWriting={isWriting} actionLabel="Attach" />
          ))}
        </>
      ) : null}
      {state.unknownList.length > 0 ? (
        <>
          <h4>In its folder, of unknown source ({state.unknownList.length})</h4>
          <p className="doc-note">Put there without going through the object. It is not an asset of the object until it is adopted, and its modes do not see it.</p>
          {state.unknownList.map((item) => (
            <ObjectFrontendIncomingRow key={item.itemId} id={id} item={item} isWritable={isWritable} isWriting={isWriting} actionLabel="Adopt" isSentAway />
          ))}
        </>
      ) : null}
      {state.problemList.length > 0 ? (
        <ul className="doc-error doc-settings-tab-list">{state.problemList.map((problem) => <li key={problem}>{problem}</li>)}</ul>
      ) : null}
      {Object.keys(state.metadata ?? {}).length > 0 ? (
        <>
          <h4>Metadata</h4>
          <pre className="doc-settings-tab-code">{JSON.stringify(state.metadata, null, 2)}</pre>
        </>
      ) : null}
      {isWritable ? (
        <div className="doc-settings-tab-row">
          {confirm === 'deleteObject' ? (
            <>
              <span title={`its object.yaml says it is deleted (in ${state.docPageAlias}); its files stay`}>Delete {state.name || id}?</span>
              <button type="button" className="doc-button" data-danger="" disabled={isWriting} title="its assets are deleted softly: their files stay" onClick={() => void store.delete(id, false)}>With its assets</button>
              <button type="button" className="doc-button" disabled={isWriting} title="its assets stay, declaring it: an orphan entry, listed again from this tab" onClick={() => void store.delete(id, true)}>Keep the assets</button>
              <button type="button" className="doc-button" onClick={() => store.settingsConfirmSet('')}>Cancel</button>
            </>
          ) : (
            <button type="button" className="doc-button" data-danger="" disabled={isWriting} onClick={() => store.settingsConfirmSet('deleteObject')}>Delete object</button>
          )}
          {isWriting && store.write.id === id ? <LoaderCircle size={12} className="doc-spin" aria-hidden="true" /> : null}
        </div>
      ) : null}
      {writeMessage ? <p className="doc-error" role="alert">{writeMessage}</p> : null}
    </div>
  );
});

// what the page read of a partition a storage point of the page holds (doc_page_impl_asset_storage.md#points-of-the-page)
const REMOTE_STATUS_TEXT = {
  idle: 'not read', loading: 'reading', ready: 'read', absent: 'not at the point yet', authRequired: 'signed out',
  forbidden: 'not allowed', unreachable: 'out of reach', error: 'failed',
};

// the kinds a type holds, in a line: their names, a kind of another type with where it comes from
// (info · badge · logo ← example.media); undefined: anything. isInherited: of an ancestor
function ObjectFrontendKindHeldText({ kindList, isInherited = false }) {
  if (kindList === undefined) return <span className="doc-asset-muted">anything</span>;
  if (kindList.length === 0) return <span className="doc-asset-muted">none</span>;
  return (
    <span>
      {kindList.map((kind, index) => (
        <span key={kind.id} title={`${kind.kindId}: ${objectFrontendKindContentText(kind.content)}${kind.isOwn ? '' : `, declared by ${kind.declaredBy || 'no type'}`}${kind.isInternal ? ', internal: not registered' : ''}`}>
          {index > 0 ? ' · ' : ''}
          {kind.id}
          {kind.isInternal && kind.isOwn ? <span className="doc-asset-muted"> (internal)</span> : null}
          {kind.isOwn ? null : <span className={kind.isKindMissing ? 'doc-error' : 'doc-asset-muted'}> ← {kind.isKindMissing ? `${kind.kindId}, ${kind.declaredBy ? `internal to ${kind.declaredBy}` : 'declared by no type'}` : kind.declaredBy}</span>}
        </span>
      ))}
      {isInherited ? <span className="doc-asset-muted"> ↑</span> : null}
    </span>
  );
}

// the data of an object checked against the schemas of its kinds, on request (every item is read)
const ObjectFrontendKindCheck = observer(function ObjectFrontendKindCheck({ id }) {
  const { objectFrontendStore: store } = useDocStores();
  const check = store.settings.kindCheck.id === id ? store.settings.kindCheck : undefined;
  return (
    <>
      <div className="doc-settings-tab-row">
        <button type="button" className="doc-button" disabled={check?.status === 'running'} onClick={() => void store.kindCheckRun(id)}>
          {check?.status === 'running' ? <LoaderCircle size={12} className="doc-spin" aria-hidden="true" /> : null}
          <span>Check the data against its kinds</span>
        </button>
        {check?.status === 'done' ? (
          <span className={check.resultList.length > 0 ? 'doc-settings-tab-issue' : 'doc-asset-muted'}>
            {check.resultList.length > 0 ? `${check.resultList.length} of ${check.countChecked} do not fit their kind` : `all ${check.countChecked} fit their kind`}
          </span>
        ) : <span className="doc-asset-muted">every item of a kind with a schema is read</span>}
      </div>
      {check?.status === 'done' && check.resultList.length > 0 ? (
        <ul className="doc-error doc-settings-tab-list">
          {check.resultList.map((one) => <li key={one.key}>{one.name || one.key} ({one.kindId}): {one.message}</li>)}
        </ul>
      ) : null}
    </>
  );
});
