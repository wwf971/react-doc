import type { DocEnvStore } from './DocEnvStore.js';
import { makeAutoObservable, observable, reaction, runInAction } from 'mobx';
import type { DocSourceStore } from './DocSourceStore.js';
import type { DocStore } from './DocStore.js';
import type { DocConfigStore } from './DocConfigStore.js';
import type { AssetUsageChange, DocAssetStore } from './DocAssetStore.js';
import type { DocCompStateStore } from './DocCompStateStore.js';
import { compileDoc } from '../lib/mdx-compile.js';
import { lineShiftListGet } from '../lib/doc-comp-state.js';
import { docEditApiCreate } from '../lib/doc-edit-api.js';
import { ASSET_REF_LANG, ASSET_STORE_ID_LOCAL, assetRefLangIs, assetRefParse, assetRefTextBuild } from '../lib/doc-asset-ref.js';
import {
  CODE_COMPONENT_NAME, codeBlockAssetDataGet, codeBlockAssetTextBuild, codeBlockInTextReplace, codeBlockTextParse, codeBlockValueTextSet, codeMarkerPropsSet, codeTextJoin,
  codeTextViewGet, codeTextViewSet,
} from '../lib/doc-edit-code.js';
import { itemAtomKindAdd, itemAtomKindTextRemove, itemAtomValueSet, itemAtomModelBuild, itemAtomOffsetDisplayGet, itemAtomTextBuild, itemPartGet, itemPartTextWrite } from '../lib/doc-edit-item-atom.js';
import { docHostPathGet, embedHistoryHashGet, embedPathParse, embedTextHashGet, heldPathParse } from '../lib/doc-edit-embed.js';
import { textChangeOperationListGet } from '../lib/doc-text-merge';
import { keyedComputedCreate } from '../lib/keyed-computed.js';
import { lineOperationApply, lineOperationListApply } from '../lib/doc-line-operation';
import { CODE_VIEW_LIST, codeViewConfigKeyGet } from '../lib/rehype-code-view.js';
import { compDefinitionNormalize, compIdResolve, compInputNormalize } from '../../../comp-doc/registry/comp-registry.js';
import { compDefinitionGet } from '../../../comp-doc/registry/comp-definition.js';
import {
  COMP_EDIT_MODE_SOURCE_ID,
  compEditModeListGet,
  compEditModeSource,
  compMetaGet,
  compViewModeListGet,
} from '../../../comp-doc/registry/comp-expose.js';
import {
  blockDeleteOperationBuild,
  blockInsertOperationBuild,
  blockListDeleteOperationListBuild,
  blockListMoveOperationListBuild,
  blockListTextGet,
  blockReplaceOperationBuild,
  blockSwapOperationBuild,
  componentBlockTextBuild,
  componentTemplateTextBuild,
  editDocModelBuild,
  frontmatterReplaceOperationBuild,
  markerValueNormalize,
  recmaEditBlockChildrenLazy,
  remarkEditBlock,
  textHashShort,
} from '../lib/doc-edit-block.js';
import {
  itemBlockFormatGet,
  itemTextWrite,
  LIST_SCOPE_ITEM,
  itemChildListGet,
  listItemDelete,
  listItemGet,
  listItemMergeUp,
  listItemTextGet,
  listItemTextSet,
} from '../lib/doc-edit-list.js';

// Edit layer store (design: doc_page_impl_edit.md). It sits beside the
// reading stores and never changes them: the document on disk is the source
// of truth, the development server rewrites it, and the ordinary HMR path
// brings the new text back into DocSourceStore.
//
//   isAvailable       the environment offers editing (DocEnvStore "edit": a
//                     development server answers the edit api)
//   isEditMode        the global toggle
//   isBlockSelectMode the block selection mode (doc_page_impl_edit_structure.md
//                     #block-selection-mode): the body of edit mode without its
//                     controls, whose blocks are selected instead of edited;
//                     never on together with isEditMode
//   blockEnterMode    how a block enters its edit mode (config EditBlockEnterMode)
//   sourceByPath      text + hash of a document as read from disk
//   docEditByPath     the document compiled with block wrappers + its block model
//   session           the one block being edited, or one item of a list block, or the
//                     frontmatter / whole document, in one edit mode of the block (editModeId)
//   blockViewModeById the view mode a reader picked for a block, by "path#index"
//   blockModeMenu     the one mode menu (view modes / edit modes of a block) that is open
//   insertMenu        the one insert menu that is open, anchored to a block toolbar
//   deleteConfirm     the one block whose deletion waits for confirmation
//   blockMove         the one block being moved up or down (swapped with its
//                     neighbor), or the failure of the last move
//   blockAssetMove    the one block whose inline data waits for the
//                     confirmation of its move into the asset service layer, is
//                     being moved, or the failure of the last such move
//
// a session ends in one of two ways:
//   leave    the draft is saved when it changed (click outside, another edit
//            action, Save, Ctrl/⌘+Enter, edit mode switched off, a focus
//            shift to a neighbor block)
//   cancel   the draft is dropped (Esc, Cancel); a block that was just
//            created from the insert menu is removed again
// every edit action first leaves the open session, so a draft is never lost
// by starting something else.
//
// every change of a document goes through operationApply. the development
// server records every write in the history of the document
// (doc_page_impl_edit_history.md); operationApply says what the write is (a
// label, the action it belongs to, the embedded document it was made in) and
// keeps the summary of the history the server answers (historySummaryByPath).
// an undo or a redo is historyStepApply: the server writes the text back, and
// the new texts are accepted as those of any write.
//
// the events of the edit domain (doc_page_impl_event.md) arrive at
// eventHandle, routed there by the event layer.

// 'item': one item of a list block, its own text (doc_page_impl_edit_structure.md#editing-an-item)
export type EditSessionType = 'block' | 'frontmatter' | 'document' | 'item';

// where the caret is when the editing surface opens
// (doc_page_impl_edit.md#where-the-caret-goes): at the end (an edit started
// from the toolbar), at the start, the whole text selected (a block created
// from a template: typing replaces it), at the text nearest to a point of
// the screen (the block was clicked there), or on the first / last line at
// an x of the screen (entered from the neighbor block by a focus shift: the
// caret keeps its column), or at an offset of the text (an item entered
// again after its level changed while it was edited). points are viewport
// coordinates.
export type EditSelectionInitial =
  | 'all'
  | 'start'
  | 'end'
  | { type: 'point'; clientX: number; clientY: number }
  | { type: 'line'; line: 'first' | 'last'; clientX: number }
  // isSource: an offset into the own text of an item as it is written, not
  // as it is typed (a join of texts that meet at a code block)
  | { type: 'offset'; offset: number; isSource?: boolean };

export type EditPoint = { clientX: number; clientY: number };

// an editor taking events from the page (sessionReceiverSet)
export type EditSessionReceiver = {
  session: EditSession;
  handler: (event: { type: string; data: Record<string, any> }) => Promise<EditResult | void> | EditResult | void;
  typeList: string[];
};

export type EditSession = {
  type: EditSessionType;
  path: string;
  // block: index of the block; item: index of its list block; -1 for the
  // frontmatter and the whole document
  blockIndex: number;
  // item: the path of the item in its list block (lib/doc-edit-list.js)
  itemPath?: string;
  // item: 'block' when the own text of the item is one fenced code block (a
  // text block: a text whose line breaks are kept). the session then edits
  // the lines inside the fences, and itemBlockInfo is what follows the
  // opening fence ("text"); the fences are written back when it is saved
  itemFormat?: 'block';
  itemBlockInfo?: string;
  // item: the code blocks of its own text drawn as icons, typed as one
  // character each (lib/doc-edit-item-atom.js): textInitial and textDraft are
  // the typed text then, and the save writes the blocks back
  itemAtom?: any;
  // item: a part of it, one code block among its text edited as its lines
  // (itemPartGet): itemFormat 'block', the draft the lines of that block
  itemPart?: { index: number };
  // block (a paragraph): its atoms of a kind (a formula of the component math),
  // typed as one character each, as the atoms of an item are: textInitial and
  // textDraft are the typed text, the save writes them back
  blockAtom?: any;
  // the field of an atom of a kind to open under its chip ({ char, version }):
  // one just added by a slash action, whose value is typed at once
  atomOpenRequest?: { char: string; version: number };
  // the block was created from the insert menu by this session; cancel removes it
  isCreated: boolean;
  // the edit mode the block is open in (doc_page_impl_mdx_comp.md#view-modes-and-edit-modes):
  // one the component exposes, or the built-in 'source'; the frontmatter and
  // the whole document are always 'source'
  editModeId: string;
  selectionInitial: EditSelectionInitial;
  textInitial: string;
  textDraft: string;
  // increases only when the text is set by code (a level control, a
  // template), so the uncontrolled editing surface knows when to rewrite its DOM
  draftVersion: number;
  // the draft of the asset data, for a block whose data is a reference into
  // the asset service layer, open in an edit mode of its component (an isAssetOnly
  // component): the component edits the asset, not the lines of the block.
  // a leave writes it into the asset item; undefined while unchanged
  assetDraft?: EditAssetDraft;
  // the asset item created for this block when it was created from the
  // insert menu (an isAssetOnly component); canceling the creation deletes
  // it (softly) with the block
  assetItemIdCreated?: string;
  status: 'editing' | 'submitting' | 'error';
  message: string;
};

export type EditAssetDraft = {
  store: string;
  itemId: string;
  raw: string;
  // the metadata of the version the data is saved as; undefined keeps the head's
  versionMetadata?: Record<string, unknown>;
};

export type EditInsertMenu = {
  path: string;
  // index of the border = index the new block gets
  borderIndex: number;
  // the block whose toolbar opened the menu and shows it; -1 in an empty document
  blockIndexAnchor: number;
  status: 'open' | 'submitting' | 'error';
  message: string;
  // the entry whose component names an object, while its object is picked
  // (meta.insertObjectPick): the menu shows a search of the object registry
  // in place of its rows ('' otherwise)
  pickTemplateId?: string;
};

export type EditDeleteConfirm = {
  path: string;
  blockIndex: number;
  status: 'confirming' | 'submitting' | 'error';
  message: string;
  // the files the component of the block offers to delete with it (compDefine
  // deleteFileListGet; doc_page_impl_block_ops.md#deleting-blocks): present,
  // possibly empty, only for a block of a component with that capability.
  // fileList is read while isFileLoading; filePathDeleteList is the choice,
  // every file unchosen at first; fileMessage says why the list could not be
  // read (then the block can still be deleted, its files kept)
  fileList?: EditDeleteFile[];
  filePathDeleteList?: string[];
  isFileLoading?: boolean;
  fileMessage?: string;
};

// one file offered with a block deletion: its source path (the reference
// as authored when it resolves to nothing), whether it can be chosen, and
// why not
export type EditDeleteFile = { path: string; isDeletable: boolean; reason: string };

// one entry of the mode menu of a block: a view mode or an edit mode as the
// component exposes it (comp-expose.js), plus whether it can be chosen now
export type EditModeEntry = {
  id: string;
  label: string;
  description: string;
  icon?: any;
  isBuiltin: boolean;
  isDefault: boolean;
  isDisabled: boolean;
  disabledReason: string;
};

// the one block whose mode menu is open
export type EditBlockModeMenu = {
  path: string;
  blockIndex: number;
};

export type EditFocusShiftDirection = 'previous' | 'next';

export type EditBlockMoveDirection = 'up' | 'down';

export type EditBlockMove = {
  path: string;
  blockIndex: number;
  direction: EditBlockMoveDirection;
  status: 'submitting' | 'error';
  message: string;
};

// the one component block whose inline data waits for the confirmation of
// its move into the asset service layer, is being moved, or the failure of the last
// such move
export type EditBlockAssetMove = {
  path: string;
  blockIndex: number;
  status: 'confirming' | 'submitting' | 'error';
  message: string;
};

// the one side-panel item whose label is being edited in place. the same
// item is rendered in several places at once (the side panel, the
// breadcrumb, the footer cards, the toc popover, a mobile side panel next
// to the desktop one); ownerId is the rendered label the edit was started
// from (its instance id), and only that label shows the editor and may
// finish the edit
export type EditSidePanelText = {
  itemId: string;
  ownerId: string;
  status: 'editing' | 'submitting' | 'error';
  message: string;
};

// what one rendered label shows of the label edit of its item
export type EditSidePanelTextState = {
  status: '' | 'editing' | 'submitting' | 'error';
  message: string;
};

type EditSource = {
  status: 'loading' | 'done' | 'error';
  text?: string;
  hash?: string;
  message?: string;
};

export type EditDocState = {
  status: 'done' | 'error';
  hash: string;
  model?: any;
  Body?: any;
  toc?: any[];
  titleFrontmatter?: string;
  description?: string;
  isContentEmpty?: boolean;
  isSourceFile?: boolean;
  message?: string;
};

export type EditResult = { code: number; data?: any; message: string };

// the holder of a document held by a component (heldPathBuild: the text of an MDX block a card of a
// card diagram holds): how its text is read and written, and why it cannot be written now ('' when
// it can). registered by the component drawing it (DocEditStore.heldDocSet)
export type HeldDoc = {
  textGet: () => string;
  textWrite: (text: string) => Promise<EditResult | undefined> | EditResult | undefined;
  writeReason: string;
};

// a held text as it is compared and written: its trailing line breaks, which a holder may keep or drop, left out
function heldTextNormalize(text: string): string {
  return String(text ?? '').replace(/\r\n/g, '\n').replace(/\n+$/, '');
}

// what a write says of the action it belongs to, recorded by the server with
// the write (plugin/doc-edit-history.ts HistoryMeta)
//   label      what an undo button says ("Move block"); made from the
//              operation when absent (historyLabelDerive)
//   actionId   the writes of one action (blocks moved into another document)
//   isRetract  the write takes back the last entry of the document (a created
//              block canceled): that entry goes, nothing is recorded
//   docPath, embed   set by the edit layer for a write made in an embedded document
export type EditHistoryMeta = {
  label?: string;
  kind?: string;
  actionId?: string;
  isRetract?: boolean;
  docPath?: string;
  embed?: { line: number; hashBefore: string; hashAfter: string };
};

// the history of a document as the server answers it
export type EditHistoryEntrySummary = {
  entryId: string;
  seq: number;
  kind: string;
  label: string;
  time: number;
  state: 'done' | 'undone';
  undoSeq: number;
  docPath: string;
  embed?: { line: number; hashBefore: string; hashAfter: string };
  pathList: string[];
};
export type EditHistorySummary = { path: string; entryList: EditHistoryEntrySummary[]; undoEntryId: string; redoEntryId: string };

type DocEvent = { type: string; data: Record<string, any>; source: Record<string, any>; point?: EditPoint };

// the event types the edit route of the event layer brings here: the
// session events of the editor of the open session, and the block events
// the block wrapper or a toolbar reports for the block it belongs to
export const editEventTypeList = [
  'editDraftChange',
  'editAtomValueChange',
  'editAtomAdd',
  'editTextSetRequest',
  'editSubmitRequest',
  'editCancelRequest',
  'editBlockRemoveRequest',
  'editFocusShiftRequest',
  'editBlockEnterRequest',
  'editItemEnterRequest',
  'editBlockMoveRequest',
  'editBlockAssetMoveRequest',
  'dataReplaceRequest',
  'blockPropSetRequest',
  'sidePanelTextEditStartRequest',
  'sidePanelTextSubmitRequest',
  'sidePanelTextCancelRequest',
];

const messageConflict = 'The document changed on disk since it was loaded. Re-read the file, then edit again.';

// the mode of a document for its components: reading, editing, selecting blocks
export type DocMode = 'read' | 'edit' | 'select';

// config.docState: what a component knows of the document it is in
// (doc_page_impl_mdx_comp.md#the-state-of-the-document)
export type DocStateService = {
  readonly path: string;
  readonly mode: DocMode;
  readonly isEditing: boolean;
  readonly isEditAvailable: boolean;
  readonly editReason: string;
  // the host's edit mode is the edit of what it draws (a portal), not of a page of many blocks: a
  // component with an edit session of its own is in it while isEditing, with no switch of its own.
  // absent (a document): false
  readonly isEditDirect?: boolean;
};

export class DocEditStore {
  sourceStore: DocSourceStore;
  docStore: DocStore;
  configStore: DocConfigStore;
  api: ReturnType<typeof docEditApiCreate> | undefined;
  // the environment of the page; only isCapable / endpointGet are used
  envStore: Pick<DocEnvStore, 'isCapable' | 'endpointGet'> & Partial<Pick<DocEnvStore, 'serverLostReport' | 'reasonGet'>>;
  isEditMode = false;
  isBlockSelectMode = false;
  sourceByPath: Record<string, EditSource> = {};
  // the documents held by components, by their path (heldPathBuild), with how they are read and written
  heldDocByPath: Record<string, HeldDoc> = {};
  // the held document whose holder is writing it now, with the texts before and after: the write it
  // makes of the page's document (a card writing its diagram's block) is made for the session being
  // saved in it, which it must not wait to leave, and is an entry of the page's history made in that
  // document (found by its popup as the entries of an MDX block are)
  heldWriting: { path: string; hashBefore: string; hashAfter: string; label: string } | undefined = undefined;
  docEditByPath: Record<string, EditDocState> = {};
  // computed values per key, made on first use (lib/keyed-computed.js)
  keyedGet = keyedComputedCreate();
  // the kinds of atoms of the page, by name: what an atom of a text can be
  // beside a code block (lib/doc-edit-atom-kind.js: a formula of the component math)
  atomKindByName: Record<string, any> = {};
  // the page starts the compile of the text a write gives a block
  // (lib/block-compile-cache.js): drawn as its pending text, the block then
  // never shows its old rendering before the new one
  blockTextPrepare: ((path: string, text: string) => void) | undefined = undefined;
  compilePendingByPath: Record<string, { hash: string; promise: Promise<void> }> = {};
  session: EditSession | undefined = undefined;
  blockViewModeById: Record<string, string> = {};
  blockModeMenu: EditBlockModeMenu | undefined = undefined;
  insertMenu: EditInsertMenu | undefined = undefined;
  deleteConfirm: EditDeleteConfirm | undefined = undefined;
  blockMove: EditBlockMove | undefined = undefined;
  blockAssetMove: EditBlockAssetMove | undefined = undefined;
  // the text a block was just saved as, shown in its place until the document
  // is compiled again, so the saved block never flashes back to its old text
  blockTextPending: { path: string; blockIndex: number; text: string } | undefined = undefined;
  // the state of a document as its components see it (config.docState), one per document
  docStateServiceByPath = new Map<string, DocStateService>();
  sidePanelText: EditSidePanelText | undefined = undefined;
  // the rendered label whose request to start editing is waiting for the
  // open block session to be left; a later request replaces it
  sidePanelTextStartOwnerId: string | undefined = undefined;
  // the label an item was just saved as, shown until the side panel is built
  // from the new configuration, for the same reason as blockTextPending
  sidePanelTextPending: { itemId: string; text: string } | undefined = undefined;
  // the leave in progress, so that a second leave request waits for it
  leavePromise: Promise<boolean> | undefined;
  // what the editor of the open session does before its draft is saved
  // (sessionSubmitPrepareSet)
  submitPrepare: { session: EditSession; handler: () => Promise<EditResult | void> } | undefined;
  // what the editor of the open session takes from the page
  // (sessionReceiverSet): the event types it receives and its handler
  sessionReceiver: EditSessionReceiver | undefined = undefined;
  reactionDispose: (() => void) | undefined;
  reactionConfigDispose: (() => void) | undefined;

  // the asset service layer, for moving a block's inline data into it
  assetStore: DocAssetStore | undefined;
  // the component state service layer: the states keyed by the lines of a
  // document follow the lines every write moves (doc_page_impl_mdx_comp_state.md)
  compStateStore: DocCompStateStore | undefined;
  // the history of every document read, as the server answered it last
  // (doc_page_impl_edit_history.md): with every read and every write
  historySummaryByPath: Record<string, EditHistorySummary> = {};

  constructor(
    sourceStore: DocSourceStore,
    docStore: DocStore,
    configStore: DocConfigStore,
    options?: {
      envStore?: Pick<DocEnvStore, 'isCapable' | 'endpointGet'> & Partial<Pick<DocEnvStore, 'serverLostReport'>>;
      assetStore?: DocAssetStore;
      compStateStore?: DocCompStateStore;
      // the kinds of atoms of the page (lib/doc-edit-atom-kind.js), by name
      atomKindByName?: Record<string, any>;
      // (path, text) => void: the text a write gives a block, compiled ahead
      blockTextPrepare?: (path: string, text: string) => void;
    },
  ) {
    this.sourceStore = sourceStore;
    this.atomKindByName = options?.atomKindByName ?? {};
    this.blockTextPrepare = options?.blockTextPrepare;
    this.envStore = options?.envStore ?? sourceStore.envStore;
    this.docStore = docStore;
    this.configStore = configStore;
    this.assetStore = options?.assetStore;
    this.compStateStore = options?.compStateStore;
    const endpoint = this.envStore.endpointGet('edit');
    // a call that cannot reach the server tells the environment, which turns
    // editing off (view-only) until the server answers again
    this.api = endpoint
      ? docEditApiCreate(endpoint, { onUnreachable: (message: string) => this.envStore.serverLostReport?.(message) })
      : undefined;
    makeAutoObservable(this, {
      api: false,
      envStore: false,
      compStateStore: false,
      assetStore: false,
      configStore: false,
      docStore: false,
      sourceStore: false,
      docEditByPath: observable.shallow,
      keyedGet: false,
      atomKindByName: observable.ref,
      blockTextPrepare: false,
      sourceByPath: observable.shallow,
      heldDocByPath: observable.shallow,
      heldWriting: false,
      compilePendingByPath: false,
      leavePromise: false,
      sidePanelTextStartOwnerId: false,
      submitPrepare: false,
      sessionReceiver: observable.ref,
      reactionDispose: false,
      reactionConfigDispose: false,
      historySummaryByPath: observable.shallow,
      docStateServiceByPath: false,
      docStateServiceGet: false,
    });
  }

  init() {
    // the reading compile of a document shown by its edit body waits for the
    // page to be idle after a write (DocSourceStore.refreshDeferIs)
    this.sourceStore.refreshDeferIs = (path: string) => (this.isEditMode || this.isBlockSelectMode) && this.docEditByPath[path]?.status === 'done';
    if (!this.api) return;
    this.reactionDispose = reaction(
      () => ({
        isBodyEdit: this.isEditMode || this.isBlockSelectMode,
        path: this.docStore.docCurrentPath,
        fileManifest: this.sourceStore.fileManifest,
      }),
      ({ isBodyEdit, path }, previous) => {
        // leaving the page is leaving the session: the draft is saved. only
        // a change of the page: a document edited in a popup or in a block of
        // the page (an MDX block, a linked document, a zettel) is not the
        // page's, and a write of a file (a new manifest) leaves nothing
        const isPageLeft = previous !== undefined && previous.path !== path;
        if (isPageLeft && this.session && this.session.path !== path) void this.sessionLeave();
        if (isPageLeft) {
          runInAction(() => {
            if (this.insertMenu && this.insertMenu.path !== path) this.insertMenu = undefined;
            if (this.deleteConfirm && this.deleteConfirm.path !== path) this.deleteConfirm = undefined;
            if (this.blockMove && this.blockMove.path !== path) this.blockMove = undefined;
            if (this.blockAssetMove && this.blockAssetMove.path !== path) this.blockAssetMove = undefined;
          });
        }
        if (isBodyEdit && this.docIsEditable(path)) void this.docEditEnsure(path);
      },
      { fireImmediately: true },
    );
    // the new configuration arrived: the side panel shows the saved label itself
    this.reactionConfigDispose = reaction(
      () => this.sourceStore.configDoc,
      () => {
        runInAction(() => {
          this.sidePanelTextPending = undefined;
        });
      },
    );
  }

  dispose() {
    this.reactionDispose?.();
    this.reactionDispose = undefined;
    this.reactionConfigDispose?.();
    this.reactionConfigDispose = undefined;
  }

  // ---------- availability and mode ----------

  get isAvailable(): boolean {
    return this.envStore.isCapable('edit');
  }

  // switching edit mode off leaves the open session (saving it); when the
  // save fails, edit mode stays on so the error can be seen. switching it on
  // switches the block selection mode off.
  async editModeSet(isEditMode: boolean): Promise<boolean> {
    if (!this.isAvailable && isEditMode) return false;
    if (!isEditMode) {
      const isLeft = await this.sessionLeave();
      if (!isLeft) return false;
    }
    // the reading body is shown again: the reading compiles put off are done
    // first, so it never shows the text before the edits
    if (!isEditMode) await this.sourceStore.refreshDeferredFlush?.();
    runInAction(() => {
      this.isEditMode = isEditMode;
      if (isEditMode) this.isBlockSelectMode = false;
      this.insertMenu = undefined;
      this.deleteConfirm = undefined;
      this.blockMove = undefined;
      this.blockAssetMoveClear();
      // a label still being typed is dropped: it was never saved
      if (this.sidePanelText?.status !== 'submitting') this.sidePanelText = undefined;
      this.sidePanelTextStartOwnerId = undefined;
    });
    return true;
  }

  editModeToggle(): Promise<boolean> {
    return this.editModeSet(!this.isEditMode);
  }

  // the block selection mode replaces edit mode: switching it on leaves edit
  // mode first (saving the open session), and does nothing when that fails.
  // what is selected is DocBlockSelectStore's.
  async blockSelectModeSet(isBlockSelectMode: boolean): Promise<boolean> {
    if (!this.isAvailable && isBlockSelectMode) return false;
    if (isBlockSelectMode && this.isEditMode) {
      const isLeft = await this.editModeSet(false);
      if (!isLeft) return false;
    }
    // back to reading: the reading compiles put off are done first (editModeSet)
    if (!isBlockSelectMode && this.isBlockSelectMode) await this.sourceStore.refreshDeferredFlush?.();
    runInAction(() => {
      this.isBlockSelectMode = isBlockSelectMode;
    });
    return true;
  }

  // 'click':  a click anywhere on the block, as well as the Edit button (the default)
  // 'button': the Edit button of the block toolbar only
  get blockEnterMode(): 'button' | 'click' {
    return this.configStore.valueGlobalGet('EditBlockEnterMode') === 'button' ? 'button' : 'click';
  }

  // ---------- the state of a document, for its components ----------
  // (doc_page_impl_mdx_comp.md#the-state-of-the-document)

  // what a component is told of the document it is in (config.docState): read through getters,
  // so an observer re-renders when the document changes mode. the same object for a document
  // across renders. a component asks it before showing what changes data: in reading mode a
  // block shows its content read-only, whatever it could write
  docStateServiceGet(path: string): DocStateService {
    let service = this.docStateServiceByPath.get(path);
    if (!service) {
      const store = this;
      service = Object.freeze({
        path,
        get mode() { return store.docModeGet(path); },
        get isEditing() { return store.docModeGet(path) === 'edit'; },
        get isEditAvailable() { return store.docIsEditable(path); },
        get editReason() { return store.docEditReasonGet(path); },
      });
      this.docStateServiceByPath.set(path, service);
    }
    return service;
  }

  // the mode of a document: 'edit' or 'select' while the page is in that mode and the document
  // can be edited, 'read' otherwise (a built page, a server gone, a document of no file)
  docModeGet(path: string): DocMode {
    if (!this.docIsEditable(path)) return 'read';
    if (this.isEditMode) return 'edit';
    if (this.isBlockSelectMode) return 'select';
    return 'read';
  }

  // why the document is not in edit mode ('' when it is), for the title of a control left out of reading
  docEditReasonGet(path: string): string {
    if (this.docModeGet(path) === 'edit') return '';
    if (!this.isAvailable) return this.envStore.reasonGet?.('edit') || 'this page cannot be edited';
    if (!this.docIsEditable(path)) return 'this document has no file the page can write';
    return 'the document is in reading mode: switch Edit on to change it';
  }

  // an md/mdx file of the collected source. inline items, component panels
  // and synthesized source-file pages have no file of their own.
  // one value per path (keyed computed): every code block and component of a
  // page asks it, and the map of the entries it reads is new with every file
  // written; they are drawn again only when the answer changes
  docIsEditable(path: string): boolean {
    return this.keyedGet(`docIsEditable\u0000${path}`, () => this.docIsEditableDerive(path));
  }

  private docIsEditableDerive(path: string): boolean {
    if (!this.isAvailable || !path) return false;
    // a document embedded in a block of another one: as its host
    const embed = embedPathParse(path);
    if (embed) return this.docIsEditable(embed.hostPath);
    // a document held by a component: as its holder says
    if (heldPathParse(path)) return this.heldDocByPath[path]?.writeReason === '';
    if (this.sourceStore.pathReadOnlyReasonGet(path) !== '') return false;
    const entry = this.sourceStore.entryByInternalPath.get(path);
    return Boolean(entry) && (entry.ext === 'md' || entry.ext === 'mdx');
  }

  // ---------- source and compiled edit body ----------

  docEditGet(path: string): EditDocState | undefined {
    return this.docEditByPath[path];
  }

  // the state DocPageView renders instead of the reading body: the compiled
  // edit body, or the compile error so the document can still be repaired.
  // the block selection mode selects the blocks of the same body.
  docEditActiveGet(path: string): EditDocState | undefined {
    if (!(this.isEditMode || this.isBlockSelectMode) || !this.docIsEditable(path)) return undefined;
    return this.docEditByPath[path];
  }

  // true while a newer source is being compiled
  docEditIsStale(path: string): boolean {
    const state = this.docEditByPath[path];
    const source = this.sourceByPath[path];
    return Boolean(state && source?.hash && state.hash !== source.hash);
  }

  blockCountGet(path: string): number {
    return this.docEditByPath[path]?.model?.blockList.length ?? 0;
  }

  // reads the file from disk and compiles it when its text changed
  async docEditEnsure(path: string): Promise<void> {
    if (!this.api) return;
    if (embedPathParse(path)) {
      await this.embedEnsure(path);
      return;
    }
    if (heldPathParse(path)) {
      await this.heldEnsure(path);
      return;
    }
    const sourceKnown = this.sourceByPath[path];
    if (!sourceKnown) {
      runInAction(() => {
        this.sourceByPath[path] = { status: 'loading' };
      });
    }
    const result = await this.api.sourceRead(path);
    if (result.code !== 0) {
      runInAction(() => {
        this.sourceByPath[path] = { status: 'error', message: result.message };
      });
      return;
    }
    this.historySummaryAccept(path, result.data.history);
    await this.sourceAccept(path, result.data.text, result.data.hash);
  }

  // new text of a document, from a read or from an applied edit. resolves
  // when the edit body of this text is compiled.
  private sourceAccept(path: string, textRaw: string, hash: string): Promise<void> {
    const text = String(textRaw).replace(/\r\n/g, '\n');
    const sourceKnown = this.sourceByPath[path];
    const isChanged = sourceKnown?.hash !== hash;
    runInAction(() => {
      this.sourceByPath[path] = { status: 'done', text, hash };
      if (isChanged && this.session?.path === path && this.session.status !== 'submitting') {
        // the lines the session was about to replace moved
        this.session = undefined;
      }
      if (isChanged && this.deleteConfirm?.path === path && this.deleteConfirm.status !== 'submitting') {
        this.deleteConfirm = undefined;
      }
      if (isChanged && this.insertMenu?.path === path && this.insertMenu.status !== 'submitting') {
        this.insertMenu = undefined;
      }
      if (isChanged && this.blockMove?.path === path && this.blockMove.status !== 'submitting') {
        this.blockMove = undefined;
      }
      // the block a confirmation names may be another one now
      if (isChanged && this.blockAssetMove?.path === path && this.blockAssetMove.status === 'confirming') {
        this.blockAssetMove = undefined;
      }
      if (isChanged && this.blockModeMenu?.path === path) this.blockModeMenu = undefined;
    });
    const stateCompiled = this.docEditByPath[path];
    if (stateCompiled?.hash === hash) {
      runInAction(() => {
        if (this.blockTextPending?.path === path) this.blockTextPending = undefined;
      });
      return Promise.resolve();
    }
    const compilePending = this.compilePendingByPath[path];
    if (compilePending?.hash === hash) return compilePending.promise;
    const promise = this.docEditCompile(path, text, hash);
    this.compilePendingByPath[path] = { hash, promise };
    return promise;
  }

  private async docEditCompile(path: string, text: string, hash: string): Promise<void> {
    // an embedded (or held) document is written in the dialect of its host
    const entry = this.sourceStore.entryByInternalPath.get(docHostPathGet(path));
    const format = entry?.ext === 'mdx' ? 'mdx' : 'md';
    const compileConfig = this.sourceStore.compileConfig ?? {};
    let blockListCompiled: any[] = [];
    let stateNext: EditDocState;
    try {
      const compiled = await compileDoc({
        source: text,
        internalPath: path,
        format,
        config: {
          ...compileConfig,
          // the content of a block made when the block is drawn, not on every write
          recmaPlugins: [...(compileConfig.recmaPlugins ?? []), recmaEditBlockChildrenLazy],
          remarkPluginsFirst: [
            ...(compileConfig.remarkPluginsFirst ?? []),
            // the frontmatter is not in what the plugin parses: it is part of every block key
            [remarkEditBlock, { docKey: textHashShort(/^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(text)?.[0] ?? ''), onBlockList: (blockList: any[]) => { blockListCompiled = blockList; } }],
          ],
        },
      });
      const model = editDocModelBuild({ source: text, blockListCompiled, format });
      // the table of contents kept when its entries are the same: the toc of
      // the page is drawn again for a new list only
      const tocPrevious = this.docEditByPath[path]?.toc;
      const tocNext = Array.isArray(compiled.toc) ? compiled.toc : [];
      const toc = tocPrevious && tocListIsSame(tocPrevious, tocNext) ? tocPrevious : tocNext;
      stateNext = {
        status: 'done',
        hash,
        model,
        Body: compiled.Body,
        toc,
        titleFrontmatter: compiled.titleFrontmatter,
        description: compiled.description,
        isContentEmpty: model.blockList.length === 0,
        isSourceFile: false,
      };
    } catch (error: any) {
      stateNext = { status: 'error', hash, message: String(error?.message ?? error) };
    }
    runInAction(() => {
      // a newer text is already compiling; its result replaces this one
      if (this.compilePendingByPath[path]?.hash !== hash) return;
      delete this.compilePendingByPath[path];
      // the view modes picked for the blocks are kept by block index; when
      // the new text has another number of blocks the indices name other
      // blocks, so the picks of this document are dropped
      const blockCountBefore = this.docEditByPath[path]?.model?.blockList.length;
      const blockCountNext = stateNext.model?.blockList.length;
      if (blockCountBefore !== undefined && blockCountBefore !== blockCountNext) this.blockViewModeClearForPath(path);
      this.docEditByPath[path] = stateNext;
      if (this.blockTextPending?.path === path) this.blockTextPending = undefined;
    });
  }

  // text to show for a block while the document is compiled again after a save
  blockTextPendingGet(path: string, blockIndex: number): string | undefined {
    const pending = this.blockTextPending;
    if (!pending || pending.path !== path || pending.blockIndex !== blockIndex) return undefined;
    return pending.text;
  }

  // after a conflict: drop the open edit and read the file again
  async sourceReload(path: string): Promise<void> {
    runInAction(() => {
      if (this.session?.path === path && this.session.status !== 'submitting') this.session = undefined;
      if (this.deleteConfirm?.path === path) this.deleteConfirm = undefined;
      if (this.insertMenu?.path === path) this.insertMenu = undefined;
      if (this.blockModeMenu?.path === path) this.blockModeMenu = undefined;
      if (this.blockAssetMove?.path === path) this.blockAssetMoveClear();
    });
    await this.docEditEnsure(path);
  }

  // ---------- operations on the file ----------

  // the one path every change of a document takes: the operation is sent
  // with the hash of the text it was built on, the new text is accepted and
  // compiled, and the server records the change in the history of the
  // document (doc_page_impl_edit_history.md).
  //   operation        one line operation, or a list built on the same text
  //                    (applied together)
  //   messageFailure   what a failure other than a conflict is reported as
  //   onApplied        state to settle once the file is written, before the
  //                    new text is accepted (compiling it takes a moment)
  //   history          what the write is, for its entry in the history of the
  //                    document (EditHistoryMeta); the label is made from the
  //                    operation when absent
  //   stateRemapList   how the marker lines of blocks move, when the
  //                    operation alone does not say (a swap of two blocks);
  //                    else it is derived from the operation (lineShiftListGet).
  //                    the component state service layer re-keys the states
  //                    of the moved lines before the new text is compiled, so
  //                    the body rendered from it finds them under the new lines
  //   filePathDeleteList  source files deleted on the server with the write
  //                    (a block deletion with the files its component
  //                    offered); empty for every other write
  private async operationApply(
    path: string,
    operation: any,
    { messageFailure, onApplied, history, stateRemapList, filePathDeleteList = [] }: {
      messageFailure: string;
      onApplied?: () => void;
      history?: EditHistoryMeta;
      stateRemapList?: { lineFrom: number; lineTo: number | undefined }[];
      filePathDeleteList?: string[];
    },
  ): Promise<EditResult> {
    if (!this.api) return { code: -1, message: 'The edit api is not available.' };
    const source = this.sourceByPath[path];
    if (source?.status !== 'done' || !source.hash) {
      return { code: -1, message: 'The document source is not loaded.' };
    }
    // a block this write replaces is drawn by its new text until the document
    // is compiled again (blockTextPending): its compile starts with the write
    if (this.blockTextPrepare) {
      for (const one of Array.isArray(operation) ? operation : [operation]) {
        if (one?.action === 'replaceLines' && typeof one.text === 'string') this.blockTextPrepare(path, one.text);
      }
    }
    const historyMeta: EditHistoryMeta = { ...history, label: history?.label || this.historyLabelDerive(path, operation) };
    if (embedPathParse(path)) return this.embedOperationApply(path, operation, { messageFailure, onApplied, stateRemapList, history: historyMeta });
    if (heldPathParse(path)) return this.heldOperationApply(path, operation, { onApplied, stateRemapList, label: historyMeta.label });
    const result = await this.api.sourceApply(path, source.hash, operation, filePathDeleteList, historyMeta);
    if (result.code !== 0) {
      return { code: result.code, message: result.code === -2 ? messageConflict : result.message || messageFailure };
    }
    this.historySummaryAccept(path, result.data.history);
    if (this.compStateStore) {
      if (stateRemapList) {
        this.compStateStore.docLineRemap(path, stateRemapList);
      } else {
        const frontmatterLineEnd = this.docEditByPath[path]?.model?.frontmatter?.lineEnd ?? 0;
        this.compStateStore.docLineShift(path, lineShiftListGet(operation, frontmatterLineEnd));
      }
    }
    if (onApplied) runInAction(onApplied);
    await this.sourceAccept(path, result.data.text, result.data.hash);
    return { code: 0, data: result.data, message: '' };
  }

  // ---------- history (doc_page_impl_edit_history.md) ----------

  // the summary of the history of a document the server answered with a read,
  // a write or a step
  historySummaryAccept(path: string, summary: EditHistorySummary | undefined) {
    if (!summary || !Array.isArray(summary.entryList)) return;
    runInAction(() => {
      this.historySummaryByPath[path] = summary;
    });
  }

  // what an undo button says of a write that did not say it itself: what the
  // operation did, to which block
  historyLabelDerive(path: string, operation: any): string {
    if (Array.isArray(operation)) return operation.length > 1 ? 'Change blocks' : this.historyLabelDerive(path, operation[0]);
    const model = this.docEditByPath[path]?.model;
    const block = operation?.lineStart !== undefined
      ? model?.blockList.find((one: any) => one.lineStart <= operation.lineStart && operation.lineStart <= one.lineEnd)
      : undefined;
    const blockName = block ? historyBlockNameGet(block) : 'block';
    if (operation?.action === 'replaceLines') return `Edit ${blockName}`;
    if (operation?.action === 'insertLines') return 'Insert block';
    if (operation?.action === 'deleteLines') return `Delete ${blockName}`;
    if (operation?.action === 'replaceAll') return 'Edit the source';
    return 'Edit';
  }

  // an entry of the history of a document undone or redone by the server
  // (the one named, else the one the document's undo / redo takes): the open
  // session is left first (saved), and the texts the server wrote are taken as
  // those of any write: accepted and compiled, the states of the blocks
  // following their lines, the documents embedded in them read again.
  // answers { entry, fileList: [{ internalPath, textBefore, text }] }
  async historyStepApply(path: string, direction: 'undo' | 'redo', entryId = ''): Promise<EditResult> {
    if (!this.api) return { code: -1, message: 'The edit api is not available.' };
    const isLeft = await this.sessionLeave();
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    if (this.isSubmitting) return { code: -1, message: 'A change is being written.' };
    const result = await this.api.historyStep(path, direction, entryId);
    if (result.code !== 0) return { code: result.code, message: result.message || `Nothing was ${direction === 'undo' ? 'undone' : 'redone'}.` };
    for (const [pathOne, summary] of Object.entries(result.data.historyByPath ?? {})) this.historySummaryAccept(pathOne, summary as EditHistorySummary);
    const fileList: { internalPath: string; textBefore: string; text: string; hash: string }[] = result.data.fileList ?? [];
    await Promise.all(fileList.map(async (file) => {
      const source = this.sourceByPath[file.internalPath];
      if (!source) return;
      if (this.compStateStore && source.text !== undefined) {
        const frontmatterLineEnd = this.docEditByPath[file.internalPath]?.model?.frontmatter?.lineEnd ?? 0;
        this.compStateStore.docLineShift(file.internalPath, lineShiftListGet(textChangeOperationListGet(source.text, String(file.text).replace(/\r\n/g, '\n')), frontmatterLineEnd));
      }
      await this.sourceAccept(file.internalPath, file.text, file.hash);
    }));
    // the documents embedded in a host written now are read from it again
    const hostSet = new Set(fileList.map((file) => file.internalPath));
    const embedPathList = Object.keys(this.sourceByPath).filter((one) => {
      const embed = embedPathParse(one);
      return embed !== undefined && embed !== null && hostSet.has(embed.hostPath);
    });
    await Promise.all(embedPathList.map((one) => this.embedEnsure(one)));
    if (fileList.length > 0) void this.assetStore?.usageNotify(fileList.map((file) => ({ type: 'docChange', docPath: file.internalPath })));
    return { code: 0, message: '', data: { entry: result.data.entry, fileList } };
  }

  // the history of a document forgotten by the server
  async historyClear(path: string): Promise<EditResult> {
    if (!this.api) return { code: -1, message: 'The edit api is not available.' };
    const result = await this.api.historyClear(path);
    if (result.code === 0) this.historySummaryAccept(path, result.data);
    return result.code === 0 ? { code: 0, message: '', data: result.data } : { code: result.code, message: result.message };
  }

  // the history of a document read from the server (another tab may have written)
  async historyRead(path: string): Promise<EditResult> {
    if (!this.api) return { code: -1, message: 'The edit api is not available.' };
    const result = await this.api.historyGet(path);
    if (result.code === 0) this.historySummaryAccept(path, result.data);
    return result.code === 0 ? { code: 0, message: '', data: result.data } : { code: result.code, message: result.message };
  }

  // ---------- sessions ----------

  sessionIs(path: string, type: EditSessionType, blockIndex?: number): boolean {
    const session = this.session;
    if (!session || session.path !== path || session.type !== type) return false;
    return blockIndex === undefined || session.blockIndex === blockIndex;
  }

  // the session is on this item of this list block
  sessionItemIs(path: string, blockIndex: number, itemPath: string): boolean {
    return this.sessionIs(path, 'item', blockIndex) && this.session!.itemPath === itemPath;
  }

  get isSessionOpen(): boolean {
    return this.session !== undefined;
  }

  get isSubmitting(): boolean {
    return this.session?.status === 'submitting'
      || this.insertMenu?.status === 'submitting'
      || this.deleteConfirm?.status === 'submitting'
      || this.blockMove?.status === 'submitting'
      || this.blockAssetMove?.status === 'submitting'
      || this.sidePanelText?.status === 'submitting';
  }

  // opens the block in one of its edit modes (blockEditModeListGet): the
  // requested one, else the default. a read-only block, or a mode the block
  // does not have, opens nothing. the same block already open in another
  // mode is left (saved) and opened again in the requested one.
  async sessionBlockStart(
    path: string,
    blockIndex: number,
    options: { isCreated?: boolean; selectionInitial?: EditSelectionInitial; editModeId?: string } = {},
  ): Promise<boolean> {
    const modeList = this.blockEditModeListGet(path, blockIndex);
    const editModeId = options.editModeId ?? modeList.find((mode) => mode.isDefault)?.id;
    const mode = modeList.find((modeOne) => modeOne.id === editModeId);
    if (!mode || mode.isDisabled) return false;
    if (this.sessionIs(path, 'block', blockIndex) && this.session?.editModeId === editModeId) return true;
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return false;
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    if (!block) return false;
    // a paragraph typed as its source: its atoms of a kind are chips of the text
    const blockAtom = block.kind === 'paragraph' && mode.id === COMP_EDIT_MODE_SOURCE_ID
      ? itemAtomModelBuild(block.text, { atomKindList: Object.values(this.atomKindByName) })
      : undefined;
    let selectionInitial: EditSelectionInitial = options.selectionInitial ?? 'end';
    if (blockAtom && typeof selectionInitial === 'object' && selectionInitial.type === 'offset') {
      selectionInitial = { type: 'offset', offset: itemAtomOffsetDisplayGet(blockAtom, selectionInitial.offset) };
    }
    this.sessionStart({
      type: 'block',
      path,
      blockIndex,
      textInitial: blockAtom ? blockAtom.display : block.text,
      isCreated: options.isCreated === true,
      editModeId: mode.id,
      selectionInitial,
      ...(blockAtom ? { blockAtom } : {}),
    });
    return true;
  }

  // opens one item of a list block: its own text, without its marker and its
  // indentation, is what the author edits (lib/doc-edit-list.js). the item
  // keeps its place and what is under it.
  async sessionItemStart(
    path: string,
    blockIndex: number,
    itemPath: string,
    options: { isCreated?: boolean; selectionInitial?: EditSelectionInitial; textDraft?: string; partIndex?: number } = {},
  ): Promise<boolean> {
    const isPartSame = options.partIndex === undefined ? !this.session?.itemPart : this.session?.itemPart?.index === options.partIndex;
    if (this.sessionItemIs(path, blockIndex, itemPath) && isPartSame) return true;
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return false;
    const list = this.docEditByPath[path]?.model?.blockList[blockIndex]?.list;
    if (!list || !listItemGet(list, itemPath)) return false;
    const textOwn = listItemTextGet(list, itemPath);
    // entered on its first or last line (from the row above or below) where
    // that line is a block among the text: the caret goes into its lines
    let partIndex = options.partIndex;
    const selectionLine: any = options.selectionInitial;
    if (partIndex === undefined && selectionLine?.type === 'line') {
      const model = this.itemAtomModelGet(path, textOwn);
      const display = String(model?.display ?? '').trim();
      const charEdge = selectionLine.line === 'first' ? display[0] : display[display.length - 1];
      const atomEdge = model?.atomList.find((atom: any) => atom.char === charEdge);
      if (atomEdge?.kind === 'block') partIndex = model.atomList.indexOf(atomEdge);
    }
    // a part: the lines of one code block among the text, edited where they are drawn
    const part = partIndex === undefined ? undefined : itemPartGet(textOwn, partIndex);
    if (part && this.itemAtomModelGet(path, textOwn)?.atomList[part.index]?.kind === 'block') {
      this.sessionStart({
        type: 'item',
        path,
        blockIndex,
        itemPath,
        itemFormat: 'block',
        itemBlockInfo: part.info,
        itemPart: { index: part.index },
        textInitial: part.textInner,
        isCreated: options.isCreated === true,
        editModeId: COMP_EDIT_MODE_SOURCE_ID,
        selectionInitial: options.selectionInitial ?? 'end',
      });
      if (options.textDraft !== undefined && this.session) this.session.textDraft = options.textDraft;
      return true;
    }
    // the code blocks drawn as icons are chips of the text, typed around
    // (doc_page_impl_edit_structure.md#code-blocks-in-the-text-of-an-item); an item
    // that is one other fenced block is edited as the lines inside it
    const itemAtom = this.itemAtomModelGet(path, textOwn);
    const blockFormat = itemAtom ? undefined : itemBlockFormatGet(textOwn);
    let selectionInitial: EditSelectionInitial = options.selectionInitial ?? 'end';
    // a part that is no block to edit as its lines (an icon, the lines of an
    // item of the store): the text of the item, the caret after its chip
    if (options.partIndex !== undefined && itemAtom?.atomList[options.partIndex]) {
      selectionInitial = { type: 'offset', offset: itemAtom.atomList[options.partIndex].displayIndex + 1 };
    }
    if (typeof selectionInitial === 'object' && selectionInitial.type === 'offset' && selectionInitial.isSource && itemAtom) {
      selectionInitial = { type: 'offset', offset: itemAtomOffsetDisplayGet(itemAtom, selectionInitial.offset) };
    }
    this.sessionStart({
      type: 'item',
      path,
      blockIndex,
      itemPath,
      itemFormat: blockFormat ? 'block' : undefined,
      itemBlockInfo: blockFormat?.info,
      itemAtom,
      textInitial: itemAtom ? itemAtom.display : blockFormat ? blockFormat.textInner : textOwn,
      isCreated: options.isCreated === true,
      editModeId: COMP_EDIT_MODE_SOURCE_ID,
      selectionInitial,
    });
    // a text typed before the item was opened (a draft carried over an edit
    // of the list) is the draft the session starts with
    if (options.textDraft !== undefined && this.session) this.session.textDraft = options.textDraft;
    return true;
  }

  // the own text of the item of the open session as a save would write it:
  // the draft, inside its fences for a text block (itemTextWrite: a text
  // block of text that is down to one line is a plain line)
  sessionItemTextGet(): string {
    const session = this.session;
    if (!session || session.type !== 'item') return '';
    return this.sessionItemTextWrite(session, session.textDraft.replace(/\r\n/g, '\n'));
  }

  // the own text of the item of a session for the text typed: inside its
  // fences for a text block (a text block of text down to one line is a plain
  // line), the blocks of its atoms written back for an item with chips, the
  // lines of its part written into the text of the item as it is
  sessionItemTextWrite(session: EditSession, text: string): string {
    if (session.itemPart) {
      const list = this.docEditByPath[session.path]?.model?.blockList[session.blockIndex]?.list;
      const textOwn = list ? listItemTextGet(list, String(session.itemPath)) : '';
      return itemPartTextWrite(textOwn, session.itemPart.index, text)?.text ?? textOwn;
    }
    if (session.itemAtom) return itemAtomTextBuild(text, session.itemAtom);
    return session.itemFormat === 'block' ? itemTextWrite(text, session.itemBlockInfo ?? '') : text;
  }

  // the atoms of the own text of an item (lib/doc-edit-item-atom.js): its code
  // blocks, icons in the line and blocks of a line of their own, the view of
  // each resolved as the page draws it (the view written in it, else the
  // config of the document for its place); a block of Code reading an item is
  // labeled by the language of that item
  itemAtomModelGet(path: string, textOwn: string): any {
    return itemAtomModelBuild(textOwn, {
      atomKindList: Object.values(this.atomKindByName),
      iconAlign: this.configStore?.valueDocGet?.(path, 'CodeBlockIconAlign') === 'top' ? 'top' : 'bottom',
      viewResolve: ({ viewAuthored, place }: { viewAuthored: string; place: string }) => {
        if (CODE_VIEW_LIST.includes(viewAuthored)) return viewAuthored;
        const viewConfig = this.configStore?.valueDocGet?.(path, codeViewConfigKeyGet(place));
        return CODE_VIEW_LIST.includes(viewConfig) ? viewConfig : CODE_VIEW_LIST[0];
      },
      labelResolve: (block: any) => {
        const reference = assetRefParse(block.raw);
        if (reference.message || !this.assetStore) return '';
        const itemId = this.assetStore.refItemIdGet(reference);
        return itemId ? String(this.assetStore.itemGet(reference.store, itemId)?.lang ?? '') : '';
      },
    });
  }

  // the open session ends without a write: its draft is not saved, and a
  // thing it created stays. for an edit of the structure that takes the
  // draft into its own write (doc_page_impl_edit_structure.md#the-keys-of-an-item)
  sessionDiscard() {
    if (!this.session || this.session.status === 'submitting' || this.leavePromise) return false;
    this.session = undefined;
    return true;
  }

  // a failure said in the open session, which stays open with its draft
  sessionMessageSet(message: string) {
    this.sessionFail(message);
  }

  // ---------- view modes and edit modes of a block ----------
  // what a block can be shown as and edited as comes from the component's
  // definition (comp-expose.js); a block without a component is shown one
  // way and edited as source (doc_page_impl_mdx_comp.md#view-modes-and-edit-modes)

  // the registry definition of a component block; undefined for other blocks
  private blockDefinitionGet(path: string, blockIndex: number): any {
    const component = this.docEditByPath[path]?.model?.blockList[blockIndex]?.component;
    if (!component) return undefined;
    const compId = compIdResolve(this.sourceStore.configDoc, String(component.compName ?? ''));
    return compDefinitionNormalize(compDefinitionGet(this.docStore.compById, compId));
  }

  // a component that declares itself read-only: nothing of the block can
  // be edited from the page, so no edit mode exists for it
  blockIsReadOnly(path: string, blockIndex: number): boolean {
    const definition = this.blockDefinitionGet(path, blockIndex);
    return Boolean(definition) && compMetaGet(definition).isReadOnly;
  }

  // a component that is entered only through an explicit control (the
  // toolbar's Edit button, the mode menu): a click on the block or a focus
  // shift from its neighbor does not open it, whatever EditBlockEnterMode is
  blockIsEditEnterButtonOnly(path: string, blockIndex: number): boolean {
    const definition = this.blockDefinitionGet(path, blockIndex);
    return Boolean(definition) && compMetaGet(definition).isEditEnterButtonOnly;
  }

  blockViewModeListGet(path: string, blockIndex: number): EditModeEntry[] {
    const definition = this.blockDefinitionGet(path, blockIndex);
    return compViewModeListGet(definition).map((mode) => ({ ...mode, isDisabled: false, disabledReason: '' }));
  }

  // the view mode a reader picked for the block; undefined means the
  // component's default (RegisteredComp resolves it)
  blockViewModeGet(path: string, blockIndex: number): string | undefined {
    return this.blockViewModeById[blockViewModeKeyBuild(path, blockIndex)];
  }

  blockViewModeSet(path: string, blockIndex: number, viewModeId: string): boolean {
    const isKnown = this.blockViewModeListGet(path, blockIndex).some((mode) => mode.id === viewModeId);
    if (!isKnown) return false;
    this.blockViewModeById[blockViewModeKeyBuild(path, blockIndex)] = viewModeId;
    return true;
  }

  private blockViewModeClearForPath(path: string) {
    for (const key of Object.keys(this.blockViewModeById)) {
      if (key.startsWith(`${path}#`)) delete this.blockViewModeById[key];
    }
  }

  // the edit modes of the block, for the mode menu and for opening it. a
  // component block: what its component exposes, with the built-in source
  // mode (comp-expose.js); when its data is a reference into the asset
  // store, only the source mode can be entered, since the component's
  // editor would edit the asset's text and not the lines of this block
  // (doc_page_impl_asset.md#edit-mode). any other block: the source mode.
  // a component declared isAssetOnly is the other way round
  // (blockEditModeAssetOnlyListGet), and so is the reference of a component
  // declared isEditAssetAccepted: its modes edit the referenced data.
  blockEditModeListGet(path: string, blockIndex: number): EditModeEntry[] {
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    if (!block) return [];
    if (!block.component) return [{ ...compEditModeSource, isDefault: true, isDisabled: false, disabledReason: '' }];
    const definition = this.blockDefinitionGet(path, blockIndex);
    const isAssetRef = assetRefLangIs(block.component.lang);
    const modeList = compEditModeListGet(definition);
    const meta = compMetaGet(definition);
    if (meta.isAssetOnly || (meta.isEditAssetAccepted && isAssetRef)) return this.blockEditModeAssetOnlyListGet(block, definition, modeList);
    if (!isAssetRef) return modeList.map((mode) => ({ ...mode, isDisabled: false, disabledReason: '' }));
    const isSourceListed = modeList.some((mode) => mode.id === COMP_EDIT_MODE_SOURCE_ID);
    const modeListAsset = modeList.map((mode) => ({
      ...mode,
      isDefault: mode.id === COMP_EDIT_MODE_SOURCE_ID,
      isDisabled: mode.id !== COMP_EDIT_MODE_SOURCE_ID,
      disabledReason: mode.id !== COMP_EDIT_MODE_SOURCE_ID ? 'the data is in the asset service layer; edit it through the asset panel' : '',
    }));
    if (!isSourceListed && !compMetaGet(definition).isReadOnly) {
      modeListAsset.push({ ...compEditModeSource, isDefault: true, isDisabled: false, disabledReason: '' });
    }
    return modeListAsset;
  }

  // the edit modes of a block of an isAssetOnly component, or of the asset
  // reference of an isEditAssetAccepted one
  // (doc_page_impl_edit.md#asset-only-components): its data is only ever in
  // the asset service layer, so the component's own modes edit the referenced asset
  // (the session's assetDraft) and are what the block opens in. the source
  // mode, when the component accepts it, is kept for the lines of the
  // block. a block with the data written inline cannot be edited in the
  // component's modes until "to asset" moved the data; a reference pinned to
  // a version other than the head cannot, since a save writes the head.
  private blockEditModeAssetOnlyListGet(block: any, definition: any, modeList: any[]): EditModeEntry[] {
    let disabledReason = '';
    if (!assetRefLangIs(block.component.lang)) {
      disabledReason = 'the data must be in the asset service layer; move it there with "to asset" first';
    } else {
      const reference = assetRefParse(block.component.raw);
      if (reference.message) disabledReason = reference.message;
      else if (reference.versionId !== 'head') disabledReason = `the reference reads version ${reference.versionId}, not the head; a save writes the head`;
      else if (!this.assetStore?.isWritable) disabledReason = this.assetWriteUnavailableReasonGet();
    }
    return modeList.map((mode) => {
      const isSource = mode.id === COMP_EDIT_MODE_SOURCE_ID;
      return {
        ...mode,
        isDisabled: !isSource && Boolean(disabledReason),
        disabledReason: isSource ? '' : disabledReason,
      };
    });
  }

  // why the asset service layer cannot be written now: no store, a failed status
  // request, a read-only snapshot (DocAssetStore.writeUnavailableReason)
  private assetWriteUnavailableReasonGet(): string {
    return this.assetStore ? this.assetStore.writeUnavailableReason : 'The page has no asset service layer.';
  }

  // the mode menu is offered where there is something to choose: a
  // component block with more than one view mode or more than one edit mode
  blockModeMenuIsAvailable(path: string, blockIndex: number): boolean {
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    // a code block: its view is chosen from the menu and written into it
    if (this.blockCodeViewGet(path, blockIndex)) return true;
    if (!block?.component) return false;
    return this.blockViewModeListGet(path, blockIndex).length > 1 || this.blockEditModeListGet(path, blockIndex).length > 1;
  }

  blockModeMenuIs(path: string, blockIndex: number): boolean {
    return this.blockModeMenu?.path === path && this.blockModeMenu.blockIndex === blockIndex;
  }

  blockModeMenuOpen(path: string, blockIndex: number) {
    this.blockModeMenu = { path, blockIndex };
  }

  blockModeMenuClose() {
    this.blockModeMenu = undefined;
  }

  // the leave before an action that names a block or border index of
  // `path`. when the saved draft changed the number of blocks (a paragraph
  // split in two, a block removed), the indices the action was started with
  // no longer mean the same blocks; the action is dropped and nothing opens.
  async sessionLeaveForIndexAction(path: string): Promise<boolean> {
    const isSessionOpen = this.session !== undefined;
    const blockCountBefore = this.blockCountGet(path);
    const isLeft = await this.sessionLeave();
    if (!isLeft) return false;
    if (!isSessionOpen) return true;
    return this.blockCountGet(path) === blockCountBefore;
  }

  async sessionFrontmatterStart(path: string): Promise<boolean> {
    if (this.sessionIs(path, 'frontmatter')) return true;
    const isLeft = await this.sessionLeave();
    if (!isLeft) return false;
    const frontmatter = this.docEditByPath[path]?.model?.frontmatter;
    if (!frontmatter) return false;
    this.sessionStart({
      type: 'frontmatter',
      path,
      blockIndex: -1,
      textInitial: frontmatter.text,
      isCreated: false,
      editModeId: COMP_EDIT_MODE_SOURCE_ID,
      selectionInitial: 'all',
    });
    return true;
  }

  // the whole file, used when the document does not compile
  async sessionDocumentStart(path: string): Promise<boolean> {
    if (this.sessionIs(path, 'document')) return true;
    const isLeft = await this.sessionLeave();
    if (!isLeft) return false;
    const source = this.sourceByPath[path];
    if (source?.status !== 'done') return false;
    this.sessionStart({
      type: 'document',
      path,
      blockIndex: -1,
      textInitial: source.text ?? '',
      isCreated: false,
      editModeId: COMP_EDIT_MODE_SOURCE_ID,
      selectionInitial: 'all',
    });
    return true;
  }

  private sessionStart(
    sessionPartial: Pick<EditSession, 'type' | 'path' | 'blockIndex' | 'textInitial' | 'isCreated' | 'editModeId' | 'selectionInitial'>
      & Pick<Partial<EditSession>, 'itemPath' | 'itemFormat' | 'itemBlockInfo' | 'itemAtom' | 'itemPart' | 'blockAtom'>,
  ) {
    runInAction(() => {
      this.insertMenu = undefined;
      this.deleteConfirm = undefined;
      this.blockModeMenu = undefined;
      this.blockMoveClear();
      this.blockAssetMoveClear();
      this.session = {
        ...sessionPartial,
        textDraft: sessionPartial.textInitial,
        draftVersion: 0,
        status: 'editing',
        message: '',
      };
    });
  }

  // the kinds of atoms of the page again (DocPageMdx config.atomKindById
  // changed): texts opened from now on have their atoms
  replaceAtomKindByName(atomKindByName: Record<string, any>) {
    this.atomKindByName = atomKindByName ?? {};
  }

  // the value of an atom of a kind typed in its field (and how its kind
  // writes it): its atom stands for it now
  sessionAtomValueSet(char: string, value: string, source: string): EditResult {
    const session = this.session;
    const model = session?.type === 'item' ? session.itemAtom : session?.blockAtom;
    if (!session || session.status === 'submitting' || !itemAtomValueSet(model, char, value, source)) {
      return { code: -1, message: 'no atom of the text has that character' };
    }
    return { code: 0, message: '' };
  }

  // a new atom of a kind at a place of the text typed (a slash action, the
  // formula of /math): an atom of the text of the session (a paragraph, the
  // text of an item; not the lines of a block), the surface drawn again with
  // its chip, whose field opens. data: { atomKind, isRow, offset, text } (text:
  // the text typed, the slash text gone from it). in a paragraph, an atom of
  // its own lines is written as a block of its own (sessionSubmit: pieceGap)
  sessionAtomAdd(data: any): EditResult {
    const session = this.session;
    if (!session || session.status === 'submitting') return { code: -1, message: 'no edit session is open' };
    const atomKind = this.atomKindByName[String(data?.atomKind ?? '')];
    if (!atomKind) return { code: -1, message: `no atom kind ${String(data?.atomKind ?? '')} on this page` };
    const isItem = session.type === 'item';
    const isParagraph = session.type === 'block' && this.docEditByPath[session.path]?.model?.blockList[session.blockIndex]?.kind === 'paragraph';
    if ((!isItem && !isParagraph) || session.itemFormat === 'block') return { code: -1, message: 'this goes into a text: a paragraph, or the text of a list item' };
    const isRow = data?.isRow === true;
    const text = typeof data?.text === 'string' ? data.text : session.textDraft;
    const offset = Math.max(0, Math.min(text.length, Number(data?.offset) || 0));
    const { model, atom } = itemAtomKindAdd(isItem ? session.itemAtom : session.blockAtom, atomKind.name, { isRow, display: text, label: atomKind.label });
    if (isItem) session.itemAtom = model;
    else session.blockAtom = model;
    session.textDraft = text.slice(0, offset) + atom.char + text.slice(offset);
    session.draftVersion += 1;
    session.atomOpenRequest = { char: atom.char, version: (session.atomOpenRequest?.version ?? 0) + 1 };
    return { code: 0, message: '', data: { char: atom.char } };
  }

  // the current draft; the editing surface already shows it
  sessionDraftSet(text: string) {
    if (!this.session || this.session.status === 'submitting') return;
    this.session.textDraft = text;
    if (this.session.status === 'error') {
      this.session.status = 'editing';
      this.session.message = '';
    }
  }

  // a draft event of the open block session is about asset data when the
  // component rendered the data of a reference (event.source.asset) in one
  // of its own edit modes: the block is an isAssetOnly or isEditAssetAccepted
  // component's (blockEditModeAssetOnlyListGet enables nothing else)
  private sessionAssetDraftIsFor(event: DocEvent): boolean {
    const session = this.session;
    if (!session || session.type !== 'block' || session.editModeId === COMP_EDIT_MODE_SOURCE_ID) return false;
    return Boolean(event.source.asset?.isFromAsset);
  }

  // { raw, lang?, versionMetadata?, isDirty?, saveTarget? } of the component's
  // editor. the draft goes to one place only, so a change of mind never
  // leaves the other one written:
  //   isDirty: false         the data is as it was; a leave writes nothing
  //   saveTarget: 'inline'   the data is written into the block in place of
  //                          the reference; the asset item is not touched
  //   otherwise              the asset item (the block keeps its reference)
  // both fields are compared strictly, so an editor that reports neither
  // keeps saving to the asset.
  private sessionAssetDraftSet(event: DocEvent) {
    const session = this.session;
    if (!session || session.status === 'submitting') return;
    if (event.data.isDirty === false) {
      session.assetDraft = undefined;
      this.sessionDraftSet(session.textInitial);
      return;
    }
    if (event.data.saveTarget === 'inline') {
      const block = this.docEditByPath[session.path]?.model?.blockList[session.blockIndex];
      if (!block?.component) return;
      session.assetDraft = undefined;
      this.sessionDraftSet(componentBlockTextBuild(block, {
        raw: String(event.data.raw ?? ''),
        lang: String(event.data.lang ?? 'yaml'),
      }));
      return;
    }
    session.textDraft = session.textInitial;
    const asset = event.source.asset;
    const versionMetadata = event.data.versionMetadata;
    session.assetDraft = {
      store: String(asset.store),
      itemId: String(asset.itemId),
      raw: String(event.data.raw ?? session.assetDraft?.raw ?? ''),
      versionMetadata: versionMetadata && typeof versionMetadata === 'object' ? { ...versionMetadata } : session.assetDraft?.versionMetadata,
    };
    if (session.status === 'error') {
      session.status = 'editing';
      session.message = '';
    }
  }

  // the asset draft written into its object, in the object's save mode: the
  // block (the reference) is not touched. the session closes once the store
  // answers.
  private async sessionAssetDraftSubmit(session: EditSession, assetDraft: EditAssetDraft): Promise<boolean> {
    if (!this.assetStore?.isWritable) {
      this.sessionFail(this.assetWriteUnavailableReasonGet());
      return false;
    }
    const block = this.docEditByPath[session.path]?.model?.blockList[session.blockIndex];
    if (!block?.component) {
      this.sessionFail('The block no longer exists.');
      return false;
    }
    runInAction(() => {
      session.status = 'submitting';
      session.message = '';
    });
    const result = await this.assetStore.itemUpdate(
      assetDraft.store,
      assetDraft.itemId,
      { text: assetDraft.raw },
      undefined,
      `${block.component.compName} edited in ${session.path}`,
      this.blockDependencyListGet(block, assetDraft.raw, session.path),
      assetDraft.versionMetadata,
    );
    runInAction(() => {
      if (result.code !== 0) {
        session.status = 'error';
        session.message = result.message;
        return;
      }
      if (this.session === session) this.session = undefined;
    });
    return result.code === 0;
  }

  // text set by code; the editing surface rewrites its content
  sessionTextSet(text: string) {
    if (!this.session || this.session.status === 'submitting') return;
    this.session.textDraft = text;
    this.session.draftVersion += 1;
    this.session.status = 'editing';
    this.session.message = '';
  }

  // the draft is dropped. a block created by this session is removed again,
  // so that canceling the creation leaves the document as it was.
  async sessionCancel(): Promise<boolean> {
    const session = this.session;
    if (!session) return true;
    if (session.status === 'submitting' || this.leavePromise) return false;
    if (session.type === 'block' && session.isCreated) {
      runInAction(() => {
        session.status = 'submitting';
        session.message = '';
      });
      // the block goes as it came: its creation leaves the history of the document
      const result = await this.blockDeleteApply(session.path, session.blockIndex, () => {
        if (this.session === session) this.session = undefined;
      }, [], { isRetract: true, label: 'Delete block' });
      if (result.code !== 0) {
        runInAction(() => {
          session.status = 'error';
          session.message = result.message;
        });
        return false;
      }
      // the object made for the block is referenced by nothing now; deleted
      // softly, so it can still be restored from the asset service layer
      if (session.assetItemIdCreated && this.assetStore) {
        await this.assetStore.itemDelete(ASSET_STORE_ID_LOCAL, session.assetItemIdCreated);
      }
      return true;
    }
    if (session.type === 'item' && session.isCreated) return this.sessionItemCreatedRemove(session);
    this.session = undefined;
    return true;
  }

  // the block of the session taken out by its editor, the session ended: what
  // the editor edits is empty and means nothing so (a formula of its own lines
  // whose source was emptied, Backspace in it: MathBlockEdit). a block of the
  // document only, not an item, the frontmatter or the document
  async sessionBlockRemove(): Promise<boolean> {
    const session = this.session;
    if (!session || session.type !== 'block') return false;
    if (session.status === 'submitting' || this.leavePromise) return false;
    runInAction(() => {
      session.status = 'submitting';
      session.message = '';
    });
    const result = await this.blockDeleteApply(session.path, session.blockIndex, () => {
      if (this.session === session) this.session = undefined;
    });
    if (result.code !== 0) {
      runInAction(() => {
        session.status = 'error';
        session.message = result.message;
      });
      return false;
    }
    return true;
  }

  // an item created by its session is taken out of its list again: the
  // creation was canceled, or the item was left as it was created
  private async sessionItemCreatedRemove(session: EditSession): Promise<boolean> {
    const block = this.docEditByPath[session.path]?.model?.blockList[session.blockIndex];
    const itemPath = String(session.itemPath);
    const item = block?.list ? listItemGet(block.list, itemPath) : undefined;
    let result;
    if (!block?.list) result = { code: -1, message: 'The list no longer exists.', data: undefined };
    else if (item && itemChildListGet(item).length > 0) {
      // the new item holds items (Enter at the end of an item gives the new
      // item what was under it): they go back where they were, under the
      // row above; with no row above, they take the place of the item
      result = listItemMergeUp(block.list, itemPath, { textItem: '' });
      if (result.code !== 0) result = listItemDelete(block.list, itemPath, LIST_SCOPE_ITEM);
    } else result = listItemDelete(block.list, itemPath);
    if (result.code !== 0) {
      this.sessionFail(result.message);
      return false;
    }
    runInAction(() => {
      session.status = 'submitting';
      session.message = '';
    });
    const { text, isListEmpty } = result.data!;
    const resultApply = await this.operationApply(
      session.path,
      isListEmpty ? blockDeleteOperationBuild(this.docEditByPath[session.path]!.model, session.blockIndex) : blockReplaceOperationBuild(block, text),
      {
        messageFailure: 'The new item was not removed.',
        // the item goes as it came: its creation leaves the history of the document
        history: { isRetract: true, label: 'Remove a list item' },
        onApplied: () => {
          if (this.session === session) this.session = undefined;
          if (!isListEmpty) this.blockTextPending = { path: session.path, blockIndex: session.blockIndex, text };
        },
      },
    );
    if (resultApply.code !== 0) {
      runInAction(() => {
        session.status = 'error';
        session.message = resultApply.message;
      });
      return false;
    }
    return true;
  }

  // leaving edit mode in a non-canceling way: the draft is saved when it
  // changed, then the session closes. resolves false when the save failed;
  // the session then stays open with its message. a leave already in
  // progress is awaited instead of started twice.
  sessionLeave(): Promise<boolean> {
    if (this.leavePromise) return this.leavePromise;
    if (!this.session) return Promise.resolve(true);
    this.leavePromise = this.sessionSubmit().finally(() => {
      this.leavePromise = undefined;
    });
    return this.leavePromise;
  }

  // an editor that holds part of its draft outside the reported one (an
  // engine's open cell editor) registers what completes it; every leave
  // awaits it before the draft is read. the handler reports the completed
  // draft as usual (editDraftChange) and resolves { code: 0 }, or a failure
  // the session then shows, staying open. returns the unregistration.
  sessionSubmitPrepareSet(session: EditSession, handler: () => Promise<EditResult | void>): () => void {
    const submitPrepare = { session, handler };
    this.submitPrepare = submitPrepare;
    return () => {
      if (this.submitPrepare === submitPrepare) this.submitPrepare = undefined;
    };
  }

  // the page to the editor of the open session: an editor that can take
  // something from the page (a text pasted into the component being edited,
  // doc_page_impl_block_ops.md#pasting-into-the-component-being-edited)
  // registers a receiver for the event types it takes; the page sends an
  // event with sessionEventSend and the editor accepts ({ code: 0 }) or
  // refuses with the reason ({ code: -1, message }). one receiver per
  // session; returns the unregistration.
  sessionReceiverSet(
    session: EditSession,
    handler: EditSessionReceiver['handler'],
    { typeList = [] }: { typeList?: string[] } = {},
  ): () => void {
    const receiver: EditSessionReceiver = { session, handler, typeList: [...typeList] };
    this.sessionReceiver = receiver;
    return () => runInAction(() => {
      if (this.sessionReceiver === receiver) this.sessionReceiver = undefined;
    });
  }

  // the editor of the open session takes events of this type
  sessionReceives(type: string): boolean {
    const receiver = this.sessionReceiver;
    return Boolean(receiver && receiver.session === this.session && receiver.typeList.includes(type));
  }

  // an event of the page sent to the editor of the open session; its answer,
  // or a refusal when no editor takes the type. a handler that throws or
  // answers nothing refuses
  async sessionEventSend(type: string, data: Record<string, any> = {}): Promise<EditResult> {
    const receiver = this.sessionReceiver;
    if (!receiver || !this.sessionReceives(type)) {
      return { code: -1, message: 'The component being edited does not take this.' };
    }
    try {
      const result = (await receiver.handler({ type, data })) as EditResult | undefined;
      if (result && result.code === 0) return { code: 0, data: result.data, message: '' };
      return { code: -1, message: result?.message || 'The component being edited refused it.' };
    } catch (error) {
      return { code: -1, message: `The component being edited failed: ${(error as Error)?.message ?? error}` };
    }
  }

  private async sessionSubmit(): Promise<boolean> {
    const session = this.session;
    if (!session) return false;
    if (session.status === 'submitting') return false;
    const submitPrepare = this.submitPrepare?.session === session ? this.submitPrepare : undefined;
    if (submitPrepare) {
      let result: EditResult | void;
      try {
        result = await submitPrepare.handler();
      } catch (error: any) {
        result = { code: -1, message: String(error?.message ?? error) };
      }
      if (this.session !== session) return this.session === undefined;
      if (result && result.code !== 0) {
        this.sessionFail(result.message || 'The editor could not complete its change.');
        return false;
      }
    }
    if (session.assetDraft) return this.sessionAssetDraftSubmit(session, session.assetDraft);
    const text = session.textDraft.replace(/\r\n/g, '\n');
    // an item just created and left without a text of its own is not kept
    if (session.type === 'item' && session.isCreated && (text.trim() === '' || text === session.textInitial)) {
      return this.sessionItemCreatedRemove(session);
    }
    // an atom of a kind typed in its field changes the text written, not the text typed
    const atomModel = session.type === 'item' ? session.itemAtom : session.blockAtom;
    if (text === session.textInitial && !atomModel?.isEdited) {
      runInAction(() => {
        this.session = undefined;
      });
      return true;
    }
    const model = this.docEditByPath[session.path]?.model;

    let operation;
    // the text the block of the session is written as
    let textBlock = text;
    if (session.type === 'document') {
      operation = { action: 'replaceAll', text };
    } else {
      if (!model) {
        this.sessionFail('The document is not compiled.');
        return false;
      }
      if (session.type === 'frontmatter') {
        operation = frontmatterReplaceOperationBuild(model, text);
      } else {
        const block = model.blockList[session.blockIndex];
        if (!block) {
          this.sessionFail('The block no longer exists.');
          return false;
        }
        if (session.type === 'item') {
          // the own text of the item goes back into its list: indented to the
          // item's text column, the result read back before it is written
          // a text block is written as its lines ask: one line of text is a plain line again
          const textItem = this.sessionItemTextWrite(session, text);
          const result = block.list
            ? listItemTextSet(block.list, String(session.itemPath), textItem)
            : { code: -1, message: 'The list no longer has items to edit one by one.', data: undefined };
          if (result.code !== 0) {
            this.sessionFail(result.message);
            return false;
          }
          textBlock = result.data!.text;
        } else if (session.blockAtom) {
          // a paragraph with atoms of a kind: each written back in its place
          textBlock = itemAtomTextBuild(text, session.blockAtom, { pieceGap: '\n\n' });
        }
        operation = blockReplaceOperationBuild(block, textBlock);
      }
    }

    runInAction(() => {
      session.status = 'submitting';
      session.message = '';
    });
    const result = await this.operationApply(session.path, operation, {
      messageFailure: 'The edit was not applied.',
      // the session closes as soon as the file is written; the saved block
      // shows its pending text until the document is compiled again
      onApplied: () => {
        this.session = undefined;
        if (session.type === 'block' || session.type === 'item') {
          this.blockTextPending = { path: session.path, blockIndex: session.blockIndex, text: textBlock };
        }
      },
    });
    if (result.code !== 0) {
      runInAction(() => {
        session.status = 'error';
        session.message = result.message;
      });
      return false;
    }
    return true;
  }

  private sessionFail(message: string) {
    if (!this.session) return;
    this.session.status = 'error';
    this.session.message = message;
  }

  // the session moves to the neighbor block in `direction`: the open session
  // is left (saved), the neighbor opens with the caret on its near line. with
  // the caret position of the leaving surface (point, viewport coordinates)
  // the caret keeps its x on that line; without it, it goes to the near end.
  // nothing happens at the first / last block, nor before a block that is
  // entered only through its Edit button.
  // the items of a list are entered one by one on the way: from an item to
  // the item above or below it, from the first or last item to the neighbor
  // block, and from a block into the first or last item of a list.
  async sessionFocusShift(direction: EditFocusShiftDirection, point?: EditPoint): Promise<boolean> {
    const session = this.session;
    if (!session || (session.type !== 'block' && session.type !== 'item')) return false;
    let selectionInitial: EditSelectionInitial;
    if (point) {
      selectionInitial = { type: 'line', line: direction === 'next' ? 'first' : 'last', clientX: point.clientX };
    } else {
      selectionInitial = direction === 'next' ? 'start' : 'end';
    }
    if (session.type === 'item') {
      const rowList: any[] = this.docEditByPath[session.path]?.model?.blockList[session.blockIndex]?.list?.rowList ?? [];
      const rowIndex = rowList.findIndex((item) => item.path === session.itemPath);
      const itemNext = rowIndex === -1 ? undefined : rowList[rowIndex + (direction === 'next' ? 1 : -1)];
      if (itemNext) return this.sessionItemStart(session.path, session.blockIndex, itemNext.path, { selectionInitial });
    }
    const blockIndexNext = direction === 'next' ? session.blockIndex + 1 : session.blockIndex - 1;
    if (blockIndexNext < 0 || blockIndexNext >= this.blockCountGet(session.path)) return false;
    if (this.blockIsEditEnterButtonOnly(session.path, blockIndexNext)) return false;
    const rowListNext: any[] = this.docEditByPath[session.path]?.model?.blockList[blockIndexNext]?.list?.rowList ?? [];
    const itemEntered = direction === 'next' ? rowListNext[0] : rowListNext[rowListNext.length - 1];
    if (itemEntered) return this.sessionItemStart(session.path, blockIndexNext, itemEntered.path, { selectionInitial });
    return this.sessionBlockStart(session.path, blockIndexNext, { selectionInitial });
  }

  // ---------- events of the edit domain ----------

  // the handler the edit route of the event layer calls. a block event names
  // its block through event.source (sourcePath, blockIndex); the session
  // events are accepted only from the editor of the open session.
  async eventHandle(event: DocEvent): Promise<EditResult | undefined> {
    if (event.type === 'editBlockEnterRequest' || event.type === 'editBlockMoveRequest' || event.type === 'editBlockAssetMoveRequest') {
      const path = String(event.source.sourcePath ?? '');
      const blockIndex = Number(event.source.blockIndex);
      if (!path || !Number.isInteger(blockIndex)) {
        return { code: -1, message: `${event.type} needs the document path and the block index` };
      }
      if (event.type === 'editBlockEnterRequest') {
        // with a point (the block was clicked) the caret goes to the text
        // nearest to it; without one (the toolbar button) to the end. the
        // edit mode is the one named by the request (the mode menu), else
        // the block's default
        if (this.blockIsReadOnly(path, blockIndex)) return { code: -1, message: 'the component is read-only' };
        const selectionInitial: EditSelectionInitial = event.point ? { type: 'point', ...event.point } : 'end';
        const editModeId = typeof event.data.editModeId === 'string' ? event.data.editModeId : undefined;
        const isStarted = await this.sessionBlockStart(path, blockIndex, { selectionInitial, editModeId });
        return isStarted ? { code: 0, message: '' } : { code: -1, message: this.session?.message || 'the block was not opened for editing' };
      }
      if (event.type === 'editBlockMoveRequest') {
        const direction: EditBlockMoveDirection = event.data.direction === 'up' ? 'up' : 'down';
        const isMoved = await this.blockMoveApply(path, blockIndex, direction);
        return isMoved ? { code: 0, message: '' } : { code: -1, message: this.blockMove?.message || 'the block was not moved' };
      }
      const isMovedToAsset = await this.blockAssetMoveApply(path, blockIndex);
      return isMovedToAsset
        ? { code: 0, message: '' }
        : { code: -1, message: this.blockAssetMove?.message || 'the data was not moved into the asset service layer' };
    }

    if (event.type === 'editItemEnterRequest') {
      // an item of a list block, named by its path in event.source.itemPath;
      // the caret as for a block
      const path = String(event.source.sourcePath ?? '');
      const blockIndex = Number(event.source.blockIndex);
      const itemPath = String(event.source.itemPath ?? event.data.itemPath ?? '');
      if (!path || !Number.isInteger(blockIndex) || !itemPath) {
        return { code: -1, message: 'editItemEnterRequest needs the document path, the block index and the path of the item' };
      }
      const selectionInitial: EditSelectionInitial = event.point ? { type: 'point', ...event.point } : 'end';
      // a click on the lines of a code block among the text of the item: that part
      const partIndex = Number.isInteger(event.data?.partIndex) && event.data.partIndex >= 0 ? Number(event.data.partIndex) : undefined;
      const isStarted = await this.sessionItemStart(path, blockIndex, itemPath, { selectionInitial, partIndex });
      return isStarted ? { code: 0, message: '' } : { code: -1, message: this.session?.message || 'the item was not opened for editing' };
    }

    if (event.type === 'dataReplaceRequest') return this.dataReplaceApply(event);
    if (event.type === 'blockPropSetRequest') return this.blockPropSetApply(event);

    if (event.type.startsWith('sidePanelText')) {
      const itemId = String(event.source.itemId ?? '');
      if (!itemId) return { code: -1, message: `${event.type} needs the item id` };
      // the rendered label that reported the event
      const ownerId = String(event.source.instanceId ?? '');
      if (!ownerId) return { code: -1, message: `${event.type} needs the instance id of the label` };
      if (event.type === 'sidePanelTextEditStartRequest') {
        const isStarted = await this.sidePanelTextEditStart(itemId, ownerId);
        return isStarted ? { code: 0, message: '' } : { code: -1, message: 'the label of this item cannot be edited' };
      }
      if (event.type === 'sidePanelTextSubmitRequest') {
        return this.sidePanelTextSubmit(itemId, ownerId, String(event.data.text ?? ''));
      }
      if (event.type === 'sidePanelTextCancelRequest') {
        const isCanceled = this.sidePanelTextCancel(itemId, ownerId);
        return isCanceled ? { code: 0, message: '' } : { code: -1, message: 'no label edit is open in this label' };
      }
      return undefined;
    }

    const session = this.session;
    if (!session) return { code: -1, message: 'no edit session is open' };
    if (event.source.sourcePath && event.source.sourcePath !== session.path) {
      return { code: -1, message: 'the event is not from the open edit session' };
    }
    const block = session.type === 'block' ? this.docEditByPath[session.path]?.model?.blockList[session.blockIndex] : undefined;

    if (event.type === 'editDraftChange') {
      if (this.sessionAssetDraftIsFor(event)) {
        this.sessionAssetDraftSet(event);
        return { code: 0, message: '' };
      }
      const text = eventBlockTextGet(event.data, block);
      if (text !== undefined) this.sessionDraftSet(text);
      return { code: 0, message: '' };
    }
    if (event.type === 'editAtomValueChange') return this.sessionAtomValueSet(String(event.data.char ?? ''), String(event.data.value ?? ''), String(event.data.source ?? ''));
    if (event.type === 'editAtomAdd') return this.sessionAtomAdd(event.data);
    if (event.type === 'editTextSetRequest') {
      this.sessionTextSet(String(event.data.text ?? ''));
      return { code: 0, message: '' };
    }
    if (event.type === 'editBlockRemoveRequest') {
      const isRemoved = await this.sessionBlockRemove();
      return isRemoved ? { code: 0, message: '' } : { code: -1, message: this.session?.message ?? 'the block was not taken out' };
    }
    if (event.type === 'editCancelRequest') {
      const isCanceled = await this.sessionCancel();
      return isCanceled ? { code: 0, message: '' } : { code: -1, message: this.session?.message ?? 'the edit was not canceled' };
    }
    if (event.type === 'editSubmitRequest') {
      // Save: the explicit leave. an editor may hand over its final draft here.
      if (this.sessionAssetDraftIsFor(event)) {
        if (event.data.raw !== undefined) this.sessionAssetDraftSet(event);
      } else {
        const text = eventBlockTextGet(event.data, block);
        if (text !== undefined) this.sessionDraftSet(text);
      }
      const isSubmitted = await this.sessionLeave();
      return isSubmitted ? { code: 0, message: '' } : { code: -1, message: this.session?.message ?? 'the edit was not saved' };
    }
    if (event.type === 'editFocusShiftRequest') {
      const direction: EditFocusShiftDirection = event.data.direction === 'previous' ? 'previous' : 'next';
      const isShifted = await this.sessionFocusShift(direction, event.point);
      return isShifted ? { code: 0, message: '' } : { code: -1, message: `no block ${direction === 'next' ? 'after' : 'before'} this one the caret can enter` };
    }
    return undefined;
  }

  // ---------- insert menu and block creation ----------

  insertMenuIs(path: string, blockIndexAnchor: number): boolean {
    return this.insertMenu?.path === path && this.insertMenu.blockIndexAnchor === blockIndexAnchor;
  }

  // opens the insert menu at the toolbar of block blockIndexAnchor, for a new
  // block at border borderIndex (before or after that block). an empty
  // document opens it with blockIndexAnchor -1 and borderIndex 0.
  async insertMenuOpen(path: string, blockIndexAnchor: number, borderIndex: number): Promise<boolean> {
    if (this.insertMenuIs(path, blockIndexAnchor) && this.insertMenu?.borderIndex === borderIndex) return true;
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return false;
    runInAction(() => {
      this.deleteConfirm = undefined;
      this.blockMoveClear();
      this.blockAssetMoveClear();
      this.insertMenu = { path, borderIndex, blockIndexAnchor, status: 'open', message: '' };
    });
    return true;
  }

  insertMenuClose() {
    if (this.insertMenu?.status === 'submitting') return;
    this.insertMenu = undefined;
  }

  // the pick step of the insert menu: the entry whose object is being picked,
  // '' back to the rows
  insertMenuPickSet(templateId: string) {
    const menu = this.insertMenu;
    if (!menu || menu.status === 'submitting') return;
    menu.pickTemplateId = templateId;
    menu.status = 'open';
    menu.message = '';
  }

  // a failure of the menu said where its action was asked (the pick step
  // creating an object), the menu kept open
  insertMenuMessageSet(message: string) {
    const menu = this.insertMenu;
    if (!menu) return;
    menu.status = message ? 'error' : 'open';
    menu.message = message;
  }

  // writes a new block (a template text) at the border of the open insert
  // menu and opens it in edit mode once the document is compiled with it
  async blockCreate(path: string, text: string): Promise<boolean> {
    const menu = this.insertMenu;
    if (!menu || menu.path !== path || menu.status === 'submitting') return false;
    const model = this.docEditByPath[path]?.model;
    if (!model) {
      runInAction(() => {
        menu.status = 'error';
        menu.message = 'The document is not loaded.';
      });
      return false;
    }
    runInAction(() => {
      menu.status = 'submitting';
      menu.message = '';
    });
    const operation = blockInsertOperationBuild(model, menu.borderIndex, text.replace(/\r\n/g, '\n'));
    const result = await this.operationApply(path, operation, {
      messageFailure: 'The block was not created.',
      onApplied: () => {
        if (this.insertMenu === menu) this.insertMenu = undefined;
      },
    });
    if (result.code !== 0) {
      runInAction(() => {
        menu.status = 'error';
        menu.message = result.message;
      });
      return false;
    }
    return this.sessionBlockStart(path, menu.borderIndex, { isCreated: true, selectionInitial: 'all' });
  }

  // writes a text of one or more blocks at border borderIndex of a document,
  // the current one or another (a paste, doc_page_impl_block_ops.md). the
  // open session is left first; the document is read and compiled when it is
  // not yet, so the border is one of the text the file has.
  async blockListInsert(path: string, borderIndex: number, text: string): Promise<EditResult> {
    if (!this.docIsEditable(path)) return { code: -1, message: 'This document cannot be edited.' };
    const isLeft = await this.sessionLeave();
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    const resultModel = await this.docModelForWriteGet(path);
    if (resultModel.code !== 0) return resultModel;
    const model = resultModel.data.model;
    if (borderIndex < 0 || borderIndex > model.blockList.length) {
      return { code: -1, message: 'The place is not in the document anymore.' };
    }
    const operation = blockInsertOperationBuild(model, borderIndex, text.replace(/\r\n/g, '\n'));
    return this.operationApply(path, operation, { messageFailure: 'The blocks were not inserted.', history: { label: 'Insert blocks' } });
  }

  // copies the blocks at blockIndexList of one document to border
  // borderIndex of a document, the same one or another
  // (doc_page_impl_block_ops.md#copying-and-moving-blocks). sourceHash is
  // the hash of the text the blocks were chosen in: when the document has
  // changed since, its indices may name other blocks, and nothing is written.
  async blockListCopy(
    sourcePath: string, sourceHash: string, blockIndexList: number[], targetPath: string, borderIndex: number,
  ): Promise<EditResult> {
    const resultSource = await this.blockSourceGet(sourcePath, sourceHash);
    if (resultSource.code !== 0) return resultSource;
    const text = blockListTextGet(resultSource.data.model, blockIndexList);
    if (text === '') return { code: -1, message: 'No block is chosen.' };
    const result = await this.blockListInsert(targetPath, borderIndex, text);
    if (result.code === 0) void this.assetStore?.usageNotify([{ type: 'docChange', docPath: targetPath }]);
    return result;
  }

  // moves the blocks at blockIndexList of one document to border borderIndex
  // of a document. in the same document it is one write: the blocks are
  // taken out and put in at the border by operations applied together
  // (blockListMoveOperationListBuild), and a move to where the blocks
  // already are writes nothing. into another document it is two writes, the
  // insertion first and the removal last, so a failure never loses the
  // blocks: when the removal fails they are in both documents, and the
  // answer says so. both writes are one record of the history.
  async blockListMove(
    sourcePath: string, sourceHash: string, blockIndexList: number[], targetPath: string, borderIndex: number,
  ): Promise<EditResult> {
    const isLeft = await this.sessionLeave();
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    const resultSource = await this.blockSourceGet(sourcePath, sourceHash);
    if (resultSource.code !== 0) return resultSource;
    const modelSource = resultSource.data.model;
    if (blockListTextGet(modelSource, blockIndexList) === '') return { code: -1, message: 'No block is chosen.' };

    if (targetPath === sourcePath) {
      if (borderIndex < 0 || borderIndex > modelSource.blockList.length) {
        return { code: -1, message: 'The place is not in the document anymore.' };
      }
      const { operationList, isNoop } = blockListMoveOperationListBuild(modelSource, blockIndexList, borderIndex);
      if (isNoop) return { code: 0, data: { isNoop: true }, message: 'The blocks already are there.' };
      const result = await this.operationApply(sourcePath, operationList, { messageFailure: 'The blocks were not moved.', history: { label: 'Move blocks' } });
      if (result.code === 0) void this.assetStore?.usageNotify([{ type: 'docChange', docPath: sourcePath }]);
      return result;
    }

    if (!this.docIsEditable(targetPath)) return { code: -1, message: `${targetPath} cannot be edited.` };
    const resultTarget = await this.docModelForWriteGet(targetPath);
    if (resultTarget.code !== 0) return resultTarget;
    const modelTarget = resultTarget.data.model;
    if (borderIndex < 0 || borderIndex > modelTarget.blockList.length) {
      return { code: -1, message: 'The place is not in the document anymore.' };
    }
    // the two writes are one action: one entry of the history of both documents
    const history: EditHistoryMeta = { label: 'Move blocks', kind: 'blockListMove', actionId: historyActionIdNew() };
    const resultInsert = await this.operationApply(
      targetPath,
      blockInsertOperationBuild(modelTarget, borderIndex, blockListTextGet(modelSource, blockIndexList)),
      { messageFailure: `The blocks were not inserted into ${targetPath}.`, history },
    );
    if (resultInsert.code !== 0) return resultInsert;
    const resultRemove = await this.operationApply(
      sourcePath,
      blockListDeleteOperationListBuild(modelSource, blockIndexList),
      { messageFailure: `The blocks were not removed from ${sourcePath}.`, history },
    );
    void this.assetStore?.usageNotify([
      { type: 'docChange', docPath: targetPath },
      { type: 'docChange', docPath: sourcePath },
    ]);
    if (resultRemove.code !== 0) {
      return { code: -1, message: `The blocks were copied into ${targetPath}, but they are still in ${sourcePath} as well: ${resultRemove.message}` };
    }
    return { code: 0, message: '' };
  }

  // deletes the blocks at blockIndexList of a document, chosen in the text
  // of hash sourceHash (the block menu of block selection mode,
  // doc_page_impl_edit_structure.md#block-selection-mode): one write, the runs of
  // blocks taken out with their blank lines. asset items the blocks
  // reference are left to the asset service layer, as orphans when nothing else
  // references them.
  async blockListDelete(path: string, sourceHash: string, blockIndexList: number[]): Promise<EditResult> {
    const isLeft = await this.sessionLeave();
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    const resultSource = await this.blockSourceGet(path, sourceHash);
    if (resultSource.code !== 0) return resultSource;
    const model = resultSource.data.model;
    if (blockListTextGet(model, blockIndexList) === '') return { code: -1, message: 'No block is chosen.' };
    const result = await this.operationApply(path, blockListDeleteOperationListBuild(model, blockIndexList), {
      messageFailure: 'The blocks were not deleted.',
      history: { label: 'Delete blocks' },
    });
    if (result.code === 0) void this.assetStore?.usageNotify([{ type: 'docChange', docPath: path }]);
    return result;
  }

  // the blocks of a document rewritten or removed in one write: what a
  // structural edit of list items comes to (doc_page_impl_edit_structure.md
  // #the-write-of-a-structural-edit). each change names a block of the text
  // of hash sourceHash and its new text, or isRemoved when the block goes
  // (a list whose last item left). the open session is left first. a block
  // rewritten alone shows its new text until the document is compiled again.
  async blockChangeListApply(
    path: string,
    sourceHash: string,
    changeList: { blockIndex: number; text?: string; isRemoved?: boolean }[],
    { messageFailure = 'The change was not written.', historyLabel }: { messageFailure?: string; historyLabel?: string } = {},
  ): Promise<EditResult> {
    const isLeft = await this.sessionLeave();
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    const resultSource = await this.blockSourceGet(path, sourceHash);
    if (resultSource.code !== 0) return resultSource;
    const model = resultSource.data.model;
    const operationList: any[] = [];
    for (const change of changeList) {
      const block = model.blockList[change.blockIndex];
      if (!block) return { code: -1, message: 'The block is not in the document anymore.' };
      operationList.push(change.isRemoved
        ? blockDeleteOperationBuild(model, change.blockIndex)
        : blockReplaceOperationBuild(block, String(change.text ?? '').replace(/\r\n/g, '\n')));
    }
    if (operationList.length === 0) return { code: 0, message: '' };
    const changeOnly = changeList.length === 1 && !changeList[0].isRemoved ? changeList[0] : undefined;
    const result = await this.operationApply(path, operationList.length === 1 ? operationList[0] : operationList, {
      messageFailure,
      history: historyLabel ? { label: historyLabel } : undefined,
      onApplied: () => {
        if (changeOnly) this.blockTextPending = { path, blockIndex: changeOnly.blockIndex, text: String(changeOnly.text ?? '') };
      },
    });
    if (result.code === 0) void this.assetStore?.usageNotify([{ type: 'docChange', docPath: path }]);
    return result;
  }

  // a thing drawn as one unit taken out of the text of a paragraph by its
  // menu (doc_page_impl_edit_structure.md#deleting-a-thing): the atom of a
  // kind at index among the things of that kind (a formula). a paragraph left
  // with no text goes with it
  async blockAtomRemove(path: string, blockIndex: number, atomKindName: string, index: number): Promise<EditResult> {
    const atomKind = this.atomKindByName[atomKindName];
    if (!atomKind) return { code: -1, message: `The page has no atom kind ${atomKindName}.` };
    const state = this.docEditGet(path);
    const block = state?.model?.blockList[blockIndex];
    if (!state || !block) return { code: -1, message: 'The block is not in the document anymore.' };
    const text = itemAtomKindTextRemove(block.text, atomKind, index);
    if (text === undefined) return { code: -1, message: `The ${atomKind.label} is not in the block anymore.` };
    return this.blockChangeListApply(path, state.hash, [text.trim() === '' ? { blockIndex, isRemoved: true } : { blockIndex, text }], {
      messageFailure: `The ${atomKind.label} was not deleted.`,
    });
  }

  // the block model of a document for a write: read and compiled first when
  // it is not yet; refused while it does not compile, or when its compiled
  // text is not the text the edit layer last read
  private async docModelForWriteGet(path: string): Promise<EditResult> {
    if (!this.docEditByPath[path]) await this.docEditEnsure(path);
    await this.compilePendingByPath[path]?.promise;
    const state = this.docEditByPath[path];
    if (state?.status === 'error') return { code: -1, message: `${path} does not compile; repair it first.` };
    if (!state?.model || state.hash !== this.sourceByPath[path]?.hash) {
      return { code: -1, message: `${path} is not loaded.` };
    }
    return { code: 0, data: state, message: '' };
  }

  // the document the copied or moved blocks come from, still at the text
  // they were chosen in
  private async blockSourceGet(sourcePath: string, sourceHash: string): Promise<EditResult> {
    if (!this.docIsEditable(sourcePath)) return { code: -1, message: `${sourcePath} cannot be edited.` };
    const resultModel = await this.docModelForWriteGet(sourcePath);
    if (resultModel.code !== 0) return resultModel;
    if (resultModel.data.hash !== sourceHash) {
      return { code: -2, message: `${sourcePath} changed since the blocks were chosen; choose them again.` };
    }
    return resultModel;
  }

  // a new block of an isAssetOnly component (doc_page_impl_edit.md#asset-only-components):
  // its starting data (template.assetSource, from the component's factory)
  // becomes a new object of the local store of the asset service layer, in the save mode the
  // component declares, then the block is written at the border of the open
  // insert menu as a reference to it, and opened in its default edit mode.
  // the document is written last: when that write fails, the object made
  // for it is deleted again (softly) and the document is as it was.
  async blockCreateAsAsset(
    path: string,
    template: { compName: string; assetSource: { lang: string; raw: string; props: Record<string, unknown> } },
  ): Promise<boolean> {
    const menu = this.insertMenu;
    if (!menu || menu.path !== path || menu.status === 'submitting') return false;
    const failSet = (message: string) => {
      runInAction(() => {
        menu.status = 'error';
        menu.message = message;
      });
    };
    const model = this.docEditByPath[path]?.model;
    if (!model) {
      failSet('The document is not loaded.');
      return false;
    }
    if (!this.assetStore?.isWritable) {
      failSet(`${template.compName} keeps its data in the asset service layer, which cannot be written: ${this.assetWriteUnavailableReasonGet()}`);
      return false;
    }
    runInAction(() => {
      menu.status = 'submitting';
      menu.message = '';
    });
    const compId = compIdResolve(this.sourceStore.configDoc, template.compName);
    const definition = compDefinitionNormalize(compDefinitionGet(this.docStore.compById, compId));
    const resultCreate = await this.assetStore.itemCreate({
      store: ASSET_STORE_ID_LOCAL,
      lang: template.assetSource.lang,
      text: template.assetSource.raw,
      note: `${template.compName} block created in ${path}`,
      docPath: path,
      saveMode: compMetaGet(definition).assetSaveMode,
      component: { name: template.compName },
    });
    const itemId: string = resultCreate.data?.item?.itemId ?? '';
    if (resultCreate.code !== 0 || !itemId) {
      failSet(resultCreate.message || 'The asset item of the new block was not created.');
      return false;
    }
    const text = componentTemplateTextBuild(template.compName, {
      lang: ASSET_REF_LANG,
      raw: assetRefTextBuild({ store: ASSET_STORE_ID_LOCAL, itemId }),
      props: template.assetSource.props,
    });
    const result = await this.operationApply(path, blockInsertOperationBuild(model, menu.borderIndex, text), {
      messageFailure: 'The block was not created.',
      onApplied: () => {
        if (this.insertMenu === menu) this.insertMenu = undefined;
      },
    });
    if (result.code !== 0) {
      await this.assetStore.itemDelete(ASSET_STORE_ID_LOCAL, itemId);
      failSet(result.message);
      return false;
    }
    void this.assetStore.usageNotify([{ type: 'docChange', docPath: path }]);
    const isStarted = await this.sessionBlockStart(path, menu.borderIndex, { isCreated: true, selectionInitial: 'all' });
    if (isStarted) {
      runInAction(() => {
        if (this.session) this.session.assetItemIdCreated = itemId;
      });
    }
    return isStarted;
  }

  // ---------- moving a block ----------

  // a block can move up when a block is above it, down when one is below
  blockMoveIsAvailable(path: string, blockIndex: number, direction: EditBlockMoveDirection): boolean {
    const blockIndexOther = direction === 'up' ? blockIndex - 1 : blockIndex + 1;
    return blockIndexOther >= 0 && blockIndexOther < this.blockCountGet(path);
  }

  blockMoveIs(path: string, blockIndex: number): boolean {
    return this.blockMove?.path === path && this.blockMove.blockIndex === blockIndex;
  }

  blockMoveClear() {
    if (this.blockMove?.status === 'submitting') return;
    this.blockMove = undefined;
  }

  // swaps the block with its neighbor in `direction`: one replaceLines
  // operation over the lines of the two blocks and the lines between them,
  // so the file keeps its line count and the blank lines that separate the
  // blocks. requested through the event layer (editBlockMoveRequest) by the
  // toolbar of the block, and by the menu of block selection mode.
  async blockMoveApply(path: string, blockIndex: number, direction: EditBlockMoveDirection): Promise<boolean> {
    if (this.blockMove?.status === 'submitting') return false;
    if (!this.blockMoveIsAvailable(path, blockIndex, direction)) {
      runInAction(() => {
        this.blockMove = {
          path, blockIndex, direction, status: 'error', message: `no block ${direction === 'up' ? 'above' : 'below'} this one`,
        };
      });
      return false;
    }
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return false;
    const model = this.docEditByPath[path]?.model;
    const indexUpper = direction === 'up' ? blockIndex - 1 : blockIndex;
    if (!model?.blockList[indexUpper] || !model.blockList[indexUpper + 1]) return false;
    // the store keeps an observable copy of what it is given: the copy is
    // the one compared and changed below
    const move = runInAction(() => {
      this.insertMenu = undefined;
      this.deleteConfirm = undefined;
      this.blockAssetMoveClear();
      this.blockMove = { path, blockIndex, direction, status: 'submitting', message: '' };
      return this.blockMove!;
    });
    const usageChangeList = blockSwapUsageChangeListBuild(model, indexUpper, path);
    const result = await this.operationApply(path, blockSwapOperationBuild(model, indexUpper), {
      messageFailure: 'The block was not moved.',
      history: { label: 'Move block' },
      // the operation rewrites the lines of both blocks; the states keyed by
      // their marker lines exchange places with them
      stateRemapList: blockSwapStateRemapListBuild(model, indexUpper),
      onApplied: () => {
        if (this.blockMove === move) this.blockMove = undefined;
      },
    });
    if (result.code !== 0) {
      runInAction(() => {
        move.status = 'error';
        move.message = result.message;
      });
      return false;
    }
    void this.assetStore?.usageNotify(usageChangeList);
    return true;
  }

  // ---------- moving a block's data into the asset service layer ----------

  // a component block with its data written inline in a fenced block can
  // move that data into the asset service layer (doc_page_impl_asset.md): a component
  // block with a reference already, or without a fenced block, cannot
  // a component block whose data is written inline in a fenced block, or a
  // fenced code block: its lines become an item, read by a block of the
  // component Code (doc_page_impl_mdx_code.md#the-lines-in-the-asset-service-layer)
  blockAssetMoveIsAvailable(path: string, blockIndex: number): boolean {
    if (!this.assetStore?.isWritable) return false;
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    const component = block?.component;
    if (!component) return block?.kind === 'code' && codeTextViewGet(block.text)?.form === 'fence';
    return component.nodeType === 'code' && !assetRefLangIs(component.lang);
  }

  // ---------- the view of a code block ----------
  // (doc_page_impl_mdx_code.md#changing-the-view-from-the-page) a fenced code
  // block, or a block of the component Code: its view is the author's,
  // written in the document (the info string of the fence, the view prop of
  // the marker), chosen from the mode menu of the block in edit mode

  // { view, form } of a code block, view '' when the config decides; undefined for any other block
  blockCodeViewGet(path: string, blockIndex: number): { view: string; form: string } | undefined {
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    if (!block) return undefined;
    if (block.component ? block.component.compName !== CODE_COMPONENT_NAME : block.kind !== 'code') return undefined;
    return codeTextViewGet(block.text);
  }

  // writes the view of a code block ('' removes it): one replacement of the block
  async blockCodeViewWrite(path: string, blockIndex: number, view: string): Promise<EditResult> {
    if (!this.blockCodeViewGet(path, blockIndex)) return { code: -1, message: 'the block is not a code block' };
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    if (!block) return { code: -1, message: 'The block is not in the document anymore.' };
    const built = codeTextViewSet(block.text, view);
    if (built.code !== 0) return built;
    const text = built.data;
    if (text === block.text) return { code: 0, message: '', data: { isNoop: true } };
    return this.operationApply(path, blockReplaceOperationBuild(block, text), {
      messageFailure: 'The view of the block was not written.',
      history: { label: 'Change the view of a block' },
      onApplied: () => {
        this.blockTextPending = { path, blockIndex, text };
      },
    });
  }

  // a code block of the document turned into text: its lines joined into one
  // line, the line breaks removed (codeTextJoin), a paragraph in its place;
  // the lines of a block of Code reading an item of the store are not in the
  // document and are not turned so ('' when the block can be turned)
  blockCodeTextReasonGet(path: string, blockIndex: number): string {
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    if (!block || !this.blockCodeViewGet(path, blockIndex)) return 'the block is not a code block';
    const parsed = codeBlockTextParse(block.text);
    if (!parsed || parsed.lang === 'asset') return 'the lines are an item of the asset store: open its panel to read them';
    if (codeTextJoin(parsed.value) === '') return 'the block has no text';
    return '';
  }

  async blockCodeTextWrite(path: string, blockIndex: number): Promise<EditResult> {
    const reason = this.blockCodeTextReasonGet(path, blockIndex);
    if (reason) return { code: -1, message: reason };
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    const parsed = block ? codeBlockTextParse(block.text) : undefined;
    if (!block || !parsed) return { code: -1, message: 'The block is not in the document anymore.' };
    // an Anchor before the block stays, the marker of Code goes with the block
    const prefixList = parsed.linePrefixList.filter((line: string) => !/^\s*<!--\s*renderComp=Code\b/.test(line));
    const text = [...prefixList, codeTextJoin(parsed.value)].join('\n');
    return this.operationApply(path, blockReplaceOperationBuild(block, text), {
      messageFailure: 'The block was not turned into text.',
      history: { label: 'Turn a block into text' },
      onApplied: () => {
        this.blockTextPending = { path, blockIndex, text };
      },
    });
  }

  // the lines of a fenced code block written, the block found by the line of
  // its fence (counted without the frontmatter: data-source-line of its <pre>,
  // rehypeCodeLine) from reading mode as well: a root-level code block, a
  // list item that is one, or a block standing in the text of an item among
  // other things (doc_page_impl_mdx_code.md#editing-the-lines). the lines are
  // what the dialog of the icon view saves; lang, when given, is the language
  // written as the first word of the info string
  codeFenceLinesWrite(path: string, sourceLine: number, value: string, lang?: string): Promise<EditResult> {
    return this.codeFenceTextChange(path, sourceLine, (blockText) => codeBlockValueTextSet(blockText, value, { lang }), 'The lines of the block were not written.');
  }

  // the title of an MDX block, written on its marker (line: the line of the
  // marker, as the block has it, config.sourceLine); '' removes it. data.title:
  // the title as written (doc_page_impl_mdx_embed.md#the-popup)
  async mdxEmbedTitleSet(path: string, line: number, title: string): Promise<EditResult> {
    const titleText = markerValueNormalize(title);
    const result = await this.codeFenceTextChange(path, line + 1, (blockText) => codeMarkerPropsSet(blockText, { title: titleText }), 'The title of the block was not written.');
    return result.code === 0 ? { code: 0, message: '', data: { ...(result.data ?? {}), title: titleText } } : result;
  }

  // why the lines of a fenced code block cannot move into the asset service
  // layer from its dialog ('' when they can)
  codeFenceAssetMoveReasonGet(path: string): string {
    if (!this.docIsEditable(path)) return this.isAvailable ? 'the document cannot be written from the page' : (this.envStore as any).reasonGet?.('edit') || 'the page cannot write documents here';
    if (!this.assetStore?.isWritable) return this.assetWriteUnavailableReasonGet();
    return '';
  }

  // the lines of a fenced code block, found by the line of its fence wherever
  // it stands, become an item of the local store, and the block a block of
  // Code reading it (doc_page_impl_mdx_code.md#the-lines-in-the-asset-service-layer):
  // the item first, the document last. data.itemId: the item
  async codeFenceAssetMove(path: string, sourceLine: number): Promise<EditResult> {
    const reason = this.codeFenceAssetMoveReasonGet(path);
    if (reason) return { code: -1, message: reason };
    let itemId = '';
    const result = await this.codeFenceTextChange(path, sourceLine, async (blockText) => {
      if (codeTextViewGet(blockText)?.form !== 'fence') return { code: -1, message: 'the block is not a fenced code block of the document' };
      const created = await this.codeAssetItemCreate(path, blockText);
      if (created.code !== 0) return created;
      itemId = created.data.itemId;
      return codeBlockAssetTextBuild(blockText, created.data.referenceText);
    }, 'The block was not rewritten as a reference.');
    if (result.code !== 0) return itemId ? { code: -1, message: `${result.message} The lines are in the asset service layer as object ${itemId}.` } : result;
    void this.assetStore?.usageNotify([{ type: 'docChange', docPath: path }]);
    return { code: 0, message: '', data: { ...(result.data ?? {}), itemId } };
  }

  // a fenced code block found by the line of its fence, its text replaced by
  // what transform makes of it (codeBlockInTextReplace: the marker before
  // the fence is part of the block), and the block of the document it is in
  // written once
  private async codeFenceTextChange(
    path: string,
    sourceLine: number,
    transform: (blockText: string) => EditResult | Promise<EditResult>,
    messageFailure: string,
  ): Promise<EditResult> {
    if (!this.docIsEditable(path)) {
      return { code: -1, message: this.isAvailable ? 'the document cannot be written from the page' : (this.envStore as any).reasonGet?.('edit') || 'the page cannot write documents here' };
    }
    if (!Number.isInteger(sourceLine) || sourceLine < 1) return { code: -1, message: 'the line of the block is not known' };
    if (!this.docEditByPath[path]?.model || this.docEditIsStale(path)) await this.docEditEnsure(path);
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return { code: -1, message: this.session?.message || 'The open edit could not be saved.' };
    return this.codeFenceTextChangeRaw(path, sourceLine, transform, messageFailure);
  }

  // the block of codeFenceTextChange found and written, the document read and
  // no session left (an embedded document written into its host does this
  // while its own session is being saved)
  private async codeFenceTextChangeRaw(
    path: string,
    sourceLine: number,
    transform: (blockText: string) => EditResult | Promise<EditResult>,
    messageFailure: string,
    history?: EditHistoryMeta,
  ): Promise<EditResult> {
    const model = this.docEditByPath[path]?.model;
    if (!model) return { code: -1, message: 'the document is not read' };
    const lineFile = sourceLine + (model.frontmatter?.lineEnd ?? 0);
    const blockIndex = model.blockList.findIndex((one: any) => one.lineStart <= lineFile && lineFile <= one.lineEnd);
    const block = model.blockList[blockIndex];
    const messageMoved = `no code block starts at line ${sourceLine} of ${path} (the document changed: read it again)`;
    if (!block) return { code: -1, message: messageMoved };
    let text: string;
    if (!block.list) {
      // a root-level block: a code block, or a component block with its data in a fence
      const changed = await codeBlockInTextReplace(block.text, lineFile - block.lineStart, transform);
      if (changed.code !== 0) return changed.message === 'no code fence starts at that line' ? { code: -1, message: messageMoved } : changed;
      text = changed.data.text;
    } else if (block.list) {
      // the deepest item whose own text has the line: the fence is the item,
      // or a block in its text among other things
      const located = [...block.list.itemByPath.values()]
        .map((item: any) => {
          const lineOwnStart = item.lineStart + (item.isMarkerLineOwn ? 1 : 0);
          const textOwn = listItemTextGet(block.list, item.path);
          const lineIndex = lineFile - lineOwnStart;
          return { item, textOwn, lineIndex, isIn: lineIndex >= 0 && lineIndex < textOwn.split('\n').length };
        })
        .filter((one: any) => one.isIn)
        .sort((a: any, b: any) => b.item.depth - a.item.depth)[0];
      if (!located) return { code: -1, message: messageMoved };
      const changed = await codeBlockInTextReplace(located.textOwn, located.lineIndex, transform);
      if (changed.code !== 0) return changed.message === 'no code fence starts at that line' ? { code: -1, message: messageMoved } : changed;
      const result = listItemTextSet(block.list, located.item.path, changed.data.text);
      if (result.code !== 0) return result;
      text = result.data.text;
    } else {
      return { code: -1, message: messageMoved };
    }
    if (text === block.text) return { code: 0, message: '', data: { isNoop: true } };
    return this.operationApply(path, blockReplaceOperationBuild(block, text), {
      messageFailure,
      history,
      onApplied: () => {
        this.blockTextPending = { path, blockIndex, text };
      },
    });
  }

  // ---------- documents embedded in a block of another one ----------
  // (doc_page_impl_mdx_embed.md) the text of an MDX block is a document of its
  // own (embedPathBuild: its host and the line of its block). it is read from
  // the fence of its block, compiled and edited as any document, and every
  // operation on it is applied here and written into that fence: one write of
  // the host, recorded in its history.

  // the text of an embedded document as its host holds it now, or undefined
  embedTextGet(path: string): string | undefined {
    const embed = embedPathParse(path);
    const model = embed ? this.docEditByPath[embed.hostPath]?.model : undefined;
    if (!embed || !model) return undefined;
    const located = codeFenceLocate(model, embed.line + 1 + (model.frontmatter?.lineEnd ?? 0));
    if (!located) return undefined;
    const lineList = located.text.split('\n');
    const parsed = codeBlockTextParse(lineList.slice(0, located.lineIndexClose + 1).slice(Math.max(0, located.lineIndex - 1)).join('\n'));
    return parsed ? parsed.value : undefined;
  }

  private async embedEnsure(path: string): Promise<void> {
    const embed = embedPathParse(path)!;
    if (!this.docEditByPath[embed.hostPath]?.model || this.docEditIsStale(embed.hostPath)) await this.docEditEnsure(embed.hostPath);
    const text = this.embedTextGet(path);
    if (text === undefined) {
      runInAction(() => {
        this.sourceByPath[path] = { status: 'error', message: 'the block is not in its document anymore: open it again from there' };
      });
      return;
    }
    await this.sourceAccept(path, text, embedTextHashGet(text));
  }

  // an operation on an embedded document: applied to its text here, the text
  // written into the fence of its block in the host (codeFenceTextChangeRaw),
  // then accepted as the new text of the embedded document
  private async embedOperationApply(
    path: string,
    operation: any,
    { messageFailure, onApplied, stateRemapList, history }: {
      messageFailure: string;
      onApplied?: () => void;
      stateRemapList?: { lineFrom: number; lineTo: number | undefined }[];
      history?: EditHistoryMeta;
    },
  ): Promise<EditResult> {
    const embed = embedPathParse(path)!;
    const source = this.sourceByPath[path];
    let textAfter: string;
    try {
      textAfter = Array.isArray(operation) ? lineOperationListApply(source.text ?? '', operation) : lineOperationApply(source.text ?? '', operation);
    } catch (error: any) {
      return { code: -1, message: String(error?.message ?? error) };
    }
    if (!this.docEditByPath[embed.hostPath]?.model || this.docEditIsStale(embed.hostPath)) await this.docEditEnsure(embed.hostPath);
    // the text is unchanged in the host since it was read: else it changed elsewhere
    if (this.embedTextGet(path) !== source.text) return { code: -2, message: messageConflict };
    // an entry of the host made in this document: the popup of the block finds
    // its own entries by the text they leave (doc_page_impl_edit_history.md)
    const historyHost: EditHistoryMeta = {
      ...history,
      docPath: path,
      embed: { line: embed.line, hashBefore: embedHistoryHashGet(source.text), hashAfter: embedHistoryHashGet(textAfter) },
    };
    const result = await this.codeFenceTextChangeRaw(
      embed.hostPath,
      embed.line + 1,
      (blockText) => codeBlockValueTextSet(blockText, textAfter.replace(/\n$/, '')),
      messageFailure,
      historyHost,
    );
    if (result.code !== 0) return result;
    if (this.compStateStore) {
      if (stateRemapList) this.compStateStore.docLineRemap(path, stateRemapList);
      else this.compStateStore.docLineShift(path, lineShiftListGet(operation, 0));
    }
    if (onApplied) runInAction(onApplied);
    const text = this.embedTextGet(path) ?? textAfter;
    const hash = embedTextHashGet(text);
    await this.sourceAccept(path, text, hash);
    return { code: 0, message: '', data: { text, hash } };
  }

  // ---------- documents held by a component ----------
  // (doc_page_impl_mdx_embed.md#held-by-another-component) the text of an MDX block a card of a card
  // diagram holds is no fence of a file: the component registers how it is read and written, and
  // every operation is applied here and handed to it (heldPathBuild). Its history is the holder's: the
  // page writes no file for it, so its steps are undone where it is held.

  heldDocSet(path: string, holder: HeldDoc) {
    this.heldDocByPath = { ...this.heldDocByPath, [path]: holder };
  }

  // the holder gone (the component unmounted): only the one registered, not a later one
  heldDocRemove(path: string, holder: HeldDoc) {
    if (this.heldDocByPath[path] !== holder) return;
    const { [path]: removed, ...rest } = this.heldDocByPath;
    this.heldDocByPath = rest;
  }

  // why a held document cannot be written now, '' when it can
  heldDocReasonGet(path: string): string {
    const holder = this.heldDocByPath[path];
    return holder ? holder.writeReason : 'what holds this document is not shown any more';
  }

  // the holder's text changed (a step undone where it is held, its text typed elsewhere): the
  // document is read again, unless it is the text it holds already
  heldDocTextChanged(path: string, text: string) {
    const source = this.sourceByPath[path];
    if (!source || source.status !== 'done' || heldTextNormalize(source.text ?? '') === heldTextNormalize(text)) return;
    void this.sourceAccept(path, text, embedTextHashGet(text));
  }

  private async heldEnsure(path: string): Promise<void> {
    const holder = this.heldDocByPath[path];
    if (!holder) {
      runInAction(() => {
        this.sourceByPath[path] = { status: 'error', message: 'what holds this document is not shown any more: open it again from there' };
      });
      return;
    }
    const text = holder.textGet();
    await this.sourceAccept(path, text, embedTextHashGet(text));
  }

  // an operation on a held document: applied to its text here, the text handed to its holder, then
  // accepted as the new text of the document
  private async heldOperationApply(
    path: string,
    operation: any,
    { onApplied, stateRemapList, label = '' }: { onApplied?: () => void; stateRemapList?: { lineFrom: number; lineTo: number | undefined }[]; label?: string },
  ): Promise<EditResult> {
    const holder = this.heldDocByPath[path];
    if (!holder) return { code: -1, message: this.heldDocReasonGet(path) };
    if (holder.writeReason !== '') return { code: -1, message: holder.writeReason };
    const source = this.sourceByPath[path];
    let textAfter: string;
    try {
      textAfter = Array.isArray(operation) ? lineOperationListApply(source.text ?? '', operation) : lineOperationApply(source.text ?? '', operation);
    } catch (error: any) {
      return { code: -1, message: String(error?.message ?? error) };
    }
    // the text is unchanged in its holder since it was read: else it changed elsewhere
    if (heldTextNormalize(holder.textGet()) !== heldTextNormalize(source.text ?? '')) return { code: -2, message: messageConflict };
    let result: EditResult | undefined;
    this.heldWriting = { path, hashBefore: embedHistoryHashGet(source.text ?? ''), hashAfter: embedHistoryHashGet(textAfter), label };
    try {
      result = await holder.textWrite(heldTextNormalize(textAfter));
    } catch (error: any) {
      result = { code: -1, message: String(error?.message ?? error) };
    } finally {
      this.heldWriting = undefined;
    }
    if (!result || result.code !== 0) return { code: result?.code || -1, message: result?.message || 'The document was not written where it is held.' };
    if (this.compStateStore) {
      if (stateRemapList) this.compStateStore.docLineRemap(path, stateRemapList);
      else this.compStateStore.docLineShift(path, lineShiftListGet(operation, 0));
    }
    if (onApplied) runInAction(onApplied);
    const hash = embedTextHashGet(textAfter);
    await this.sourceAccept(path, textAfter, hash);
    return { code: 0, message: '', data: { text: textAfter, hash } };
  }

  // a new item of the local store holding the lines of a code block, as a
  // block of the component Code reads them; the item of a list item too
  // (DocEditStructStore.itemCodeAssetMove)
  async codeAssetItemCreate(path: string, text: string): Promise<EditResult> {
    if (!this.assetStore?.isWritable) return { code: -1, message: this.assetWriteUnavailableReasonGet() };
    const data = codeBlockAssetDataGet(text);
    if (!data) return { code: -1, message: 'the block is not one fenced code block' };
    const resultCreate = await this.assetStore.itemCreate({
      store: ASSET_STORE_ID_LOCAL,
      lang: data.lang,
      text: data.value,
      note: `code block moved from ${path}`,
      docPath: path,
      component: { name: CODE_COMPONENT_NAME },
    });
    const itemId: string = resultCreate.data?.item?.itemId ?? '';
    if (resultCreate.code !== 0 || !itemId) return { code: -1, message: resultCreate.message || 'The asset item was not created.' };
    return { code: 0, message: '', data: { itemId, referenceText: assetRefTextBuild({ store: ASSET_STORE_ID_LOCAL, itemId }) } };
  }

  blockAssetMoveIs(path: string, blockIndex: number): boolean {
    return this.blockAssetMove?.path === path && this.blockAssetMove.blockIndex === blockIndex;
  }

  blockAssetMoveClear() {
    if (this.blockAssetMove?.status === 'submitting') return;
    this.blockAssetMove = undefined;
  }

  // the move is confirmed in the toolbar first, like a deletion: the "to
  // asset" button asks, the confirmation reports editBlockAssetMoveRequest
  async blockAssetMoveConfirmSet(path: string, blockIndex: number): Promise<boolean> {
    if (this.blockAssetMove?.status === 'submitting') return false;
    if (!this.blockAssetMoveIsAvailable(path, blockIndex)) return false;
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return false;
    runInAction(() => {
      this.insertMenu = undefined;
      this.deleteConfirm = undefined;
      this.blockMoveClear();
      this.blockAssetMove = { path, blockIndex, status: 'confirming', message: '' };
    });
    return true;
  }

  blockAssetMoveConfirmIs(path: string, blockIndex: number): boolean {
    return this.blockAssetMoveIs(path, blockIndex) && this.blockAssetMove!.status !== 'error';
  }

  // the inline data of the block becomes an object of the local store of the asset service layer
  // (in its default folder, with the block's language, in the save mode its
  // component declares), and the fenced block is rewritten as the reference
  // to that object by id (lang "asset"). the object gets no name: a name
  // means one object of the store, and the store answers an existing object
  // for a name it has, so naming it after the component would make the
  // second Image block reference the first one's data. the person names it
  // in the asset panel. the object is created first and the document is
  // written last: only that write makes the move happen. when it fails, the
  // object stays in the store, the block keeps its inline data and works as
  // before. requested through the event layer (editBlockAssetMoveRequest).
  private async blockAssetMoveApply(path: string, blockIndex: number): Promise<boolean> {
    if (this.blockAssetMove?.status === 'submitting') return false;
    const failSet = (message: string) => {
      runInAction(() => {
        this.blockAssetMove = { path, blockIndex, status: 'error', message };
      });
    };
    if (!this.assetStore?.isWritable) {
      failSet(this.assetWriteUnavailableReasonGet());
      return false;
    }
    if (!this.blockAssetMoveIsAvailable(path, blockIndex)) {
      failSet('only a component block with inline data in a fenced block can move it into the asset service layer');
      return false;
    }
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return false;
    const model = this.docEditByPath[path]?.model;
    const block = model?.blockList[blockIndex];
    if (!block) return false;
    if (!block.component) return this.blockCodeAssetMoveApply(path, blockIndex, block);
    // the observable copy the store keeps, as in blockMoveApply
    const move = runInAction(() => {
      this.insertMenu = undefined;
      this.deleteConfirm = undefined;
      this.blockMove = undefined;
      this.blockAssetMove = { path, blockIndex, status: 'submitting', message: '' };
      return this.blockAssetMove!;
    });
    const resultCreate = await this.assetStore.itemCreate({
      store: ASSET_STORE_ID_LOCAL,
      lang: block.component.lang,
      text: block.component.raw,
      note: `${block.component.compName} data moved from ${path}`,
      docPath: path,
      dependencyList: this.blockDependencyListGet(block, block.component.raw, path),
      saveMode: compMetaGet(this.blockDefinitionGet(path, blockIndex)).assetSaveMode,
      component: { name: block.component.compName },
    });
    const itemId: string = resultCreate.data?.item?.itemId ?? '';
    if (resultCreate.code !== 0 || !itemId) {
      runInAction(() => {
        move.status = 'error';
        move.message = resultCreate.message || 'The asset item was not created.';
      });
      return false;
    }
    // a component whose instances manage the items of others (meta.assetManage: a card diagram and
    // its cards): its item moved into the folder of its own they lie in by convention, before the
    // block names it (the relation itself is their manager, never this folder: doc_page_impl_asset.md#managed-items)
    const manage = compMetaGet(this.blockDefinitionGet(path, blockIndex)).assetManage;
    if (manage) {
      const created = resultCreate.data.item;
      const groupPath = [created.groupPath ?? '', `${manage.folderPrefix}${itemId}`].filter(Boolean).join('/');
      const resultMove = await this.assetStore.itemMove(ASSET_STORE_ID_LOCAL, itemId, { folder: created.folder, groupPath });
      if (resultMove.code !== 0) {
        runInAction(() => {
          move.status = 'error';
          move.message = `The item ${itemId} was made but not put in a folder of its own: ${resultMove.message}`;
        });
        return false;
      }
    }
    const referenceText = assetRefTextBuild({ store: ASSET_STORE_ID_LOCAL, itemId });
    const text = componentBlockTextBuild(block, { raw: referenceText, lang: ASSET_REF_LANG });
    const result = await this.operationApply(path, blockReplaceOperationBuild(block, text), {
      messageFailure: 'The block was not rewritten as a reference.',
      history: { label: 'Move data to the asset service layer' },
      onApplied: () => {
        if (this.blockAssetMove === move) this.blockAssetMove = undefined;
        this.blockTextPending = { path, blockIndex, text };
      },
    });
    if (result.code !== 0) {
      runInAction(() => {
        move.status = 'error';
        move.message = `${result.message} The data is in the asset service layer as object ${itemId}.`;
      });
      return false;
    }
    void this.assetStore.usageNotify([{ type: 'docChange', docPath: path }]);
    return true;
  }

  // a fenced code block moved into the store: its lines become an item (with
  // the language of the fence, for the component Code), and the block becomes
  // a block of Code reading it, its view and title on the marker; the item
  // first, the document last, as for a component block
  private async blockCodeAssetMoveApply(path: string, blockIndex: number, block: any): Promise<boolean> {
    const move = runInAction(() => {
      this.insertMenu = undefined;
      this.deleteConfirm = undefined;
      this.blockMove = undefined;
      this.blockAssetMove = { path, blockIndex, status: 'submitting', message: '' };
      return this.blockAssetMove!;
    });
    const failSet = (message: string) => {
      runInAction(() => {
        move.status = 'error';
        move.message = message;
      });
      return false;
    };
    const created = await this.codeAssetItemCreate(path, block.text);
    if (created.code !== 0) return failSet(created.message);
    const built = codeBlockAssetTextBuild(block.text, created.data.referenceText);
    if (built.code !== 0) return failSet(built.message);
    const text = built.data;
    const result = await this.operationApply(path, blockReplaceOperationBuild(block, text), {
      messageFailure: 'The block was not rewritten as a reference.',
      history: { label: 'Move data to the asset service layer' },
      onApplied: () => {
        if (this.blockAssetMove === move) this.blockAssetMove = undefined;
        this.blockTextPending = { path, blockIndex, text };
      },
    });
    if (result.code !== 0) return failSet(`${result.message} The lines are in the asset service layer as object ${created.data.itemId}.`);
    void this.assetStore?.usageNotify([{ type: 'docChange', docPath: path }]);
    return true;
  }

  // ---------- side-panel item labels ----------
  // the label of a side-panel item is edited where it is displayed and
  // written back into its yaml file by the development server, in place
  // (doc_page_impl_side_panel.md). the server then reports the new
  // configuration as data, which rebuilds the side panel.

  // an item authored in a side-panel file (the plugin annotated where); an
  // item generated from the source tree has no label to write
  sidePanelTextIsEditable(itemId: string): boolean {
    if (!this.isAvailable || !this.isEditMode) return false;
    return Boolean(this.sidePanelOutlineGet(itemId)?.textSource);
  }

  sidePanelTextIs(itemId: string): boolean {
    return this.sidePanelText?.itemId === itemId;
  }

  // the label edit as one rendered label of the item shows it: the editor
  // (editing / submitting) only in the label the edit was started from; a
  // failed save in every label of the item that can be edited, so the edit
  // can be retried from any of them; nothing in the others
  sidePanelTextStateGet(itemId: string, ownerId: string, isLabelEditable: boolean): EditSidePanelTextState {
    const edit = this.sidePanelText;
    if (!edit || edit.itemId !== itemId) return { status: '', message: '' };
    if (edit.ownerId === ownerId) return { status: edit.status, message: edit.message };
    if (edit.status === 'error' && isLabelEditable) return { status: 'error', message: edit.message };
    return { status: '', message: '' };
  }

  // the label to show for an item: the one just saved, until the new
  // configuration arrives; undefined when the displayed label is current
  sidePanelTextPendingGet(itemId: string): string | undefined {
    return this.sidePanelTextPending?.itemId === itemId ? this.sidePanelTextPending.text : undefined;
  }

  // editing a label is an edit action like any other: the open block
  // session is left (saved) first. a label being edited elsewhere (another
  // item, or another rendering of the same item) is dropped, unsaved, for
  // the new one; one being saved refuses. of two requests started while the
  // session is being left, the later one opens.
  async sidePanelTextEditStart(itemId: string, ownerId: string): Promise<boolean> {
    if (!this.sidePanelTextIsEditable(itemId)) return false;
    if (this.sidePanelText?.status === 'submitting') return false;
    this.sidePanelTextStartOwnerId = ownerId;
    const isLeft = await this.sessionLeave();
    const isRequestCurrent = this.sidePanelTextStartOwnerId === ownerId;
    if (isRequestCurrent) this.sidePanelTextStartOwnerId = undefined;
    if (!isLeft || !isRequestCurrent) return false;
    if (!this.sidePanelTextIsEditable(itemId) || this.sidePanelText?.status === 'submitting') return false;
    runInAction(() => {
      this.insertMenu = undefined;
      this.deleteConfirm = undefined;
      this.blockMoveClear();
      this.blockAssetMoveClear();
      this.sidePanelText = { itemId, ownerId, status: 'editing', message: '' };
    });
    return true;
  }

  // only the label the edit was started from ends it
  sidePanelTextCancel(itemId: string, ownerId: string): boolean {
    const edit = this.sidePanelText;
    if (!edit || edit.itemId !== itemId || edit.ownerId !== ownerId || edit.status === 'submitting') return false;
    this.sidePanelText = undefined;
    return true;
  }

  // a rendered label is gone (the mobile side panel closed, the layout
  // changed, the tree was rebuilt): an edit it was showing is dropped
  // unsaved, as is its waiting request to start one. a save in progress
  // finishes; a failed save stays, shown by the other labels of the item.
  sidePanelTextOwnerRelease(ownerId: string) {
    if (this.sidePanelTextStartOwnerId === ownerId) this.sidePanelTextStartOwnerId = undefined;
    if (this.sidePanelText?.ownerId === ownerId && this.sidePanelText.status === 'editing') this.sidePanelText = undefined;
  }

  // writes the label; an unchanged or empty text only ends the editing.
  // only the label the edit was started from submits it: the blur of any
  // other label, or of one already replaced, is refused
  async sidePanelTextSubmit(itemId: string, ownerId: string, text: string): Promise<EditResult> {
    const edit = this.sidePanelText;
    if (!edit || edit.itemId !== itemId || edit.ownerId !== ownerId || edit.status !== 'editing') {
      return { code: -1, message: 'no label edit is open in this label' };
    }
    const outline = this.sidePanelOutlineGet(itemId);
    if (!outline?.textSource || !this.api) {
      return { code: -1, message: 'the label of this item cannot be edited' };
    }
    const textNext = text.replace(/\s+/g, ' ').trim();
    const textShown = this.docStore.textDisplayGet(outline.textLocalized);
    if (textNext === '' || textNext === textShown.text) {
      runInAction(() => {
        if (this.sidePanelText === edit) this.sidePanelText = undefined;
      });
      return { code: 0, message: '' };
    }
    runInAction(() => {
      edit.status = 'submitting';
      edit.message = '';
    });
    const configDocBefore = this.sourceStore.configDoc;
    const result = await this.api.sidePanelTextApply({
      file: outline.textSource.file,
      nodePath: outline.textSource.path,
      language: textShown.language,
      text: textNext,
      textBase: outline.isTextAuthored ? textShown.text : undefined,
    });
    runInAction(() => {
      if (result.code !== 0) {
        edit.status = 'error';
        edit.message = result.message || 'The label was not saved.';
        return;
      }
      // the new configuration is reported by the server as data; until it
      // is here, the item shows the saved label itself
      if (this.sourceStore.configDoc === configDocBefore) {
        this.sidePanelTextPending = { itemId, text: textNext };
      }
      if (this.sidePanelText === edit) this.sidePanelText = undefined;
    });
    return result;
  }

  private sidePanelOutlineGet(itemId: string): any {
    return this.docStore.treeModel.itemOutlineById.get(itemId);
  }

  // ---------- deletion ----------

  // opens the confirmation of a block deletion. for a block of a component
  // that offers files with its deletion (compDefine deleteFileListGet) the
  // confirmation also lists those files, read after it opens
  // (deleteFileListLoad); nothing is chosen until the author chooses it
  async deleteConfirmSet(path: string, blockIndex: number): Promise<boolean> {
    if (this.deleteConfirm?.status === 'submitting') return false;
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return false;
    const definition = this.blockDefinitionGet(path, blockIndex);
    const isFileChoiceOffered = typeof definition?.deleteFileListGet === 'function';
    const confirm = runInAction(() => {
      this.insertMenu = undefined;
      this.blockMoveClear();
      this.blockAssetMoveClear();
      this.deleteConfirm = {
        path,
        blockIndex,
        status: 'confirming',
        message: '',
        ...(isFileChoiceOffered ? { fileList: [], filePathDeleteList: [], isFileLoading: true, fileMessage: '' } : {}),
      };
      return this.deleteConfirm!;
    });
    if (isFileChoiceOffered) void this.deleteFileListLoad(confirm, definition);
    return true;
  }

  // reads the files the component offers for the confirmation: the block's
  // data (the text of its asset version for a reference block) normalized as
  // the component sees it, the candidates of deleteFileListGet resolved
  // against the document and listed once each. a file cannot be chosen when
  // the block's asset item is used by other blocks (they may read the
  // file), when it is not a file of the collected source, or when the
  // component says so. the result reaches the confirmation only while it
  // is still the open one: a confirmation closed or replaced meanwhile is
  // never filled
  private async deleteFileListLoad(confirm: EditDeleteConfirm, definition: any): Promise<void> {
    const { path, blockIndex } = confirm;
    const isCurrent = () => this.deleteConfirm === confirm;
    try {
      const component = this.docEditByPath[path]?.model?.blockList[blockIndex]?.component;
      if (!component) throw new Error('The block is not a component block.');
      let raw = String(component.raw ?? '');
      let lang = component.lang;
      if (assetRefLangIs(component.lang)) {
        const reference = assetRefParse(component.raw);
        if (reference.message) throw new Error(reference.message);
        if (!this.assetStore) throw new Error('The page has no asset service layer.');
        await this.assetStore.refLoad(reference);
        const state = this.assetStore.refQuery(reference);
        if (state.status !== 'done' || typeof state.version?.text !== 'string') {
          throw new Error(state.message || 'The asset data of the block is not loaded.');
        }
        raw = state.version.text;
        // the data of an asset item is yaml, the format the edit layer
        // writes a block's data into the store as
        lang = 'yaml';
      }
      const { data } = compInputNormalize(definition, { raw, lang, propsAuthored: component.props ?? {} });
      const candidateList: any[] = definition.deleteFileListGet(data) ?? [];
      const assetItem = this.blockAssetItemGet(path, blockIndex);
      const fileByPath = new Map<string, EditDeleteFile>();
      for (const candidate of candidateList) {
        const reference = String(candidate?.path ?? '').trim();
        if (!reference) continue;
        const entry = this.sourceStore.fileResolve(reference, path);
        const filePath = entry?.internalPath ?? reference;
        if (fileByPath.has(filePath)) continue;
        const reason = assetItem && assetItem.usageCountOther > 0
          ? 'other blocks use the asset item of this block and may show this file'
          : !entry
            ? 'not a file of the collected source'
            : String(candidate?.reason ?? '');
        fileByPath.set(filePath, { path: filePath, isDeletable: reason === '', reason });
      }
      runInAction(() => {
        if (isCurrent()) confirm.fileList = [...fileByPath.values()];
      });
    } catch (error: any) {
      runInAction(() => {
        if (isCurrent()) confirm.fileMessage = `The files of the block could not be listed: ${String(error?.message ?? error)}`;
      });
    } finally {
      runInAction(() => {
        if (isCurrent()) confirm.isFileLoading = false;
      });
    }
  }

  // chooses or unchooses one offered file; only a file that can be deleted,
  // and not while the list is read or the deletion runs
  deleteFileSelectedSet(filePath: string, isSelected: boolean) {
    const confirm = this.deleteConfirm;
    if (!confirm?.fileList || confirm.status === 'submitting' || confirm.isFileLoading) return;
    const file = confirm.fileList.find((item) => item.path === filePath);
    if (!file?.isDeletable) return;
    const pathSet = new Set(confirm.filePathDeleteList ?? []);
    if (isSelected) pathSet.add(filePath);
    else pathSet.delete(filePath);
    confirm.filePathDeleteList = [...pathSet];
  }

  deleteFileSelectionClear() {
    const confirm = this.deleteConfirm;
    if (!confirm?.fileList || confirm.status === 'submitting') return;
    confirm.filePathDeleteList = [];
  }

  deleteConfirmClear() {
    if (this.deleteConfirm?.status === 'submitting') return;
    this.deleteConfirm = undefined;
  }

  deleteConfirmIs(path: string, blockIndex: number): boolean {
    return this.deleteConfirm?.path === path && this.deleteConfirm.blockIndex === blockIndex;
  }

  // the asset item a component block's data comes from, when the block is
  // a reference that resolves to one: what deleting the block may delete
  // with it (doc_page_impl_asset.md#items-for-components).
  //   usageCountOther   the other blocks of the documents that reference it
  blockAssetItemGet(path: string, blockIndex: number): {
    store: string; itemId: string; name: string; isDeleted: boolean; isLocked: boolean; usageCountOther: number;
  } | undefined {
    const component = this.docEditByPath[path]?.model?.blockList[blockIndex]?.component;
    if (!component || !assetRefLangIs(component.lang) || !this.assetStore) return undefined;
    const reference = assetRefParse(component.raw);
    if (reference.message) return undefined;
    const itemId = this.assetStore.refItemIdGet(reference);
    const assetItem = itemId ? this.assetStore.itemGet(reference.store, itemId) : undefined;
    if (!assetItem) return undefined;
    const usageCountOther = this.assetStore.usageListGet(reference.store, itemId)
      .filter((usage) => !(usage.place.docPath === path && usage.place.sourceLine === component.markerLine))
      .length;
    return { store: reference.store, itemId, name: assetItem.name, isDeleted: assetItem.isDeleted, isLocked: assetItem.isLocked, usageCountOther };
  }

  // deletes the confirmed block. isAssetDeleted: the asset item the
  // block's data comes from is deleted with it (softly: the deletion mark,
  // restorable in its panel). the object is marked first and the document
  // written last, the write being the step that makes the deletion happen:
  // when it fails, the mark is taken back and both are as they were. a
  // block deleted without its object leaves the object to the store, where
  // an object no block references any more shows as an orphan. the files
  // chosen in the confirmation (filePathDeleteList) go with the same write:
  // the server moves them aside and writes the document in one request
  // (doc_page_impl_block_ops.md#deleting-blocks); the choice is checked
  // against the listed files once more here, so only a file the component
  // offered and that can be deleted is ever named
  async blockDelete(path: string, blockIndex: number, options: { isAssetDeleted?: boolean } = {}): Promise<boolean> {
    const confirm = this.deleteConfirm;
    if (!confirm || confirm.path !== path || confirm.blockIndex !== blockIndex || confirm.status === 'submitting' || confirm.isFileLoading) {
      return false;
    }
    const failSet = (message: string) => {
      runInAction(() => {
        confirm.status = 'error';
        confirm.message = message;
      });
    };
    const filePathDeleteList = [...(confirm.filePathDeleteList ?? [])];
    const isSelectionValid = filePathDeleteList.every((filePath) => (
      confirm.fileList?.some((file) => file.path === filePath && file.isDeletable)
    ));
    if (!isSelectionValid) {
      failSet('A chosen file is not one the block offers for deletion; the block was kept.');
      return false;
    }
    runInAction(() => {
      confirm.status = 'submitting';
      confirm.message = '';
    });
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    const usageChange = blockUsageLinesGet(this.docEditByPath[path]?.model, block);
    const assetItem = options.isAssetDeleted ? this.blockAssetItemGet(path, blockIndex) : undefined;
    const isAssetMarked = Boolean(assetItem && !assetItem.isDeleted);
    if (options.isAssetDeleted && !assetItem) {
      failSet('The asset item of the block is not known, so it was not deleted; the block was kept.');
      return false;
    }
    if (isAssetMarked) {
      const resultAsset = await this.assetStore!.itemDelete(assetItem!.store, assetItem!.itemId);
      if (resultAsset.code !== 0) {
        failSet(`The asset item was not deleted, so the block was kept: ${resultAsset.message}`);
        return false;
      }
    }
    const result = await this.blockDeleteApply(path, blockIndex, () => {
      if (this.deleteConfirm === confirm) this.deleteConfirm = undefined;
    }, filePathDeleteList);
    if (result.code !== 0) {
      if (isAssetMarked) await this.assetStore!.itemRestore(assetItem!.store, assetItem!.itemId);
      failSet(result.message);
      return false;
    }
    if (usageChange) void this.assetStore?.usageNotify([{ type: 'remove', docPath: path, ...usageChange }]);
    return true;
  }

  // ---------- data replacement requested by a component ----------

  // a component asks for its data to be replaced with new text
  // (dataReplaceRequest { raw, dependencyList? }; doc_page_impl_mdx_comp.md
  // #component-awareness). the block is named by event.source; when the
  // block's data is an asset (event.source.asset), the asset item is
  // updated in its save mode and the block is untouched; otherwise the
  // fenced block of the component is rewritten in the document. the
  // dependencies recorded with asset data are what the component's
  // definition extracts from the new data, unless the request names them.
  private async dataReplaceApply(event: DocEvent): Promise<EditResult> {
    const raw = String(event.data.raw ?? '');
    // the language of the data, when the request changes it (the component Code)
    const lang = typeof event.data.lang === 'string' ? event.data.lang.trim() : undefined;
    if (lang !== undefined && (lang === '' || assetRefLangIs(lang) || /[\s`~]/.test(lang))) {
      return { code: -1, message: `dataReplaceRequest: "${lang}" is not a language` };
    }
    const asset = event.source.asset;
    // data in the store: the item is written, the document is not. the block
    // is looked for only to name it and to derive the dependencies of the data;
    // one that is not a root-level block (a block of a list item) is not
    // found, and the item is written all the same
    if (asset?.isFromAsset) {
      if (!this.assetStore?.isWritable) return { code: -1, message: this.assetWriteUnavailableReasonGet() };
      const locatedAsset = await this.blockOfEventLocate(event);
      const isLocated = locatedAsset.code === 0;
      const sourcePath = String(event.source.sourcePath ?? '');
      const compName = isLocated ? locatedAsset.block.component.compName : String(event.source.compId ?? 'component').split('/').pop();
      const dependencyListAsset = Array.isArray(event.data.dependencyList)
        ? event.data.dependencyList
        : isLocated ? this.blockDependencyListGet(locatedAsset.block, raw, locatedAsset.path) : undefined;
      if (lang !== undefined && lang !== this.assetStore.itemGet(asset.store, asset.itemId)?.lang) {
        const resultLang = await this.assetStore.itemMetaSet(asset.store, asset.itemId, { lang });
        if (resultLang.code !== 0) return { code: resultLang.code, data: resultLang.data, message: resultLang.message };
      }
      const result = await this.assetStore.itemUpdate(
        asset.store,
        asset.itemId,
        { text: raw },
        undefined,
        `${compName} data replaced from ${sourcePath}`,
        dependencyListAsset,
      );
      return { code: result.code, data: result.data, message: result.message };
    }
    const located = await this.blockOfEventLocate(event);
    if (located.code !== 0) return { code: -1, message: `dataReplaceRequest: ${located.message}` };
    const { path, blockIndex, block } = located;
    const dependencyList = Array.isArray(event.data.dependencyList)
      ? event.data.dependencyList
      : this.blockDependencyListGet(block, raw, path);

    // made for the session of a held document being saved (its holder writing this block): that
    // session is not left, it is waiting for this write
    const heldWriting = this.heldWriting;
    const isForHeldSession = heldWriting !== undefined && this.session?.path === heldWriting.path;
    const isLeft = isForHeldSession || await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return { code: -1, message: 'the open edit session was not left' };
    const text = componentBlockTextBuild(block, lang !== undefined ? { raw, lang } : { raw });
    return this.operationApply(path, blockReplaceOperationBuild(block, text), {
      messageFailure: 'The data of the block was not replaced.',
      ...(heldWriting ? { history: { ...(heldWriting.label ? { label: heldWriting.label } : {}), docPath: heldWriting.path, embed: { line: 0, hashBefore: heldWriting.hashBefore, hashAfter: heldWriting.hashAfter } } } : {}),
      onApplied: () => {
        this.blockTextPending = { path, blockIndex, text };
      },
    });
  }

  // the component block an event of a component names: in edit mode by its
  // index (event.source.blockIndex, given by the edit body), in reading mode
  // by the marker line of its block (event.source.sourceLine, counted
  // without the frontmatter), for which the document is read and its model
  // built first. a component therefore changes its own block the same way
  // whether the document is edited or read, wherever the page can write
  private async blockOfEventLocate(event: DocEvent): Promise<{ code: 0; path: string; blockIndex: number; block: any } | { code: -1; message: string }> {
    const path = String(event.source.sourcePath ?? '');
    if (!path) return { code: -1, message: 'the event names no document' };
    if (!this.docIsEditable(path)) return { code: -1, message: this.isAvailable ? 'the document cannot be written from the page' : (this.envStore as any).reasonGet?.('edit') || 'the page cannot write documents here' };
    let blockIndex = Number(event.source.blockIndex);
    if (!Number.isInteger(blockIndex)) {
      const sourceLine = Number(event.source.sourceLine);
      if (!Number.isInteger(sourceLine)) return { code: -1, message: 'the event names neither the block index nor the line of the block' };
      if (!this.docEditByPath[path]?.model || this.docEditIsStale(path)) await this.docEditEnsure(path);
      blockIndex = this.docEditByPath[path]?.model?.blockList.findIndex((item: any) => item.component?.markerLine === sourceLine) ?? -1;
      if (blockIndex < 0) return { code: -1, message: `no component block starts at line ${sourceLine} of ${path} (the document changed: read it again)` };
    }
    const block = this.docEditByPath[path]?.model?.blockList[blockIndex];
    if (!block?.component) return { code: -1, message: 'the event names a block that is not a component block' };
    return { code: 0, path, blockIndex, block };
  }

  // a component asks for the props of its marker to change
  // (blockPropSetRequest { props }; doc_page_impl_mdx_comp.md#props-of-a-block):
  // the props named replace those of the same name, a null or empty value
  // removes one, the others stay. the marker is the block's whether its data
  // is inline or an asset reference, so the props of an asset-backed block
  // are set the same way; the data is not touched
  private async blockPropSetApply(event: DocEvent): Promise<EditResult> {
    const propsChange = event.data.props;
    if (!propsChange || typeof propsChange !== 'object' || Array.isArray(propsChange)) {
      return { code: -1, message: 'blockPropSetRequest: props is a mapping { name: value }' };
    }
    for (const [key, value] of Object.entries(propsChange)) {
      if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(key)) return { code: -1, message: `blockPropSetRequest: "${key}" is not a prop name` };
      if (value !== null && value !== undefined && /[,\n]|-->/.test(String(value))) {
        return { code: -1, message: `blockPropSetRequest: the value of ${key} cannot hold ",", a line break or "-->" (write it in the data of the block)` };
      }
    }
    const located = await this.blockOfEventLocate(event);
    if (located.code !== 0) return { code: -1, message: `blockPropSetRequest: ${located.message}` };
    const { path, blockIndex, block } = located;
    const props: Record<string, any> = { ...(block.component.props ?? {}) };
    for (const [key, value] of Object.entries(propsChange)) {
      if (value === null || value === undefined || String(value) === '') delete props[key];
      else props[key] = String(value);
    }
    const isLeft = await this.sessionLeaveForIndexAction(path);
    if (!isLeft) return { code: -1, message: 'the open edit session was not left' };
    const text = componentBlockTextBuild(block, { props });
    return this.operationApply(path, blockReplaceOperationBuild(block, text), {
      messageFailure: 'The props of the block were not changed.',
      history: { label: `Change ${historyBlockNameGet(block)}` },
      onApplied: () => {
        this.blockTextPending = { path, blockIndex, text };
      },
    });
  }

  // the dependencies of a component's data as its definition declares them
  // (compDefine assetDependencyListGet): source references are resolved
  // relative to the document into source paths; a reference naming no
  // file of the source is dropped.
  private blockDependencyListGet(block: any, raw: string, path: string): any[] {
    const compName = String(block.component?.compName ?? '');
    const compId = compIdResolve(this.sourceStore.configDoc, compName);
    const definition = compDefinitionNormalize(compDefinitionGet(this.docStore.compById, compId));
    if (typeof definition?.assetDependencyListGet !== 'function') return [];
    const { data } = compInputNormalize(definition, { raw, lang: block.component.lang, propsAuthored: block.component.props ?? {} });
    const dependencyList: any[] = [];
    for (const dependency of definition.assetDependencyListGet(data) ?? []) {
      if (dependency?.type === 'source') {
        const entry = this.sourceStore.fileResolve(String(dependency.path ?? ''), path);
        if (entry) dependencyList.push({ type: 'source', path: entry.internalPath });
        continue;
      }
      if (dependency?.type === 'asset' && dependency.itemId) {
        dependencyList.push({ type: 'asset', itemId: dependency.itemId, ...(dependency.versionId ? { versionId: dependency.versionId } : {}) });
      }
    }
    return dependencyList;
  }

  // the delete operation of one block, shared by the confirmed deletion and
  // by canceling a created block (which names no files)
  private blockDeleteApply(path: string, blockIndex: number, onApplied: () => void, filePathDeleteList: string[] = [], history?: EditHistoryMeta): Promise<EditResult> {
    const model = this.docEditByPath[path]?.model;
    if (!model || !model.blockList[blockIndex]) {
      return Promise.resolve({ code: -1, message: 'The block no longer exists.' });
    }
    return this.operationApply(path, blockDeleteOperationBuild(model, blockIndex), {
      messageFailure: 'The block was not deleted.',
      onApplied,
      filePathDeleteList,
      history,
    });
  }
}

function blockViewModeKeyBuild(path: string, blockIndex: number): string {
  return `${path}#${blockIndex}`;
}

// what an entry of the history calls a block: its component, else its kind
const historyKindNameByKind: Record<string, string> = {
  paragraph: 'paragraph', heading: 'heading', list: 'list', code: 'code block', table: 'table', blockquote: 'quote',
  math: 'math', html: 'HTML', thematicBreak: 'rule', marker: 'markers', comment: 'comment',
};
function historyBlockNameGet(block: any): string {
  if (block?.component?.compName) return block.component.compName;
  return historyKindNameByKind[block?.kind] ?? (block?.kind ? String(block.kind) : 'block');
}

// the id the writes of one action share
function historyActionIdNew(): string {
  return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

// the lines of a block in the content without frontmatter, the lines the
// usage index counts in (doc_page_impl_asset.md#usage); the model counts
// lines of the whole file
function blockUsageLinesGet(model: any, block: any): { lineStart: number; lineEnd: number } | undefined {
  if (!block) return undefined;
  const lineOffset = model?.frontmatter?.lineEnd ?? 0;
  return { lineStart: block.lineStart - lineOffset, lineEnd: block.lineEnd - lineOffset };
}

// what swapping a block with the next one does to the places of the
// references in them: the lower block moves to where the upper one started,
// the upper one follows the lower one and the lines between them
function blockSwapUsageChangeListBuild(model: any, indexUpper: number, path: string): AssetUsageChange[] {
  const blockUpper = model.blockList[indexUpper];
  const blockLower = model.blockList[indexUpper + 1];
  const linesUpper = blockUsageLinesGet(model, blockUpper)!;
  const linesLower = blockUsageLinesGet(model, blockLower)!;
  return [
    { type: 'move', docPath: path, ...linesLower, docPathTo: path, lineStartTo: linesUpper.lineStart },
    { type: 'move', docPath: path, ...linesUpper, docPathTo: path, lineStartTo: linesUpper.lineStart + (blockLower.lineEnd - blockUpper.lineEnd) },
  ];
}

// where the marker lines of two swapped component blocks go: the lower block
// moves up to the upper one's start, the upper one down by the lower one's
// length (the same arithmetic as the usage changes above), in the lines
// counted without the frontmatter (component.markerLine)
function blockSwapStateRemapListBuild(model: any, indexUpper: number): { lineFrom: number; lineTo: number }[] {
  const blockUpper = model.blockList[indexUpper];
  const blockLower = model.blockList[indexUpper + 1];
  const remapList: { lineFrom: number; lineTo: number }[] = [];
  if (blockLower.component?.markerLine) {
    remapList.push({ lineFrom: blockLower.component.markerLine, lineTo: blockLower.component.markerLine + (blockUpper.lineStart - blockLower.lineStart) });
  }
  if (blockUpper.component?.markerLine) {
    remapList.push({ lineFrom: blockUpper.component.markerLine, lineTo: blockUpper.component.markerLine + (blockLower.lineEnd - blockUpper.lineEnd) });
  }
  return remapList;
}

// the block text an editor's event describes: { text } as is, { raw, props }
// of a component editor rebuilt into the block (submitted props replace the
// authored props of the same name only)
function eventBlockTextGet(eventData: Record<string, any>, block: any): string | undefined {
  if (typeof eventData.text === 'string') return eventData.text;
  if (block?.component && (eventData.raw !== undefined || eventData.props !== undefined)) {
    const props = eventData.props ? { ...block.component.props, ...eventData.props } : undefined;
    return componentBlockTextBuild(block, { raw: eventData.raw, props });
  }
  return undefined;
}

// the code fence at a line of a document (lines of the file): the root-level
// block holding it, or the deepest list item whose own text has that line.
//   { block, blockIndex, item?, text, lineIndex, lineIndexClose }: text is the
//   text of the block or the own text of the item, lineIndex the line of the
//   fence in it, lineIndexClose the line of its closing fence
function codeFenceLocate(model: any, lineFile: number): any {
  const blockIndex = model.blockList.findIndex((one: any) => one.lineStart <= lineFile && lineFile <= one.lineEnd);
  const block = model.blockList[blockIndex];
  if (!block) return undefined;
  let located: any;
  if (!block.list) {
    located = { block, blockIndex, text: block.text, lineIndex: lineFile - block.lineStart };
  } else {
    located = [...block.list.itemByPath.values()]
      .map((item: any) => {
        const lineOwnStart = item.lineStart + (item.isMarkerLineOwn ? 1 : 0);
        const textOwn = listItemTextGet(block.list, item.path);
        return { block, blockIndex, item, text: textOwn, lineIndex: lineFile - lineOwnStart };
      })
      .filter((one: any) => one.lineIndex >= 0 && one.lineIndex < one.text.split('\n').length)
      .sort((a: any, b: any) => b.item.depth - a.item.depth)[0];
  }
  if (!located) return undefined;
  const lineList = located.text.split('\n');
  const open = /^ {0,3}(`{3,}|~{3,})/.exec(lineList[located.lineIndex] ?? '');
  if (!open) return undefined;
  let indexClose = located.lineIndex + 1;
  for (; indexClose < lineList.length; indexClose += 1) {
    const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lineList[indexClose]);
    if (close && close[1][0] === open[1][0] && close[1].length >= open[1].length) break;
  }
  if (indexClose >= lineList.length) return undefined;
  return { ...located, lineIndexClose: indexClose };
}

// two tables of contents with the same entries: their url, their depth and
// their title, which is a React element (rehypeToc), compared by what it is
// made of (its type, its props, its children); a title that cannot be read
// so is never the same
function tocListIsSame(listBefore: any[], listNext: any[]): boolean {
  if (listBefore.length !== listNext.length) return false;
  try {
    return listBefore.every((entry, index) => {
      const other = listNext[index];
      return entry?.url === other?.url && entry?.depth === other?.depth && tocNodeKeyGet(entry?.title) === tocNodeKeyGet(other?.title);
    });
  } catch {
    return false;
  }
}

function tocNodeKeyGet(node: any): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return JSON.stringify(node);
  if (Array.isArray(node)) return `[${node.map(tocNodeKeyGet).join(',')}]`;
  if (typeof node === 'function') return `fn:${node.displayName || node.name || '?'}`;
  if (typeof node !== 'object') return String(node);
  if (node.$$typeof !== undefined) {
    const type = typeof node.type === 'string' ? node.type : node.type?.displayName || node.type?.name || '?';
    const { children, ...props } = node.props ?? {};
    return `<${type} ${JSON.stringify(props, (key, value) => (typeof value === 'function' ? `fn:${value.name}` : value && typeof value === 'object' && value.$$typeof !== undefined ? tocNodeKeyGet(value) : value))}>${tocNodeKeyGet(children)}`;
  }
  return JSON.stringify(node);
}
