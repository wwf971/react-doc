import fs from 'node:fs';
import path from 'node:path';
import { parse as yamlParse } from 'yaml';

// The service backends of a page (design: doc_page_impl_service_dashboard.md#service-backends-of-a-page).
// The page has one backend of its own, the one the development server forwards to ("local"). Any
// other backend is of a **type a package brings**, as a storage type and an auth kind are: the
// service layer of the page knows no platform and no contract but the client a type hands it.
//
//   # {package}/service-backend-type.yaml
//   serviceBackendTypeList:
//     - id: remote-service.subsystem           {package name}.{word}: unique in the page
//       label: Backend service subsystem
//       description: ...
//       module: { entry: ./comp-mdx/backend/service-backend-subsystem.js, export: serviceBackendSubsystem }
//                                           relative to the file: the driver of the type
//
// A doc page says which backends it has and which service templates it relies on, in its service
// config file (.doc-page/service.yaml, the file that may name its service folders too):
//
//   backendList:
//     - id: cloud                           lower case letters, digits, "-"; "local" is reserved
//       type: remote-service.subsystem
//       label: Cloud
//       config: { url: https://… }          what the type reads
//       auth: { provider: frontend:w6… }    optional: the auth provider whose session it is asked with
//   requireList:
//     - template: livestream                the name of a service template
//       backend: cloud                      optional: any backend of the page when absent
//       isRequired: true                    optional, true when absent
//       note: ...
//
// the first declaration of a type id (in the loading order of the packages) and of a backend id (in
// the order of the doc pages) is kept; a later one is a problem and left out. nothing here stops
// the page: a file that does not read is a problem the Services tab lists.

export const SERVICE_BACKEND_TYPE_FILE_NAME = 'service-backend-type.yaml';

// the backend of the development server: no doc page declares one of this id
export const SERVICE_BACKEND_ID_LOCAL = 'local';

export type ServiceBackendTypeDeclared = {
  id: string;
  label: string;
  description: string;
  definedBy: { kind: 'package'; name: string; file: string };
  // the module holding its driver, absolute, and its export (not sent to the page as a path: the
  // plugin imports it)
  entryFile: string;
  export: string;
};

export type ServiceBackendTypeConfig = {
  typeList: ServiceBackendTypeDeclared[];
  fileList: { file: string; packageName: string; problemList: string[] }[];
  // absolute: the files to watch, whether they exist or not
  pathList: string[];
};

// a backend a doc page declares
export type ServiceBackendDeclared = {
  id: string;
  type: string;
  label: string;
  config: Record<string, any>;
  // { provider } or {}: the auth provider whose session the backend is asked with
  auth: { provider?: string };
  docPageAlias: string;
};

// a service template a doc page relies on
export type ServiceRequireDeclared = {
  template: string;
  // '' any backend of the page
  backend: string;
  isRequired: boolean;
  note: string;
  docPageAlias: string;
};

const TYPE_KEY_LIST = ['id', 'label', 'description', 'module'];
const TYPE_ID_REGEX = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;
const BACKEND_KEY_LIST = ['id', 'type', 'label', 'config', 'auth'];
const BACKEND_ID_REGEX = /^[a-z][a-z0-9-]*$/;
const REQUIRE_KEY_LIST = ['template', 'backend', 'isRequired', 'note'];
// a template name, as the service backend names templates (doc_page_impl_service_backend.md)
const TEMPLATE_NAME_REGEX = /^[a-z0-9][a-z0-9_-]*$/;

const problemWarnedSet = new Set<string>();

export function serviceBackendTypeConfigRead(packageList: { name: string; dir: string }[], configDir: string): ServiceBackendTypeConfig {
  const config: ServiceBackendTypeConfig = { typeList: [], fileList: [], pathList: [] };
  for (const onePackage of packageList) {
    const fileAbs = path.join(onePackage.dir, SERVICE_BACKEND_TYPE_FILE_NAME);
    config.pathList.push(fileAbs);
    if (!fs.existsSync(fileAbs)) continue;
    const record = { file: path.relative(configDir, fileAbs).split(path.sep).join('/'), packageName: onePackage.name, problemList: [] as string[] };
    config.fileList.push(record);
    let content: any;
    try {
      content = yamlParse(fs.readFileSync(fileAbs, 'utf-8')) ?? {};
    } catch (error: any) {
      record.problemList.push(`the file does not parse: ${String(error?.message ?? error)}`);
      continue;
    }
    if (!mappingIs(content) || !Array.isArray(content.serviceBackendTypeList)) {
      record.problemList.push('the file holds a mapping { serviceBackendTypeList: [{ id, label, module }] }');
      continue;
    }
    content.serviceBackendTypeList.forEach((item: any, index: number) => {
      const place = `serviceBackendTypeList[${index}]`;
      if (!mappingIs(item)) {
        record.problemList.push(`${place}: a service backend type is a mapping { id, label, module }`);
        return;
      }
      for (const key of Object.keys(item)) {
        if (!TYPE_KEY_LIST.includes(key)) record.problemList.push(`${place}: unknown key "${key}" (known: ${TYPE_KEY_LIST.join(', ')})`);
      }
      const id = String(item.id ?? '');
      if (!TYPE_ID_REGEX.test(id) || !id.startsWith(`${onePackage.name}.`)) {
        record.problemList.push(`${place}: "id" is {package name}.{word}, in lower case letters, digits and "-" (${onePackage.name}.kernel)`);
        return;
      }
      const typeSame = config.typeList.find((one) => one.id === id);
      if (typeSame) {
        record.problemList.push(`${place}: the service backend type ${id} is declared already (${typeSame.definedBy.file}); this one is left out`);
        return;
      }
      const module = item.module;
      if (!mappingIs(module) || typeof module.entry !== 'string' || !module.entry.trim() || typeof module.export !== 'string' || !module.export.trim()) {
        record.problemList.push(`${place}: "module" is { entry, export }: the module of the driver, relative to this file, and what it exports`);
        return;
      }
      const entryFile = path.resolve(path.dirname(fileAbs), module.entry.trim());
      if (!fs.existsSync(entryFile)) {
        record.problemList.push(`${place}: the module is not found: ${module.entry}`);
        return;
      }
      config.typeList.push({
        id, label: String(item.label ?? '') || id, description: String(item.description ?? ''),
        definedBy: { kind: 'package', name: onePackage.name, file: record.file }, entryFile, export: module.export.trim(),
      });
    });
  }
  for (const record of config.fileList) {
    for (const problem of record.problemList) {
      const text = `[doc-service] ${record.file}: ${problem}`;
      if (problemWarnedSet.has(text)) continue;
      problemWarnedSet.add(text);
      console.warn(text);
    }
  }
  return config;
}

// the keys backendList and requireList of the service config file of one doc page, as read
// (content: the parsed file, a mapping). problems are added to problemList; an entry that does
// not read is left out, never the others
export function serviceBackendListRead(content: Record<string, any>, docPageAlias: string, problemList: string[]): ServiceBackendDeclared[] {
  const list = content.backendList;
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) {
    problemList.push('backendList must be a list of { id, type, label, config, auth }');
    return [];
  }
  const result: ServiceBackendDeclared[] = [];
  list.forEach((item: any, index: number) => {
    const place = `backendList[${index}]`;
    if (!mappingIs(item)) {
      problemList.push(`${place}: a backend is a mapping { id, type, label, config, auth }`);
      return;
    }
    for (const key of Object.keys(item)) {
      if (!BACKEND_KEY_LIST.includes(key)) problemList.push(`${place}: unknown key "${key}" (known: ${BACKEND_KEY_LIST.join(', ')})`);
    }
    const id = String(item.id ?? '');
    if (!BACKEND_ID_REGEX.test(id)) {
      problemList.push(`${place}: "id" is lower case letters, digits and "-"`);
      return;
    }
    if (id === SERVICE_BACKEND_ID_LOCAL) {
      problemList.push(`${place}: the id "${SERVICE_BACKEND_ID_LOCAL}" is the backend of the development server; name this one otherwise`);
      return;
    }
    if (result.some((one) => one.id === id)) {
      problemList.push(`${place}: the backend ${id} is declared already in this file; this one is left out`);
      return;
    }
    const type = String(item.type ?? '');
    if (!type) {
      problemList.push(`${place}: "type" names a service backend type a package brings (service-backend-type.yaml)`);
      return;
    }
    if (item.config !== undefined && item.config !== null && !mappingIs(item.config)) {
      problemList.push(`${place}: "config" is a mapping: what the type ${type} reads`);
      return;
    }
    const auth: { provider?: string } = {};
    if (item.auth !== undefined && item.auth !== null) {
      if (!mappingIs(item.auth) || (item.auth.provider !== undefined && typeof item.auth.provider !== 'string')) {
        problemList.push(`${place}: "auth" is { provider: frontend:{id} }: the auth provider whose session the backend is asked with`);
        return;
      }
      if (item.auth.provider) auth.provider = item.auth.provider.trim();
    }
    result.push({ id, type, label: String(item.label ?? '') || id, config: { ...(item.config ?? {}) }, auth, docPageAlias });
  });
  return result;
}

export function serviceRequireListRead(content: Record<string, any>, docPageAlias: string, problemList: string[]): ServiceRequireDeclared[] {
  const list = content.requireList;
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) {
    problemList.push('requireList must be a list of { template, backend, isRequired, note }');
    return [];
  }
  const result: ServiceRequireDeclared[] = [];
  list.forEach((item: any, index: number) => {
    const place = `requireList[${index}]`;
    const mapping = typeof item === 'string' ? { template: item } : item;
    if (!mappingIs(mapping)) {
      problemList.push(`${place}: an entry is the name of a service template, or { template, backend, isRequired, note }`);
      return;
    }
    for (const key of Object.keys(mapping)) {
      if (!REQUIRE_KEY_LIST.includes(key)) problemList.push(`${place}: unknown key "${key}" (known: ${REQUIRE_KEY_LIST.join(', ')})`);
    }
    const template = String(mapping.template ?? '');
    if (!TEMPLATE_NAME_REGEX.test(template)) {
      problemList.push(`${place}: "template" is the name of a service template (lower case letters, digits, "-" and "_")`);
      return;
    }
    const backend = mapping.backend === undefined || mapping.backend === null ? '' : String(mapping.backend);
    if (backend !== '' && !BACKEND_ID_REGEX.test(backend)) {
      problemList.push(`${place}: "backend" is the id of a backend of the page (lower case letters, digits and "-")`);
      return;
    }
    if (mapping.isRequired !== undefined && typeof mapping.isRequired !== 'boolean') {
      problemList.push(`${place}: "isRequired" is true or false (a yaml boolean)`);
      return;
    }
    if (result.some((one) => one.template === template && one.backend === backend)) {
      problemList.push(`${place}: the template ${template} is listed already; this entry is left out`);
      return;
    }
    result.push({ template, backend, isRequired: mapping.isRequired !== false, note: String(mapping.note ?? ''), docPageAlias });
  });
  return result;
}

// what the page receives as configuration (configDoc.serviceDeclared): the types without a path,
// the backends and the requirements of every loaded doc page, and what did not read
// a problem names its file as a reader finds it: the file of a package relative to the config
// folder (as the problems of its other files are), the service file of a doc page by the doc
// page and its path in the doc page folder
export function serviceDeclaredForPage(
  typeConfig: ServiceBackendTypeConfig,
  docPageList: { alias: string; dirPage: string; configFile: string; backendList: ServiceBackendDeclared[]; requireList: ServiceRequireDeclared[]; problemList: string[] }[],
) {
  const problemList: { file: string; message: string }[] = typeConfig.fileList
    .flatMap((record) => record.problemList.map((message) => ({ file: record.file, message })));
  const backendList: ServiceBackendDeclared[] = [];
  const requireList: ServiceRequireDeclared[] = [];
  for (const docPage of docPageList) {
    const file = `doc page ${docPage.alias}: ${path.relative(docPage.dirPage, docPage.configFile).split(path.sep).join('/')}`;
    for (const message of docPage.problemList) problemList.push({ file, message });
    for (const backend of docPage.backendList) {
      const backendSame = backendList.find((one) => one.id === backend.id);
      if (backendSame) {
        problemList.push({ file, message: `the backend ${backend.id} is declared already by the doc page ${backendSame.docPageAlias}; this one is left out` });
        continue;
      }
      backendList.push(backend);
    }
    requireList.push(...docPage.requireList);
  }
  return {
    typeList: typeConfig.typeList.map(({ entryFile: _entryFile, export: _export, ...type }) => type),
    backendList,
    requireList,
    problemList,
  };
}

function mappingIs(value: any): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
