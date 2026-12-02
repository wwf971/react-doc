import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { observer } from 'mobx-react-lite';
import { LoaderCircle } from '../../frontend/UICommon.js';
import { useDocStores } from '../../frontend/src/store/context.js';
import { EditValueInline } from '../edit/EditValueInline.jsx';
import { EDIT_POPUP_CLASS } from '../edit/use-edit-outside-pointer.js';
import { SourcePathPicker } from './SourcePathPicker.jsx';
import './DocSource.css';
import { usePointFollow } from '../popup/popup-place.js';

// The location prompt of file creation (doc_page_impl_source.md
// #creating-files): where a file a component holds (a pasted image) is
// written. Open state lives in DocSourceFileStore.prompt. the prompt is
// placed in the element the request anchored it to (the figure of the
// Image: it then scrolls with the image, in a scrolling container and on
// the page alike), else it floats where the pointer was when the file was
// requested (or at the top center of the page). its title, action and the
// folders it offers are the caller's (DocSourceFileStore.locationChoose:
// "Save file to" every folder for a pasted file, "New document" the roots of
// one doc page for the side panel). it holds the folder
// (SourcePathPicker: typed with completion from the folders of the source,
// or picked from them as a tree behind its browse button), the file name,
// Create and Cancel. Escape cancels; a pointer going down outside it
// cancels too, except in the folder suggestions, which SourcePathInput
// renders into the body: choosing one is part of the same operation.
//
// the prompt is part of the editor of the component that asked for the
// file (the edit-popup marker, use-edit-outside-pointer.js): a pointer in
// it does not leave that editor, whose draft the created path is for.
export const SourceFilePrompt = observer(function SourceFilePrompt() {
  const { sourceFileStore } = useDocStores();
  const elementRef = useRef(null);
  const prompt = sourceFileStore.prompt;
  const isOpen = prompt !== undefined;

  useEffect(() => {
    if (!isOpen) return undefined;
    const keyDownHandle = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) sourceFileStore.promptCancel();
    };
    const pointerDownHandle = (event) => {
      if (!elementRef.current || elementRef.current.contains(event.target)) return;
      // the folder suggestions are rendered into the body, outside the dialog
      if (event.target instanceof Element && event.target.closest('.doc-source-path-list')) return;
      sourceFileStore.promptCancel();
    };
    window.addEventListener('keydown', keyDownHandle);
    window.addEventListener('pointerdown', pointerDownHandle, true);
    return () => {
      window.removeEventListener('keydown', keyDownHandle);
      window.removeEventListener('pointerdown', pointerDownHandle, true);
    };
  }, [isOpen, sourceFileStore]);

  // opened at a point (an item of the panel, a link): it stays at what it was opened on while that scrolls
  const pointAt = usePointFollow(isOpen && prompt.point ? { x: prompt.point.clientX, y: prompt.point.clientY } : null, { isSkipped: (element) => Boolean(elementRef.current?.contains(element)) });
  if (!isOpen) return null;
  const isSubmitting = prompt.status === 'submitting';
  // anchored: absolute in the anchor (a positioned element), a little
  // inside its top left corner, never wider than it. the position is not
  // recomputed on scroll: the anchor carries the prompt
  const isAnchored = Boolean(prompt.anchorElement);
  const style = isAnchored
    ? { position: 'absolute', left: '8px', top: '8px', maxWidth: 'calc(100% - 16px)' }
    : prompt.point
      ? { left: `${Math.min(pointAt?.x ?? prompt.point.clientX, window.innerWidth - 360)}px`, top: `${Math.min(pointAt?.y ?? prompt.point.clientY, window.innerHeight - 160)}px` }
      : { left: '50%', top: '4rem', transform: 'translateX(-50%)' };

  const content = (
    <div
      ref={elementRef}
      className={`doc-popover-form doc-source-prompt not-prose ${EDIT_POPUP_CLASS}`}
      role="dialog"
      aria-label={prompt.title}
      style={style}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          sourceFileStore.promptConfirm();
        }
      }}
    >
      <p className="doc-source-prompt-title">{prompt.title}</p>
      <SourcePathPicker
        value={prompt.dirPath}
        spec={prompt.spec}
        label="folder"
        placeholder="~page:root/folder"
        isDisabled={isSubmitting}
        isTreeCollapsible
        onChange={(text) => sourceFileStore.promptDirPathSet(text)}
        onSelect={(path) => sourceFileStore.promptDirPathSet(path)}
      />
      <label className="doc-source-prompt-row">
        <span className="doc-source-prompt-label">name</span>
        <EditValueInline
          value={prompt.name}
          placeholder="file name"
          isLocked={isSubmitting}
          onCommit={(text) => sourceFileStore.promptNameSet(text)}
        />
      </label>
      <div className="doc-source-prompt-actions">
        <button type="button" className="doc-button-dialog doc-source-prompt-button" disabled={isSubmitting} onClick={() => sourceFileStore.promptConfirm()}>{prompt.actionText}</button>
        <button type="button" className="doc-button-dialog doc-source-prompt-button" disabled={isSubmitting} onClick={() => sourceFileStore.promptCancel()}>Cancel</button>
        {isSubmitting ? (
          <span className="doc-status" role="status">
            <LoaderCircle aria-hidden="true" size={12} strokeWidth={2.2} className="doc-spin" />
            <span>{prompt.pendingText}</span>
          </span>
        ) : null}
      </div>
      {prompt.status === 'error' && prompt.message ? (
        <p className="doc-error" role="alert">{prompt.message}</p>
      ) : null}
    </div>
  );
  return isAnchored ? createPortal(content, prompt.anchorElement) : content;
});
