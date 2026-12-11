// Claude's own (../../doc/README.md#what-one-provider-does-of-its-own): its code execution sandbox,
// as a page asks for it and keeps what it made. Nothing here is a feature of every model: a service
// that asks models hands a part of a request to the provider serving it in that provider's own words
// (request.x_provider.{its name}), brings back what the provider says beside an answer under the same
// name (completion.x_provider.{its name}), and asks an api the provider declares of its own
// (providerApiCall). This file speaks Claude's words for those three, and nothing else's. No React,
// no MobX.
//
//   CLAUDE_PROVIDER_TYPE                 what a provider of the Claude API says it is (type: anthropic)
//   claudeProviderIs(provider)           whether a provider (as a model list lists it: { name, type,
//                                        apiList }) is Claude's, with the apis that read its files back
//   claudeCodeRunPartBuild()             the part of a request that gives Claude its sandbox: the code
//                                        execution tool, as the Messages API names it
//   claudeCodeRunRequestBuild(providerName)   { x_provider: { [providerName]: that part } }: what a
//                                        request carries beside its messages (AgentSession's requestGet)
//   claudeFileIdListOf(completion)       -> { provider, fileIdList }: the files the sandbox made for an
//                                        answer, from what the provider said beside it
//   claudeSandboxFileKeep({ completion, providerApiCall, fileKeep, isRemoved? })
//                                        -> { attachList, failList }: each file read back (fileGet), kept
//                                        by the host's fileKeep (where the log keeps files), then removed
//                                        where Anthropic keeps it (fileRemove; isRemoved false: left there).
//                                        what AgentSession's answerFileListGet answers
//     providerApiCall(provider, api, params) -> { code, message, data }   an api of the provider: of the
//                                        store of a service (AgentServiceStore.providerApiCall), with the
//                                        key the answer was asked with
//     fileKeep(file) -> { code, message, data: { url } }                  file { name, mime, size, bytes }

import { attachKindGet } from '../chat/chat-asset.js';

export const CLAUDE_PROVIDER_TYPE = 'anthropic';
// the code execution tool, its latest version (no beta of the API needed)
export const CLAUDE_CODE_TOOL = { type: 'code_execution_20260521', name: 'code_execution' };
export const CLAUDE_API_FILE_GET = 'fileGet';
export const CLAUDE_API_FILE_REMOVE = 'fileRemove';
const PROVIDER_PART_KEY = 'x_provider';

export function claudeProviderIs(provider) {
	if (!provider || typeof provider !== 'object' || provider.type !== CLAUDE_PROVIDER_TYPE) return false;
	const nameList = (Array.isArray(provider.apiList) ? provider.apiList : []).map((api) => api?.name);
	return nameList.includes(CLAUDE_API_FILE_GET) && nameList.includes(CLAUDE_API_FILE_REMOVE);
}

export function claudeCodeRunPartBuild() {
	return { tools: [{ ...CLAUDE_CODE_TOOL }] };
}

export function claudeCodeRunRequestBuild(providerName) {
	return providerName ? { [PROVIDER_PART_KEY]: { [providerName]: claudeCodeRunPartBuild() } } : {};
}

// the provider an answer came from: the name its model is listed under ({provider}/{model}); else
// the one name the answer says something beside it under
function providerNameOf(completion) {
	const model = String(completion?.model ?? '');
	if (model.includes('/')) return model.slice(0, model.indexOf('/'));
	const nameList = Object.keys(completion?.[PROVIDER_PART_KEY] ?? {});
	return nameList.length === 1 ? nameList[0] : '';
}

export function claudeFileIdListOf(completion) {
	const provider = providerNameOf(completion);
	const part = provider ? completion?.[PROVIDER_PART_KEY]?.[provider] : null;
	const fileIdList = Array.isArray(part?.file_ids) ? [...new Set(part.file_ids.filter((one) => typeof one === 'string' && one))] : [];
	return { provider, fileIdList };
}

function bytesOfBase64(text) {
	const binary = globalThis.atob(String(text ?? ''));
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
	return bytes;
}

export async function claudeSandboxFileKeep({ completion, providerApiCall, fileKeep, isRemoved = true } = {}) {
	const { provider, fileIdList } = claudeFileIdListOf(completion);
	const attachList = [];
	const failList = [];
	if (!fileIdList.length || typeof providerApiCall !== 'function') return { attachList, failList };
	for (const fileId of fileIdList) {
		let got;
		try {
			got = await providerApiCall(provider, CLAUDE_API_FILE_GET, { fileId });
		} catch (error) {
			got = { code: -1, message: String(error?.message ?? error) };
		}
		if (got?.code !== 0 || !got.data?.file) {
			failList.push({ name: fileId, message: got?.message || 'it was not read back' });
			continue;
		}
		const file = got.data.file;
		const name = String(file.name || fileId);
		const mime = String(file.mime || 'application/octet-stream');
		const bytes = bytesOfBase64(file.dataBase64);
		// where the host keeps files (the log's fileKeep); a host that keeps none cannot keep these
		let kept;
		try {
			kept = typeof fileKeep === 'function' ? await fileKeep({ name, mime, size: bytes.length, bytes }) : { code: -1, message: 'nothing here keeps files' };
		} catch (error) {
			kept = { code: -1, message: String(error?.message ?? error) };
		}
		if (kept?.code !== 0 || typeof kept.data?.url !== 'string' || !kept.data.url) {
			// left where Claude made it: it may be read back later
			failList.push({ name, message: kept?.message || 'it was not kept' });
			continue;
		}
		attachList.push({ id: fileId, kind: attachKindGet({ name, mime }), name, mime, size: bytes.length, url: kept.data.url });
		// kept here: it need not stay where Anthropic keeps it (it would, until removed)
		if (isRemoved) {
			try {
				await providerApiCall(provider, CLAUDE_API_FILE_REMOVE, { fileId });
			} catch {
				// a file left there is no failure of the answer
			}
		}
	}
	return { attachList, failList };
}
