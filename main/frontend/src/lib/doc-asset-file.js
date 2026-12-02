// A file a component's data names, kept as an item of the asset service layer
// (doc_page_impl_asset.md#files-of-a-components-data). A value such as the src of
// an Image or of a FileDownload names a file in one of three ways:
//
//   ~docs/image/a.png            a file of the doc page source (the source service layer)
//   asset:local/w6x01            an item of the asset store whose bytes are the file (its head);
//                                the same form as the reference of an item in the object
//                                registry and in the manager of a managed item
//   asset-pending:k3v9q2         a file held by this page, waiting to be written as an item by
//                                the save of whoever holds the data (a card diagram's Save)
//
// The pending files are kept here, in the memory of the page, never in a draft: a draft is
// text, written into the history at every step, and a file may be large. A holder answering a
// component's fileCreateRequest (a card of a diagram) adds the file here and answers its pending
// path; its save writes every pending file the data names as an item and replaces the path by
// the item's reference (assetFileRefReplace). A pending file lives as long as the page.

export const ASSET_FILE_REF_PREFIX = 'asset:';
export const ASSET_FILE_PENDING_PREFIX = 'asset-pending:';

const ASSET_FILE_REF_REGEX = /^asset:([A-Za-z0-9_-]+)\/([0-9a-z]+)$/;
const ASSET_FILE_PENDING_REGEX = /^asset-pending:([0-9a-z]+)$/;
// the references and pending paths inside a text (the yaml of a component's data)
const ASSET_FILE_REF_IN_TEXT_REGEX = /(?<![\w-])asset:([A-Za-z0-9_-]+)\/([0-9a-z]+)(?![\w/-])/g;
const ASSET_FILE_PENDING_IN_TEXT_REGEX = /(?<![\w-])asset-pending:[0-9a-z]+(?![\w-])/g;

// { store, itemId } of a reference to a file kept as an item, else null
export function assetFileRefParse(value) {
  const match = ASSET_FILE_REF_REGEX.exec(String(value ?? '').trim());
  return match ? { store: match[1], itemId: match[2] } : null;
}

export function assetFileRefBuild({ store, itemId }) {
  return `${ASSET_FILE_REF_PREFIX}${store}/${itemId}`;
}

export function assetFilePendingIs(value) {
  return ASSET_FILE_PENDING_REGEX.test(String(value ?? '').trim());
}

// whether a value names a file of the asset service layer (kept, or waiting to be written)
export function assetFileValueIs(value) {
  return Boolean(assetFileRefParse(value)) || assetFilePendingIs(value);
}

// ---------- the pending files of the page

const pendingByPath = new Map();
let pendingCount = 0;

function pendingIdNew() {
  pendingCount += 1;
  const random = Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0');
  return `${Date.now().toString(36)}${pendingCount.toString(36)}${random}`;
}

// a file held until a save writes it: { path, name, type, size }; path is what the data names
export function assetFilePendingAdd(file, name = '') {
  if (!file || typeof file.size !== 'number') throw new Error('a pending file needs the file itself (a Blob or a File)');
  const path = `${ASSET_FILE_PENDING_PREFIX}${pendingIdNew()}`;
  const entry = {
    path,
    file,
    name: String(name || file.name || 'file').trim() || 'file',
    type: String(file.type || 'application/octet-stream'),
    size: file.size,
    url: '',
  };
  pendingByPath.set(path, entry);
  return { path, name: entry.name, type: entry.type, size: entry.size };
}

// { path, file, name, type, size } of a pending path, or undefined (never added, or of another page)
export function assetFilePendingGet(path) {
  return pendingByPath.get(String(path ?? '').trim());
}

// the url a pending file is drawn from (an object url, made once); '' when the page holds no such file
export function assetFilePendingUrlGet(path) {
  const entry = assetFilePendingGet(path);
  if (!entry) return '';
  if (!entry.url && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') entry.url = URL.createObjectURL(entry.file);
  return entry.url;
}

// ---------- files named in a text

// the pending paths a text names, each once, in their order
export function assetFilePendingPathListOf(text) {
  return [...new Set(String(text ?? '').match(ASSET_FILE_PENDING_IN_TEXT_REGEX) ?? [])];
}

// the files kept as items a text names, each once: [{ store, itemId }]
export function assetFileRefListOf(text) {
  const seen = new Set();
  const list = [];
  for (const match of String(text ?? '').matchAll(ASSET_FILE_REF_IN_TEXT_REGEX)) {
    const key = `${match[1]}/${match[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ store: match[1], itemId: match[2] });
  }
  return list;
}

// the text with each pending path of refByPath replaced by the reference of its item
export function assetFileRefReplace(text, refByPath = {}) {
  return String(text ?? '').replace(ASSET_FILE_PENDING_IN_TEXT_REGEX, (path) => refByPath[path] ?? path);
}

// the dependencies of a version whose data names files kept as items: one of type asset per item
// of the store (doc_page_impl_asset.md#dependencies)
export function assetFileDependencyListOf(text, store = 'local') {
  return assetFileRefListOf(text).filter((ref) => ref.store === store).map((ref) => ({ type: 'asset', itemId: ref.itemId }));
}

// ---------- reading

// the url a value naming a file of the asset service layer is drawn from: a pending file's object
// url, the url of an item's bytes (assetStore.dataUrlGet: '' while a host still reads it); undefined
// when the value names no such file (a path of the source: the caller resolves it its way)
export function assetFileUrlGet(assetStore, value) {
  if (assetFilePendingIs(value)) return assetFilePendingUrlGet(value);
  const ref = assetFileRefParse(value);
  if (!ref) return undefined;
  return assetStore?.dataUrlGet?.(ref.store, ref.itemId, 'head') ?? '';
}

// ---------- writing

// the bytes of a file as base64, how a write crosses the json of a request
export async function assetFileBase64Of(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) binary += String.fromCharCode(...bytes.subarray(index, index + step));
  if (typeof btoa === 'function') return btoa(binary);
  return Buffer.from(binary, 'binary').toString('base64');
}

// the extension a file is kept with: of its name, else of its type, else bin
export function assetFileExtOf(name, type) {
  const fromName = /\.([0-9A-Za-z]{1,12})$/.exec(String(name ?? ''))?.[1];
  if (fromName) return fromName.toLowerCase();
  const byType = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'application/pdf': 'pdf', 'text/plain': 'txt' };
  return byType[String(type ?? '')] ?? 'bin';
}

// a size said for people: 1.2 MB
export function assetFileSizeText(size) {
  const value = Number(size);
  if (!Number.isFinite(value) || value < 0) return '';
  if (value < 1024) return `${value} B`;
  const unitList = ['KB', 'MB', 'GB', 'TB'];
  let amount = value / 1024;
  let index = 0;
  while (amount >= 1024 && index < unitList.length - 1) { amount /= 1024; index += 1; }
  return `${amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10} ${unitList[index]}`;
}

// the role an item whose data names a file kept as an item writes into that file's item: it manages
// it (doc_page_impl_asset.md#managed-items)
export const ASSET_FILE_MANAGER_ROLE = 'file';
