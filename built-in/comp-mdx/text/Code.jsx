import { useEffect } from 'react';
import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { useDocStores } from '../../../main/frontend/src/store/context.js';
import { codeLinesOpen } from '../../../main/comp-doc/code-editor/code-lines-open.js';
import { CODE_EDIT_MODE_LINES, CODE_EDIT_MODE_LINES_DIALOG } from './code-slash.js';
import { DynamicCodeBlock } from '../../../main/comp-doc/mdx-render/DynamicCodeBlock.js';
import { CODE_PLACE_CARD, CODE_PLACE_IN_LIST_ITEM, CODE_PLACE_LIST_ITEM, CODE_VIEW_LIST, codeLineNumbersConfigKeyGet, codeLineNumbersOwnOf, codeViewConfigKeyGet } from '../../../main/frontend/src/lib/rehype-code-view.js';
import { CodeIconView, CodeLinesDialogHost } from './CodeIconView.jsx';
import { CodeEdit } from './CodeEdit.jsx';
import { useAssetPanelIsAvailable } from '../../../main/comp-doc/asset/AssetPanelPopup.jsx';
import './code-fence.css';

// The component Code: lines of code or of text drawn as a fenced code block
// draws them, from its data rather than from the document
// (main/doc_page_impl_mdx_code.md#the-lines-in-the-asset-service-layer). It
// is what a code block becomes when its lines move into the asset service
// layer: the block names the item, and the page hands the component the
// item's text and language, as for any component:
//
//   <!--renderComp=Code,view=icon,title=setup.py-->
//   ```asset
//   store: local
//   itemId: w4okcncucnu
//   ```
//
// written inline (```python and the lines), it draws them the same way.
//
//   data.raw, data.lang   the lines and their language (an item of the store: its text, its lang)
//   data.view             the view its author chose (card | plain | icon), the
//                         view= of the info string it was a fence with; without
//                         one, the config of the document decides by its place,
//                         as for a fence (CodeBlockView, CodeBlockViewAsListItem)
//   data.title            the title of the block, title="…" of the fence it was
//   data.lineNumbers      whether its lines are numbered (true, false, or the
//                         first number), as lineNumbers of a fence; without
//                         it, the config by its place (CodeBlockLineNumbers,
//                         CodeBlockLineNumbersInCard: rehype-code-view.js
//                         codeLineNumbersConfigKeyGet). never in the icon view
//   config.boxGiven       { width, height }: the sides of the box of what holds it that are
//                         given (a card of a diagram sized so): the block fills a
//                         height given, its lines scrolling inside it, so it is drawn
//                         in whatever shape the card has (data-fill)
//   config.place          'listItem': the block is the whole text of a list
//                         item (remark-comment-comp.js marks it); 'card': the
//                         block is the whole of a card of a diagram (no
//                         margins of a block: the box is the card's)
//
// the lines are highlighted in the page (DynamicCodeBlock), since they are
// not part of the compiled document; the figure carries the same attributes
// as a fence's (data-view, data-language, data-place), so every view looks
// the same (code-fence.css). in the icon view the lines are edited in the
// dialog of the tile and saved as the component's data (dataReplaceRequest,
// with lang when the language changed): into the asset item when they are in
// the store (config.assetInfo; its lang changed too), into the block when they
// are written inline (the language of its fence). lines of an item have the
// Asset button in the header of the dialog: the asset panel of the item.
//
// its edit modes (codeExpose.editModeList), chosen where what holds it offers them (the toolbar of a
// block, the group of a card of a diagram, a double click on the card):
//   Lines               the lines typed where they stand (CodeEdit.jsx), in the card and the plain
//                       views: the draft its own until Save; in the icon view (a tile, no room for
//                       them) the dialog of the lines, as below
//   Lines in a dialog   the dialog of the lines opened in Edit, whatever the view; closed, the mode
//                       ends (editSubmitRequest: what the dialog saved was written by its Save)
const LANG_TEXT = 'text';

export const Code = observer(function Code({ data = {}, config = {}, onEvent }) {
  const { assetStore, compStateStore, configStore, editStore, envStore } = useDocStores();
  const modeId = config.isEdit ? config.edit?.modeId : undefined;
  const isEditInPlace = modeId === CODE_EDIT_MODE_LINES;
  const stateKey = config.stateKey;
  const docPathMode = config.sourcePath ?? '';
  const viewOfMode = [data.view, configStore?.valueDocGet(docPathMode, codeViewConfigKeyGet([CODE_PLACE_LIST_ITEM, CODE_PLACE_IN_LIST_ITEM].includes(config.place) ? config.place : undefined))].find((value) => CODE_VIEW_LIST.includes(value)) ?? CODE_VIEW_LIST[0];
  // the dialog of the lines: its own mode, or Lines where the block is a tile
  const isLinesEdit = modeId === CODE_EDIT_MODE_LINES_DIALOG || (isEditInPlace && viewOfMode === 'icon');
  useEffect(() => {
    if (!isLinesEdit || !stateKey) return undefined;
    // a frame after the mode opens, the dialog of this block is there to be opened
    const frame = requestAnimationFrame(() => codeLinesOpen(stateKey));
    let isOpenSeen = false;
    const dispose = reaction(() => Boolean(compStateStore?.stateGet(`${stateKey}|codeLines`)?.value?.isOpen), (isOpen) => {
      if (isOpen) isOpenSeen = true;
      else if (isOpenSeen) void onEvent?.('editSubmitRequest', {});
    });
    return () => { cancelAnimationFrame(frame); dispose(); };
  }, [isLinesEdit, stateKey, compStateStore]); // eslint-disable-line react-hooks/exhaustive-deps
  const isAssetPanelAvailable = useAssetPanelIsAvailable();
  const lang = typeof data.lang === 'string' && data.lang && data.lang !== 'asset' ? data.lang : LANG_TEXT;
  const code = String(data.raw ?? '').replace(/\n$/, '');
  const place = [CODE_PLACE_LIST_ITEM, CODE_PLACE_IN_LIST_ITEM].includes(config.place) ? config.place : undefined;
  const isInCard = config.place === CODE_PLACE_CARD;
  const docPath = config.sourcePath ?? '';
  const view = viewOfMode;
  const title = typeof data.title === 'string' ? data.title : '';
  const isFromAsset = Boolean(config.assetInfo?.isFromAsset);
  let editReason = '';
  // lines written inline are written where the block is: the document it is in says whether that
  // can be now (config.docState: a document of the page, or what holds the block, a card of a
  // diagram, which is written only while its diagram is edited)
  const isHolderWritable = config.docState ? config.docState.isEditAvailable : editStore?.docIsEditable(docPath);
  if (isFromAsset && !assetStore?.isWritable) editReason = 'the asset service layer cannot be written here';
  else if (!isFromAsset && !isHolderWritable) editReason = envStore?.reasonGet?.('edit') || config.docState?.editReason || 'this document cannot be written from the page';
  // what the dialog of the lines needs, in every view (the icon view opens it
  // from its tile, another view from the chip of the block in the editor of a list item)
  const dialogProps = {
    lang,
    title,
    value: code,
    stateConfig: config,
    editReason,
    isEditStart: Boolean(config.docState?.isEditing) && editReason === '',
    onSave: async (text, langNew) => (await onEvent?.('dataReplaceRequest', langNew === undefined ? { raw: text } : { raw: text, lang: langNew }))
      ?? { code: -1, message: 'the lines cannot be written here' },
    // the lines are an item of the store: the Asset button opens its panel
    assetOpen: isFromAsset && isAssetPanelAvailable
      ? {
          onOpen: () => assetStore.panelOpen(config.assetInfo.store, config.assetInfo.itemId, config.assetInfo.versionIdRef ?? '', {
            compName: 'Code',
            propsAuthored: { ...(data.view ? { view: data.view } : {}), ...(title ? { title } : {}) },
            sourcePath: docPath,
            sourceLine: config.sourceLine,
          }),
        }
      : undefined,
  };
  // its line numbers: what it says, else the config of its place (none in a list item); the lines typed
  // in place are numbered as they are read, so nothing moves sideways when they open
  const lineNumbersOwn = codeLineNumbersOwnOf(data.lineNumbers);
  const lineNumbersKey = codeLineNumbersConfigKeyGet(isInCard ? CODE_PLACE_CARD : place);
  const lineNumberStart = lineNumbersOwn ?? (lineNumbersKey && configStore?.valueDocGet(docPath, lineNumbersKey) === true ? 1 : 0);
  // a height given by what holds it: the block fills it, its lines scrolling inside
  const isHeightFilled = Boolean(config.boxGiven?.height);
  if (isEditInPlace && view !== 'icon') {
    return <CodeEdit value={code} lang={lang} title={title} view={view} place={place ?? (isInCard ? CODE_PLACE_CARD : undefined)} isLineNumbered={lineNumberStart > 0} isHeightFilled={isHeightFilled} isNewlineEnd={String(data.raw ?? '').endsWith('\n')} config={config} onEvent={onEvent} />;
  }
  if (view === 'icon') {
    return (
      <CodeIconView
        {...dialogProps}
        lineCount={code === '' ? 0 : code.split('\n').length}
        place={place}
        align={configStore?.valueDocGet(docPath, 'CodeBlockIconAlign') === 'top' ? 'top' : 'bottom'}
      />
    );
  }
  return (
    <>
      <DynamicCodeBlock
        code={code}
        lang={lang}
        codeblock={{
          title: title || undefined,
          // the margin of a block of the document, as a fence's; the views set their own, and a block that
          // is a card has none (the card is its frame)
          className: view === 'card' && place === undefined && !isInCard ? 'my-4' : undefined,
          'data-view': view,
          'data-language': lang,
          'data-place': place ?? (isInCard ? CODE_PLACE_CARD : undefined),
          'data-code-key': config.stateKey || undefined,
          'data-fill': isHeightFilled ? 'height' : undefined,
          ...(lineNumberStart > 0 ? { 'data-line-numbers': true, ...(lineNumberStart > 1 ? { 'data-line-numbers-start': lineNumberStart } : {}) } : {}),
        }}
      />
      <CodeLinesDialogHost {...dialogProps} />
    </>
  );
});
