// An asset a person puts into a message (a picture, a file): what it is,
// whether a box takes it, and how it is read. Everything down to assetRead is
// pure (no browser); assetRead needs one (a file read, a picture drawn smaller).
//
//   attachKindGet({ name, mime })          image | text | file: what a message can carry of it
//   attachAcceptIs(mime, acceptList)       whether a list of mime prefixes takes it
//   attachCheck(info, option)              { code, message, data: { kind } }: taken, or refused with the reason
//   imageSizeFit(width, height, sizeMax)   the size a picture is kept at: { width, height, isScaled }
//   dataUrlSizeGet(url)                    the bytes a data address holds
//   sizeTextGet(size)                      a number of bytes as a person reads it
//   assetRead(file, option)                the asset read: { code, message, data: { kind, name, mime, size, url?, text?, blob? } }
//
//   option   { acceptList, sizeMax, textSizeMax, imageSizeMax }: each a default below when absent
//
// What a message can carry:
//   image   a picture a model looks at: kept as a data address, made smaller first when its longest
//           edge is over imageSizeMax
//   text    a file that is text: its content is kept, up to textSizeMax, and the file itself (blob)
//   file    anything else, and a text over textSizeMax: its name, type and size for the model, and
//           the file itself (blob), so a log that keeps files keeps it (../agent/agent-file.js)

import { aiWord as w } from '../word/ai-word.js';

export const ATTACH_KIND_IMAGE = 'image';
export const ATTACH_KIND_TEXT = 'text';
export const ATTACH_KIND_FILE = 'file';

// every type is taken
export const ATTACH_ACCEPT_ANY = '*';
export const ATTACH_ACCEPT_DEFAULT = [ATTACH_ACCEPT_ANY];
export const ATTACH_SIZE_MAX_DEFAULT = 4 * 1024 * 1024;
export const TEXT_SIZE_MAX_DEFAULT = 256 * 1024;
export const IMAGE_SIZE_MAX_DEFAULT = 1568;
// how a picture drawn smaller is written when it was a jpeg
const IMAGE_JPEG_QUALITY = 0.85;

// types that are text though their name does not start with text/
const TEXT_MIME_LIST = [
	'application/json', 'application/xml', 'application/yaml', 'application/x-yaml', 'application/toml', 'application/sql',
	'application/javascript', 'application/typescript', 'application/x-sh', 'application/x-httpd-php', 'image/svg+xml',
];
// a file without a type (or of the type a browser gives what it does not know) is text by how its name ends
const TEXT_EXTENSION_LIST = [
	'txt', 'md', 'mdx', 'markdown', 'rst', 'tex', 'log', 'csv', 'tsv', 'json', 'jsonl', 'yaml', 'yml', 'xml', 'toml', 'ini', 'conf', 'env',
	'html', 'htm', 'css', 'svg', 'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'c', 'h', 'cpp', 'hpp',
	'cs', 'php', 'sh', 'bash', 'zsh', 'ps1', 'sql',
];
const MIME_UNKNOWN_LIST = ['', 'application/octet-stream'];

function extensionGet(name) {
	const match = /\.([A-Za-z0-9]+)$/.exec(String(name ?? ''));
	return match ? match[1].toLowerCase() : '';
}

export function attachKindGet({ name = '', mime = '' } = {}) {
	const type = String(mime ?? '').toLowerCase().split(';')[0].trim();
	if (type.startsWith('image/') && type !== 'image/svg+xml') return ATTACH_KIND_IMAGE;
	if (type.startsWith('text/') || TEXT_MIME_LIST.includes(type)) return ATTACH_KIND_TEXT;
	if (MIME_UNKNOWN_LIST.includes(type) && TEXT_EXTENSION_LIST.includes(extensionGet(name))) return ATTACH_KIND_TEXT;
	return ATTACH_KIND_FILE;
}

export function attachAcceptIs(mime, acceptList = ATTACH_ACCEPT_DEFAULT) {
	const list = Array.isArray(acceptList) && acceptList.length ? acceptList : ATTACH_ACCEPT_DEFAULT;
	const type = String(mime ?? '').toLowerCase();
	return list.some((accept) => accept === ATTACH_ACCEPT_ANY || (accept !== '' && type.startsWith(String(accept).toLowerCase())));
}

export function sizeTextGet(sizeInput) {
	const size = Math.max(0, Number(sizeInput) || 0);
	if (size < 1024) return `${Math.round(size)} B`;
	if (size < 1024 * 1024) return `${(size / 1024).toFixed(size < 10 * 1024 ? 1 : 0)} kB`;
	return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

// whether a box takes a file, before anything of it is read. a picture is measured after it was made
// smaller (assetRead), so its size is not looked at here
//   info   { name, mime, size }
export function attachCheck(info = {}, option = {}) {
	const name = String(info.name ?? '') || 'file';
	const size = Number(info.size) || 0;
	if (!attachAcceptIs(info.mime, option.acceptList)) {
		const message = info.mime
			? w('{name} is not taken: a file of the type {mime} is not among what goes into a message here', { name, mime: info.mime })
			: w('{name} is not taken: a file of no known type is not among what goes into a message here', { name });
		return { code: -1, message, data: null };
	}
	let kind = attachKindGet(info);
	const sizeMax = option.sizeMax ?? ATTACH_SIZE_MAX_DEFAULT;
	if (kind !== ATTACH_KIND_IMAGE && size > sizeMax) {
		return { code: -1, message: w('{name} is not taken: it is {size}, and at most {sizeMax} goes into a message', { name, size: sizeTextGet(size), sizeMax: sizeTextGet(sizeMax) }), data: null };
	}
	// a text too long to be read whole goes as a file: its name stands for it
	if (kind === ATTACH_KIND_TEXT && size > (option.textSizeMax ?? TEXT_SIZE_MAX_DEFAULT)) kind = ATTACH_KIND_FILE;
	return { code: 0, message: '', data: { kind } };
}

// the size a picture is kept at: its own when its longest edge is within sizeMax, else scaled so
// that it is sizeMax, the other edge in proportion (at least one pixel)
export function imageSizeFit(widthInput, heightInput, sizeMax = IMAGE_SIZE_MAX_DEFAULT) {
	const width = Math.max(0, Math.round(Number(widthInput) || 0));
	const height = Math.max(0, Math.round(Number(heightInput) || 0));
	const longest = Math.max(width, height);
	if (!(sizeMax > 0) || longest <= sizeMax) return { width, height, isScaled: false };
	const scale = sizeMax / longest;
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), isScaled: true };
}

// the bytes a data address holds: data:image/png;base64,AAAA…
export function dataUrlSizeGet(url) {
	const text = String(url ?? '');
	const index = text.indexOf(',');
	if (!text.startsWith('data:') || index < 0) return 0;
	const body = text.slice(index + 1);
	if (!/;base64$/i.test(text.slice(0, index))) return decodeURIComponent(body).length;
	const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
	return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
}

// the type a picture drawn smaller is written as: a jpeg stays one, anything else is a png (it
// may be see-through)
export function imageMimeKeptGet(mime) {
	return String(mime ?? '').toLowerCase() === 'image/jpeg' ? 'image/jpeg' : 'image/png';
}

// ---------- reading (a browser) ----------

function dataUrlRead(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result ?? ''));
		reader.onerror = () => reject(reader.error ?? new Error(w('the file does not read')));
		reader.readAsDataURL(file);
	});
}

function imageLoad(url) {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error(w('it does not read as a picture')));
		image.src = url;
	});
}

async function imageRead(file, info, option) {
	const urlOwn = await dataUrlRead(file);
	const image = await imageLoad(urlOwn);
	const fit = imageSizeFit(image.naturalWidth, image.naturalHeight, option.imageSizeMax ?? IMAGE_SIZE_MAX_DEFAULT);
	let url = urlOwn;
	let mime = info.mime;
	if (fit.isScaled) {
		const canvas = document.createElement('canvas');
		canvas.width = fit.width;
		canvas.height = fit.height;
		canvas.getContext('2d').drawImage(image, 0, 0, fit.width, fit.height);
		mime = imageMimeKeptGet(info.mime);
		url = canvas.toDataURL(mime, IMAGE_JPEG_QUALITY);
	}
	const size = dataUrlSizeGet(url);
	const sizeMax = option.sizeMax ?? ATTACH_SIZE_MAX_DEFAULT;
	if (size > sizeMax) {
		const value = { name: info.name, size: sizeTextGet(size), sizeMax: sizeTextGet(sizeMax) };
		const message = fit.isScaled
			? w('{name} is not taken: it is {size} after it was made smaller, and at most {sizeMax} goes into a message', value)
			: w('{name} is not taken: it is {size}, and at most {sizeMax} goes into a message', value);
		return { code: -1, message, data: null };
	}
	return { code: 0, message: '', data: { kind: ATTACH_KIND_IMAGE, name: info.name, mime, size, url, width: fit.width, height: fit.height } };
}

// a file as a message carries it. a failure of any step is an answer, never a throw
export async function assetRead(file, option = {}) {
	const info = { name: String(file?.name ?? '') || 'file', mime: String(file?.type ?? ''), size: Number(file?.size) || 0 };
	const check = attachCheck(info, option);
	if (check.code !== 0) return check;
	const kind = check.data.kind;
	try {
		if (kind === ATTACH_KIND_IMAGE) return await imageRead(file, info, option);
		if (kind === ATTACH_KIND_TEXT) return { code: 0, message: '', data: { kind, ...info, text: await file.text(), blob: file } };
		return { code: 0, message: '', data: { kind, ...info, blob: file } };
	} catch (error) {
		return { code: -1, message: w('{name} is not taken: {message}', { name: info.name, message: String(error?.message ?? error) }), data: null };
	}
}
