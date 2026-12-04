import { useEffect, useState } from 'react';
import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { CodeEditor } from '../../../main/comp-doc/code-editor/CodeEditor.jsx';
import { EditActions } from '../../../main/comp-doc/edit/EditActions.jsx';
import { EditFloatingPanel } from '../../../main/comp-doc/edit/EditFloatingPanel.jsx';
import { CodeLangField, CodeLinesStore } from './CodeIconView.jsx';

const LANG_TEXT_LIST = ['', 'text', 'txt', 'plaintext', 'plain'];
import './code-fence.css';

// The edit mode Lines of the component Code, in the card and the plain views
// (main/doc_page_impl_mdx_code.md#editing-the-lines-in-place): the lines typed where they stand, in
// the code editor of the dialog (line numbers, folding, the words colored by their language), drawn in
// the frame of the view at the place and the width of the block; the bar of the editor floats over it
// (EditFloatingPanel: where a block of a document floats its bar, or over a card of a diagram):
//
//   Code  [python ▾]  ● Not saved   [✓ Save] [× Cancel]
//   ┌──────────────────────────────────┐
//   │ 1  def add(a, b):                │      the lines, typed here
//   │ 2      return a + b|             │
//   └──────────────────────────────────┘
//
// **The draft is the editor's until it is saved.** Each change is reported as the draft of the
// session (editDraftChange { raw, lang? }) to what holds the block, which keeps it and writes it once,
// when the session ends: Save (Ctrl/⌘ + S, Ctrl/⌘ + Enter), or the block left (a click elsewhere: a
// document saves the block it leaves, a card of a diagram the card left). Cancel (Escape) drops it.
// Whether the draft differs from the lines written is said in the bar (Not saved / No changes), and
// Save is greyed out while it does not. A save that fails keeps the draft, with its message.
//
//   value, lang, title   the lines, their language, the title of the block
//   isNewlineEnd         the data ends with a line break (as a fence's lines do): kept so
//   isLineNumbered       the lines are numbered where they are read: numbered here the same
//   isHeightFilled       a height given by what holds the block (a card sized so): filled, as read
//
// **Each line stands where it was read** (code-fence.css, .doc-code-edit): the type, the height of a
// line and the room around the lines of the view; its numbers in a column as wide as the view's, the
// words starting where they started; long lines wrapped exactly where the view wraps them (a text in
// the plain view) and scrolled sideways where it does not (the card view, by a scrollbar of the same
// thickness). Opening them for typing, and leaving, move nothing.
//   view                 'card' | 'plain': the frame the lines are typed in
//   place                where the block stands (config.place)
//   config, onEvent      the component's: config.edit.session { status, message }
export const CodeEdit = observer(function CodeEdit({ value = '', lang = '', title = '', view = 'card', place, isNewlineEnd = false, isLineNumbered = false, isHeightFilled = false, config = {}, onEvent }) {
  const [store] = useState(() => {
    const one = new CodeLinesStore();
    one.editEnter(value, lang);
    return one;
  });
  const session = config.edit?.session ?? {};
  const isLocked = session.status === 'submitting';
  const langDraft = store.langDraft.trim();
  const isLangChanged = langDraft !== '' && langDraft !== lang;
  const isDirty = store.draft !== value || isLangChanged;
  // a text is set in the type of the words around it and wraps, in the plain view, as it is read there
  const isText = LANG_TEXT_LIST.includes((langDraft || lang).toLowerCase());
  const draftOf = () => {
    const langNow = store.langDraft.trim();
    return { raw: isNewlineEnd ? `${store.draft}\n` : store.draft, ...(langNow !== '' && langNow !== lang ? { lang: langNow } : {}) };
  };
  // the draft told to what holds the block at every change, never written by it before the save
  useEffect(() => reaction(() => [store.draft, store.langDraft], () => { void onEvent?.('editDraftChange', draftOf()); }), [store]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = () => { if (!isLocked) void onEvent?.('editSubmitRequest', draftOf()); };
  const cancel = () => { if (!isLocked) void onEvent?.('editCancelRequest'); };
  return (
    <>
      <div className="doc-code-edit not-prose nodrag nopan nowheel" data-view={view} data-place={place || undefined} data-dirty={isDirty ? '' : undefined}
        data-line-numbers={isLineNumbered ? '' : undefined} data-text={isText ? '' : undefined} data-fill={isHeightFilled ? 'height' : undefined}>
        <CodeEditor
          value={store.draft}
          lang={langDraft || lang}
          isReadOnly={isLocked}
          isWrapped={view === 'plain' && isText}
          label={title || lang || 'Lines'}
          onChange={(text) => store.draftSet(text)}
          onSave={save}
          onCancel={cancel}
        />
      </div>
      <EditFloatingPanel
        label="Code"
        className="doc-code-edit-panel"
        head={(
          <>
            <CodeLangField store={store} isLocked={isLocked} />
            <span className="doc-code-edit-state" data-dirty={isDirty ? '' : undefined} role="status"
              title={isDirty ? 'The lines typed differ from those written: Save writes them, Cancel drops them' : 'The lines are as written'}>
              {isDirty ? 'Not saved' : 'No changes'}
            </span>
          </>
        )}
        actions={(
          <EditActions
            status={session.status === 'error' ? 'error' : isLocked ? 'submitting' : 'editing'}
            message={session.message}
            isSubmitDisabled={!isDirty}
            titleCancel={isDirty ? 'Cancel: drop the changes (Esc)' : 'Cancel: leave the lines (Esc)'}
            onSubmit={save}
            onCancel={cancel}
          />
        )}
      />
    </>
  );
});
