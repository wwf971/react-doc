import { FileIcon, FileText, Link2, LoaderCircle, X } from '../../../../main/frontend/UICommon.js';
import { ATTACH_KIND_IMAGE, ATTACH_KIND_TEXT, sizeTextGet } from './chat-asset.js';
import { aiWord as w } from '../word/ai-word.js';
import './Chat.css';

// The chips of a message: an asset standing over the box (and over the words of a message sent),
// a thing the message refers to. One line each, as high as the others whatever it holds.
//
//   ChatAssetChip       asset: { kind, name, size, url?, state? }; onRemove: with it the chip has
//                       its Remove, which keeps the focus (and the caret) where it is. urlShown:
//                       where a message sent shows it from (its url is the name of a file kept by
//                       the log: '' while that is asked, null when it is kept no more); with one, a
//                       click opens a picture and saves a file
//   ChatReferenceChip   reference: { kind, id, label }; kindLabel: what its kind is called

export function ChatAssetChip({ asset, onRemove, urlShown }) {
	const isReading = asset.state === 'reading';
	const Icon = asset.kind === ATTACH_KIND_TEXT ? FileText : FileIcon;
	const sizeText = isReading ? w('being read…') : sizeTextGet(asset.size);
	// where it is shown from: what the message names it by, or where the keeper of its file says
	const url = urlShown === undefined ? asset.url : urlShown;
	const isLink = typeof url === 'string' && url !== '' && !url.startsWith('data:') && !onRemove;
	const isGone = urlShown === null;
	const body = (
		<>
			{isReading || urlShown === '' ? <LoaderCircle className="ai-chat-chip-icon doc-spin" size={13} aria-hidden="true" />
				: asset.kind === ATTACH_KIND_IMAGE && url ? <img className="ai-chat-chip-image" src={url} alt="" />
				: <Icon className="ai-chat-chip-icon" size={13} aria-hidden="true" />}
			<span className="ai-chat-chip-name">{asset.name}</span>
			<span className="ai-chat-chip-detail">{isGone ? w('kept no more') : sizeText}</span>
		</>
	);
	if (isLink) {
		const isPicture = asset.kind === ATTACH_KIND_IMAGE;
		return (
			<a className="ai-chat-chip ai-chat-chip-link" role="listitem" data-kind={asset.kind} href={url} target="_blank" rel="noreferrer"
				{...(isPicture ? {} : { download: asset.name || true })} title={`${asset.name} · ${sizeText} · ${isPicture ? w('click to open it') : w('click to save it')}`}>
				{body}
			</a>
		);
	}
	return (
		<span className="ai-chat-chip" role="listitem" data-kind={asset.kind} {...(isGone ? { 'data-gone': '' } : {})} title={isGone ? w('{name}: kept no more where this conversation keeps its files', { name: asset.name }) : `${asset.name} · ${sizeText}`}>
			{body}
			{onRemove ? (
				<button
					type="button"
					className="doc-button-icon ai-chat-chip-remove"
					title={w('Remove {name}', { name: asset.name })}
					aria-label={w('Remove {name}', { name: asset.name })}
					// the focus stays in the text, its caret where it was
					onMouseDown={(event) => event.preventDefault()}
					onClick={onRemove}
				>
					<X size={11} aria-hidden="true" />
				</button>
			) : null}
		</span>
	);
}

export function ChatReferenceChip({ reference, kindLabel = '' }) {
	const kindText = kindLabel || reference.kind;
	return (
		<span className="ai-chat-chip" role="listitem" data-kind="reference" title={[kindText, reference.label].filter(Boolean).join(': ')}>
			<Link2 className="ai-chat-chip-icon" size={13} aria-hidden="true" />
			<span className="ai-chat-chip-name">{reference.label || reference.id}</span>
			{kindText ? <span className="ai-chat-chip-detail">{kindText}</span> : null}
		</span>
	);
}
