import { observer } from 'mobx-react-lite';
import { useDocStores } from '../../../../main/frontend/src/store/context.js';
import { RegisteredComp } from '../../../../main/comp-doc/registry/RegisteredComp.jsx';
import { compIdResolve } from '../../../../main/comp-doc/registry/comp-registry.js';
import { fileDownloadDataParse } from './FileDownloadData.js';
import { assetFileValueIs } from '../../../../main/frontend/src/lib/doc-asset-file.js';
import './FileDownload.css';

// A file of the document source as a download card (data: FileDownloadData.js).
// The file is resolved like the src of an Image (config.assetUrlGet, the
// doc page source service layer by default; a file kept as an item of the
// asset service layer, asset:local/{itemId}, by the asset store, drawn as
// being read until its host has read it). The icon is a registered component of placement
// fileDownloadIcon: data.icon, else config.iconByExtension[extension] (a host
// setting through compConfigHost), else config.iconFallback, by default
// common/FileIcon.
//
// A host whose files have no address to give before they are asked for (a file kept in pieces,
// encrypted, or behind an address that expires) gives config.fileOpenGet(src) through
// compConfigHost: it answers a function opening that file ({ name }), or nothing for a file it
// does not keep. The card is then a button calling it at a click, with the same look; the
// component fetches and writes nothing itself (doc_page_impl_mdx_comp.md#files-a-component-is-given).
const iconIdFallbackDefault = 'common/FileIcon';

export const FileDownload = observer(function FileDownload({ data = {}, config = {} }) {
	const { compById, sourceStore } = useDocStores();
	let value;
	let errorMessage = '';
	try {
		value = fileDownloadDataParse(data);
	} catch (error) {
		errorMessage = String(error.message ?? error);
		value = {
			extension: '',
			fileName: 'Invalid download',
			icon: '',
			size: '',
			src: '',
			view: 'detailed',
		};
	}

	// opened by its host when asked (fileOpenGet), else an address the browser downloads
	const fileOpen = errorMessage ? undefined : config.fileOpenGet?.(value.src);
	const isOpenedByHost = typeof fileOpen === 'function';
	const sourceUrl = errorMessage || isOpenedByHost ? '' : config.assetUrlGet?.(value.src);
	const isReading = !errorMessage && !isOpenedByHost && !sourceUrl && assetFileValueIs(value.src);
	if (!sourceUrl && !errorMessage && !isReading && !isOpenedByHost) errorMessage = `Download file not found: ${value.src}`;
	const iconName = value.icon || config.iconByExtension?.[value.extension] || '';
	const iconIdRequested = iconName ? compIdResolve(sourceStore.configDoc, iconName) : '';
	const iconId = compById[iconIdRequested] ? iconIdRequested : (config.iconFallback ?? iconIdFallbackDefault);
	const icon = (
		<span className="file-download-icon">
			<RegisteredComp
				compId={iconId}
				input={{ data: { extension: value.extension, fileName: value.fileName } }}
				placement="fileDownloadIcon"
			/>
		</span>
	);
	const content = value.view === 'compact' ? (
		<>
			{icon}
			<span className="file-download-name">{value.fileName}</span>
		</>
	) : (
		<>
			{icon}
			<span className="file-download-details">
				<span className="file-download-name" title={value.fileName}>{value.fileName}</span>
				<span className="file-download-size">{errorMessage || (isReading ? 'Reading the file…' : value.size || 'Download')}</span>
			</span>
		</>
	);
	const className = `file-download file-download-${value.view} not-prose`;

	if (isReading) {
		return (
			<span className={`${className} file-download-disabled`} aria-busy="true" title={`${value.fileName}: reading the file`}>
				{content}
			</span>
		);
	}

	if (errorMessage) {
		return (
			<span className={`${className} file-download-disabled`} role="alert" aria-disabled="true" title={errorMessage}>
				{content}
			</span>
		);
	}

	if (isOpenedByHost) {
		return (
			<button type="button" className={`${className} file-download-button`} title={value.fileName} onClick={() => { void fileOpen({ name: value.fileName }); }}>
				{content}
			</button>
		);
	}

	return (
		<a className={className} href={sourceUrl} download={value.fileName} title={value.fileName}>
			{content}
		</a>
	);
});
