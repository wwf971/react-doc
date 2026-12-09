import { Eye, Pencil } from '../../frontend/UICommon.js';
import './DocEdit.css';

// The View / Edit switch of something read and edited in one place (a block in the block popup, a document
// in its popup, a thing a host draws outside the documents): a segmented control, the state it is in
// marked, the other asked for by a click on it (doc_page_impl_popup.md#the-dialog). One look everywhere
// (.doc-edit-segment); a page never draws a View / Edit pair of its own.
//
//   <EditViewSwitch mode onView onEdit isBusy? editReason? viewTitle? editTitle? ariaLabel? />
//   mode        'view' | 'edit'
//   onView      asked for by a click on View (while in Edit): leave, saving
//   onEdit      asked for by a click on Edit (while in View): enter
//   isBusy      both greyed while a change of mode or a save runs
//   editReason  why Edit cannot be chosen, '' when it can: greyed, the reason its title
export function EditViewSwitch({ mode, onView, onEdit, isBusy = false, editReason = '', viewTitle = 'View', editTitle = 'Edit', ariaLabel = 'Mode', className = '' }) {
  const isEdit = mode === 'edit';
  return (
    <span className={`doc-edit-segment${className ? ` ${className}` : ''}`} role="group" aria-label={ariaLabel}>
      <button type="button" className={isEdit ? undefined : 'is-active'} aria-pressed={!isEdit} disabled={isBusy}
        title={viewTitle} onClick={() => { if (isEdit) onView?.(); }}>
        <Eye aria-hidden="true" size={12} strokeWidth={2.2} />
        <span>View</span>
      </button>
      <button type="button" className={isEdit ? 'is-active' : undefined} aria-pressed={isEdit} disabled={isBusy || (!isEdit && editReason !== '')}
        title={editReason || editTitle} onClick={() => { if (!isEdit) onEdit?.(); }}>
        <Pencil aria-hidden="true" size={12} strokeWidth={2.2} />
        <span>Edit</span>
      </button>
    </span>
  );
}
