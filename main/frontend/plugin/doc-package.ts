import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

// The packages a workspace imports (design: doc_page_impl_package.md).
// A package is a folder of components and service templates, with
// documents of its own, that a workspace names by the path of its folder;
// a package names the packages it needs the same way. Unlike a doc page,
// a package has no conventions to override: its config file has a fixed
// name and fixed required keys, its folders have fixed names, and a
// package that breaks the rules is an error of the workspace, not a
// warning.
//
//   {package}/
//     doc-package.yaml         name, description, packageDependList (all required)
//     doc/README.md            the root document of the package (required)
//     comp-mdx/                its components: comp.yaml manifests, as in a doc page
//     service-template-app/    its app service templates
//     service-template-infra/  its infra service templates
//
//     .doc-page/               optional: makes the package a doc page too (below)
//
// the folders but doc/ may be absent (nothing of that kind). a package holds
// no service instances: those are state, and belong to a doc page.
//
// a package with a .doc-page/entry.yaml can also be treated as a doc page:
// listed in a workspace, mounted for a while, or launched alone, showing the
// documents that demonstrate it. it is then a read-only doc page: nothing of
// the page writes into its folder (doc_page_impl_package.md#a-package-as-a-doc-page).
//
// a package is named by its folder ({ dir }) or by its name ({ name }), which
// is looked for in the search folders (config.yaml packageSearchDirList, the
// command line's --package-dir), then in node_modules/ upward from the file
// naming it.

export const PACKAGE_CONFIG_FILE_NAME = 'doc-package.yaml';
export const PACKAGE_DOC_ROOT_FILE = 'doc/README.md';
export const PACKAGE_COMP_FOLDER_NAME = 'comp-mdx';
export const PACKAGE_SERVICE_TEMPLATE_FOLDER_LIST: { path: string; kind: 'app' | 'infra' }[] = [
  { path: 'service-template-app', kind: 'app' },
  { path: 'service-template-infra', kind: 'infra' },
];
const PACKAGE_CONFIG_KEY_LIST = ['name', 'description', 'packageDependList'];
const PACKAGE_NAME_REGEX = /^[a-z][a-z0-9-]*$/;

// one package as the workspace names it: { dir }, relative to the file that
// names it, or { name }, found by docPackageDirFind. dirBase: the folder of
// the file naming it, where the search of node_modules/ starts
export type DocPackageSpec = { dir: string; name?: undefined } | { name: string; dir?: undefined; dirBase: string };

export type DocPackageLoaded = {
  name: string;
  description: string;
  // the package folder, absolute
  dir: string;
  configFile: string;
  // the folders of the packages it needs, absolute, as written in its config
  dependDirList: string[];
  // where it was named first, for messages
  place: string;
};

// the list of packages a workspace, a doc page entry (or config, for one doc
// page) writes: [{ dir } | { name }], paths relative to dirBase
export function docPackageSpecListRead(value: any, dirBase: string, place: string): DocPackageSpec[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`[doc-package] ${place}: packageList is a list of { dir } or { name }`);
  return value.map((item: any, index: number) => {
    const isMapping = item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === 1;
    if (isMapping && typeof item.dir === 'string' && item.dir.trim() !== '') return { dir: path.resolve(dirBase, item.dir.trim()) };
    if (isMapping && typeof item.name === 'string' && PACKAGE_NAME_REGEX.test(item.name)) return { name: item.name, dirBase };
    throw new Error(`[doc-package] ${place} packageList[${index}]: a package is { dir }, the path of its folder, or { name }, found in the search folders`);
  });
}

// the folder of a package named by its name: the first of
//   {search folder}/{name}            of the search folders, in order
//   {folder}/node_modules/{name}      upward from dirBase
// a folder counts when its doc-package.yaml holds that name
export function docPackageDirFind(name: string, searchDirList: string[], dirBase: string, place: string): string {
  const candidateList = searchDirList.map((dir) => path.join(dir, name));
  for (let dir = dirBase; ; dir = path.dirname(dir)) {
    candidateList.push(path.join(dir, 'node_modules', name));
    if (dir === path.dirname(dir)) break;
  }
  for (const candidate of candidateList) {
    const configFile = path.join(candidate, PACKAGE_CONFIG_FILE_NAME);
    if (!fs.existsSync(configFile)) continue;
    try {
      if (parseYaml(fs.readFileSync(configFile, 'utf-8'))?.name === name) return candidate;
    } catch {
      // read again, with its message, when the folder is named by its path
    }
  }
  throw new Error(
    `[doc-package] ${place}: no package named "${name}" in the search folders (${searchDirList.join(', ') || 'none'}) nor in node_modules/ upward from ${dirBase};`
      + ` name it by its folder ({ dir }), or give its folder with config packageSearchDirList or the command line's --package-dir`,
  );
}

export function docPackageSpecDirGet(spec: DocPackageSpec, searchDirList: string[], place: string): string {
  return spec.dir ?? docPackageDirFind(spec.name!, searchDirList, spec.dirBase, place);
}

// the name a folder gives itself as a package ('' when it is not a package,
// or its config file cannot be read): a doc page folder asks, since a package
// listed among the doc pages is annotated and read-only
export function docPackageNameOfFolderGet(dir: string): string {
  const configFile = path.join(dir, PACKAGE_CONFIG_FILE_NAME);
  if (!fs.existsSync(configFile)) return '';
  try {
    const name = parseYaml(fs.readFileSync(configFile, 'utf-8'))?.name;
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

// every package the workspace needs, each once: the ones it names and,
// before each, the ones that one needs (depth first), so a package comes
// after the packages it depends on. two folders with one name, a cycle, or
// a package that breaks the rules: an error.
// a package is its real folder: one reached through a link (a folder of links
// given as --package-dir) is the package the link points at, so the same
// package reached two ways is one, and the { dir } it names are read from where
// it really lies. its dir stays the path it was first reached by
export function docPackageListLoad(specList: DocPackageSpec[], place: string, searchDirList: string[] = []): DocPackageLoaded[] {
  const result: DocPackageLoaded[] = [];
  const packageByDir = new Map<string, DocPackageLoaded>();
  const packageByName = new Map<string, DocPackageLoaded>();
  const visit = (dir: string, placeNamed: string, chain: string[]) => {
    const key = dirRealGet(dir);
    if (packageByDir.has(key)) return;
    if (chain.includes(key)) {
      throw new Error(`[doc-package] the packages depend on each other in a cycle: ${[...chain, key].map((item) => path.basename(item)).join(' -> ')}`);
    }
    const loaded = docPackageRead(dir, placeNamed, searchDirList);
    for (const dependDir of loaded.dependDirList) visit(dependDir, loaded.configFile, [...chain, key]);
    const samePackage = packageByName.get(loaded.name);
    if (samePackage) {
      throw new Error(`[doc-package] two packages are named "${loaded.name}": ${samePackage.dir} and ${loaded.dir}`);
    }
    packageByDir.set(key, loaded);
    packageByName.set(loaded.name, loaded);
    result.push(loaded);
  };
  for (const spec of specList) visit(docPackageSpecDirGet(spec, searchDirList, place), place, []);
  return result;
}

// the folder a path really is (every link on the way followed): what tells two packages apart;
// the path itself when there is none
function dirRealGet(dir: string): string {
  try {
    return fs.realpathSync(dir);
  } catch {
    return dir;
  }
}

// the folder a link to a package points at (links of the folder itself followed, the rest of the
// path kept as written): where the paths the package writes are read from
function dirLinkFollow(dir: string): string {
  let dirNow = dir;
  for (let count = 0; count < 40; count++) {
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(dirNow);
    } catch {
      return dirNow;
    }
    if (!stat.isSymbolicLink()) return dirNow;
    dirNow = path.resolve(path.dirname(dirNow), fs.readlinkSync(dirNow));
  }
  return dirNow;
}

// one package folder, its config checked
export function docPackageRead(dir: string, place: string, searchDirList: string[] = []): DocPackageLoaded {
  const configFile = path.join(dir, PACKAGE_CONFIG_FILE_NAME);
  if (!fs.existsSync(configFile)) {
    throw new Error(`[doc-package] ${place}: no package at ${dir} (a package has ${PACKAGE_CONFIG_FILE_NAME} at its root)`);
  }
  let content: any;
  try {
    content = parseYaml(fs.readFileSync(configFile, 'utf-8'));
  } catch (error: any) {
    throw new Error(`[doc-package] ${configFile}: not valid yaml: ${String(error?.message ?? error)}`);
  }
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    throw new Error(`[doc-package] ${configFile}: must be a mapping { ${PACKAGE_CONFIG_KEY_LIST.join(', ')} }`);
  }
  for (const key of Object.keys(content)) {
    if (!PACKAGE_CONFIG_KEY_LIST.includes(key)) throw new Error(`[doc-package] ${configFile}: unknown key "${key}" (known: ${PACKAGE_CONFIG_KEY_LIST.join(', ')})`);
  }
  for (const key of PACKAGE_CONFIG_KEY_LIST) {
    if (content[key] === undefined) throw new Error(`[doc-package] ${configFile}: "${key}" is required`);
  }
  if (typeof content.name !== 'string' || !PACKAGE_NAME_REGEX.test(content.name)) {
    throw new Error(`[doc-package] ${configFile}: name is lower-case letters, digits and "-", starting with a letter (got ${JSON.stringify(content.name)})`);
  }
  if (typeof content.description !== 'string') throw new Error(`[doc-package] ${configFile}: description is a text`);
  // a { dir } it names is read from where the package lies, not from a link to it
  const dependSpecList = docPackageSpecListRead(content.packageDependList, dirLinkFollow(dir), configFile);
  const docRootFile = path.join(dir, PACKAGE_DOC_ROOT_FILE);
  if (!fs.existsSync(docRootFile)) throw new Error(`[doc-package] ${dir}: the root document ${PACKAGE_DOC_ROOT_FILE} is required`);
  return {
    name: content.name,
    description: content.description.trim(),
    dir,
    configFile,
    dependDirList: dependSpecList.map((spec) => docPackageSpecDirGet(spec, searchDirList, configFile)),
    place,
  };
}

// the component folder of a package, absolute (existing or not)
export function docPackageCompFolderGet(loaded: Pick<DocPackageLoaded, 'dir'>): string {
  return path.join(loaded.dir, PACKAGE_COMP_FOLDER_NAME);
}

// A module of one package imported by another package by its name, wherever the two lie
// (main/doc_page_impl_package.md#imports-between-modules):
//   import { SwitchViewport } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/CardDiagramSwitch.jsx';
// the plugin resolves it to that file of the package of that name the workspace loaded, so a
// package outside the folder of react-doc (its own repository) needs no relative path into
// another checkout. answers { name, subPath } of such a specifier, or null for any other
export const PACKAGE_IMPORT_PREFIX = '@react-doc-package/';

export function docPackageImportRead(specifier: string): { name: string; subPath: string } | null {
  if (!specifier.startsWith(PACKAGE_IMPORT_PREFIX)) return null;
  const rest = specifier.slice(PACKAGE_IMPORT_PREFIX.length).split('?')[0];
  const slash = rest.indexOf('/');
  const name = slash < 0 ? rest : rest.slice(0, slash);
  const subPath = slash < 0 ? '' : rest.slice(slash + 1);
  if (!PACKAGE_NAME_REGEX.test(name)) return null;
  // a sub path stays inside its package: no segment climbs out of it
  if (subPath.split('/').some((segment) => segment === '..')) return null;
  return { name, subPath };
}
