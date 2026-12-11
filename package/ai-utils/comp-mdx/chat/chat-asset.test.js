import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	ATTACH_SIZE_MAX_DEFAULT, IMAGE_SIZE_MAX_DEFAULT, assetRead, attachAcceptIs, attachCheck, attachKindGet, dataUrlSizeGet, imageMimeKeptGet,
	imageSizeFit, sizeTextGet,
} from './chat-asset.js';

test('what a message can carry of a file: a picture, a text, or its name', () => {
	assert.equal(attachKindGet({ name: 'a.png', mime: 'image/png' }), 'image');
	assert.equal(attachKindGet({ name: 'a.jpg', mime: 'IMAGE/JPEG' }), 'image');
	// a drawing of svg is text a model reads, not a picture it looks at
	assert.equal(attachKindGet({ name: 'a.svg', mime: 'image/svg+xml' }), 'text');
	assert.equal(attachKindGet({ name: 'a.txt', mime: 'text/plain; charset=utf-8' }), 'text');
	assert.equal(attachKindGet({ name: 'a.json', mime: 'application/json' }), 'text');
	// no type: by how its name ends
	assert.equal(attachKindGet({ name: 'notes.md', mime: '' }), 'text');
	assert.equal(attachKindGet({ name: 'run.PY', mime: 'application/octet-stream' }), 'text');
	assert.equal(attachKindGet({ name: 'a.zip', mime: 'application/zip' }), 'file');
	assert.equal(attachKindGet({ name: 'a.bin', mime: '' }), 'file');
	assert.equal(attachKindGet({ name: 'README', mime: '' }), 'file');
});

test('the types a box takes are mime prefixes, * for any', () => {
	assert.equal(attachAcceptIs('application/zip'), true);
	assert.equal(attachAcceptIs('', ['*']), true);
	assert.equal(attachAcceptIs('image/png', ['image/']), true);
	assert.equal(attachAcceptIs('IMAGE/PNG', ['image/']), true);
	assert.equal(attachAcceptIs('text/plain', ['image/']), false);
	assert.equal(attachAcceptIs('application/pdf', ['image/', 'application/pdf']), true);
	// a type nobody knows is no type of a list of prefixes
	assert.equal(attachAcceptIs('', ['image/']), false);
	assert.equal(attachAcceptIs('image/png', []), true);
});

test('a file is taken or refused before it is read, and the refusal says why', () => {
	assert.deepEqual(attachCheck({ name: 'a.txt', mime: 'text/plain', size: 10 }), { code: 0, message: '', data: { kind: 'text' } });
	const refusedType = attachCheck({ name: 'a.zip', mime: 'application/zip', size: 10 }, { acceptList: ['image/'] });
	assert.equal(refusedType.code, -1);
	assert.match(refusedType.message, /a\.zip is not taken: a file of the type application\/zip/);
	const refusedSize = attachCheck({ name: 'a.zip', mime: 'application/zip', size: 5 * 1024 * 1024 });
	assert.equal(refusedSize.code, -1);
	assert.match(refusedSize.message, /it is 5\.0 MB, and at most 4\.0 MB/);
	assert.equal(attachCheck({ name: 'a.zip', mime: 'application/zip', size: 2000 }, { sizeMax: 1000 }).code, -1);
	// a picture is measured after it was made smaller, not here
	assert.equal(attachCheck({ name: 'a.png', mime: 'image/png', size: 9 * 1024 * 1024 }).data.kind, 'image');
	// a text too long to be read whole goes as a file
	assert.equal(attachCheck({ name: 'a.log', mime: 'text/plain', size: 300 * 1024 }).data.kind, 'file');
	assert.equal(attachCheck({ name: 'a.log', mime: 'text/plain', size: 300 * 1024 }, { textSizeMax: 400 * 1024 }).data.kind, 'text');
	assert.equal(ATTACH_SIZE_MAX_DEFAULT, 4 * 1024 * 1024);
});

test('a picture is kept at its size, or made smaller to the longest edge allowed', () => {
	assert.deepEqual(imageSizeFit(800, 600), { width: 800, height: 600, isScaled: false });
	assert.deepEqual(imageSizeFit(IMAGE_SIZE_MAX_DEFAULT, 10), { width: 1568, height: 10, isScaled: false });
	assert.deepEqual(imageSizeFit(3136, 1568), { width: 1568, height: 784, isScaled: true });
	assert.deepEqual(imageSizeFit(1000, 4000, 1000), { width: 250, height: 1000, isScaled: true });
	// a thin strip keeps a pixel
	assert.deepEqual(imageSizeFit(10000, 2, 100), { width: 100, height: 1, isScaled: true });
	// no limit: as it is
	assert.deepEqual(imageSizeFit(5000, 5000, 0), { width: 5000, height: 5000, isScaled: false });
	assert.equal(imageMimeKeptGet('image/jpeg'), 'image/jpeg');
	assert.equal(imageMimeKeptGet('image/webp'), 'image/png');
});

test('sizes: the bytes of a data address, and a size as it is read', () => {
	assert.equal(dataUrlSizeGet('data:text/plain;base64,aGVsbG8='), 5);
	assert.equal(dataUrlSizeGet('data:text/plain;base64,aGVsbG8h'), 6);
	assert.equal(dataUrlSizeGet('data:text/plain,hello%20you'), 9);
	assert.equal(dataUrlSizeGet('https://example.com/a.png'), 0);
	assert.equal(sizeTextGet(0), '0 B');
	assert.equal(sizeTextGet(999), '999 B');
	assert.equal(sizeTextGet(1536), '1.5 kB');
	assert.equal(sizeTextGet(240 * 1024), '240 kB');
	assert.equal(sizeTextGet(4 * 1024 * 1024), '4.0 MB');
});

test('a text file and a file of another type are read without a browser', async () => {
	const fileMake = (name, type, text) => ({ name, type, size: text.length, text: async () => text });
	// the file itself is kept beside what is read of it (blob): a log that keeps files keeps it
	const notes = fileMake('notes.md', '', '# hello');
	assert.deepEqual(await assetRead(notes), { code: 0, message: '', data: { kind: 'text', name: 'notes.md', mime: '', size: 7, text: '# hello', blob: notes } });
	const zip = fileMake('a.zip', 'application/zip', 'xx');
	assert.deepEqual(await assetRead(zip), { code: 0, message: '', data: { kind: 'file', name: 'a.zip', mime: 'application/zip', size: 2, blob: zip } });
	assert.equal((await assetRead(fileMake('a.zip', 'application/zip', 'xx'), { acceptList: ['text/'] })).code, -1);
	// a file that does not read is an answer, not a throw
	const failed = await assetRead({ name: 'a.txt', type: 'text/plain', size: 1, text: async () => { throw new Error('gone'); } });
	assert.equal(failed.code, -1);
	assert.match(failed.message, /a\.txt is not taken: gone/);
});
