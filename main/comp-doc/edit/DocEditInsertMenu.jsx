import { compFamilyGroupList } from '../registry/comp-family.js';
import { useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowLeft, ClipboardPaste, LoaderCircle, Plus, Search } from '../../frontend/UICommon.js';
import { useDocStores } from '../../frontend/src/store/context.js';
import { useDocEditDoc } from './DocEditDocContext.js';
import { editTemplateListBuild, editTemplateSearch } from './edit-template.js';
import { ObjectSearchPanel } from '../object/ObjectSearchPanel.jsx';
import './DocEdit.css';

// The menu of an insert button: the starting texts of a new block
// (edit-template.js) for this document. It floats below the toolbar that
// opened it (DocEditBlockToolbar, or the empty-document notice) and adds
// nothing to the flow:
//
//   [🔍 search blocks and components          ]
//   Text        [¶ Paragraph] [H Heading] [≡ List] …
//   Components  [▣ FileTree] [▣ Image] …   +12 more: search
//   Services    [▦ Note DB · Notes] [▦ Note DB · Settings] …
//
// the rows list the basic blocks, the components marked isInsertCommon and
// the dashboards of the service templates the backend knows
// (doc_page_impl_service_dashboard.md#creating-a-dashboard), each row in
// the order of edit-template.js: the ranked entries first, by rank
// (EditInsertRankByEntry of the document, doc_page_impl_edit.md#the-order-of-the-insert-menu);
// the search finds every entry by tag name, label and description, the
// ranked matches first by rank, then the others by where they match, and
// after them the objects an entry naming an object would be asked for (a
// frontend object by its name or the label of its type: "cv" finds the CVs
// of the page, though no component is named so), each written at once as
// that entry's block. its
// results open in a dropdown floating over the rows, so the menu keeps its
// height while the author types. matched text is highlighted. ArrowDown /
// ArrowUp move in the results, Enter takes the highlighted one (the first
// when none is), Escape clears the search, and a second Escape closes the
// menu; a pointer going down outside the toolbar closes it too.
//
// choosing an entry writes its text to the document as the new block, at
// the border of the open menu (DocEditStore.insertMenu), and opens it in
// edit mode in its place (DocEditStore.blockCreate). an entry of an
// isAssetOnly component creates its asset item first and writes a
// reference block to it (DocEditStore.blockCreateAsAsset).
//
// an entry whose component names an object (meta.insertObjectPick: the
// Frontend Object) does not write at once: the menu shows the pick step in
// place of its rows, a search of the object registry limited to the types of
// the pick (all of them listed before anything is typed), and, when the pick
// offers it, one button per type creating a new object of it; the object
// chosen or created is written into the new block (textForObjectGet).
// Escape or the back button returns to the rows.
//
// Paste… at the end of the Text row opens the review of a paste
// (doc_page_impl_block_ops.md) for this border, with an empty text for the
// author to paste Markdown / MDX into. it is shown when the host supplies
// the panel component that frames the review.
export const DocEditInsertMenu = observer(function DocEditInsertMenu() {
  const { editStore } = useDocStores();
  const menu = editStore.insertMenu;
  if (!menu) return null;
  // a menu opened for another border starts with an empty search
  return <DocEditInsertMenuOpen key={`${menu.path}#${menu.blockIndexAnchor}#${menu.borderIndex}`} menu={menu} />;
});

const DocEditInsertMenuOpen = observer(function DocEditInsertMenuOpen({ menu }) {
  const { compById, compConfigHost, configStore, editStore, objectStore, pasteStore, serviceStore, sourceStore } = useDocStores();
  const isPasteShown = Boolean(pasteStore && compConfigHost.panelComponent);
  const { path, format } = useDocEditDoc();
  const [query, querySet] = useState('');
  const [indexActive, indexActiveSet] = useState(-1);
  const serviceDashboardList = serviceStore.dashboardInsertList;
  const rankByEntry = configStore.valueDocGet(path, 'EditInsertRankByEntry');
  const templateList = useMemo(
    () => editTemplateListBuild({
      configDoc: sourceStore.configDoc,
      compById,
      docPath: path,
      docFormat: format,
      compConfigGet: (compId) => configStore.compConfigGet(compId, path),
      serviceDashboardList,
      rankByEntry,
    }),
    [compById, configStore, format, path, rankByEntry, serviceDashboardList, sourceStore.configDoc],
  );
  // what the words find, the members of a family of components gathered under its path (Meeting ›
  // Reservation), at the place of the first of them (registry/comp-family.js)
  const resultTemplateList = useMemo(() => compFamilyGroupList(editTemplateSearch(templateList, query), (result) => (result.template.familyLeaf ? result.template : null))
    .flatMap((group) => group.entryList.map((result, index) => (group.familyKey && index === 0 ? { ...result, familyHeading: group.familyText } : result))), [templateList, query]);
  const isSubmitting = menu.status === 'submitting';
  const isQuery = query.trim() !== '';
  // the objects of the entries that name one, found by the same words: asked of the registry
  // once per entry while something is typed (kept by the registry), narrowed here
  const resultList = [...resultTemplateList, ...(isQuery ? objectSearch(templateList, query, objectStore) : [])];
  const templateListText = templateList.filter((template) => template.group === 'text');
  // the common components, a family of them one chip naming its root (Meeting): a click finds its members,
  // gathered under their paths (registry/comp-family.js)
  const templateListCommon = templateList.filter((template) => template.group === 'component' && template.isCommon).reduce((list, template) => {
    const root = template.family?.[0];
    if (!root) return [...list, template];
    if (list.some((one) => one.familyRootId === root.id)) return list;
    return [...list, { id: `family:${root.id}`, familyRootId: root.id, label: root.label, icon: template.icon, description: `Every ${root.label.toLowerCase()} card, by its kind` }];
  }, []);
  const countComponentOther = templateList.filter((template) => template.group === 'component' && !template.isCommon).length;
  const templateListService = templateList.filter((template) => template.group === 'service');

  const templatePick = menu.pickTemplateId ? templateList.find((template) => template.id === menu.pickTemplateId) : undefined;

  // a result of the search: an entry, or an object written as the block of its entry
  const resultChoose = (result) => {
    if (!result.objectRef) {
      choose(result.template);
      return;
    }
    if (isSubmitting) return;
    const text = result.template.textForObjectGet(result.objectRef);
    if (text) void editStore.blockCreate(path, text);
    else editStore.insertMenuMessageSet(`${result.template.compName} starts no block for ${result.objectRef}`);
  };

  const choose = (template) => {
    if (isSubmitting) return;
    if (template.objectPick) {
      editStore.insertMenuPickSet(template.id);
      return;
    }
    if (template.isAssetOnly) {
      void editStore.blockCreateAsAsset(path, template);
      return;
    }
    void editStore.blockCreate(path, template.text);
  };

  const queryChange = (text) => {
    querySet(text);
    indexActiveSet(-1);
  };

  const keyDownHandle = (event) => {
    // the search of the pick step answers its own keys (Escape: back)
    if (templatePick) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (isQuery) queryChange('');
      else editStore.insertMenuClose();
    }
  };

  const searchKeyDownHandle = (event) => {
    if (event.nativeEvent?.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (resultList.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      indexActiveSet((indexActive + step + resultList.length) % resultList.length);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const result = resultList[indexActive] ?? resultList[0];
      if (result) resultChoose(result);
    }
  };

  const buttonRender = (template) => (
    <button
      key={template.id}
      type="button"
      disabled={isSubmitting}
      title={template.description || undefined}
      onClick={() => (template.familyRootId ? queryChange(template.label.toLowerCase()) : choose(template))}
    >
      <template.icon size={12} aria-hidden="true" />
      {/* an entry that asks for an object first reads as its label with "…", as Paste… does */}
      <span>{template.familyRootId ? `${template.label}…` : template.objectPick ? `${template.label}…` : template.group === 'component' ? template.compName : template.label}</span>
    </button>
  );

  if (templatePick) {
    return (
      <div className="doc-edit-insert-menu not-prose" role="menu" aria-label={`Insert ${templatePick.label}`} onKeyDown={keyDownHandle}>
        <DocEditInsertPick menu={menu} template={templatePick} path={path} />
      </div>
    );
  }

  return (
    <div
      className="doc-edit-insert-menu not-prose"
      role="menu"
      aria-label="Insert a block"
      onKeyDown={keyDownHandle}
    >
      <div className="doc-search-field">
        <Search className="doc-search-field-icon" size={12} aria-hidden="true" />
        <input
          type="text"
          className="doc-search-field-input"
          value={query}
          placeholder="Search blocks and components"
          aria-label="Search blocks and components"
          role="combobox"
          aria-expanded={isQuery}
          aria-autocomplete="list"
          autoFocus
          disabled={isSubmitting}
          spellCheck={false}
          onChange={(event) => queryChange(event.target.value)}
          onKeyDown={searchKeyDownHandle}
        />
        {isQuery ? (
          <div className="doc-search-result-list doc-edit-insert-result-list" role="listbox" aria-label="Search results">
            {resultList.length === 0 ? (
              <span className="doc-search-none">nothing matches “{query.trim()}”</span>
            ) : resultList.map((result, index) => [
              result.familyHeading ? <span key={`family:${result.template.id}`} className="doc-edit-insert-family" role="presentation">{result.familyHeading}</span> : null,
              <div
                key={result.objectRef ? `${result.template.id}:${result.objectRef}` : result.template.id}
                className="doc-search-result"
                role="option"
                aria-selected={index === indexActive}
                data-active={index === indexActive ? '' : undefined}
                title={result.description || undefined}
                // a pointer down would take the focus from the search field
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => resultChoose(result)}
              >
                <result.template.icon size={13} aria-hidden="true" />
                <span className="doc-search-result-name">{textHighlight(result.name, result.queryLower)}</span>
                {result.label !== '' ? (
                  <span className="doc-search-result-label">{textHighlight(result.label, result.queryLower)}</span>
                ) : null}
                {result.description ? (
                  <span className="doc-search-result-description">{textHighlight(result.description, result.queryLower)}</span>
                ) : null}
              </div>,
            ])}
          </div>
        ) : null}
      </div>
      <div className="doc-edit-insert-group" role="group" aria-label="Text">
        <span className="doc-edit-insert-group-label">Text</span>
        {templateListText.map(buttonRender)}
        {isPasteShown ? (
          <button
            type="button"
            disabled={isSubmitting}
            title="Paste Markdown or MDX, review its blocks, then insert them"
            onClick={() => void pasteStore.open({ borderIndex: menu.borderIndex })}
          >
            <ClipboardPaste size={12} aria-hidden="true" />
            <span>Paste…</span>
          </button>
        ) : null}
      </div>
      {templateListCommon.length > 0 || countComponentOther > 0 ? (
        <div className="doc-edit-insert-group" role="group" aria-label="Components">
          <span className="doc-edit-insert-group-label">Components</span>
          {templateListCommon.map(buttonRender)}
          {countComponentOther > 0 ? (
            <span className="doc-edit-insert-more">+{countComponentOther} more: search</span>
          ) : null}
        </div>
      ) : null}
      {templateListService.length > 0 ? (
        <div className="doc-edit-insert-group" role="group" aria-label="Services">
          <span className="doc-edit-insert-group-label">Services</span>
          {templateListService.map(buttonRender)}
        </div>
      ) : null}
      {isSubmitting ? (
        <span className="doc-edit-insert-status" role="status">
          <LoaderCircle aria-hidden="true" size={12} strokeWidth={2.2} className="doc-spin" />
          <span>Creating the block…</span>
        </span>
      ) : null}
      {menu.status === 'error' && menu.message ? (
        <span className="doc-error doc-edit-message" role="alert">{menu.message}</span>
      ) : null}
    </div>
  );
});

// the pick step of an entry naming an object: back to the rows, the search
// of the objects of its types, and the creation of a new one (frontend
// objects: one button per type the doc pages offer below the pick's types)
const DocEditInsertPick = observer(function DocEditInsertPick({ menu, template, path }) {
  const { editStore, objectFrontendStore, objectStore } = useDocStores();
  const isSubmitting = menu.status === 'submitting';
  const pick = template.objectPick;
  const typeCreateList = pick.isCreateOffered && objectFrontendStore
    ? objectFrontendStore.typeOfferList.filter((type) => pick.typeList.some((typeId) => objectStore.typeRegistry.isAssignable(type.id, typeId)))
    : [];
  const write = (objectRef) => {
    const text = template.textForObjectGet(objectRef);
    if (!text) {
      editStore.insertMenuMessageSet(`${template.compName} starts no block for ${objectRef}`);
      return;
    }
    void editStore.blockCreate(path, text);
  };
  const create = async (typeId) => {
    if (isSubmitting || objectFrontendStore.write.status === 'submitting') return;
    const result = await objectFrontendStore.createForInsert(typeId, path);
    if (result.code !== 0) {
      editStore.insertMenuMessageSet(result.message);
      return;
    }
    write(result.data.ref);
  };
  const isCreating = objectFrontendStore?.write.status === 'submitting' && objectFrontendStore.write.route === 'create';
  return (
    <>
      <div className="doc-edit-insert-group" role="group" aria-label={template.label}>
        <button type="button" disabled={isSubmitting} title="back to the blocks (Esc)" onClick={() => editStore.insertMenuPickSet('')}>
          <ArrowLeft size={12} aria-hidden="true" />
          <span>Back</span>
        </button>
        <span className="doc-edit-insert-group-label">{template.label}: pick one</span>
      </div>
      <ObjectSearchPanel
        sessionKey={`insertMenu:pick:${template.id}`}
        typeList={pick.typeList}
        isFilterShown={false}
        isAutoFocus
        placeholder={`Search: a name, a type, an id (${template.label})`}
        onChoose={(hit) => write(hit.descriptor.ref)}
        onClose={() => editStore.insertMenuPickSet('')}
      />
      {typeCreateList.length > 0 ? (
        <div className="doc-edit-insert-group" role="group" aria-label="Create a new one">
          <span className="doc-edit-insert-group-label">New</span>
          {typeCreateList.map((type) => (
            <button
              key={type.id}
              type="button"
              disabled={isSubmitting || isCreating}
              title={`a new ${type.label}${type.docPageAlias ? ` (a type of ${type.docPageAlias})` : ''}, written into this block`}
              onClick={() => void create(type.id)}
            >
              <Plus size={12} aria-hidden="true" />
              <span>{type.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {isSubmitting || isCreating ? (
        <span className="doc-edit-insert-status" role="status">
          <LoaderCircle aria-hidden="true" size={12} strokeWidth={2.2} className="doc-spin" />
          <span>{isCreating ? 'Creating the object…' : 'Creating the block…'}</span>
        </span>
      ) : null}
      {menu.status === 'error' && menu.message ? <span className="doc-error doc-edit-message" role="alert">{menu.message}</span> : null}
    </>
  );
});

// the objects an entry naming an object (objectPick) would be asked for, matching the
// query by their name, the label of their type or their description; each is written as
// the block of that entry at once. the registry is asked for the objects of the pick's
// types and keeps its answer, so typing costs one query per entry
const OBJECT_RESULT_COUNT_MAX = 12;
function objectSearch(templateList, query, objectStore) {
  const queryLower = query.trim().toLowerCase();
  if (queryLower === '' || !objectStore) return [];
  const resultList = [];
  for (const template of templateList) {
    if (!template.objectPick || !template.textForObjectGet) continue;
    const objectList = objectStore.queryStateGet({ typeList: template.objectPick.typeList, limit: 200 }).result?.objectList ?? [];
    for (const descriptor of objectList) {
      const typeLabel = descriptor.typeList[0] ? objectStore.typeLabelGet(descriptor.typeList[0]) : '';
      if (!`${descriptor.label} ${typeLabel} ${descriptor.description}`.toLowerCase().includes(queryLower)) continue;
      resultList.push({ template, objectRef: descriptor.ref, name: descriptor.label, label: typeLabel, description: `${template.label} · ${descriptor.description}`, queryLower });
      if (resultList.length >= OBJECT_RESULT_COUNT_MAX) return resultList;
    }
  }
  return resultList;
}

// the text with every occurrence of the query marked
function textHighlight(text, queryLower) {
  const textLower = text.toLowerCase();
  const partList = [];
  let indexStart = 0;
  let indexMatch = textLower.indexOf(queryLower);
  while (indexMatch !== -1) {
    if (indexMatch > indexStart) partList.push(text.slice(indexStart, indexMatch));
    const indexEnd = indexMatch + queryLower.length;
    partList.push(<mark key={indexMatch} className="doc-search-match">{text.slice(indexMatch, indexEnd)}</mark>);
    indexStart = indexEnd;
    indexMatch = textLower.indexOf(queryLower, indexStart);
  }
  if (indexStart < text.length) partList.push(text.slice(indexStart));
  return partList;
}
