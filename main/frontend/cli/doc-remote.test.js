import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { DocRemoteError, crc32, docRemoteRun, folderFileListRead, remoteResolve, remoteStoreRead, zipBuild } from './doc-remote.js';

// `react-doc remote` (doc-remote.js): what it pushes, the zip it writes, where it keeps where a
// folder is pushed, and the push asked of a service that answers the vault contract (a stand-in)

function zipRead(data) {
  // the entries of a zip, read by their local headers: { name: bytes }
  const byName = {};
  let offset = 0;
  while (data.readUInt32LE(offset) === 0x04034b50) {
    const method = data.readUInt16LE(offset + 8);
    const crc = data.readUInt32LE(offset + 14);
    const sizeBody = data.readUInt32LE(offset + 18);
    const nameLength = data.readUInt16LE(offset + 26);
    const name = data.subarray(offset + 30, offset + 30 + nameLength).toString('utf-8');
    const body = data.subarray(offset + 30 + nameLength, offset + 30 + nameLength + sizeBody);
    const bytes = method === 8 ? zlib.inflateRawSync(body) : body;
    assert.equal(crc32(bytes), crc, `the crc of ${name}`);
    byName[name] = bytes;
    offset += 30 + nameLength + sizeBody;
  }
  assert.equal(data.readUInt32LE(data.length - 22), 0x06054b50, 'it ends with the end of a central directory');
  return byName;
}

function folderMake(fileByPath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-remote-'));
  for (const [rel, text] of Object.entries(fileByPath)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

test('a zip of the files, which a reader reads back whole', () => {
  const fileList = [
    { path: 'index.md', data: Buffer.from('# Home\n'.repeat(50)) },
    { path: 'doc/日本語.md', data: Buffer.from('名前\n') },
    { path: 'sound/a.bin', data: Buffer.from([0, 255, 1, 254]) },
  ];
  const byName = zipRead(zipBuild(fileList));
  assert.deepEqual(Object.keys(byName), ['index.md', 'doc/日本語.md', 'sound/a.bin']);
  for (const one of fileList) assert.deepEqual(byName[one.path], one.data);
  assert.deepEqual(zipBuild(fileList), zipBuild(fileList), 'the same files make the same zip');
});

test('what is pushed: what git tracks or would track; never node_modules', () => {
  const dir = folderMake({
    '.doc-page/entry.yaml': 'docEntry: { title: X }\n', 'index.md': '# X\n', '.gitignore': 'dist/\n*.0.yaml\n',
    'dist/app.js': 'built', 'config.0.yaml': 'local: 1\n', 'node_modules/a/index.js': 'x', 'doc/new.md': '# new, not committed\n',
  });
  assert.deepEqual(folderFileListRead(dir).pathList, ['.doc-page/entry.yaml', '.gitignore', 'config.0.yaml', 'dist/app.js', 'doc/new.md', 'index.md'], 'outside git: every file but node_modules');
  const git = (...argList) => spawnSync('git', ['-C', dir, ...argList], { encoding: 'utf-8' });
  git('init', '-q');
  git('-c', 'user.email=a@b.c', '-c', 'user.name=t', 'add', '.doc-page', 'index.md', '.gitignore');
  git('-c', 'user.email=a@b.c', '-c', 'user.name=t', 'commit', '-q', '-m', 'first');
  const read = folderFileListRead(dir);
  assert.deepEqual(read.pathList, ['.doc-page/entry.yaml', '.gitignore', 'doc/new.md', 'index.md'], 'in git: tracked and untracked files that .gitignore holds out are not pushed');
  assert.equal(read.git.commit.length, 40);
  assert.equal(read.git.isDirty, true, 'a file not committed: the push says so');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('where a folder is pushed: the file of the user, the environment over it', () => {
  const store = { remoteByDir: { '/a': { url: 'https://v.example', vaultId: 'v1', docPageId: 'p1', key: 'rdk_u_k_00' } } };
  assert.deepEqual(remoteResolve('/a', store, {}).missing, []);
  const env = { REACT_DOC_REMOTE_URL: 'https://ci.example/', REACT_DOC_REMOTE_KEY: 'rdk_u_k2_11' };
  assert.deepEqual(remoteResolve('/a', store, env).remote, { url: 'https://ci.example', vaultId: 'v1', docPageId: 'p1', key: 'rdk_u_k2_11' });
  assert.deepEqual(remoteResolve('/b', store, {}).missing, ['--url', '--vault', '--doc-page']);
  assert.deepEqual(remoteStoreRead(path.join(os.tmpdir(), 'no-such-dir-doc-remote', 'remote.json')), { remoteByDir: {} });
});

function clientFake(docPage, pushAnswer) {
  const callList = [];
  return {
    callList,
    async call(method, route, args) {
      callList.push([method, route, args]);
      if (route === '/doc-page/get') return { code: 0, message: '', data: { docPage } };
      if (route === '/upload/begin') return { code: 0, message: '', data: { uploadId: 'up1', url: 'https://s3.example/up1', headerMap: { 'Content-Type': 'application/zip' } } };
      if (route === '/version/push') return pushAnswer ?? { code: 0, message: '', data: { action: { actionId: 'a1', status: 'queued', logList: [] } } };
      if (route === '/action/get') return { code: 0, message: '', data: { action: { actionId: 'a1', status: 'done', logList: [{ text: 'version 4 is kept' }], result: { version: 4, isSame: false } } } };
      return { code: -3, message: 'no such route', data: null };
    },
    async put() { return 200; },
  };
}

test('a push: the zip sent, the version asked for, the action followed to its end', async () => {
  const dir = folderMake({ '.doc-page/entry.yaml': 'docEntry: { title: X }\n', 'index.md': '# X\n' });
  const option = { remoteFile: path.join(dir, '..', `remote-${path.basename(dir)}.json`), env: {}, pollMs: 1 };
  const outList = [];
  const out = (line) => outList.push(line);
  await docRemoteRun(['set', dir, '--url', 'https://v.example', '--vault', 'v1', '--doc-page', 'p1'], { ...option, out });
  assert.equal(fs.statSync(option.remoteFile).mode & 0o777, 0o600, 'the file of the user is readable by its owner only');
  await assert.rejects(docRemoteRun(['key', dir], { ...option, out, stdinText: 'not a key' }), DocRemoteError);
  await docRemoteRun(['key', dir], { ...option, out, stdinText: 'rdk_u1_k1_0123456789abcdef0123456789abcdef\n' });
  assert.equal(fs.readFileSync(path.join(dir, '.doc-page', 'entry.yaml'), 'utf-8').includes('rdk_'), false, 'nothing is written into the folder');

  const client = clientFake({ name: 'Guide', version: { last: 3, at: 3, isChanged: false } });
  await docRemoteRun(['push', dir, '--note', 'new docs'], { ...option, out, client });
  const push = client.callList.find(([, route]) => route === '/version/push')[2];
  assert.deepEqual([push.vaultId, push.docPageId, push.uploadId, push.versionBase, push.isForced, push.note], ['v1', 'p1', 'up1', 3, false, 'new docs']);
  assert.equal(outList.at(-1), 'Guide is at version 4');

  const changed = clientFake({ name: 'Guide', version: { last: 3, at: 0, isChanged: true } });
  await assert.rejects(docRemoteRun(['push', dir], { ...option, out, client: changed }), /changed in the vault since version 3.*--force/);
  assert.equal(changed.callList.some(([, route]) => route === '/upload/begin'), false, 'nothing is sent when the doc page holds a change no version holds');
  await docRemoteRun(['push', dir, '--force'], { ...option, out, client: changed });
  assert.equal(changed.callList.find(([, route]) => route === '/version/push')[2].isForced, true);

  const refused = clientFake({ name: 'Guide', version: { last: 3 } }, { code: -8, message: 'the key does not open POST /version/push', data: { reason: 'keyNotAllowed' } });
  await assert.rejects(docRemoteRun(['push', dir], { ...option, out, client: refused }), /keyNotAllowed/);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(option.remoteFile, { force: true });
});
