import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { makeAutoObservable, toJS } from 'mobx';
import { X } from '../../../../main/frontend/UICommon.js';
import { EditActions } from '../../../../main/comp-doc/edit/EditActions.jsx';
import { EditFloatingPanel } from '../../../../main/comp-doc/edit/EditFloatingPanel.jsx';
import { EditValueInline } from '../../../../main/comp-doc/edit/EditValueInline.jsx';
import { MediaDropArea } from '../MediaDropArea.jsx';
import { mediaFileListCreate, mediaFileTakeOf } from '../media-file.js';
import { FileGridRender } from './FileGrid.jsx';
import { FILE_GRID_VIEW_LIST, fileGridDataParse, fileGridOptionsOf, fileGridRawBuild, fileListWithAdded } from './FileGridData.js';
import './FileGrid.css';

// The 'files' edit mode of FileGrid. The grid stays where it is, drawn from the draft by the same
// FileGridRender, each file with its remove button (shown the whole time, not on hover); files
// dropped on it are added to the draft; how every file is drawn (view) and the width of a file are
// in the floating bar. Every change is reported as the new yaml (editDraftChange), so leaving the
// block saves it; the yaml itself is the built-in source mode.
export const FileGridEdit = observer(function FileGridEdit({ data = {}, config = {}, onEvent }) {
	const [store] = useState(() => new FileGridEditStore(data));
	const session = config.edit?.session ?? {};
	const isLocked = session.status === 'submitting';
	const draftChange = (change) => {
		change();
		void onEvent?.('editDraftChange', { raw: store.rawYaml });
	};
	const fileTake = mediaFileTakeOf(config, { hasDraft: true });
	const fileListTake = async (fileList) => {
		const { keptList, message } = await mediaFileListCreate(onEvent, fileList, (file) => file.name || 'file', { dirPath: String(config.compConfig?.FileStoreDir ?? '') });
		if (keptList.length) draftChange(() => store.fileListAdd(keptList.map((kept) => ({ src: kept.path, name: kept.name, ...(kept.sizeText ? { size: kept.sizeText } : {}) }))));
		return { message };
	};
	const options = fileGridOptionsOf(store.fields);
	return (
		<>
			<MediaDropArea isAvailable={fileTake.isAvailable && !isLocked} typeWord="files" onFileListTake={fileListTake}>
				<FileGridRender fileList={store.fileList} options={options} config={config}
					emptyText={fileTake.isAvailable ? 'No files yet: drop files here' : 'No files'}
					slotRender={(file, index, download) => (
						<div className="doc-file-grid-slot">
							{download}
							<button type="button" className="doc-file-grid-slot-remove nodrag nopan" disabled={isLocked}
								title={`Remove ${file.name || file.src} from the grid`} aria-label={`Remove ${file.name || file.src} from the grid`}
								onClick={() => draftChange(() => store.fileRemove(index))}>
								<X size={12} aria-hidden="true" />
							</button>
						</div>
					)} />
			</MediaDropArea>
			<EditFloatingPanel
				label="FileGrid"
				head={(
					<>
						<span className="doc-edit-segment" role="group" aria-label="How every file is drawn">
							{FILE_GRID_VIEW_LIST.map((view) => (
								<button key={view} type="button" className={options.view === view ? 'is-active' : ''} aria-pressed={options.view === view}
									disabled={isLocked} onClick={() => draftChange(() => store.fieldSet('view', view === 'detailed' ? '' : view))}>
									{view}
								</button>
							))}
						</span>
						<label className="doc-file-grid-edit-field">
							<span className="doc-file-grid-edit-field-name">itemWidth</span>
							<EditValueInline value={store.fields.itemWidth === undefined ? '' : String(store.fields.itemWidth)} placeholder="(default)" isLocked={isLocked}
								onCommit={(value) => draftChange(() => store.fieldSet('itemWidth', value))} />
						</label>
						{store.message ? <span className="doc-error doc-edit-message" role="alert">{store.message}</span> : null}
					</>
				)}
				actions={(
					<EditActions status={session.status} message={session.message}
						onSubmit={() => { if (!isLocked) void onEvent?.('editSubmitRequest'); }}
						onCancel={() => { if (!isLocked) void onEvent?.('editCancelRequest'); }} />
				)}
			/>
		</>
	);
});

// the draft of a FileGrid being edited: its files and its fields as plain data; fields the editor
// does not know are kept as written
class FileGridEditStore {
	fields = { files: [] };
	fileList = [];
	message = '';

	constructor(data = {}) {
		makeAutoObservable(this);
		try {
			const { fields, fileList } = fileGridDataParse(data);
			this.fields = fields;
			this.fileList = fileList;
		} catch (error) {
			this.message = String(error?.message ?? error);
		}
	}

	fileListAdd(fileAddList) {
		this.fileList = fileListWithAdded(toJS(this.fileList), fileAddList);
	}

	fileRemove(index) {
		this.fileList.splice(index, 1);
	}

	// a field: a number stays a number, an empty value removes the key
	fieldSet(name, value) {
		const valueText = String(value ?? '').trim();
		if (valueText === '') {
			delete this.fields[name];
			return;
		}
		this.fields[name] = /^\d+(?:\.\d+)?$/.test(valueText) ? Number(valueText) : valueText;
	}

	get rawYaml() {
		return fileGridRawBuild(toJS(this.fields), toJS(this.fileList));
	}
}
