import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assetFileBase64Of,
  assetFileDependencyListOf,
  assetFileExtOf,
  assetFilePendingAdd,
  assetFilePendingGet,
  assetFilePendingIs,
  assetFilePendingPathListOf,
  assetFileRefBuild,
  assetFileRefListOf,
  assetFileRefParse,
  assetFileRefReplace,
  assetFileSizeText,
  assetFileUrlGet,
  assetFileValueIs,
} from './doc-asset-file.js';
import { mediaDependencyOf, mediaFileTakeOf, mediaFileTypeMatch, mediaFileNameIsOwn, mediaFileListCreate } from '../../../../built-in/comp-mdx/media/media-file.js';
import { imageListWithAdded } from '../../../../built-in/comp-mdx/media/image/image-grid/ImageGridData.js';
import { fileGridAssetDependencyListGet, fileGridDataParse, fileGridOptionsOf, fileGridRawBuild, fileListWithAdded } from '../../../../built-in/comp-mdx/media/file-grid/FileGridData.js';
import { imageAssetDependencyListGet, imageDeleteFileListGet } from '../../../../built-in/comp-mdx/media/image/image/image-paste.js';

// Files a component's data names, kept as items of the asset service layer
// (doc_page_impl_asset.md#files-of-a-components-data): the reference, the
// files the page holds until a save writes them, and what the media
// components (Image, ImageGrid, FileDownload, FileGrid) do with them

const fileOf = (name, type, text = 'x') => Object.assign(new Blob([text], { type }), { name });

test('a file kept as an item is named asset:{store}/{itemId}; a file waiting to be written asset-pending:…', () => {
  assert.deepEqual(assetFileRefParse('asset:local/w6x01'), { store: 'local', itemId: 'w6x01' });
  assert.equal(assetFileRefParse('~docs/image/a.png'), null);
  assert.equal(assetFileRefParse('asset:local/w6x01/more'), null);
  assert.equal(assetFileRefBuild({ store: 'local', itemId: 'w6x01' }), 'asset:local/w6x01');
  const kept = assetFilePendingAdd(fileOf('shot.png', 'image/png'), 'shot.png');
  assert.equal(assetFilePendingIs(kept.path), true);
  assert.equal(assetFileValueIs(kept.path), true);
  assert.equal(assetFileValueIs('asset:local/w6x01'), true);
  assert.equal(assetFileValueIs('./a.png'), false);
  assert.deepEqual({ name: kept.name, type: kept.type, size: kept.size }, { name: 'shot.png', type: 'image/png', size: 1 });
  assert.equal(assetFilePendingGet(kept.path).file.name, 'shot.png');
  assert.equal(assetFilePendingGet('asset-pending:nothing'), undefined);
});

test('the files a text names: listed, replaced by the references of their items, its dependencies', () => {
  const one = assetFilePendingAdd(fileOf('a.png', 'image/png'));
  const two = assetFilePendingAdd(fileOf('b.pdf', 'application/pdf'));
  const text = `images:\n  - src: ${one.path}\n  - src: ${two.path}\n  - src: ${one.path}\n  - src: asset:local/w7old\n`;
  assert.deepEqual(assetFilePendingPathListOf(text), [one.path, two.path]);
  const written = assetFileRefReplace(text, { [one.path]: 'asset:local/w7one', [two.path]: 'asset:local/w7two' });
  assert.doesNotMatch(written, /asset-pending/);
  assert.deepEqual(assetFileRefListOf(written).map((ref) => ref.itemId), ['w7one', 'w7two', 'w7old']);
  assert.deepEqual(assetFileDependencyListOf(written), [{ type: 'asset', itemId: 'w7one' }, { type: 'asset', itemId: 'w7two' }, { type: 'asset', itemId: 'w7old' }]);
  // a manager reference of item.yaml is not a file of the data (no text around it is read as one)
  assert.deepEqual(assetFileRefListOf('ref: asset:local/w6abc/x'), []);
});

test('a value naming a file of the asset service layer is drawn from the asset store; other values are left to the caller', () => {
  const assetStore = { dataUrlGet: (store, itemId, versionId) => `/__doc-asset/item/data?store=${store}&itemId=${itemId}&versionId=${versionId}` };
  assert.equal(assetFileUrlGet(assetStore, 'asset:local/w7one'), '/__doc-asset/item/data?store=local&itemId=w7one&versionId=head');
  assert.equal(assetFileUrlGet(null, 'asset:local/w7one'), '');
  assert.equal(assetFileUrlGet(assetStore, '~docs/a.png'), undefined);
  // a pending file the page does not hold: nothing to draw
  assert.equal(assetFileUrlGet(assetStore, 'asset-pending:zz'), '');
});

test('the bytes of a file cross a request as base64; its extension and size said', async () => {
  assert.equal(await assetFileBase64Of(fileOf('a.txt', 'text/plain', 'hello')), Buffer.from('hello').toString('base64'));
  assert.equal(assetFileExtOf('Quote.PDF', 'application/pdf'), 'pdf');
  assert.equal(assetFileExtOf('image', 'image/jpeg'), 'jpg');
  assert.equal(assetFileExtOf('', 'application/x-unknown'), 'bin');
  assert.equal(assetFileSizeText(900), '900 B');
  assert.equal(assetFileSizeText(1536), '1.5 KB');
  assert.equal(assetFileSizeText(12 * 1024 * 1024), '12 MB');
});

test('a media component takes files where its holder keeps them, or where the document can be written', () => {
  assert.deepEqual(mediaFileTakeOf({ fileKeep: { isAvailable: true, reason: '' } }), { isAvailable: true, reason: '', isKept: true });
  assert.equal(mediaFileTakeOf({ fileKeep: { isAvailable: false, reason: 'no items here' } }).reason, 'no items here');
  assert.equal(mediaFileTakeOf({ source: { isWritable: () => true }, blockIndex: 2 }).isAvailable, true);
  assert.equal(mediaFileTakeOf({ source: { isWritable: () => true } }).isAvailable, false);
  assert.equal(mediaFileTakeOf({ source: { isWritable: () => true } }, { hasDraft: true }).isAvailable, true);
  assert.equal(mediaFileTypeMatch('image/png', ['image/*']), true);
  assert.equal(mediaFileTypeMatch('application/pdf', ['image/*']), false);
  assert.equal(mediaFileTypeMatch('application/pdf', []), true);
  assert.equal(mediaFileNameIsOwn(fileOf('image.png', 'image/png')), false);
  assert.equal(mediaFileNameIsOwn(fileOf('floor plan.png', 'image/png')), true);
});

test('files given to the holder one after another; what is refused is said, the rest kept', async () => {
  const onEvent = async (type, payload) => (payload.name === 'bad.pdf' ? { code: -1, message: 'no room' } : { code: 0, data: { path: `asset-pending:${payload.name.length}` } });
  const result = await mediaFileListCreate(onEvent, [fileOf('a.png', 'image/png'), fileOf('bad.pdf', 'application/pdf')]);
  assert.deepEqual(result.keptList.map((kept) => [kept.path, kept.name, kept.sizeText]), [['asset-pending:5', 'a.png', '1 B']]);
  assert.equal(result.message, 'no room');
});

test('what the data depends on: an item of the store, a file of the source, nothing for a file not written yet', () => {
  assert.deepEqual(mediaDependencyOf('asset:local/w7one'), { type: 'asset', itemId: 'w7one' });
  assert.deepEqual(mediaDependencyOf('~docs/a.png'), { type: 'source', path: '~docs/a.png' });
  assert.equal(mediaDependencyOf('asset-pending:zz'), null);
  assert.equal(mediaDependencyOf(''), null);
  assert.deepEqual(imageAssetDependencyListGet({ raw: 'src: asset:local/w7one\n' }), [{ type: 'asset', itemId: 'w7one' }]);
  // a deletion of the block offers files of the source only
  assert.deepEqual(imageDeleteFileListGet({ raw: 'src: asset:local/w7one\n' }), []);
  assert.equal(imageDeleteFileListGet({ raw: 'src: ./a.png\n' }).length, 1);
});

test('a grid of images takes images: empty slots first, the rest at the end', () => {
  assert.deepEqual(imageListWithAdded([{ src: 'a.png' }, {}, { src: '', caption: 'kept' }], [{ src: 'b.png' }, { src: 'c.png' }, { src: 'd.png' }]), [
    { src: 'a.png' }, { src: 'b.png' }, { src: 'c.png', caption: 'kept' }, { src: 'd.png' },
  ]);
});

test('a grid of files: parsed, its files added at the end, written again with its fields kept', () => {
  const data = { raw: 'files:\n  - src: asset:local/w7one\n    name: quote.pdf\n  - ./notes.txt\n  - 3\nview: compact\nmine: kept\n' };
  const parsed = fileGridDataParse(data);
  assert.deepEqual(parsed.fileList, [{ src: 'asset:local/w7one', name: 'quote.pdf' }, { src: './notes.txt' }]);
  assert.deepEqual(fileGridOptionsOf(parsed.fields), { view: 'compact', itemWidth: undefined, gap: undefined });
  assert.deepEqual(fileGridAssetDependencyListGet(data), [{ type: 'asset', itemId: 'w7one' }, { type: 'source', path: './notes.txt' }]);
  const raw = fileGridRawBuild(parsed.fields, fileListWithAdded(parsed.fields.files, [{ src: 'asset-pending:x', name: 'b.png', size: '1 B' }]));
  assert.match(raw, /mine: kept/);
  assert.equal(fileGridDataParse({ raw }).fileList.at(-1).name, 'b.png');
  assert.deepEqual(fileGridDataParse({ raw: 'files: []\n' }).fileList, []);
  assert.throws(() => fileGridDataParse({ raw: 'files: nope\n' }), /list/);
});
