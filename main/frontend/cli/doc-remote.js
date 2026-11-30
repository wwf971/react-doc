// `react-doc remote`: a doc page folder of this desk pushed as the next version of a doc page kept
// by a vault service of the remote backend (design: main/doc_page_impl_cli.md#pushing-a-version;
// what a version is: backend_remote/version/doc/README.md; the routes: the vault contract,
// backend_remote/vault/doc/remote-vault-contract.md#versions). It knows the contract and nothing of a
// platform, and asks with a KEY of an account (backend_remote/key/doc/README.md): a key a person made
// in the console of the vault service, which opens the versions of one doc page and nothing else.
//
//   react-doc remote set <dir> --url <service> --vault <id> --doc-page <id>   where <dir> is pushed
//   react-doc remote key <dir>                     the key it is pushed with, read from stdin
//   react-doc remote show <dir>                    where it is pushed, the doc page there, its versions
//   react-doc remote push <dir> [--note <text>] [--force] [--dry-run]
//   react-doc remote forget <dir>
//
// Where a folder is pushed, and its key, are kept on this desk only, in one file of the user
// (~/.config/react-doc/remote.json, or $REACT_DOC_CONFIG_DIR/remote.json, readable by its owner
// only), never in the folder: a doc page is often a public repository, and an address of a backend
// and a key are not for it. A job of a ci names them in its environment instead:
// REACT_DOC_REMOTE_URL, REACT_DOC_REMOTE_VAULT, REACT_DOC_REMOTE_DOC_PAGE, REACT_DOC_REMOTE_KEY.
//
// What is pushed is the folder as a repository has it: in a git work tree, the files git tracks or
// would track (.gitignore holds), else every file but node_modules/ and .git/. node_modules/ never
// goes: a builder installs the packages a doc page names. The commit, its branch and whether files
// differ from it are said with the version, as where it came from.
//
// Only node's own modules are used, like the rest of the command (a zip is written with zlib).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

export class DocRemoteError extends Error {}

const REMOTE_FILE_NAME = 'remote.json';
const KEY_DOOR_PREFIX = '/k';
const ENV_URL = 'REACT_DOC_REMOTE_URL';
const ENV_VAULT = 'REACT_DOC_REMOTE_VAULT';
const ENV_DOC_PAGE = 'REACT_DOC_REMOTE_DOC_PAGE';
const ENV_KEY = 'REACT_DOC_REMOTE_KEY';
const KEY_REGEX = /^rdk_[0-9a-z]+_[0-9a-z]+_[0-9a-f]{32,128}$/;
const ID_REGEX = /^[0-9a-z]{1,32}$/;
// never pushed, whatever git says: what a desk installs or adds beside the files
const SKIP_NAME_LIST = ['node_modules', '.git', '.DS_Store', '__MACOSX'];
const ACTION_POLL_MS = 1000;
const ACTION_WAIT_MS = 15 * 60 * 1000;

export const REMOTE_USAGE_TEXT = `react-doc remote: push a doc page folder as the next version of a doc page of a vault service

usage
  react-doc remote set <dir> --url <service url> --vault <id> --doc-page <id>
  react-doc remote key <dir>         the key, read from stdin (echo "$KEY" | react-doc remote key .)
  react-doc remote show <dir>
  react-doc remote push <dir>        [--note <text>] [--force] [--dry-run]
  react-doc remote forget <dir>

  the key is made in the console of the vault service: a doc page, Keys, New key. It opens the
  versions of that doc page only. a job of a ci names it in its environment instead:
  ${ENV_URL}, ${ENV_VAULT}, ${ENV_DOC_PAGE}, ${ENV_KEY}

push options
  --note <text>   what the version is, in one line
  --force         replace what the doc page holds although it was changed in the vault since its
                  latest version (that change is then in no version: freeze one in the console first)
  --dry-run       say what would be sent, send nothing`;

// ---------- where a folder is pushed: a file of the user, never of the folder ----------

export function remoteFileGet(env = process.env) {
  const dirConfig = env.REACT_DOC_CONFIG_DIR || path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'react-doc');
  return path.join(dirConfig, REMOTE_FILE_NAME);
}

export function remoteStoreRead(file) {
  if (!fs.existsSync(file)) return { remoteByDir: {} };
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return { remoteByDir: value?.remoteByDir && typeof value.remoteByDir === 'object' ? value.remoteByDir : {} };
  } catch {
    throw new DocRemoteError(`${file} does not read as json: fix it or remove it`);
  }
}

export function remoteStoreWrite(file, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // written to a file of its own first, readable by its owner only, then put in place
  const fileTemp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(fileTemp, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(fileTemp, file);
  fs.chmodSync(file, 0o600);
}

// where a folder is pushed: the file of the user, with what the environment says over it
export function remoteResolve(dir, store, env = process.env) {
  const kept = store.remoteByDir[dir] ?? {};
  const remote = {
    url: String(env[ENV_URL] || kept.url || '').replace(/\/+$/, ''),
    vaultId: String(env[ENV_VAULT] || kept.vaultId || ''),
    docPageId: String(env[ENV_DOC_PAGE] || kept.docPageId || ''),
    key: String(env[ENV_KEY] || kept.key || '').trim(),
  };
  const missing = [!remote.url && '--url', !remote.vaultId && '--vault', !remote.docPageId && '--doc-page'].filter(Boolean);
  return { remote, missing, isKept: Boolean(store.remoteByDir[dir]) };
}

// ---------- what is pushed ----------

function gitRun(dir, argList) {
  const done = spawnSync('git', ['-C', dir, ...argList], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
  return done.status === 0 ? done.stdout : null;
}

// the files of the folder as a repository has it -> { pathList, git: { commit, branch, isDirty } | null }
export function folderFileListRead(dir) {
  const isSkipped = (rel) => rel.split('/').some((part) => SKIP_NAME_LIST.includes(part));
  const inside = gitRun(dir, ['rev-parse', '--is-inside-work-tree']);
  if (inside && inside.trim() === 'true') {
    const listed = gitRun(dir, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.']) ?? '';
    const pathList = [...new Set(listed.split('\0').filter(Boolean))]
      .filter((rel) => !isSkipped(rel) && fs.existsSync(path.join(dir, rel)) && fs.statSync(path.join(dir, rel)).isFile())
      .sort();
    const commit = (gitRun(dir, ['rev-parse', 'HEAD']) ?? '').trim();
    const branch = (gitRun(dir, ['rev-parse', '--abbrev-ref', 'HEAD']) ?? '').trim();
    const isDirty = Boolean((gitRun(dir, ['status', '--porcelain', '--', '.']) ?? '').trim());
    return { pathList, git: commit ? { commit, branch: branch === 'HEAD' ? '' : branch, isDirty } : null };
  }
  const pathList = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const relNext = rel ? `${rel}/${entry.name}` : entry.name;
      if (SKIP_NAME_LIST.includes(entry.name)) continue;
      if (entry.isDirectory()) walk(relNext);
      else if (entry.isFile()) pathList.push(relNext);
    }
  };
  walk('');
  return { pathList: pathList.sort(), git: null };
}

// ---------- a zip, with zlib ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(data) {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) crc = CRC_TABLE[(crc ^ data[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// a zip of { path: bytes }: every entry deflated (stored when that is not smaller), its time fixed,
// so the same files make the same zip
export function zipBuild(fileList) {
  const partList = [];
  const centralList = [];
  let offset = 0;
  for (const { path: name, data } of fileList) {
    const nameBytes = Buffer.from(name, 'utf-8');
    const deflated = zlib.deflateRawSync(data, { level: 6 });
    const isStored = deflated.length >= data.length;
    const body = isStored ? data : deflated;
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);                 // the name is utf-8
    header.writeUInt16LE(isStored ? 0 : 8, 8);
    header.writeUInt16LE(0, 10);                     // 00:00:00
    header.writeUInt16LE((40 << 9) | (1 << 5) | 1, 12);   // 2020-01-01
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    header.writeUInt16LE(0, 28);
    partList.push(header, nameBytes, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x031e, 4);                // made on unix, version 3.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(isStored ? 0 : 8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE((40 << 9) | (1 << 5) | 1, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);    // a plain file, rw-r--r--
    central.writeUInt32LE(offset, 42);
    centralList.push(central, nameBytes);
    offset += header.length + nameBytes.length + body.length;
  }
  const centralSize = centralList.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(fileList.length, 8);
  end.writeUInt16LE(fileList.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  if (offset > 0xffffffff || fileList.length > 0xffff) throw new DocRemoteError('the folder is larger than a zip of this command holds (4 GB, 65535 files)');
  return Buffer.concat([...partList, ...centralList, end]);
}

// ---------- the service, asked with the key ----------

export function remoteClientCreate({ url, key, fetchFn = globalThis.fetch }) {
  const call = async (method, route, args = {}) => {
    const address = new URL(`${url}${KEY_DOOR_PREFIX}${route}`);
    const init = { method, headers: { authorization: `Key ${key}` } };
    if (method === 'GET') {
      for (const [name, value] of Object.entries(args)) if (value !== undefined && value !== '') address.searchParams.set(name, String(value));
    } else {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(args);
    }
    let response;
    try {
      response = await fetchFn(address, init);
    } catch (error) {
      return { code: -9, message: `the service was not reached (${String(error?.cause?.code ?? error?.message ?? error)})`, data: null };
    }
    const payload = await response.json().catch(() => undefined);
    if (!payload || typeof payload.code !== 'number') {
      if (response.status === 401 || response.status === 403) return { code: -7, message: `the service refused the request (${response.status}): is this the address of a vault service, and the key one of it?`, data: null };
      return { code: -1, message: `the service answered ${response.status} without a result`, data: null };
    }
    return { code: payload.code, message: String(payload.message ?? ''), data: payload.data ?? null };
  };
  return {
    call,
    async put(address, headerMap, data) {
      const response = await fetchFn(address, { method: 'PUT', headers: headerMap, body: data });
      return response.status;
    },
  };
}

function answerNeed(answer, what) {
  if (answer.code === 0) return answer.data;
  const reason = answer.data?.reason ? ` (${answer.data.reason})` : '';
  throw new DocRemoteError(`${what}: ${answer.message || `code ${answer.code}`}${reason}`);
}

async function actionWait(client, action, say, option) {
  const timeEnd = Date.now() + (option.waitMs ?? ACTION_WAIT_MS);
  let logCount = 0;
  let current = action;
  for (;;) {
    for (const line of (current.logList ?? []).slice(logCount)) say(`  ${line.text ?? line}`);
    logCount = (current.logList ?? []).length;
    if (current.status !== 'queued' && current.status !== 'running') return current;
    if (Date.now() > timeEnd) throw new DocRemoteError(`the push did not end in time: it goes on at the service (action ${action.actionId})`);
    await new Promise((resolve) => { setTimeout(resolve, option.pollMs ?? ACTION_POLL_MS); });
    current = answerNeed(await client.call('GET', '/action/get', { actionId: action.actionId }), 'the push could not be followed').action;
  }
}

function versionText(version) {
  if (!version?.last) return 'no version yet';
  return version.isChanged ? `version ${version.last}, and changed in the vault since` : `version ${version.last}`;
}

// ---------- the commands ----------

function dirArg(positional, cwd) {
  const dir = path.resolve(cwd, positional ?? '.');
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new DocRemoteError(`not a folder: ${dir}`);
  if (!fs.existsSync(path.join(dir, '.doc-page', 'entry.yaml'))) throw new DocRemoteError(`${dir} holds no doc page (.doc-page/entry.yaml): name the folder of one`);
  return dir;
}

async function stdinRead() {
  const chunkList = [];
  for await (const chunk of process.stdin) chunkList.push(chunk);
  return Buffer.concat(chunkList).toString('utf-8');
}

export async function docRemoteRun(argList, option = {}) {
  const out = option.out ?? ((text) => process.stdout.write(`${text}\n`));
  const env = option.env ?? process.env;
  const cwd = option.cwd ?? process.cwd();
  let parsed;
  try {
    parsed = parseArgs({
      args: argList,
      allowPositionals: true,
      options: {
        url: { type: 'string' }, vault: { type: 'string' }, 'doc-page': { type: 'string' },
        note: { type: 'string' }, force: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    throw new DocRemoteError(String(error?.message ?? error));
  }
  const [command, dirText] = parsed.positionals;
  if (parsed.values.help || !command || command === 'help') {
    out(REMOTE_USAGE_TEXT);
    return 0;
  }
  const file = option.remoteFile ?? remoteFileGet(env);
  const store = remoteStoreRead(file);
  const dir = dirArg(dirText, cwd);

  if (command === 'set') {
    const before = store.remoteByDir[dir] ?? {};
    const next = {
      ...before,
      url: String(parsed.values.url ?? before.url ?? '').replace(/\/+$/, ''),
      vaultId: String(parsed.values.vault ?? before.vaultId ?? ''),
      docPageId: String(parsed.values['doc-page'] ?? before.docPageId ?? ''),
    };
    if (!/^https?:\/\//.test(next.url)) throw new DocRemoteError('--url: the address of a vault service (https://…)');
    if (!ID_REGEX.test(next.vaultId) || !ID_REGEX.test(next.docPageId)) throw new DocRemoteError('--vault and --doc-page: the ids the console of the vault service shows');
    store.remoteByDir[dir] = next;
    remoteStoreWrite(file, store);
    out(`${dir} is pushed to the doc page ${next.docPageId} of the vault ${next.vaultId} at ${next.url}`);
    out(next.key ? 'its key is kept' : 'next: its key, made in the console of the vault service (a doc page, Keys, New key):');
    if (!next.key) out(`  react-doc remote key ${dirText ?? '.'}     (paste the key, then Ctrl-D)`);
    return 0;
  }
  if (command === 'key') {
    if (!store.remoteByDir[dir]) throw new DocRemoteError(`say first where ${dir} is pushed: react-doc remote set ${dirText ?? '.'} --url … --vault … --doc-page …`);
    const key = (option.stdinText ?? await stdinRead()).trim();
    if (!KEY_REGEX.test(key)) throw new DocRemoteError('that is not a key of a service of the remote backend (rdk_…): copy it whole from the console');
    store.remoteByDir[dir] = { ...store.remoteByDir[dir], key };
    remoteStoreWrite(file, store);
    out(`the key of ${dir} is kept in ${file}, readable by you only`);
    return 0;
  }
  if (command === 'forget') {
    delete store.remoteByDir[dir];
    remoteStoreWrite(file, store);
    out(`forgot where ${dir} is pushed, and its key`);
    return 0;
  }
  if (command !== 'show' && command !== 'push') throw new DocRemoteError(`unknown command "remote ${command}" (react-doc remote --help)`);

  const { remote, missing } = remoteResolve(dir, store, env);
  if (missing.length) throw new DocRemoteError(`where ${dir} is pushed is not said (${missing.join(', ')}): react-doc remote set ${dirText ?? '.'} --url … --vault … --doc-page …`);
  if (!remote.key) throw new DocRemoteError(`no key for ${dir}: react-doc remote key ${dirText ?? '.'} (or ${ENV_KEY})`);
  const client = option.client ?? remoteClientCreate({ url: remote.url, key: remote.key, fetchFn: option.fetchFn });
  const page = { vaultId: remote.vaultId, docPageId: remote.docPageId };
  const docPage = answerNeed(await client.call('GET', '/doc-page/get', page), `the doc page ${remote.docPageId} was not read`).docPage;

  if (command === 'show') {
    out(`${dir}`);
    out(`  pushed to   ${docPage.name} (${remote.docPageId}), vault ${remote.vaultId}, ${remote.url}`);
    out(`  it is at    ${versionText(docPage.version)}`);
    const versionList = answerNeed(await client.call('GET', '/version/list', page), 'its versions were not read').versionList;
    for (const one of versionList.slice(0, 10)) {
      const git = one.origin?.git?.commit ? ` · ${one.origin.git.commit.slice(0, 10)}${one.origin.git.isDirty ? '+changes' : ''}` : '';
      out(`  v${one.version}  ${one.timeCreated}  ${one.fileCount} files${git}${one.note ? `  ${one.note}` : ''}`);
    }
    return 0;
  }

  // push
  const { pathList, git } = folderFileListRead(dir);
  if (!pathList.length) throw new DocRemoteError(`${dir} holds no file to push`);
  const fileList = pathList.map((rel) => ({ path: rel, data: fs.readFileSync(path.join(dir, rel)) }));
  const data = zipBuild(fileList);
  const size = fileList.reduce((sum, one) => sum + one.data.length, 0);
  out(`${pathList.length} files, ${(size / 1024).toFixed(0)} KB (${(data.length / 1024).toFixed(0)} KB zipped)${git ? `, commit ${git.commit.slice(0, 10)}${git.isDirty ? ' with changes not committed' : ''}` : ''}`);
  out(`the doc page ${docPage.name} is at ${versionText(docPage.version)}`);
  if (docPage.version?.isChanged && docPage.version.last && !parsed.values.force) {
    throw new DocRemoteError(`the doc page was changed in the vault since version ${docPage.version.last}: a push would replace that change. Freeze a version of it in the console first, or push with --force`);
  }
  if (parsed.values['dry-run']) {
    for (const rel of pathList.slice(0, 40)) out(`  ${rel}`);
    if (pathList.length > 40) out(`  … and ${pathList.length - 40} more`);
    out('nothing was sent (--dry-run)');
    return 0;
  }
  const begun = answerNeed(await client.call('POST', '/upload/begin', { size: data.length, contentType: 'application/zip' }), 'no address to send the zip to');
  const status = await client.put(begun.url, begun.headerMap, data);
  if (status < 200 || status >= 300) throw new DocRemoteError(`the zip was refused where it was sent (${status})`);
  const toolVersion = (() => {
    try {
      return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf-8')).version ?? '';
    } catch {
      return '';
    }
  })();
  const pushed = answerNeed(await client.call('POST', '/version/push', {
    ...page, uploadId: begun.uploadId, note: parsed.values.note ?? '', versionBase: docPage.version?.last ?? 0, isForced: parsed.values.force === true,
    origin: { tool: { name: 'react-doc', version: toolVersion }, ...(git ? { git } : {}) },
  }), 'the push was refused');
  out('pushed; the service makes the version:');
  const action = await actionWait(client, pushed.action, out, option);
  if (action.status !== 'done') throw new DocRemoteError(`the push failed at the service: ${action.message}`);
  const result = action.result ?? {};
  out(result.isSame ? `nothing changed: ${docPage.name} is at version ${result.version}` : `${docPage.name} is at version ${result.version}`);
  return 0;
}
