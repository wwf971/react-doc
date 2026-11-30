// The yaml utilities of doc-yaml-edit.ts for a program that is not written in
// JavaScript (doc_page_impl_yaml_utils.md#a-process-of-its-own): one request read
// from stdin as JSON, one answer written to stdout as JSON, then the process
// ends. db-migration-tool's backend (python) keeps the comments of a yaml file a
// person edits this way.
//
//   { op: 'update', text, value, option? }   the text made to hold value, only what
//                                            differs rewritten (yamlTextUpdateBuild)
//                                            data: { text, isChanged, rewriteList }
//   { op: 'dump', value, option? }           the text of a new file holding value
//                                            data: { text }
//
//   answer: { code, message?, data? }        code 0 done, -1 refused (the reason in
//                                            message), -2 a request it cannot read
//
// option: { version?: '1.1' | '1.2', isTimeText?, flowLineMax? }, as yamlTextUpdateBuild.
//
// Runs in Node 18 or later and in Electron's own runtime (ELECTRON_RUN_AS_NODE=1).
// From the source: `node --import tsx plugin/doc-yaml-runner.ts`; an app that
// ships neither react-doc nor node_modules bundles it into one CommonJS file (esbuild,
// with yaml inside), as db-migration-tool does (script-build/yaml-runner-build.js).
// It is a program, not a module: importing it runs it.
import { yamlTextDumpBuild, yamlTextUpdateBuild, type YamlTextUpdateOption } from './doc-yaml-edit.ts';

type Answer = { code: number; message?: string; data?: unknown };

function yamlRunnerAnswer(request: unknown): Answer {
  if (!request || typeof request !== 'object') return { code: -2, message: 'the request is not a JSON object' };
  const { op, text, value, option } = request as { op?: string; text?: unknown; value?: unknown; option?: YamlTextUpdateOption };
  if (op === 'update') {
    if (typeof text !== 'string') return { code: -2, message: 'update: text is the yaml text the value is written into' };
    const result = yamlTextUpdateBuild(text, value, option ?? {});
    if (result.code !== 0) return { code: -1, message: result.message };
    return { code: 0, data: { text: result.data.text, isChanged: result.data.isChanged, rewriteList: result.data.rewriteList } };
  }
  if (op === 'dump') {
    const result = yamlTextDumpBuild(value, option ?? {});
    if (result.code !== 0) return { code: -1, message: result.message };
    return { code: 0, data: { text: result.data.text } };
  }
  return { code: -2, message: `the op is update or dump, not ${String(op)}` };
}

async function stdinRead(): Promise<string> {
  const chunkList: Buffer[] = [];
  for await (const chunk of process.stdin) chunkList.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunkList).toString('utf-8');
}

async function main(): Promise<void> {
  let answer: Answer;
  try {
    const input = await stdinRead();
    let request: unknown;
    try {
      request = JSON.parse(input);
    } catch (error) {
      request = undefined;
      answer = { code: -2, message: `the request is not JSON: ${(error as Error).message}` };
    }
    answer ??= yamlRunnerAnswer(request);
  } catch (error) {
    answer = { code: -1, message: `the yaml runner failed: ${(error as Error)?.message || String(error)}` };
  }
  process.stdout.write(JSON.stringify(answer));
}

main();
