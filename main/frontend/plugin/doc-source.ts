import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isCSSRequest, type EnvironmentModuleNode, type Plugin } from 'vite';
import {
  DOC_PAGE_META_DIR_NAME,
  docEntryFileFind,
  docPageSpecRead,
  docWorkspaceLoad,
  docWorkspaceSpecRead,
  readYaml,
  titleShortCheck,
  type DocWorkspaceSpec,
} from './doc-entry.ts';
import {
  attachmentDataUrlGet,
  attachmentExtIsBinary,
  attachmentMimeGet,
  docAttachmentFinderDefaultList,
  docAttachmentsCollect,
  type DocAttachmentFinder,
  type DocAttachmentResolved,
} from './doc-attachment.ts';
import {
  sourcePathBuild,
  sourcePathFullGet,
  sourcePathIsInside,
  sourcePathIsRooted,
  sourcePathNormalize,
  sourcePathParse,
  sourcePathPatternFullGet,
} from '../src/lib/doc-source-path.js';
import {
  tagSourceAddRuleApply,
  tagSourceEntryMerge,
  tagSourceRuleApply,
  tagSourceRuleIs,
} from './doc-tag-source.ts';
import {
  configFrontmatterRead,
  configSourceAddRuleApply,
  configSourceEntryMerge,
  configSourceRuleApply,
  configSourceRuleIs,
} from './doc-config-source.ts';
import {
  docSourceDependenciesCollect,
  type DocSourceDependency,
  type DocSourceDependencyCollect,
  type DocSourceDependencyOptions,
} from './doc-source-dependency.ts';
import { DOC_EDIT_ENDPOINT_NAME, docEditMiddlewareCreate } from './doc-edit-server.ts';
import { DocEditHistory } from './doc-edit-history.ts';
import { relocateApply, relocatePlanBuild, type RelocateContext } from './doc-relocate.ts';
import { DocLinkIndexBuilder, documentReferenceListGet, type DocLinkIndex } from './doc-link-index.ts';
import { sourceEntryBytesRead, sourceEntryFileListGet, sourceEntryTextRead, sourceEntryTextWrite, type SourceEntryManaged } from './doc-source-access.ts';
import { docManagedDocListRead } from './doc-managed-store.ts';
import {
  type DocManagedRouteContext,
  DOC_MANAGED_ROUTE_LIST,
  docManagedDirRelPathListGet,
  docManagedFileCreate,
  docManagedFolderListOfConfigGet,
  docManagedInfoBuild,
  docManagedRootOfRuleRead,
  docManagedRouteHandle,
} from './doc-managed-source.ts';
import { excludeMatcherBuild, type ExcludeMatcher } from './doc-source-exclude.ts';
import { DOC_ASSET_ENDPOINT_NAME, docAssetMiddlewareCreate } from './doc-asset-server.ts';
import { DOC_API_ENDPOINT_NAME, docApiBridgeCreate } from './doc-api-server.ts';
import { DOC_PDF_ENDPOINT_NAME, docPdfServerCreate } from './doc-pdf-server.ts';
import { apiDeclaredConfigOfDocPageListGet } from './doc-api-config.ts';
import { playgroundApply, playgroundConfigOfDocPageListGet } from './doc-playground.ts';
import { hotkeyConfigGet } from './doc-hotkey.ts';
import {
  DOC_SERVICE_ENDPOINT_NAME, docServiceMiddlewareCreate, serviceBackendLaunch, serviceConfigGet, serviceFolderSetGet, servicePathIs,
  serviceConfigFileGet, serviceConfigOfDocPageListGet, serviceDeclaredDocPageListGet, serviceSyncDocPageListBuild, problemListReport, type ServiceFolderSet,
} from './doc-service-server.ts';
import {
  compConfigOfDocPageListGet, compConfigurationFileListGet, compDocumentPathIs, compFolderListGet, compManifestPathIs, compPathIs,
  type CompConfig, type CompMount,
} from './doc-comp-config.ts';
import { docPackageImportRead, docPackageListLoad, docPackageSpecDirGet, docPackageSpecListRead, PACKAGE_SERVICE_TEMPLATE_FOLDER_LIST, type DocPackageLoaded, type DocPackageSpec } from './doc-package.ts';
import {
  ASSET_ITEM_META_NAME, assetConfigFormerReject, assetConfigOfDocPageListGet, assetStoreCreate, itemIdFromDirName,
  type AssetSnapshot, type AssetStore, type AssetStoreConfig, type AssetUsageDoc,
} from './doc-asset-store.ts';
import { assetBlockTextExpand, assetUsageListScan, assetUsageNestedBuild } from '../src/lib/doc-asset-ref.js';
import { OBJECT_FRONTEND_LIST_NAME, OBJECT_FRONTEND_META_NAME } from '../src/lib/doc-object-frontend.js';
import {
  ASSET_STORAGE_PARTITION_FILE_NAME, assetStorageConfigForPage, assetStorageConfigRead, assetStoragePageDriverListGet, assetStorageTypeDeclaredRead,
  type AssetStorageConfig,
} from './doc-asset-storage.ts';
import { authKindConfigForPage, authKindConfigRead, type AuthKindDeclared } from './doc-auth-config.ts';
import { serviceBackendTypeConfigRead, serviceDeclaredForPage, type ServiceBackendTypeDeclared } from './doc-service-backend-config.ts';
import { objectFrontendConfigForPage, objectFrontendConfigOfDocPageListGet, objectFrontendDocFind, objectFrontendFolderOwnedListGet, objectFrontendTypeFileListGet, type ObjectFrontendConfig } from './doc-object-frontend.ts';
import { TYPE_CONFIG_FILE_NAME, typeDeclaredConfigGet, type TypeDeclaredConfig } from './doc-type-config.ts';
import { docTargetResolve, sourceIndexBuild } from '../src/lib/doc-target-resolve.js';
import { sourceFileBackupNameIs } from './doc-source-file.ts';
import { textLocalizedGet } from '../src/lib/text-localized.js';

// vite plugin "doc-source" (design: doc_page_impl_source.md).
// reads two-layer yaml config, loads the workspace (config "workspace", or
// the one doc page of config "docEntry" as a virtual workspace), executes
// the source rules of its doc pages against the file system, and exposes
// the result as virtual module `virtual:doc-source`:
//
//   export let configDoc = {...}        // merged config (the workspace loaded: source rules,
//                                       //   the page side panel inlined, tag definitions merged,
//                                       //   "workspace": its doc pages and their includes)
//   export let fileManifest = [{ docPageAlias, rootAlias, relPath, name, ext, title, internalPath,
//                                collect, contentHash, tagList, configSource, configFrontmatter, load }]
//   export let dirManifest = [{ docPageAlias, rootAlias, relPath, internalPath, collect }]   // the folders of the source
//   export let docLinkIndex = { version, byDoc }   // the references every document writes (doc-link-index.ts)
//   export const fileUrlByPath = {...}              // source path -> url of the file's bytes (build: data url)
//   export const docEnv = { kind }                   // 'viteDevServer' | 'staticBuild' (DocEnvStore)
//   export const docSourceEndpoint = '/__doc-source' // '' in a build: no source api
//   export const docEditEndpoint = '/__doc-edit'    // '' in a build: no edit api
//   export const docAssetEndpoint = '/__doc-asset'  // '' in a build or without asset.file
//   export const docServiceEndpoint = '/__doc-service' // '' in a build or without config service
//   export const docApiEndpoint = '/__doc-api'      // '' in a build: the remote api of the page (doc-api-server.ts)
//   export const docPdfEndpoint = '/__doc-pdf'      // '' in a build: pages printed to a PDF by a browser of the server's machine (doc-pdf-server.ts)
//   export const assetSnapshot = {...} | null       // the asset service layer, bundled in a build
//   export const docCompMountList = [{ docPageAlias, tagName, id, export, defineOptionsExport, entryFile, module }]
//                                                   // the components of the loaded doc pages, their modules imported
//   export const docStoragePageDriverList, docAuthKindList, docServiceBackendTypeList
//                                                   // what the packages bring beside components, each with its module
//                                                   // imported: the page drivers of their storage types, their auth
//                                                   // kinds, the drivers of their service backend types
//   export function subscribeDocSource(listener)    // dev: the source data changed
//   export function subscribeDocAsset(listener)     // dev: an object or the store's folders changed on disk
//   export function subscribeDocServer(listener)    // dev: { isConnected } when the HMR socket of vite closes / opens
//   export function subscribeDocApi(listener)       // dev: a request of the remote api forwarded by the server
//   export function docApiSend(event, data)         // dev: a message to the server over the HMR socket (hello, response)
//
// every file is named by its source path, in the full form
// ~docPageAlias:rootAlias/relPath (doc-source-path.js); a rule of a doc page
// writes the local form ~rootAlias/..., which is made full with the alias
// of that doc page (rule.docPageAlias, set by the loader).
// an addFolder rule says how its folder is collected (rule.collect):
//   recursive   every file in the folder and its subfolders is a document
//   direct      the files right in the folder are documents
//   referenced  the files in the folder (and its subfolders) are collectable:
//               they are part of the page only when something uses them (an
//               image an Image block names, a dependency of an asset version)
// a referenced file is in the manifest with collect "referenced"; it is not
// a page of the side panel, and a build keeps it only when it is used.
// a root alias names one folder of its doc page: the first add rule with
// the alias fixes it; a later rule with the same alias names a folder
// inside it and sets the collect mode of that part (a file collected twice
// takes the later rule).
//
// document text is data, not code. in a build every document becomes a lazy
// `?raw` import, one chunk per document. during development the text is read
// over http from this plugin ({base}/__doc-source/file?path=...), and a
// changed document is announced to the page as the custom hmr event
// "doc-source-change" carrying the new manifest metadata: no executable
// module is replaced, so nothing in the page reloads (design:
// doc_page_impl_edit.md#saving-without-a-reload). configuration changes and
// files added to / removed from the source still reload the page, except a
// file the page itself created through the source api: that is reported as
// data too.
//
// the development server also answers the source api (file text and bytes,
// file creation; docSourceMiddlewareCreate), the edit api
// (doc-edit-server.ts), so the page can rewrite root-level blocks of a
// document in place, and the asset api (doc-asset-server.ts) over the local
// store of the asset service layer, whose config file is named by config asset.file and whose
// folders are listed in that file (doc_page_impl_asset.md). the store's
// files are never part of the collected source, wherever they are placed.
// it forwards the service api to the service backend of config service
// (doc-service-server.ts: the address its backendConfigFile says, which it
// starts with service.launch); the folders of the backend's config file
// are not part of the source either.
//
// a doc page folder also holds, by convention, what is never a document
// whatever rule collects the folder around it (sourceExcludeGet): the
// metadata folder .doc-page/, the asset folders (doc-asset-store.ts), the
// service folders (doc-service-server.ts) and the component folders
// (doc-comp-config.ts). the components of the component folders are
// mounted into the component registry of the page: the virtual module
// imports every module a comp.yaml manifest names and exports the mounts as
// docCompMountList, and the tag names they declare are written into
// configDoc.compRegistry over those of config.yaml.

const MODULE_ID_DEFAULT = 'virtual:doc-source';
// the text of one managed document in a build: a module of its own, named by its source path
const DOC_MANAGED_TEXT_MODULE_PREFIX = 'virtual:doc-managed-text/';
export const DOC_SOURCE_ENDPOINT_NAME = '__doc-source';
// the page values of config.yaml, over those of the workspace and its first doc page
const PAGE_VALUE_KEY_LIST = ['siteTitle', 'siteTitleShort', 'homeDoc', 'homeItem'];

// what the command line says over the config files (doc_page_impl_cli.md#the-launch-layer):
// what to serve, in place of "workspace" / "docEntry" of the config files,
// and where to find what it needs. every path absolute
export type DocLaunch = {
  // what was launched, as the page shows it
  kind: 'page' | 'workspace' | 'package';
  target: string;
  // 'source': from a checkout; 'installed': from an npm package
  mode: 'source' | 'installed';
  command: string;
  // the package config, when not main/config.yaml of this copy (--config)
  configFile?: string;
  docEntry?: { dir?: string; file?: string; alias?: string; sidePanel?: string };
  workspace?: { dir?: string; file?: string };
  // the temporary doc pages it starts with (--mount)
  mountList?: WorkspaceMount[];
  packageList?: ({ dir: string } | { name: string })[];
  packageSearchDirList?: string[];
  // the service backend: the config file it is started with, or none at all
  backendConfigFile?: string;
};

export const DOC_LAUNCH_ENV_NAME = 'REACT_DOC_LAUNCH';

// the launch layer the command line hands over to the vite config it starts
export function docLaunchFromEnvGet(): DocLaunch | undefined {
  const text = process.env[DOC_LAUNCH_ENV_NAME];
  return text ? JSON.parse(text) : undefined;
}

export type DocSourcePluginOptions = {
  configFile?: string;
  // the launch layer, over config.yaml and config.0.yaml
  launch?: DocLaunch;
  moduleId?: string;
  excludeSidePanelItemIds?: string[];
  pruneSourceToSidePanel?: boolean;
  // extractors for the consumer's own component ids, used when pruning;
  // see comp-doc/registry/registry-source-dependency.js
  sourceDependencyCollectByCompId?: Record<string, DocSourceDependencyCollect>;
  attachmentFinderList?: DocAttachmentFinder[];
};

// how an addFolder rule collects its folder, and how a file was collected
export type SourceCollectMode = 'recursive' | 'direct' | 'referenced';
const sourceCollectModeList: SourceCollectMode[] = ['recursive', 'direct', 'referenced'];

export type FileEntry = {
  docPageAlias: string;
  rootAlias: string;
  relPath: string; // path inside root, the file name for a root file
  name: string;
  ext: string;
  absPath: string;
  internalPath: string; // the full source path ~{docPageAlias}:{rootAlias}/relPath (doc-source-path.js)
  collect: SourceCollectMode; // 'referenced': part of the page only when used
  tagList?: any[]; // tags declared by source rules, see doc-tag-source.ts
  configSource?: Record<string, any>; // config declared by source rules, see doc-config-source.ts
  // a managed document of a virtual root (doc_page_impl_doc_managed.md): absPath is the file
  // holding its content, and its text is read through doc-source-access.ts
  managed?: SourceEntryManaged;
};

// a folder of the source: the folder of an addFolder rule and (recursive,
// referenced) every folder below it. the page lists them (a location to
// create a file in) without the file system.
export type DirEntry = {
  docPageAlias: string;
  rootAlias: string;
  relPath: string; // '' for the folder of the rule
  absPath: string;
  internalPath: string; // ~{docPageAlias}:{rootAlias} or ~{docPageAlias}:{rootAlias}/relPath
  collect: SourceCollectMode;
  // a folder of a virtual root: it is no folder on disk (absPath is the folder of the root)
  managed?: { rootDir: string };
};

// the folder or file of an add rule, as the source api resolves paths
// what one add rule collects. a root alias names one folder on disk
// (rootAbsPath) in its doc page: the first rule with the alias fixes it, and
// a later rule with the same alias collects a folder inside it (with its
// own collect mode), so the source paths of both are
// ~docPageAlias:rootAlias/<path from the root folder>.
export type SourceRoot = {
  docPageAlias: string;
  rootAlias: string;
  // the full source path of the root: ~docPageAlias:rootAlias
  rootPath: string;
  // the folder (or file) the rule names
  absPath: string;
  // the folder of the root id, which source paths are relative to
  rootAbsPath: string;
  // managed: a virtual root, its documents kept by the page (doc_page_impl_doc_managed.md)
  kind: 'folder' | 'file' | 'managed';
  collect: SourceCollectMode;
};

export function docSourcePlugin(options: DocSourcePluginOptions = {}): Plugin {
  let configDir = '';
  let configFile = '';
  let viteRootDir = '';
  let isBuild = false;
  // the folders of the packages the workspace loaded, by name, for the imports between packages
  // (doc_page_impl_package.md#imports-between-modules); read again when a name is missing, since
  // a package may have been added to the workspace since
  const packageDirByName = new Map<string, string>();
  const packageDirOfNameGet = (name: string): string => {
    if (!packageDirByName.has(name) && configFile) {
      packageDirByName.clear();
      for (const item of (loadConfigDoc(configFile, options).docEntry?.packageList ?? []) as DocPackageLoaded[]) packageDirByName.set(item.name, item.dir);
    }
    return packageDirByName.get(name) ?? '';
  };
  // url prefixes of the source, edit and asset apis; '' when no development
  // server answers them
  let docSourceEndpoint = '';
  let docEditEndpoint = '';
  let docAssetEndpoint = '';
  let docServiceEndpoint = '';
  let docApiEndpoint = '';
  let docPdfEndpoint = '';
  // the configuration files of the page: config.yaml and its local layer,
  // the entry file of the document and every yaml file it reaches (included
  // side panels, source and tag files), and the tag file of config. a change
  // of one of them regenerates the manifest and reloads the page; a change
  // of a collected document does not.
  let pathsConfiguration: string[] = [];
  const moduleId = options.moduleId ?? MODULE_ID_DEFAULT;
  const moduleIdResolved = `\0${moduleId}`;
  // the build-time dependency extractors the component manifests name
  // (dependencyCollect), keyed by component id: loading starts when the
  // configuration is resolved and is awaited by buildStart, so a manifest
  // naming a new one needs a restart. the plugin option
  // sourceDependencyCollectByCompId wins
  let collectByCompIdMount: Record<string, DocSourceDependencyCollect> = {};
  let collectByCompIdMountLoad: Promise<void> = Promise.resolve();

  // the local store of the asset service layer (config asset.file), or undefined without one;
  // created from the config file as it is now
  const assetStoreGet = (configDoc: any): AssetStore | undefined => {
    const assetConfig = assetConfigGet(configDoc, configDir);
    return assetConfig ? assetStoreCreate(assetConfig) : undefined;
  };
  // expands asset reference blocks of a document text for build-time scans
  const assetTextExpandGet = (store: AssetStore | undefined) => (text: string) => (
    store ? assetBlockTextExpand(text, store.referenceTextGet) : text
  );
  // the entries the page receives: every collected file, or only the files
  // the side panel reaches when pruning is configured
  const entriesVisibleGet = (configDoc: any, entries: FileEntry[]): FileEntry[] => {
    if (!options.pruneSourceToSidePanel) return entries;
    const assetStore = assetStoreGet(configDoc);
    return pruneSourceToSidePanel(
      configDoc,
      entries,
      { ...collectByCompIdMount, ...options.sourceDependencyCollectByCompId },
      assetTextExpandGet(assetStore),
      assetStore ? assetStore.dependencySourcePathList() : [],
    );
  };
  // the link index of the workspace (doc-link-index.ts): the references
  // every document writes, scanned again only for the documents that
  // changed. the extractors are those of pruning, so a reference a component
  // declares is a backlink as well as a retained file
  const linkIndexBuilder = new DocLinkIndexBuilder();
  const linkIndexGet = (configDoc: any, entries: FileEntry[]): DocLinkIndex => (
    linkIndexBuilder.build(entries, configDoc, { ...collectByCompIdMount, ...options.sourceDependencyCollectByCompId })
  );
  // the data of one "doc-source-change" event: the manifest, the folders
  // and the link index
  const sourceDataBuild = (configDoc: any, entries: FileEntry[]) => {
    const entriesVisible = entriesVisibleGet(configDoc, entries);
    return {
      moduleId,
      configDoc,
      fileManifest: entriesVisible.map(fileMetadataBuild),
      dirManifest: scanSourceDirs(configDoc, configDir).map(dirMetadataBuild),
      linkIndex: linkIndexGet(configDoc, entriesVisible),
    };
  };

  return {
    name: `doc-source:${moduleId}`,

    // the title of the page in the html, so the tab is named before the page has mounted (and
    // while the first load after a start waits); the page then names the document shown with it
    // (doc_page_impl.md#the-tab-title). a config that does not load leaves the title of index.html
    transformIndexHtml(html) {
      let configDoc: any;
      try {
        configDoc = loadConfigDoc(configFile, options);
      } catch {
        return html;
      }
      const title = String(configDoc.siteTitleShort ?? configDoc.siteTitle ?? '').trim();
      if (!title) return html;
      const titleEscaped = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return html.replace(/<title>[\s\S]*?<\/title>/, `<title>${titleEscaped}</title>`);
    },

    // what `react-doc build` reads to know what a build of one file needs (doc-build-slim.js):
    // the text of what the build carries, and the components of the source of the page
    api: {
      buildTextListGet: (): string[] => {
        const configDoc = loadConfigDoc(configFile, options);
        const textList: string[] = [];
        for (const entry of scanSource(configDoc, configDir)) {
          if (!attachmentExtIsBinary(entry.ext)) textList.push(sourceEntryTextRead(entry));
        }
        const assetStore = assetStoreGet(configDoc);
        for (const assetItem of Object.values<any>(assetStore?.snapshotBuild().itemById ?? {})) {
          const { versionDataById, ...meta } = assetItem;
          textList.push(JSON.stringify(meta));
          for (const version of Object.values<any>(versionDataById)) if (version.isText) textList.push(version.text);
        }
        const fileRead = (dir: string) => {
          if (!fs.existsSync(dir)) return;
          for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
            const itemPath = path.join(dir, item.name);
            if (item.isDirectory()) {
              if (item.name !== 'node_modules') fileRead(itemPath);
            } else if (/\.(?:[cm]?[jt]sx?|ya?ml|json|md)$/.test(item.name)) {
              textList.push(fs.readFileSync(itemPath, 'utf-8'));
            }
          }
        };
        for (const docPage of compConfigGet(configDoc).docPageList) for (const dir of docPage.folderList) fileRead(dir);
        return textList;
      },
      buildCompRegistryGet: (): Record<string, unknown> => loadConfigDoc(configFile, options).compRegistry ?? {},
    },

    config(viteConfig) {
      const viteRoot = path.resolve(process.cwd(), viteConfig.root ?? '.');
      const configFileEarly = findConfigFile(viteRoot, options.configFile);
      const configDirEarly = path.dirname(configFileEarly);
      const configDoc = loadConfigDoc(configFileEarly, options);
      return {
        server: {
          fs: {
            allow: collectSourceRoots(configDoc, configDirEarly),
          },
        },
      };
    },

    configResolved(viteConfig) {
      isBuild = viteConfig.command === 'build';
      configFile = findConfigFile(viteConfig.root, options.configFile);
      configDir = path.dirname(configFile);
      viteRootDir = viteConfig.root;
      docSourceEndpoint = isBuild ? '' : endpointBuild(viteConfig.base, DOC_SOURCE_ENDPOINT_NAME);
      docEditEndpoint = isBuild ? '' : endpointBuild(viteConfig.base, DOC_EDIT_ENDPOINT_NAME);
      // the remote api of the page (doc_page_impl_api.md#remote-callers):
      // a built page has no server to forward a call
      docApiEndpoint = isBuild ? '' : endpointBuild(viteConfig.base, DOC_API_ENDPOINT_NAME);
      // pages printed to a PDF (doc_page_impl_pagination.md#downloading-a-pdf): a built page
      // has no server to open a browser
      docPdfEndpoint = isBuild ? '' : endpointBuild(viteConfig.base, DOC_PDF_ENDPOINT_NAME);
      const configDocEarly = loadConfigDoc(configFile, options);
      pathsConfiguration = collectPathsConfiguration(configDocEarly);
      // the asset section is checked here, before the endpoint is chosen: a
      // wrong one stops the server with the migration instead of leaving the
      // page without a store. the endpoint and the middleware
      // (configureServer) are chosen once, so a store added to config.yaml
      // later needs a restart of the server
      docAssetEndpoint = isBuild || !assetConfigGet(configDocEarly, configDir)
        ? ''
        : endpointBuild(viteConfig.base, DOC_ASSET_ENDPOINT_NAME);
      // the service section likewise; a built page has no backend to reach
      docServiceEndpoint = isBuild || !serviceConfigGet(configDocEarly, configDir)
        ? ''
        : endpointBuild(viteConfig.base, DOC_SERVICE_ENDPOINT_NAME);
      collectByCompIdMountLoad = compDependencyCollectLoad(compConfigGet(configDocEarly).mountList)
        .then((result) => { collectByCompIdMount = result; });
    },

    async buildStart() {
      await collectByCompIdMountLoad;
    },

    // a module of a doc page or a package lying outside this package's tree
    // (launched from the command line) finds the dependencies of the page
    // here when its own folders do not hold them (doc_page_impl_cli.md#the-launch-layer)
    async resolveId(id, importer, resolveOptions) {
      if (id === moduleId) return moduleIdResolved;
      if (id.startsWith(DOC_MANAGED_TEXT_MODULE_PREFIX)) return `\0${id}`;
      // a module of a package named by the package's name (doc_page_impl_package.md#imports-between-modules)
      const packageImport = docPackageImportRead(id);
      if (packageImport) {
        const dir = packageDirOfNameGet(packageImport.name);
        if (!dir) {
          const nameList = [...packageDirByName.keys()].join(', ') || 'none';
          this.error(`[doc-source] ${id}: no package "${packageImport.name}" is loaded by the workspace (loaded: ${nameList}); the package importing it names it in packageDependList`);
        }
        const resolved = await this.resolve(path.join(dir, packageImport.subPath), importer, { ...resolveOptions, skipSelf: true });
        if (!resolved) this.error(`[doc-source] ${id}: the package "${packageImport.name}" (${dir}) has no ${packageImport.subPath}`);
        return resolved;
      }
      if (!options.launch || !importer || !/^[@a-zA-Z]/.test(id) || id.startsWith('virtual:')) return undefined;
      const importerPath = importer.split('?')[0];
      if (!path.isAbsolute(importerPath) || importerPath.startsWith(`${viteRootDir}${path.sep}`)) return undefined;
      const resolvedOwn = await this.resolve(id, importer, { ...resolveOptions, skipSelf: true });
      if (resolvedOwn) return resolvedOwn;
      return this.resolve(id, path.join(viteRootDir, 'index.html'), { ...resolveOptions, skipSelf: true });
    },

    load(id) {
      // the text of a managed document, for a build (generateModuleCode)
      if (id.startsWith(`\0${DOC_MANAGED_TEXT_MODULE_PREFIX}`)) {
        const internalPath = decodeURIComponent(id.slice(DOC_MANAGED_TEXT_MODULE_PREFIX.length + 1));
        const entry = scanSource(loadConfigDoc(configFile, options), configDir).find((item) => item.internalPath === internalPath && item.managed);
        if (!entry) this.error(`[doc-source] no managed document ${internalPath}`);
        return `export default ${JSON.stringify(sourceEntryTextRead(entry!))};`;
      }
      if (id !== moduleIdResolved) return;
      const configDoc = loadConfigDoc(configFile, options);
      const assetStore = assetStoreGet(configDoc);
      // a built page has no playground: what a checkout holds of one stays out of it,
      // and its side panel item goes (doc_page_impl_test.md#a-built-page)
      const playgroundDocSet = new Set<string>(isBuild ? playgroundDocLeaveOutGet(configDoc).map((item: any) => item.doc) : []);
      const fileEntriesAll = scanSource(configDoc, configDir).filter((entry) => !playgroundDocSet.has(entry.internalPath));
      const fileEntries = entriesVisibleGet(configDoc, fileEntriesAll);
      const dirEntries = scanSourceDirs(configDoc, configDir);
      // the files a component names (an Image src) and the source files the
      // asset versions depend on, so a build carries their bytes
      const attachmentList = configDoc.collectComponentAttachmentsOnBuild === true
        ? docAttachmentsCollect(
            configDoc,
            fileEntries,
            fileEntriesAll,
            configDir,
            [...docAttachmentFinderDefaultList, ...(options.attachmentFinderList ?? [])],
            assetTextExpandGet(assetStore),
            assetStore ? assetStore.dependencySourcePathList() : [],
          )
        : [];
      // the built page has no asset api: the store is bundled. the
      // development server answers the api, so nothing is bundled there.
      // the references of its documents travel with it, so a built page
      // still knows which objects its blocks use (doc_page_impl_asset.md#usage)
      const assetSnapshot = isBuild && assetStore
        ? {
            ...assetStore.snapshotBuild(),
            usageDocList: assetUsageDocListScan(fileEntries, [], { configDoc, collectByCompId: { ...collectByCompIdMount, ...options.sourceDependencyCollectByCompId }, assetTextGet: assetStore.referenceTextGet }),
            // the frontend objects and types of the doc pages (doc_page_impl_obj_frontend.md)
            objectFrontend: objectFrontendConfigForPage(objectFrontendConfigGet(configDoc, configDir)),
            // the storage points and the folders with their partitions (doc_page_impl_asset_storage.md)
            storage: assetStorageConfigForPage(assetStorageConfigGet(configDoc, configDir)),
            folderList: assetStore.folderInfoList().map(({ pathAbs: _pathAbs, ...folder }) => folder),
          }
        : null;
      return generateModuleCode(isBuild ? playgroundLeaveOut(configDoc) : configDoc, fileEntries, dirEntries, attachmentList, isBuild, {
        linkIndex: linkIndexGet(configDoc, fileEntries),
        docSourceEndpoint,
        docEditEndpoint,
        docAssetEndpoint,
        docServiceEndpoint,
        docApiEndpoint,
        docPdfEndpoint,
        assetSnapshot,
        moduleId,
        compMountList: compConfigGet(configDoc).mountList,
        storagePageDriverList: assetStoragePageDriverListGet(configDoc.docEntry?.storageTypeDeclared?.typeList ?? []),
        authKindList: configDoc.docEntry?.authKindList ?? [],
        serviceBackendTypeList: configDoc.docEntry?.serviceBackendTypeList ?? [],
      });
    },

    // a collected document changed on disk (an edit from the page, an
    // editor): the page receives the new source data as a custom event and
    // reads the text over http. the executable module graph is left alone,
    // except for live stylesheets that scanned the document (Tailwind
    // utilities written in the document). "pre": before Tailwind's own hook
    // sees the update. a method, so vite supplies this.environment.
    hotUpdate: {
      order: 'pre',
      async handler(context) {
        if (this.environment.name !== 'client' || context.type !== 'update') return;
        const filePath = normalizeSlashPath(context.file);
        if (pathsConfiguration.some((entry) => normalizeSlashPath(entry) === filePath)) return;
        const configDoc = loadConfigDoc(configFile, options);
        const entries = scanSource(configDoc, configDir);
        const entryChanged = entries.find((entry) => normalizeSlashPath(entry.absPath) === filePath);
        // a managed document is told by the watcher of its root (configureServer), whatever file
        // of it changed
        if (!entryChanged || entryChanged.managed) return;

        // the cached initial manifest is stale now; a later page load gets
        // the current one. it is not an hmr root: the page is told by event.
        const manifest = this.environment.moduleGraph.getModuleById(moduleIdResolved);
        if (manifest) this.environment.moduleGraph.invalidateModule(manifest);
        this.environment.hot.send({
          type: 'custom',
          event: 'doc-source-change',
          data: sourceDataBuild(configDoc, entries),
        });

        // a collected application source file (.js shown as a document) is
        // also code: its normal hmr continues
        if (entryChanged.ext !== 'md' && entryChanged.ext !== 'mdx') return;
        const stylesheets = new Set<EnvironmentModuleNode>();
        const modulesVisited = new Set<EnvironmentModuleNode>();
        const stylesheetsCollect = (mod: EnvironmentModuleNode) => {
          if (modulesVisited.has(mod)) return;
          modulesVisited.add(mod);
          if (isCSSRequest(mod.url ?? mod.id ?? '') && mod.isSelfAccepting) {
            stylesheets.add(mod);
            return;
          }
          for (const importer of mod.importers) stylesheetsCollect(importer);
        };
        for (const mod of context.modules) stylesheetsCollect(mod);
        await Promise.all([...stylesheets].map((stylesheet) => this.environment.reloadModule(stylesheet)));
        // nothing propagates: the document is data, not a module
        return [];
      },
    },

    configureServer(server) {
      const configDoc = loadConfigDoc(configFile, options);
      // why a file may not be written: it lies in a read-only doc page, a
      // package treated as a doc page (doc_page_impl_package.md#a-package-as-a-doc-page).
      // the one question every write of the source, edit and asset apis asks
      const readOnlyReasonGet = (absPath: string): string => {
        const configDocNow = loadConfigDoc(configFile, options);
        const docPage = (configDocNow.docEntry.docPageList as any[])
          .find((item) => item.isReadOnly && (absPath === item.dirPage || absPath.startsWith(`${item.dirPage}${path.sep}`)));
        if (!docPage) return '';
        // the document of a playground belongs to the checkout, not to the package (doc_page_impl_test.md)
        if ([...configDocNow.playgroundConfig.itemByIdGet().values()].some((item: any) => item.docAbs === absPath)) return '';
        return `the doc page "${docPage.alias}" is read-only: it is the package ${docPage.packageName}`;
      };
      let pathsWatched = collectPathsToWatch(configDoc, configDir);
      for (const p of pathsWatched) server.watcher.add(p);

      // the source and edit apis resolve source paths against the same scan
      // that generates the manifest. the scan is kept until the manifest changes.
      let fileEntryListCached: FileEntry[] | undefined;
      const fileEntryListGet = () => {
        if (!fileEntryListCached) {
          fileEntryListCached = scanSource(loadConfigDoc(configFile, options), configDir);
        }
        return fileEntryListCached;
      };

      // the current configuration, re-read, reported to the page as data:
      // the side panel tree is data of the page like the documents are
      const configDataSend = (configDocUpdated: any) => {
        fileEntryListCached = undefined;
        const entries = scanSource(configDocUpdated, configDir);
        const manifest = server.moduleGraph.getModuleById(moduleIdResolved);
        if (manifest) server.moduleGraph.invalidateModule(manifest);
        server.ws.send({
          type: 'custom',
          event: 'doc-source-change',
          data: sourceDataBuild(configDocUpdated, entries),
        });
      };

      // a file the page created through the source api, or created or
      // deleted (moved into its backup) with a write of the edit api: the
      // watcher reports the addition or removal too, which was already
      // reported as data and must not reload the page
      const pathsChangedByPage = new Set<string>();
      // the files that are never documents, as the doc pages loaded now
      // declare them (the service and component folders follow a mount);
      // declared below the middlewares, refreshed with every configuration load
      let sourceExclude: SourceExclude | undefined;
      const sourceExcludeSet = (configDocUpdated: any) => {
        sourceExclude = sourceExcludeGet(configDocUpdated, configDir);
        // folderManaged.isLazy off: the managed folders of the doc pages loaded now
        folderManagedEnsure(configDocUpdated, configDir);
      };
      // the configuration changed without a file write (a temporary doc
      // page mounted): watched again and reported as data
      const configurationReload = (): string => {
        let configDocUpdated: any;
        try {
          configDocUpdated = loadConfigDoc(configFile, options);
        } catch (error: any) {
          return String(error?.message ?? error);
        }
        pathsWatched = collectPathsToWatch(configDocUpdated, configDir);
        pathsConfiguration = collectPathsConfiguration(configDocUpdated);
        sourceExcludeSet(configDocUpdated);
        for (const p of pathsWatched) server.watcher.add(p);
        configDataSend(configDocUpdated);
        return '';
      };
      const workspaceDirBaseGet = () => loadConfigDoc(configFile, options).workspace.dirBaseAbs ?? configDir;
      server.middlewares.use(docSourceMiddlewareCreate({
        endpoint: docSourceEndpoint,
        fileEntryListGet,
        sourceRootListGet: () => sourceRootListGet(loadConfigDoc(configFile, options), configDir),
        readOnlyReasonGet,
        onFileCreated: (filePathList) => {
          for (const filePath of filePathList) pathsChangedByPage.add(filePath);
          configDataSend(loadConfigDoc(configFile, options));
        },
        managed: {
          docPageListGet: () => loadConfigDoc(configFile, options).docEntry.docPageList,
          entryGet: (internalPath) => fileEntryListGet().find((item) => item.internalPath === internalPath),
          readOnlyReasonGet,
          pathListMark: (absPathList) => {
            for (const absPath of absPathList) pathsChangedByPage.add(absPath);
          },
          configurationReload: () => {
            fileEntryListCached = undefined;
            return configurationReload();
          },
        },
        relocate: {
          plan: (body) => relocateRun(body, false),
          apply: (body) => relocateRun(body, true),
        },
        // a playground created, reset or deleted (doc_page_impl_test.md): the
        // source reported as data, so its item and its page follow without a reload
        playgroundChange: (body) => {
          const item = loadConfigDoc(configFile, options).playgroundConfig.itemByIdGet().get(String(body?.id ?? ''));
          if (!item) return { code: -3, data: null, message: `no playground has the id "${body?.id}"` };
          const result = playgroundApply(item, String(body?.action ?? ''));
          if (result.code !== 0) return { code: result.code, data: null, message: result.message };
          pathsChangedByPage.add(result.docAbs);
          configDataSend(loadConfigDoc(configFile, options));
          return { code: 0, data: { doc: item.doc }, message: '' };
        },
        // the source read again as it is on disk now and reported as data,
        // for a change the watcher did not see (a network folder)
        onRefresh: () => {
          fileEntryListCached = undefined;
          return configurationReload();
        },
        workspace: {
          dirBaseGet: workspaceDirBaseGet,
          // { kind: 'dir' | 'file', path, alias?, sidePanel? }: the doc page
          // joins the workspace when the configuration loads with it
          mount: (body) => {
            const kind = body?.kind === 'file' ? 'file' : body?.kind === 'dir' ? 'dir' : '';
            const pathText = String(body?.path ?? '').trim();
            if (!kind || pathText === '') return { code: -1, data: null, message: 'a mount names "kind" (dir | file) and "path"' };
            const pathAbs = osPathResolve(pathText, workspaceDirBaseGet());
            let entryFile = pathAbs;
            try {
              if (kind === 'dir') entryFile = docEntryFileFind(pathAbs);
              else if (!fs.statSync(pathAbs).isFile()) return { code: -1, data: null, message: `not a file: ${pathAbs}` };
            } catch (error: any) {
              return { code: -3, data: null, message: String(error?.message ?? error).replace(/^\[doc-source\] /, '') };
            }
            const alias = String(body?.alias ?? '').trim();
            const sidePanel = String(body?.sidePanel ?? '').trim();
            const mount: WorkspaceMount = { [kind]: pathAbs };
            if (alias) mount.alias = alias;
            if (sidePanel) mount.sidePanel = sidePanel;
            const mountList = [...workspaceMountListGet(configFile)];
            workspaceMountListByConfigFile.set(configFile, [...mountList, mount]);
            fileEntryListCached = undefined;
            const messageLoad = configurationReload();
            if (messageLoad !== '') {
              workspaceMountListByConfigFile.set(configFile, mountList);
              fileEntryListCached = undefined;
              return { code: -1, data: null, message: messageLoad.replace(/^\[doc-source\] /, '') };
            }
            const docPage = loadConfigDoc(configFile, options).docEntry.docPageList
              .find((item: any) => item.isTemporary && item.entryFile === entryFile);
            return { code: 0, data: { alias: docPage?.alias ?? '' }, message: '' };
          },
          // { alias }: a temporary doc page leaves the workspace
          unmount: (body) => {
            const alias = String(body?.alias ?? '');
            const docPage = loadConfigDoc(configFile, options).docEntry.docPageList
              .find((item: any) => item.isTemporary && item.alias === alias);
            if (!docPage) return { code: -3, data: null, message: `no temporary doc page has the alias "${alias}"` };
            const mountList = workspaceMountListGet(configFile);
            workspaceMountListByConfigFile.set(configFile, mountList.filter((mount) => (
              entryPathOfMount(mount) !== docPage.entryFile
            )));
            fileEntryListCached = undefined;
            const messageLoad = configurationReload();
            if (messageLoad !== '') {
              workspaceMountListByConfigFile.set(configFile, mountList);
              return { code: -1, data: null, message: messageLoad };
            }
            return { code: 0, data: { alias }, message: '' };
          },
        },
      }));
      // a configuration file the page itself rewrote (a side-panel label, a
      // side-panel item moved, a config value), by content hash. the watcher
      // reports that change too; when the file still has this content, the
      // change was already reported as data and must not reload the page.
      // the files of one write (a move between two files) are reported once.
      const contentHashWrittenByPath = new Map<string, string>();
      // answers '' when the configuration loads with the files written, else
      // why it does not; nothing is reported to the page then
      const configurationFileListWritten = (fileList: { filePath: string; text: string }[]): string => {
        for (const { filePath, text } of fileList) contentHashWrittenByPath.set(filePath, textContentHashGet(text));
        let configDocUpdated: any;
        try {
          configDocUpdated = loadConfigDoc(configFile, options);
        } catch (error: any) {
          return String(error?.message ?? error);
        }
        pathsWatched = collectPathsToWatch(configDocUpdated, configDir);
        pathsConfiguration = collectPathsConfiguration(configDocUpdated);
        sourceExcludeSet(configDocUpdated);
        for (const p of pathsWatched) server.watcher.add(p);
        configDataSend(configDocUpdated);
        return '';
      };
      // the edit history of the server (doc-edit-history.ts), shared with the relocation, whose
      // moves carry the history of a moved document along
      const editHistory = new DocEditHistory();
      // a move or a rename with its references (doc-relocate.ts): planned, or applied
      const relocateRun = (body: any, isApply: boolean): { code: number; data: any; message: string } => {
        const configDocNow = loadConfigDoc(configFile, options);
        const entryList = fileEntryListGet();
        const collectByCompId = { ...collectByCompIdMount, ...options.sourceDependencyCollectByCompId };
        const context: RelocateContext = {
          configDir,
          entryList,
          rootList: sourceRootListGet(configDocNow, configDir),
          linkIndex: linkIndexGet(configDocNow, entryList),
          referenceListOfText: (text, entry) => documentReferenceListGet(text, entry, configDocNow, collectByCompId),
          yamlFileList: relocateYamlFileListGet(configDocNow, configDir),
          readOnlyReasonGet,
        };
        if (!isApply) return relocatePlanBuild(body?.moveList, context);
        return relocateApply(body, context, {
          pathListMark: (absPathList) => {
            for (const absPath of absPathList) pathsChangedByPage.add(absPath);
          },
          configFileListWritten: configurationFileListWritten,
          dataReport: () => {
            fileEntryListCached = undefined;
            configDataSend(loadConfigDoc(configFile, options));
          },
          historyPathMove: (from, to) => editHistory.pathMove(from, to),
        });
      };
      const changeIsOwnWrite = (filePath: string): boolean => {
        const contentHashWritten = contentHashWrittenByPath.get(filePath);
        if (contentHashWritten === undefined) return false;
        const isSameContent = fs.existsSync(filePath)
          && textContentHashGet(fs.readFileSync(filePath, 'utf-8')) === contentHashWritten;
        if (!isSameContent) contentHashWrittenByPath.delete(filePath);
        return isSameContent;
      };

      server.middlewares.use(docEditMiddlewareCreate({
        endpoint: docEditEndpoint,
        history: editHistory,
        fileEntryListGet,
        readOnlyReasonGet,
        // a document of a frontend object is edited through its asset item
        docProvidedFind: (internalPath) => {
          const configDocNow = loadConfigDoc(configFile, options);
          const assetConfigNow = assetConfigGet(configDocNow, configDir);
          if (!assetConfigNow) return undefined;
          const doc = objectFrontendDocFind({ store: assetStoreCreate(assetConfigNow), config: objectFrontendConfigGet(configDocNow, configDir) }, internalPath);
          return doc ? { absPath: doc.folderAbs, read: doc.read, write: doc.write } : undefined;
        },
        sidePanel: {
          configDir,
          fileListGet: () => collectDocYamlFiles(loadConfigDoc(configFile, options)),
          onFileListWritten: configurationFileListWritten,
        },
        // the doc page config layer (doc_page_impl_config.md#the-doc-page-layer):
        // the config declarations of the entry and the files it reaches
        // the doc page config layers and the workspace config layer
        // (doc_page_impl_config.md#config-layers): the config declarations
        // of every doc page and of the workspace
        config: {
          configDir,
          declarationListGet: () => {
            const configDocNow = loadConfigDoc(configFile, options);
            return [...configDocNow.docEntry.configDeclarationList, ...(configDocNow.workspace.configDeclarationList ?? [])];
          },
          onFileListWritten: configurationFileListWritten,
        },
        // the file operations a write performs with it: a document created
        // for a new side-panel item, files deleted with a block or an item
        sourceFile: {
          create: (body) => sourceFileCreate(body, sourceRootListGet(loadConfigDoc(configFile, options), configDir), fileEntryListGet(), readOnlyReasonGet),
          pathListMark: (absPathList) => {
            for (const absPath of absPathList) pathsChangedByPage.add(absPath);
          },
          dataReport: () => configDataSend(loadConfigDoc(configFile, options)),
        },
        // the workspace file (doc_page_impl_source.md#editing-the-workspace-file)
        workspace: {
          fileGet: () => {
            const { file } = loadConfigDoc(configFile, options).workspace;
            return file ? path.resolve(configDir, file) : '';
          },
          onFileListWritten: configurationFileListWritten,
        },
      }));

      // the asset api works on the store as its config file says now; a
      // change on disk (an external editor, a git checkout, the panel's own
      // write) is reported to the page as a custom hmr event, see
      // generateModuleCode: { itemId } for an object, { isStoreChanged }
      // when the folder list changed
      let assetConfig = assetConfigGet(configDoc, configDir);
      if (docAssetEndpoint && assetConfig) {
        // the store as the files say now: read again for every request
        const assetConfigCurrentGet = () => assetConfigGet(loadConfigDoc(configFile, options), configDir) ?? assetConfig!;
        server.middlewares.use(docAssetMiddlewareCreate({
          endpoint: docAssetEndpoint,
          storeGet: () => assetStoreCreate(assetConfigCurrentGet()),
          rootAbsPathByPathGet: () => sourceRootAbsPathByPathGet(loadConfigDoc(configFile, options), configDir),
          usageScan: (docPathList) => {
            const configDocNow = loadConfigDoc(configFile, options);
            return assetUsageDocListScan(fileEntryListGet(), docPathList, {
              configDoc: configDocNow,
              collectByCompId: { ...collectByCompIdMount, ...options.sourceDependencyCollectByCompId },
              assetTextGet: assetStoreGet(configDocNow)?.referenceTextGet,
            });
          },
          fileEntryListGet,
          objectFrontendConfigGet: () => objectFrontendConfigGet(loadConfigDoc(configFile, options), configDir),
        }));
        // the config file of every doc page (watched whether it exists or
        // not: one created from the page is seen) and every folder
        // the frontend object files of the doc pages: a change is told to the
        // page, which reads them again (no reload)
        const objectFrontendConfigNow = objectFrontendConfigGet(configDoc, configDir);
        let objectFrontendPathList = objectFrontendConfigNow.pathList;
        let objectFrontendFolderList = objectFrontendConfigNow.folderList;
        const assetWatch = () => {
          for (const file of assetConfig!.storage?.pathList ?? []) server.watcher.add(file);
          for (const docPage of assetConfig!.docPageList) server.watcher.add(docPage.configFile);
          for (const folder of assetConfig!.folderList) server.watcher.add(folder.pathAbs);
          for (const file of objectFrontendPathList) server.watcher.add(file);
          for (const folder of objectFrontendFolderList) server.watcher.add(folder);
        };
        assetWatch();
        // the object.yaml of an object folder appearing, changing or going (made from
        // the page, renamed with its object, or a folder copied in): the store has
        // other folders now, and the page reads both again
        const assetObjectFrontendFolderReload = () => {
          try {
            assetConfig = assetConfigCurrentGet();
            const config = objectFrontendConfigGet(loadConfigDoc(configFile, options), configDir);
            objectFrontendPathList = config.pathList;
            objectFrontendFolderList = config.folderList;
          } catch (error: any) {
            console.warn(String(error?.message ?? error));
            return;
          }
          assetWatch();
          server.ws.send({ type: 'custom', event: 'doc-asset-change', data: { itemId: '', isStoreChanged: true, isObjectFrontendChanged: true } });
        };
        const assetChangeSend = (filePath: string) => {
          if (path.basename(filePath) === OBJECT_FRONTEND_META_NAME && objectFrontendFolderList.includes(path.dirname(path.dirname(filePath)))) {
            assetObjectFrontendFolderReload();
            return;
          }
          // an item list of an object, written, appearing or going (a folder kept out of git
          // checked out or removed): the declarations carry the lists, read again
          if (path.basename(filePath) === OBJECT_FRONTEND_LIST_NAME && objectFrontendFolderList.some((folder) => pathIsInside(filePath, folder))) {
            assetObjectFrontendFolderReload();
            return;
          }
          // the file binding a partition to a storage point, or a file declaring storage points:
          // the store reads other containers now (doc_page_impl_asset_storage.md)
          const isPartitionFile = path.basename(filePath) === ASSET_STORAGE_PARTITION_FILE_NAME && objectFrontendFolderList.some((folder) => pathIsInside(filePath, folder));
          if (isPartitionFile || (assetConfig!.storage?.pathList ?? []).includes(filePath)) {
            assetObjectFrontendFolderReload();
            return;
          }
          if (objectFrontendPathList.includes(filePath)) {
            server.ws.send({ type: 'custom', event: 'doc-asset-change', data: { itemId: '', isStoreChanged: false, isObjectFrontendChanged: true } });
            return;
          }
          if (assetConfig!.docPageList.some((docPage) => docPage.configFile === filePath)) {
            try {
              assetConfig = assetConfigCurrentGet();
            } catch (error: any) {
              // keep the last valid store while a config file is being edited
              console.warn(String(error?.message ?? error));
              return;
            }
            try {
              const config = objectFrontendConfigGet(loadConfigDoc(configFile, options), configDir);
              objectFrontendPathList = config.pathList;
              objectFrontendFolderList = config.folderList;
            } catch {
              // the last list is kept
            }
            assetWatch();
            server.ws.send({ type: 'custom', event: 'doc-asset-change', data: { itemId: '', isStoreChanged: true } });
            return;
          }
          const folder = assetConfig!.folderList.find((item) => pathIsInside(filePath, item.pathAbs));
          if (!folder) return;
          // the object's folder is {itemId}--{name}, at the top of the store
          // folder or inside group folders: the first folder of the path
          // holding item.yaml whose name starts with an id. a file right in
          // the store folder or in a group is not an object's
          const itemId = assetItemIdOfPathGet(folder.pathAbs, filePath);
          if (!itemId) {
            // a file of a storage type that names no item (a pack file): its driver says which
            // items changed since it was last asked
            let itemIdList: string[] | undefined;
            try {
              itemIdList = assetStoreCreate(assetConfig!).changeItemIdListOfFileGet(filePath);
            } catch {
              itemIdList = undefined;
            }
            for (const itemIdOne of itemIdList ?? []) server.ws.send({ type: 'custom', event: 'doc-asset-change', data: { itemId: itemIdOne, isStoreChanged: false } });
            return;
          }
          server.ws.send({ type: 'custom', event: 'doc-asset-change', data: { itemId, isStoreChanged: false } });
        };
        server.watcher.on('add', assetChangeSend);
        server.watcher.on('change', assetChangeSend);
        server.watcher.on('unlink', assetChangeSend);
      }

      // the remote api of the page (doc_page_impl_api.md#remote-callers): a
      // request of a caller outside the page is forwarded to a connected
      // page over the HMR socket and answered with what the page answered
      if (docApiEndpoint) {
        server.middlewares.use(docApiBridgeCreate(server, { endpoint: docApiEndpoint }).middleware);
      }

      // pages printed to a PDF (doc_page_impl_pagination.md#downloading-a-pdf): the document of
      // the pages is opened in a browser of this machine without a window, which prints it to a
      // file whose text is text
      if (docPdfEndpoint) {
        server.middlewares.use(docPdfServerCreate({ endpoint: docPdfEndpoint }).middleware);
      }

      // the service api is the backend's; the plugin only forwards it. like
      // the asset section, the service section is read once: a change of
      // the backend's address or folders needs a restart of the server.
      // the sync route is the plugin's own: the doc pages loaded now.
      // with service.launch the server starts the backend as well
      const serviceConfig = serviceConfigGet(configDoc, configDir);
      if (docServiceEndpoint && serviceConfig) {
        server.middlewares.use(docServiceMiddlewareCreate({
          endpoint: docServiceEndpoint,
          backendUrlGet: () => serviceConfig.backendUrl,
          docPageListGet: () => serviceSyncDocPageListBuild(loadConfigDoc(configFile, options).docEntry.docPageList),
          packageListGet: () => loadConfigDoc(configFile, options).docEntry.packageList.map((item: DocPackageLoaded) => ({ name: item.name, dir: item.dir })),
        }));
        if (serviceConfig.isLaunch) void serviceBackendLaunch(serviceConfig);
      }

      sourceExcludeSet(configDoc);
      const invalidateManifest = (filePath: string) => {
        // a comp config file or a manifest of a component folder is
        // configuration: the mounts change with it. so is the type file of an object folder
        const isTypeFileOfObject = path.basename(filePath) === TYPE_CONFIG_FILE_NAME
          && sourceExclude!.objectFrontendFolderList.includes(path.dirname(path.dirname(filePath)));
        if (!compManifestPathIs(sourceExclude!.compConfig, filePath) && !isTypeFileOfObject) {
          // files of the asset service layer, of the service layer (a
          // database, a built dashboard) and of the component folders (code,
          // with vite's own hmr) are not documents, even inside a source folder
          if (sourceExcludePathIs(sourceExclude!, filePath)) return;
        }
        // the backup the edit api writes beside a configuration file is not a document
        if (configurationBackupPathIs(pathsConfiguration, filePath)) return;
        // inside the metadata folder of a doc page only its yaml files are
        // configuration: the rest (the managed folders, backups, the state
        // of the kernel) is never source
        if (docPageMetaPathIs(filePath) && !/\.ya?ml$/.test(filePath)) return;
        const isRelated = pathsWatched.some(
          (p) => filePath === p || filePath.startsWith(p + path.sep),
        );
        if (!isRelated) return;
        // the backup of a deleted file is never a document
        if (sourceFileBackupNameIs(path.basename(filePath))) return;
        // the page created or deleted it and was already told as data
        if (pathsChangedByPage.delete(filePath)) return;
        fileEntryListCached = undefined;
        try {
          const configDocUpdated = loadConfigDoc(configFile, options);
          pathsWatched = collectPathsToWatch(configDocUpdated, configDir);
          pathsConfiguration = collectPathsConfiguration(configDocUpdated);
          sourceExcludeSet(configDocUpdated);
          for (const p of pathsWatched) server.watcher.add(p);
        } catch {
          // Keep the last valid watch set while an edited config is incomplete.
        }
        const mod = server.moduleGraph.getModuleById(moduleIdResolved);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };

      // a file of a virtual root changed (a document written by the page or an editor, a
      // root made, copied in or changed by hand): its documents are read again and reported as
      // data, never a reload of the page (doc_page_impl_doc_managed.md#reading-and-writing).
      // the files of one write come together, and are read once
      let docManagedChangeTimer: ReturnType<typeof setTimeout> | undefined;
      const docManagedChangeHandle = (filePath: string) => {
        if (!sourceExclude!.docManagedFolderList.some((folder) => pathIsInside(filePath, folder))) return;
        if (/\.(bak|tmp)$/.test(filePath) || sourceFileBackupNameIs(path.basename(filePath))) return;
        if (pathsChangedByPage.delete(filePath)) return;
        if (docManagedChangeTimer) clearTimeout(docManagedChangeTimer);
        docManagedChangeTimer = setTimeout(() => {
          docManagedChangeTimer = undefined;
          fileEntryListCached = undefined;
          const message = configurationReload();
          if (message) console.warn(message);
        }, 60);
      };
      server.watcher.on('add', docManagedChangeHandle);
      server.watcher.on('change', docManagedChangeHandle);
      server.watcher.on('unlink', docManagedChangeHandle);

      // file added/removed inside source roots, or config/side panel yaml edited:
      // the manifest itself must be regenerated.
      server.watcher.on('add', invalidateManifest);
      server.watcher.on('unlink', invalidateManifest);
      // change of a configuration file (config.yaml, the entry and every yaml
      // file it reaches, the tag file of config). a changed document under a
      // source folder is not configuration: the hotUpdate hook above reports
      // it to the page as data, whatever its extension.
      server.watcher.on('change', (filePath) => {
        if (!pathsConfiguration.includes(filePath)) return;
        if (changeIsOwnWrite(filePath)) return;
        invalidateManifest(filePath);
      });
    },
  };
}

// ---------- source api ----------
// the doc page source service layer of the development server (doc_page_impl_source.md#the-source-api):
//
//   GET  {endpoint}/file?path=~page:root/a.md   the text of a collected file, plain utf-8, never
//                                          cached. the development page loads every document
//                                          through it instead of importing the file as a module.
//   GET  {endpoint}/data?path=~page:root/x.png  the bytes of a collected file with their media type
//                                          (an image an Image block names)
//                                          (these two answer the file itself, as a download does;
//                                          when they fail they answer { code, message, data } like
//                                          every other route, and so does a failure nobody foresaw)
//   POST {endpoint}/file/create            { dirPath, name, text | dataBase64, isOverwrite? }
//                                          -> { code, data: { path, entry }, message }
//                                          writes a file into a folder of the source. dirPath is a
//                                          source path (~page:root or ~page:root/dir) inside the folder of an
//                                          addFolder rule; the folders on the way are created. codes:
//                                          -1 bad request, -2 the file exists (isOverwrite false),
//                                          -3 the folder is not in the source
//   POST {endpoint}/refresh                the configuration and the source read again from disk and
//                                          reported to the page as data, without a reload (a change the
//                                          file watcher missed, such as on a network folder)
//
// only source paths resolve; a query is never used as a file path. the folder
// of a "direct" rule accepts files right in it only; "recursive" and
// "referenced" folders accept any folder below. a local path (~root/dir)
// names the root of whichever doc page has it, when exactly one does.

type SourceMiddlewareOptions = {
  endpoint: string;
  fileEntryListGet: () => FileEntry[];
  sourceRootListGet: () => SourceRoot[];
  // why a file may not be written ('' when it may): a read-only doc page
  readOnlyReasonGet: (absPath: string) => string;
  // the files a creation wrote (a managed document is several), told before the watcher sees them
  onFileCreated: (filePathList: string[]) => void;
  // the routes of managed documents (doc-managed-source.ts)
  managed?: DocManagedRouteContext;
  // moving and renaming files with their references (doc-relocate.ts): POST file/move/plan, file/move
  relocate?: {
    plan: (body: any) => { code: number; data: any; message: string };
    apply: (body: any) => { code: number; data: any; message: string };
  };
  // POST playground: { id, action: reset | delete }
  playgroundChange?: (body: any) => { code: number; data: any; message: string };
  // POST refresh: '' when the configuration loads, else why not
  onRefresh?: () => string;
  // the folder a relative path typed in the page is read from (os/list,
  // workspace/mount); the temporary doc pages, mounted and unmounted
  workspace?: {
    dirBaseGet: () => string;
    mount: (body: any) => { code: number; data: any; message: string };
    unmount: (body: any) => { code: number; data: any; message: string };
  };
};

export function docSourceMiddlewareCreate(options: SourceMiddlewareOptions) {
  const { endpoint, fileEntryListGet, sourceRootListGet, onFileCreated, onRefresh, workspace, readOnlyReasonGet, playgroundChange, managed, relocate } = options;
  const textSend = (res: ServerResponse, statusCode: number, text: string) => {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(text);
  };
  const jsonSend = (res: ServerResponse, statusCode: number, payload: { code: number; data: any; message: string }) => {
    res.statusCode = statusCode;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
  };
  // what a route throws (a config that does not load any more) is answered in the one shape, not
  // by the error page of the development server
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    try {
      handle(req, res, next);
    } catch (error: any) {
      if (res.headersSent) res.end();
      else jsonSend(res, 500, { code: -1, data: null, message: String(error?.message ?? error) });
    }
  };
  function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = url.pathname.startsWith(`${endpoint}/`) ? url.pathname.slice(endpoint.length) : '';
    const isWorkspaceRoute = route === '/os/list' || route === '/workspace/mount' || route === '/workspace/unmount';
    const isManagedRoute = managed !== undefined && DOC_MANAGED_ROUTE_LIST.includes(route);
    const isRelocateRoute = relocate !== undefined && (route === '/file/move/plan' || route === '/file/move');
    const isOwnRoute = route === '/file' || route === '/data' || route === '/file/create' || route === '/refresh' || route === '/playground';
    if (!isOwnRoute && !isWorkspaceRoute && !isManagedRoute && !isRelocateRoute) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (isManagedRoute) {
      const bodyRead = req.method === 'POST' ? jsonBodyRead(req) : Promise.resolve({});
      void bodyRead
        .then((body) => {
          const result = docManagedRouteHandle(route, req.method ?? 'GET', url, body, managed!);
          jsonSend(res, statusByCode[result.code] ?? 400, result);
        })
        .catch((error) => jsonSend(res, 400, { code: -1, data: null, message: String(error?.message ?? error) }));
      return;
    }

    if (isRelocateRoute) {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        jsonSend(res, 405, { code: -1, data: null, message: `${route.slice(1)} answers POST only` });
        return;
      }
      void jsonBodyRead(req)
        .then((body) => {
          const result = route === '/file/move/plan' ? relocate!.plan(body) : relocate!.apply(body);
          jsonSend(res, statusByCode[result.code] ?? 400, result);
        })
        .catch((error) => jsonSend(res, 400, { code: -1, data: null, message: String(error?.message ?? error) }));
      return;
    }

    if (route === '/refresh') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        jsonSend(res, 405, { code: -1, data: null, message: 'refresh answers POST only' });
        return;
      }
      const message = onRefresh ? onRefresh() : 'the server cannot read the source again';
      jsonSend(res, message === '' ? 200 : 400, { code: message === '' ? 0 : -1, data: null, message });
      return;
    }

    if (route === '/playground') {
      if (req.method !== 'POST' || !playgroundChange) {
        res.setHeader('Allow', 'POST');
        jsonSend(res, 405, { code: -1, data: null, message: 'playground answers POST only' });
        return;
      }
      void jsonBodyRead(req)
        .then((body) => {
          const result = playgroundChange(body);
          jsonSend(res, statusByCode[result.code] ?? 400, result);
        })
        .catch((error) => jsonSend(res, 400, { code: -1, data: null, message: String(error?.message ?? error) }));
      return;
    }

    if (isWorkspaceRoute) {
      if (!workspace) {
        jsonSend(res, 404, { code: -3, data: null, message: 'the server has no workspace routes' });
        return;
      }
      if (route === '/os/list') {
        const result = osDirList(url.searchParams.get('path') ?? '', workspace.dirBaseGet());
        jsonSend(res, statusByCode[result.code] ?? 400, result);
        return;
      }
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        jsonSend(res, 405, { code: -1, data: null, message: `${route.slice(1)} answers POST only` });
        return;
      }
      void jsonBodyRead(req)
        .then((body) => {
          const result = route === '/workspace/mount' ? workspace.mount(body) : workspace.unmount(body);
          jsonSend(res, statusByCode[result.code] ?? 400, result);
        })
        .catch((error) => jsonSend(res, 400, { code: -1, data: null, message: String(error?.message ?? error) }));
      return;
    }

    if (route === '/file/create') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        jsonSend(res, 405, { code: -1, data: null, message: 'file/create answers POST only' });
        return;
      }
      void jsonBodyRead(req)
        .then((body) => {
          const result = sourceFileCreate(body, sourceRootListGet(), fileEntryListGet(), readOnlyReasonGet);
          if (result.code === 0) onFileCreated(sourceEntryFileListGet(result.data.entry));
          jsonSend(res, statusByCode[result.code] ?? 400, {
            code: result.code,
            data: result.code === 0 ? { path: result.data.path, entry: fileMetadataBuild(result.data.entry) } : null,
            message: result.message,
          });
        })
        .catch((error) => jsonSend(res, 400, { code: -1, data: null, message: String(error?.message ?? error) }));
      return;
    }

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      jsonSend(res, 405, { code: -1, data: null, message: 'the source api answers GET here' });
      return;
    }
    const internalPath = sourcePathNormalize(url.searchParams.get('path') ?? '');
    const entry = fileEntryListGet().find((item) => item.internalPath === internalPath);
    if (!entry) {
      jsonSend(res, 404, { code: -3, data: null, message: `not a file of the collected source: ${internalPath}` });
      return;
    }
    if (route === '/data') {
      let bytes: Buffer;
      try {
        bytes = sourceEntryBytesRead(entry);
      } catch {
        jsonSend(res, 404, { code: -3, data: null, message: `the source file is not available: ${internalPath}` });
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', attachmentMimeGet(entry.managed ? entry.name : entry.absPath));
      res.setHeader('Content-Length', String(bytes.length));
      res.end(bytes);
      return;
    }
    let text: string;
    try {
      text = sourceEntryTextRead(entry);
    } catch {
      jsonSend(res, 404, { code: -3, data: null, message: `the source file is not available: ${internalPath}` });
      return;
    }
    textSend(res, 200, text);
  }
}

const statusByCode: Record<number, number> = { 0: 200, [-1]: 400, [-2]: 409, [-3]: 404, [-4]: 403 };

// the file of POST file/create, written; { code, data: { path, entry }, message }
export function sourceFileCreate(
  body: any,
  sourceRootList: SourceRoot[],
  fileEntryList: FileEntry[],
  readOnlyReasonGet: (absPath: string) => string = () => '',
): { code: number; data: any; message: string } {
  const dirPath = sourcePathNormalize(body?.dirPath ?? '');
  const name = String(body?.name ?? '').trim();
  if (!sourcePathIsRooted(dirPath)) return { code: -1, data: null, message: `dirPath must be a source path (~page:root/dir or ~root/dir): ${dirPath}` };
  if (!name || name.includes('/') || name.includes('\\') || name === '.' || name === '..') {
    return { code: -1, data: null, message: `name must be a file name without a folder: ${name}` };
  }
  let data: Buffer;
  if (typeof body?.text === 'string') data = Buffer.from(body.text, 'utf-8');
  else if (typeof body?.dataBase64 === 'string') data = Buffer.from(body.dataBase64, 'base64');
  else return { code: -1, data: null, message: 'text or dataBase64 is required' };

  const parsed = sourcePathParse(dirPath)!;
  // a local path names the root in whichever doc page has it, when one does
  const docPageAliasList = [...new Set(sourceRootList
    .filter((item) => item.rootAlias === parsed.rootAlias && (parsed.docPageAlias === '' || item.docPageAlias === parsed.docPageAlias))
    .map((item) => item.docPageAlias))];
  if (docPageAliasList.length > 1) {
    return { code: -1, data: null, message: `${dirPath} names a root of several doc pages (${docPageAliasList.join(', ')}); write ~docPageAlias:${parsed.rootAlias}/...` };
  }
  // a folder of a virtual root: the document is created by its store (doc_page_impl_doc_managed.md)
  const rootManaged = sourceRootList.find((item) => (
    item.kind === 'managed' && item.rootAlias === parsed.rootAlias && item.docPageAlias === docPageAliasList[0]
  ));
  if (rootManaged) return sourceFileCreateManaged(rootManaged, parsed.relPath, name, data, body, fileEntryList, readOnlyReasonGet);
  const rootRuleList = sourceRootList.filter((item) => (
    item.kind === 'folder' && item.rootAlias === parsed.rootAlias && item.docPageAlias === docPageAliasList[0]
  ));
  if (rootRuleList.length === 0) return { code: -3, data: null, message: `no source folder has the root ${sourcePathBuild(parsed.rootAlias, '', parsed.docPageAlias)}` };
  const dirAbs = path.resolve(rootRuleList[0].rootAbsPath, ...parsed.relPath.split('/').filter(Boolean));
  const reasonReadOnly = readOnlyReasonGet(dirAbs);
  if (reasonReadOnly) return { code: -4, data: null, message: reasonReadOnly };
  if (!pathIsInside(dirAbs, rootRuleList[0].rootAbsPath)) return { code: -1, data: null, message: `dirPath leaves its root: ${dirPath}` };
  // the folder must be collected by a folder rule: inside a recursive or
  // referenced folder, or the folder of a direct rule itself
  const root = rootRuleList.find((item) => (
    item.collect === 'direct' ? dirAbs === item.absPath : pathIsInside(dirAbs, item.absPath)
  ));
  if (!root) return { code: -3, data: null, message: `the folder is not collected by any source rule: ${dirPath}` };
  const fileAbs = path.join(dirAbs, name);
  const relPath = path.relative(root.rootAbsPath, fileAbs);
  if (fs.existsSync(fileAbs) && body?.isOverwrite !== true) {
    return { code: -2, data: null, message: `the file exists: ${sourcePathBuild(parsed.rootAlias, relPath, root.docPageAlias)}` };
  }
  fs.mkdirSync(dirAbs, { recursive: true });
  fs.writeFileSync(fileAbs, data);
  const entryExisting = fileEntryList.find((item) => item.absPath === fileAbs);
  const entry = entryExisting ?? makeEntry(root.docPageAlias, parsed.rootAlias, relPath, fileAbs, root.collect);
  return { code: 0, data: { path: entry.internalPath, entry }, message: '' };
}

// a document of file/create written into a folder of a virtual root: a managed document of
// its mode and form; only documents (.md, .mdx) are kept there
function sourceFileCreateManaged(
  root: SourceRoot,
  relDir: string,
  name: string,
  data: Buffer,
  body: any,
  fileEntryList: FileEntry[],
  readOnlyReasonGet: (absPath: string) => string,
): { code: number; data: any; message: string } {
  const reasonReadOnly = readOnlyReasonGet(root.rootAbsPath);
  if (reasonReadOnly) return { code: -4, data: null, message: reasonReadOnly };
  if (!/\.mdx?$/i.test(name)) return { code: -1, data: null, message: `a virtual root keeps documents only (.md, .mdx): ${name}` };
  const relPath = relDir ? `${relDir}/${name}` : name;
  const internalPath = sourcePathBuild(root.rootAlias, relPath, root.docPageAlias);
  const entryExisting = fileEntryList.find((item) => item.internalPath === internalPath);
  if (entryExisting && body?.isOverwrite !== true) return { code: -2, data: null, message: `the document exists: ${internalPath}` };
  try {
    if (entryExisting?.managed) {
      sourceEntryTextWrite(entryExisting, data.toString('utf-8'));
      return { code: 0, data: { path: internalPath, entry: entryExisting }, message: '' };
    }
    const doc = docManagedFileCreate(root.rootAbsPath, relPath, data.toString('utf-8'));
    const entry = makeEntry(root.docPageAlias, root.rootAlias, relPath, doc.fileMain, 'recursive');
    entry.name = name;
    entry.ext = path.extname(name).slice(1).toLowerCase();
    entry.managed = { rootDir: root.rootAbsPath, doc };
    return { code: 0, data: { path: internalPath, entry }, message: '' };
  } catch (error: any) {
    return { code: typeof error?.code === 'number' ? error.code : -1, data: null, message: String(error?.message ?? error) };
  }
}

function jsonBodyRead(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunkList: Buffer[] = [];
    req.on('data', (chunk) => chunkList.push(Buffer.from(chunk)));
    req.on('end', () => {
      const text = Buffer.concat(chunkList).toString('utf-8');
      if (text === '') {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('request body is not valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

// ---------- temporary doc pages ----------
// a doc page mounted from the Workspace tab of the settings panel: a root
// doc page of the workspace for as long as this development server runs,
// written in no file (doc_page_impl_source.md#temporary-doc-pages). by
// config file, so every load of the configuration sees them.

type WorkspaceMount = { alias?: string; dir?: string; file?: string; sidePanel?: string };
const workspaceMountListByConfigFile = new Map<string, WorkspaceMount[]>();
// the launch layers whose mounts were taken: they start the list once, and from
// then on they are mounts like any other, which the Workspace tab can take away
const workspaceMountLaunchTakenSet = new WeakSet<DocLaunch>();

function workspaceMountListGet(configFile: string): WorkspaceMount[] {
  return workspaceMountListByConfigFile.get(configFile) ?? [];
}

// the entry file a mount names, absolute
function entryPathOfMount(mount: WorkspaceMount): string {
  try {
    return mount.dir ? docEntryFileFind(mount.dir) : path.resolve(mount.file ?? '');
  } catch {
    return '';
  }
}

// a path typed in the page, absolute: "~/" is the home folder, a relative
// path is read from dirBase (the workspace file's folder)
export function osPathResolve(text: string, dirBase: string): string {
  const textTrimmed = String(text ?? '').trim();
  if (textTrimmed === '~' || textTrimmed.startsWith('~/')) return path.join(os.homedir(), textTrimmed.slice(1));
  return path.resolve(dirBase, textTrimmed);
}

// GET os/list: the entries of one folder of the file system, for the
// completion of a path typed in the page (lib/doc-os-path-complete.js).
// folders first, then files, by name; a folder holding a doc page entry
// (.doc-page/entry.yaml) is marked. at most OS_LIST_LIMIT entries.
const OS_LIST_LIMIT = 400;

export function osDirList(text: string, dirBase: string): { code: number; data: any; message: string } {
  const dirAbs = osPathResolve(text === '' ? '.' : text, dirBase);
  let itemList: fs.Dirent[];
  try {
    if (!fs.statSync(dirAbs).isDirectory()) return { code: -3, data: null, message: `not a folder: ${dirAbs}` };
    itemList = fs.readdirSync(dirAbs, { withFileTypes: true });
  } catch (error: any) {
    return { code: -3, data: null, message: `the folder cannot be read: ${dirAbs} (${error?.code ?? error?.message ?? error})` };
  }
  const entryList: { name: string; kind: 'dir' | 'file'; isDocPage: boolean }[] = [];
  for (const item of itemList) {
    let isDir = item.isDirectory();
    if (item.isSymbolicLink()) {
      try {
        isDir = fs.statSync(path.join(dirAbs, item.name)).isDirectory();
      } catch {
        continue;
      }
    } else if (!isDir && !item.isFile()) continue;
    entryList.push({ name: item.name, kind: isDir ? 'dir' : 'file', isDocPage: false });
  }
  entryList.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1));
  const entryListKept = entryList.slice(0, OS_LIST_LIMIT);
  for (const entry of entryListKept) {
    if (entry.kind === 'dir') entry.isDocPage = fs.existsSync(path.join(dirAbs, entry.name, DOC_PAGE_META_DIR_NAME, 'entry.yaml'));
  }
  return { code: 0, data: { dirPath: dirAbs, entryList: entryListKept, isTruncated: entryList.length > OS_LIST_LIMIT }, message: '' };
}

// ---------- config ----------

function findConfigFile(viteRoot: string, configFileOption?: string): string {
  if (configFileOption) {
    const configFile = path.isAbsolute(configFileOption)
      ? configFileOption
      : path.resolve(viteRoot, configFileOption);
    if (!fs.existsSync(configFile)) {
      throw new Error(`[doc-source] config file not found: ${configFile}`);
    }
    return configFile;
  }
  const candidates = [viteRoot, path.resolve(viteRoot, '..')];
  for (const dir of candidates) {
    const configFile = path.join(dir, 'config.yaml');
    if (fs.existsSync(configFile)) return configFile;
  }
  throw new Error(`[doc-source] config.yaml not found near ${viteRoot}`);
}

// config "packageSearchDirList": the folders holding packages, each package a
// folder of its name, relative to the config file (doc_page_impl_package.md#importing-packages)
function packageSearchDirListRead(value: any, configDir: string, configFile: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string' && item.trim() !== '')) {
    throw new Error(`[doc-source] config "packageSearchDirList" is a list of folders: ${configFile}`);
  }
  return value.map((item) => path.resolve(configDir, item));
}

// the local layer of config.yaml: config.0.yaml beside it, merged over it
// key by key when it exists
function configLocalFileGet(configFile: string): string {
  const extension = path.extname(configFile);
  return path.join(path.dirname(configFile), `${path.basename(configFile, extension)}.0${extension}`);
}

export function loadConfigDoc(configFile: string, options: DocSourcePluginOptions = {}): any {
  const configDir = path.dirname(configFile);
  const configLocalFile = configLocalFileGet(configFile);
  const configBase = readYaml(configFile) ?? {};
  const configLocal = readYaml(configLocalFile) ?? {};
  const config = mergeDeep(configBase, configLocal);
  // the launch layer names what is served, in place of what the files name,
  // and which backend, if any: the backend of the files belongs to their workspace
  const launch = options.launch;
  if (launch) {
    delete config.workspace;
    delete config.docEntry;
    delete config.packageList;
    // the page values of the files are those of the workspace they name: what is launched brings its own
    for (const key of PAGE_VALUE_KEY_LIST) delete config[key];
    if (launch.docEntry) config.docEntry = launch.docEntry;
    if (launch.workspace) config.workspace = launch.workspace;
    if (launch.packageList) config.packageList = launch.packageList;
    delete config.service;
    if (launch.backendConfigFile) config.service = { backendConfigFile: launch.backendConfigFile, launch: true };
  }
  configFormerKeysReject(config, configFile);
  assetConfigFormerReject(config, configFile);
  folderManagedIsLazyGet(config, configFile);
  // the workspace (doc_page_impl_source.md#the-workspace): config "workspace"
  // names it (a workspace folder, its file in .doc-workspace/; a workspace
  // file; or its doc pages in place); config "docEntry"
  // names one doc page, which the page serves as a virtual workspace
  // holding it alone. exactly one of the two.
  const isWorkspaceGiven = config.workspace !== undefined;
  const isEntryGiven = config.docEntry !== undefined;
  if (isWorkspaceGiven === isEntryGiven) {
    throw new Error(
      `[doc-source] config names either "workspace" ({ dir }, { file } or { docPageList }) or "docEntry" (one doc page: "dir",`
        + ` its folder with its entry in ${DOC_PAGE_META_DIR_NAME}/, or "file", its entry file; "alias", "sidePanel" optional): ${configFile}`,
    );
  }
  const workspaceSpec: DocWorkspaceSpec = isWorkspaceGiven
    ? docWorkspaceSpecRead(config.workspace, configDir, configFile)
    : { isVirtual: true, docPageList: [docPageSpecRead(config.docEntry, configDir, `config "docEntry" (${configFile})`)] };
  if (launch?.mountList && !workspaceMountLaunchTakenSet.has(launch)) {
    workspaceMountLaunchTakenSet.add(launch);
    workspaceMountListByConfigFile.set(configFile, [...launch.mountList]);
  }
  // the doc pages mounted from the command line or the settings panel while this
  // development server runs, after the ones written (doc_page_impl_source.md#temporary-doc-pages)
  for (const mount of workspaceMountListGet(configFile)) workspaceSpec.docPageList.push({ ...mount, isTemporary: true });
  // the workspace loaded: the source rules of its doc pages, the page side
  // panel inlined (so the browser side never touches the file system), tag
  // definitions, config declarations, and the doc pages with their
  // includes. design: doc_page_impl_side_panel.md#the-document-entry
  const entryLoaded = docWorkspaceLoad(workspaceSpec, configDir);
  const entryFile = entryLoaded.entryFile;
  if (launch) entryLoaded.workspace.launch = { kind: launch.kind, target: launch.target, mode: launch.mode, command: launch.command };
  // the packages (doc_page_impl_package.md#importing-packages): those the
  // workspace names ("packageList" of the workspace, or of config beside
  // "docEntry"), those the doc pages name in their entries, and every package
  // treated as a doc page. a name is looked for in the search folders
  if (isWorkspaceGiven && config.packageList !== undefined) {
    throw new Error(`[doc-source] config "packageList" goes with "docEntry"; a workspace names its packages itself: ${configFile}`);
  }
  const packageSearchDirList = [
    ...(launch?.packageSearchDirList ?? []),
    ...packageSearchDirListRead(config.packageSearchDirList, configDir, configFile),
  ];
  const packageSpecListWorkspace: DocPackageSpec[] = isWorkspaceGiven
    ? workspaceSpec.packageList ?? []
    : docPackageSpecListRead(config.packageList, configDir, `config (${configFile})`);
  const packageSpecList: DocPackageSpec[] = [
    ...entryLoaded.docPageList.filter((docPage) => docPage.packageName !== '').map((docPage): DocPackageSpec => ({ dir: docPage.dirPage })),
    ...packageSpecListWorkspace,
    ...entryLoaded.docPageList.flatMap((docPage) => docPage.packageList),
  ];
  const packageList = docPackageListLoad(packageSpecList, workspaceSpec.file ?? configFile, packageSearchDirList);
  config.source = entryLoaded.sourceRuleList;
  config.sidePanel = { ...(config.sidePanel ?? {}), tree: entryLoaded.sidePanel?.tree };
  config.workspace = entryLoaded.workspace;
  config.docEntry = {
    // the first root doc page: its entry file, relative to the config
    // directory, also when a folder was given, and its alias
    file: path.relative(configDir, entryFile).split(path.sep).join('/'),
    alias: entryLoaded.docPageList[0].alias,
    sidePanel: entryLoaded.sidePanelId,
    sidePanelIdList: entryLoaded.sidePanelIdList,
    // the hash of every document yaml file the side panels were read from:
    // a move of a side-panel item names the files it was built on
    fileHashByFile: entryLoaded.fileHashByFile,
    // the doc page config layer (doc_page_impl_config.md#the-doc-page-layer):
    // every config declaration of the entry and the files it reaches, in stack order
    configDeclarationList: entryLoaded.configDeclarationList,
  };
  // variables of the doc page config files over those of config.yaml
  if (Object.keys(entryLoaded.variableByName).length > 0) {
    const variableBase = config.variable && typeof config.variable === 'object' && !Array.isArray(config.variable)
      ? config.variable
      : {};
    config.variable = { ...variableBase, ...entryLoaded.variableByName };
  }
  // every yaml file the workspace reaches, for the edit api; not part of
  // the data sent to the page
  Object.defineProperty(config.docEntry, 'fileListLoaded', {
    enumerable: false,
    value: entryLoaded.fileListLoaded,
  });
  // the doc pages loaded, for the asset service layer, the service layer
  // and the components of the doc pages: absolute paths, not part of the
  // data sent to the page
  // the file declaring the storage points of the workspace (doc-asset-storage.ts): not sent to the page
  Object.defineProperty(config.docEntry, 'assetStorageWorkspaceFile', { enumerable: false, value: workspaceSpec.assetStorageFile });
  Object.defineProperty(config.docEntry, 'docPageList', {
    enumerable: false,
    value: entryLoaded.docPageList,
  });
  // the packages loaded, for the components and the service layer: absolute
  // paths, not part of the data sent to the page; the page receives, for
  // the Workspace tab, their names, descriptions, folders relative to the
  // config directory, the names of the packages each needs, and whether the
  // workspace names it itself (else only another package needs it)
  Object.defineProperty(config.docEntry, 'packageList', {
    enumerable: false,
    value: packageList,
  });
  // named by the workspace or one of its doc pages, each directly; else only
  // another package needs it
  const packageDirNamedSet = new Set(packageSpecList.map((spec) => docPackageSpecDirGet(spec, packageSearchDirList, configFile)));
  const packageNameByDir = new Map(packageList.map((item) => [item.dir, item.name]));
  config.packageList = packageList.map((item) => ({
    name: item.name,
    description: item.description,
    dir: path.relative(configDir, item.dir).split(path.sep).join('/'),
    dependNameList: item.dependDirList.map((dir) => packageNameByDir.get(dir) ?? path.basename(dir)),
    isWorkspaceNamed: packageDirNamedSet.has(item.dir),
  }));
  // the components of the doc pages and of the packages
  // (doc_page_impl_mdx_comp.md#components-of-a-doc-page): their modules are
  // imported by the virtual module, and the tag names they declare are
  // compRegistry entries, over those of config.yaml: a doc page's own tag
  // names win for that name, then those of the packages
  const compConfig = compConfigOfDocPageListGet(entryLoaded.docPageList, configDir, packageList);
  Object.defineProperty(config.docEntry, 'compConfig', { enumerable: false, value: compConfig });
  if (compConfig.mountList.length > 0) {
    config.compRegistry = {
      ...(config.compRegistry && typeof config.compRegistry === 'object' ? config.compRegistry : {}),
      ...Object.fromEntries(compConfig.mountList.map((mount) => [mount.tagName, mount.id])),
    };
  }
  // the keyboard maps (doc_page_impl_api_hotkey.md): the package's default
  // map ("hotkey: { file }" of config.yaml, the default keys of the built-in
  // apis), the maps of the doc pages, the workspace's map ("hotkey" of the
  // workspace); and the apis the doc pages declare in yaml
  // (doc_page_impl_api.md#declared-apis). read here, handed to the page as
  // data; their files are configuration
  if (config.hotkey !== undefined && (!config.hotkey || typeof config.hotkey !== 'object' || Array.isArray(config.hotkey) || typeof config.hotkey.file !== 'string' || !config.hotkey.file.trim())) {
    throw new Error(`[doc-source] config "hotkey" is { file }, the default keyboard map of the package: ${configFile}`);
  }
  const hotkeyConfig = hotkeyConfigGet({
    filePackage: config.hotkey ? { id: 'package', file: path.resolve(configDir, config.hotkey.file), alias: 'package' } : undefined,
    fileWorkspace: workspaceSpec.hotkeyFile ? { id: 'workspace', file: workspaceSpec.hotkeyFile, alias: 'workspace' } : undefined,
    docPageInputList: entryLoaded.docPageList,
  }, configDir);
  for (const problem of hotkeyConfig.problemList) problemListReport('doc-hotkey', problem.file, [problem.message]);
  config.hotkey = {
    mapPackage: hotkeyConfig.mapPackage,
    docPageList: hotkeyConfig.docPageList,
    mapWorkspace: hotkeyConfig.mapWorkspace,
    problemList: hotkeyConfig.problemList,
  };
  const apiDeclaredConfig = apiDeclaredConfigOfDocPageListGet(entryLoaded.docPageList, configDir);
  for (const problem of apiDeclaredConfig.problemList) problemListReport('doc-api', problem.file, [problem.message]);
  config.apiDeclared = { list: apiDeclaredConfig.list, problemList: apiDeclaredConfig.problemList };
  const typeDeclaredConfig = typeDeclaredConfigOfDocGet(entryLoaded.docPageList, config.docEntry?.packageList ?? [], configDir);
  for (const problem of typeDeclaredConfig.problemList) problemListReport('doc-type', problem.file, [problem.message]);
  config.typeDeclared = { typeList: typeDeclaredConfig.typeList, problemList: typeDeclaredConfig.problemList };
  const playgroundConfig = playgroundConfigOfDocPageListGet(entryLoaded.docPageList, configDir);
  for (const problem of playgroundConfig.problemList) problemListReport('doc-playground', problem.file, [problem.message]);
  config.playgroundList = playgroundConfig.list;
  config.playgroundDocLeaveOutList = playgroundConfig.docLeaveOutList;
  // what the packages bring beside components and types: the auth kinds (doc_page_impl_auth.md)
  // and the storage types with a driver of the page (doc_page_impl_asset_storage.md). the page
  // receives what they declare as configuration, and their modules with the code
  const authKindConfig = authKindConfigRead(config.docEntry?.packageList ?? [], configDir);
  config.authDeclared = authKindConfigForPage(authKindConfig);
  Object.defineProperty(config.docEntry, 'authKindList', { enumerable: false, value: authKindConfig.kindList });
  const storageTypeDeclared = assetStorageTypeDeclaredRead(config.docEntry?.packageList ?? [], configDir);
  Object.defineProperty(config.docEntry, 'storageTypeDeclared', { enumerable: false, value: storageTypeDeclared });
  // the service backends of the page (doc_page_impl_service_dashboard.md#service-backends-of-a-page):
  // the types the packages bring, and what every doc page says in its service config file: its
  // backends beside the one of the development server, the service templates it relies on. a
  // build has them too: a built page reaches such a backend itself
  const serviceBackendTypeConfig = serviceBackendTypeConfigRead(config.docEntry?.packageList ?? [], configDir);
  config.serviceDeclared = serviceDeclaredForPage(serviceBackendTypeConfig, serviceDeclaredDocPageListGet(entryLoaded.docPageList));
  Object.defineProperty(config.docEntry, 'serviceBackendTypeList', { enumerable: false, value: serviceBackendTypeConfig.typeList });
  Object.defineProperty(config, 'playgroundConfig', { enumerable: false, value: playgroundConfig });
  // page values the workspace or its first doc page supplies when
  // config.yaml does not set them, so that a doc page used in another
  // deployment brings its own. a home document written in config.yaml is a
  // full source path, or a local path of the first doc page. the short title
  // comes from the place the title comes from (doc_page_impl.md#the-tab-title)
  titleShortCheck(config, 'siteTitle', 'siteTitleShort', `config (${configFile})`);
  if (config.siteTitle === undefined) {
    config.siteTitle = entryLoaded.entry.title;
    config.siteTitleShort = entryLoaded.entry.titleShort;
  }
  // the home comes from one place: config.yaml when it names one (homeDoc, homeItem), else
  // the workspace or its first doc page (doc_page_impl_side_panel.md#the-home-of-the-page)
  if (config.homeItem !== undefined && typeof config.homeItem !== 'string') {
    throw new Error(`[doc-source] config "homeItem" is the path of a side panel item, a text: ${configFile}`);
  }
  if (config.homeDoc === undefined && config.homeItem === undefined) {
    config.homeDoc = entryLoaded.entry.homeDoc;
    config.homeItem = entryLoaded.entry.homeItem;
  } else if (config.homeDoc !== undefined) {
    config.homeDoc = sourcePathFullGet(config.homeDoc, config.docEntry.alias);
  }

  // tag definitions: the entry's (its own over what it includes), then the
  // tag file of config, then entries written in config itself
  let tagDefineByIdConfigFile: Record<string, any> = {};
  if (config.tag?.file) {
    const tagFile = path.resolve(configDir, config.tag.file);
    const tagFileContent = readYaml(tagFile);
    if (tagFileContent === undefined) {
      throw new Error(`[doc-source] tag file not found: ${tagFile}`);
    }
    tagDefineByIdConfigFile = tagFileContent?.defineById ?? {};
  }
  config.tag = {
    ...(config.tag ?? {}),
    defineById: {
      ...entryLoaded.tagDefineById,
      ...tagDefineByIdConfigFile,
      ...(config.tag?.defineById ?? {}),
    },
  };

  const itemIdsExcluded = new Set(options.excludeSidePanelItemIds ?? []);
  if (itemIdsExcluded.size > 0 && Array.isArray(config.sidePanel?.tree)) {
    config.sidePanel.tree = excludeSidePanelItems(config.sidePanel.tree, itemIdsExcluded);
  }
  // the configuration files of the page: config.yaml and its local layer,
  // the yaml files of the document, the tag file of config. the watcher
  // reloads the page when one changes; the scan never collects them as
  // documents. not part of the data sent to the page.
  const fileListConfiguration = [configFile, configLocalFile, ...entryLoaded.fileListLoaded];
  if (workspaceSpec.file) fileListConfiguration.push(workspaceSpec.file);
  if (config.tag.file) fileListConfiguration.push(path.resolve(configDir, config.tag.file));
  // the service config file of every doc page (the service folders follow
  // it), its comp config file and the manifests of its component folders
  // (the mounts follow them); watched whether they exist or not
  // (a package treated as a doc page has no service folders, and still says its backends there)
  for (const docPage of entryLoaded.docPageList) {
    if (docPage.service !== false || docPage.packageName !== '') fileListConfiguration.push(serviceConfigFileGet(docPage));
  }
  fileListConfiguration.push(...compConfigurationFileListGet(compConfig));
  // the map files of the package and the workspace, the hotkey folders and
  // the api files of the doc pages: a change there reloads the page with
  // the new maps / apis
  fileListConfiguration.push(...hotkeyConfig.pathList, ...apiDeclaredConfig.pathList, ...typeDeclaredConfig.pathList, ...playgroundConfig.pathList);
  // a change of a file declaring auth kinds or storage types changes the modules the page imports
  fileListConfiguration.push(...authKindConfig.pathList, ...storageTypeDeclared.pathList, ...serviceBackendTypeConfig.pathList);
  Object.defineProperty(config, 'fileListConfiguration', { enumerable: false, value: fileListConfiguration });
  return config;
}

// the configuration as a built page gets it: no playground, no item of one
// what a build leaves out: the document of every playground listed, its template found or not (a
// template kept on one machine only, which an export of the commit does not hold)
function playgroundDocLeaveOutGet(configDoc: any): { doc: string; docLocal: string }[] {
  return configDoc.playgroundDocLeaveOutList ?? configDoc.playgroundList ?? [];
}

function playgroundLeaveOut(configDoc: any): any {
  const referenceSet = new Set<string>(playgroundDocLeaveOutGet(configDoc).flatMap((item: any) => [item.doc, item.docLocal]));
  if (referenceSet.size === 0) return configDoc;
  const treeFilter = (list: any[]): any[] => list
    .filter((node) => !referenceSet.has(node?.doc))
    .map((node) => (Array.isArray(node?.children) ? { ...node, children: treeFilter(node.children) } : node));
  return { ...configDoc, playgroundList: [], playgroundDocLeaveOutList: [], sidePanel: { ...configDoc.sidePanel, tree: treeFilter(configDoc.sidePanel?.tree ?? []) } };
}

// the keys of the former configuration, which named the source rules and the
// side-panel file from config itself (both are declared by the entry now),
// and wrote the page values of the config keys as "globalConfig" and
// "compConfig" (now "configDefault", the default config layer, with its
// component keys under configDefault.compConfig)
function configFormerKeysReject(config: any, configFile: string) {
  if (config.globalConfig !== undefined || config.compConfig !== undefined) {
    throw new Error(
      `[doc-source] config "globalConfig" / "compConfig" are not read any more: write the default values as`
        + ` "configDefault" ({ Key: value, compConfig: { Comp: { Key: value } } }); values of one doc page belong`
        + ` to the "config" of its entry (doc_page_impl_config.md#config-layers): ${configFile}`,
    );
  }
  if (config.source !== undefined) {
    throw new Error(
      `[doc-source] config "source" is not read any more: declare the source rules in the entry file`
        + ` named by "docEntry.file" (its "source" section): ${configFile}`,
    );
  }
  if (config.sidePanel?.file !== undefined) {
    throw new Error(
      `[doc-source] config "sidePanel.file" is not read any more: declare the side panel in the entry file`
        + ` named by "docEntry.file" (its "sidePanelById" section): ${configFile}`,
    );
  }
}

function excludeSidePanelItems(nodes: any[], itemIdsExcluded: Set<string>): any[] {
  return nodes
    .filter((node) => !itemIdsExcluded.has(String(node?.id ?? '')))
    .map((node) => Array.isArray(node?.children)
      ? { ...node, children: excludeSidePanelItems(node.children, itemIdsExcluded) }
      : node);
}

// objects merge recursively; arrays and scalars from local layer replace base layer
function mergeDeep(base: any, overlay: any): any {
  if (overlay === undefined || overlay === null) return base;
  const isObj = (v: any) => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObj(base) || !isObj(overlay)) return overlay;
  const result: Record<string, any> = { ...base };
  for (const key of Object.keys(overlay)) result[key] = mergeDeep(base[key], overlay[key]);
  return result;
}

// ---------- source rules ----------

function scanSource(configDoc: any, configDir: string): FileEntry[] {
  // keyed by internal path. a file added again while still collected keeps
  // its original position, takes the later entry, and accumulates its tags
  // and config in rule order.
  const entryByPath = new Map<string, FileEntry>();
  const entryAdd = (entry: FileEntry) => {
    const entryKept = entryByPath.get(entry.internalPath);
    if (entryKept) {
      entry.tagList = tagSourceEntryMerge(entryKept, entry);
      entry.configSource = configSourceEntryMerge(entryKept, entry);
    }
    entryByPath.set(entry.internalPath, entry);
  };
  const entryRemoveIf = (isRemoved: (entry: FileEntry) => boolean) => {
    for (const entry of [...entryByPath.values()]) {
      if (isRemoved(entry)) entryByPath.delete(entry.internalPath);
    }
  };

  const rootAbsPathByPath = new Map<string, string>();
  for (const [ruleIndex, ruleRead] of configDoc.source.entries()) {
    const rule = ruleWithFullPattern(ruleRead);
    if (rule.action === 'addFolder') {
      const root = sourceRootOfRule(rule, configDir, rootAbsPathByPath);
      if (!fs.existsSync(root.absPath)) {
        console.warn(`[doc-source] addFolder: not found: ${root.absPath}`);
        continue;
      }
      for (const fileAbs of walkFiles(root.absPath, root.collect !== 'direct', excludeMatcherOfRule(rule))) {
        const entry = makeEntry(root.docPageAlias, root.rootAlias, path.relative(root.rootAbsPath, fileAbs), fileAbs, root.collect);
        tagSourceAddRuleApply(entry, rule, ruleIndex);
        configSourceAddRuleApply(entry, rule, ruleIndex);
        entryAdd(entry);
      }
    } else if (rule.action === 'addFile') {
      const root = sourceRootOfRule(rule, configDir, rootAbsPathByPath);
      if (!fs.existsSync(root.absPath)) {
        console.warn(`[doc-source] addFile: not found: ${root.absPath}`);
        continue;
      }
      const entry = makeEntry(root.docPageAlias, root.rootAlias, path.relative(root.rootAbsPath, root.absPath), root.absPath, root.collect);
      tagSourceAddRuleApply(entry, rule, ruleIndex);
      configSourceAddRuleApply(entry, rule, ruleIndex);
      entryAdd(entry);
    } else if (rule.action === 'addManaged') {
      // a virtual root (doc_page_impl_doc_managed.md#in-the-source): its documents, by the
      // paths their records give them
      const root = sourceRootOfRule(rule, configDir, rootAbsPathByPath);
      const rootManaged = docManagedRootOfRuleRead(rule, configDir);
      if (!rootManaged) continue;
      for (const doc of docManagedDocListRead(rootManaged)) {
        const entry = makeEntry(root.docPageAlias, root.rootAlias, doc.record.path, doc.fileMain, 'recursive');
        entry.name = doc.record.path.split('/').at(-1) ?? entry.name;
        entry.ext = path.extname(entry.name).slice(1).toLowerCase();
        entry.managed = { rootDir: rootManaged.dirAbs, doc };
        tagSourceAddRuleApply(entry, rule, ruleIndex);
        configSourceAddRuleApply(entry, rule, ruleIndex);
        entryAdd(entry);
      }
    } else if (rule.action === 'removeByName') {
      const regex = globToRegex(rule.pattern);
      entryRemoveIf((e) => regex.test(e.name));
    } else if (rule.action === 'removeByPath') {
      // a glob over the whole source path (~docPageAlias:rootAlias/...)
      const regex = globToRegex(rule.pattern);
      entryRemoveIf((e) => regex.test(e.internalPath));
    } else if (tagSourceRuleIs(rule)) {
      tagSourceRuleApply([...entryByPath.values()], rule, ruleIndex, globToRegex);
    } else if (configSourceRuleIs(rule)) {
      configSourceRuleApply([...entryByPath.values()], rule, ruleIndex, globToRegex);
    } else {
      throw new Error(`[doc-source] unknown source rule action: ${rule.action}`);
    }
  }

  // the configuration files (config.yaml, the yaml files of the document),
  // their backups (the edit api keeps {file}.bak when it rewrites one) and
  // the files of the asset service layer (doc_page_impl_asset.md), of the
  // service layer (doc_page_impl_service.md) and of the component folders
  // (doc_page_impl_mdx_comp.md#components-of-a-doc-page) are never
  // documents, even when they lie inside a source folder
  const pathsConfiguration = collectPathsConfiguration(configDoc);
  const configurationPathSet = new Set(pathsConfiguration);
  const sourceExclude = sourceExcludeGet(configDoc, configDir);
  return [...entryByPath.values()].filter((entry) => entry.managed !== undefined || (
    !configurationPathSet.has(entry.absPath)
    && !configurationBackupPathIs(pathsConfiguration, entry.absPath)
    && !sourceExcludePathIs(sourceExclude, entry.absPath)
  ));
}

// what is never a document whatever rule collects the folder around it: the
// asset folders, the service folders and files, the component folders of
// the doc pages the page loads, and the plain folders of the backend config
type SourceExclude = {
  assetConfig: AssetStoreConfig | undefined;
  serviceFolderSet: ServiceFolderSet;
  compConfig: CompConfig;
  // the frontend object files of the doc pages (and their backups), read by the asset api
  objectFrontendPathList: string[];
  // the folders holding their object folders: whatever appears inside is never a document,
  // nor a reason to reload the page (an object made from the page, a folder copied in)
  objectFrontendFolderList: string[];
  // the folders holding the virtual roots of the doc pages (doc_page_impl_doc_managed.md):
  // their files are managed documents, read by the rules of their roots, never as files
  docManagedFolderList: string[];
};

function sourceExcludeGet(configDoc: any, configDir: string): SourceExclude {
  const docPageList = Array.isArray(configDoc.docEntry?.docPageList) ? configDoc.docEntry.docPageList : [];
  const serviceFolderSet = serviceFolderSetGet(serviceConfigGet(configDoc, configDir), docPageList);
  // the template folders of the packages, should a source rule reach them
  for (const item of (configDoc.docEntry?.packageList ?? []) as DocPackageLoaded[]) {
    for (const folder of PACKAGE_SERVICE_TEMPLATE_FOLDER_LIST) serviceFolderSet.folderList.push(path.join(item.dir, folder.path));
  }
  const objectFrontendConfig = objectFrontendConfigGet(configDoc, configDir);
  return {
    assetConfig: assetConfigGet(configDoc, configDir),
    serviceFolderSet,
    compConfig: compConfigGet(configDoc),
    objectFrontendPathList: objectFrontendConfig.pathList,
    objectFrontendFolderList: objectFrontendConfig.folderList,
    docManagedFolderList: docManagedFolderListOfConfigGet(configDoc),
  };
}

function sourceExcludePathIs(exclude: SourceExclude, filePath: string): boolean {
  return (exclude.assetConfig !== undefined && assetPathIs(exclude.assetConfig, filePath))
    || exclude.objectFrontendPathList.some((file) => filePath === file || filePath === `${file}.bak` || filePath === `${file}.tmp`)
    || exclude.objectFrontendFolderList.some((folder) => pathIsInside(filePath, folder))
    || exclude.docManagedFolderList.some((folder) => pathIsInside(filePath, folder))
    || servicePathIs(exclude.serviceFolderSet, filePath)
    || (compPathIs(exclude.compConfig, filePath) && !compDocumentPathIs(filePath));
}

// the dependency extractors the mounts name (dependencyCollect of a
// manifest entry), keyed by component id; one that does not load is
// reported and left out
async function compDependencyCollectLoad(mountList: CompMount[]): Promise<Record<string, DocSourceDependencyCollect>> {
  const result: Record<string, DocSourceDependencyCollect> = {};
  for (const mount of mountList) {
    if (!mount.dependencyCollect) continue;
    const { entryFile, export: exportName } = mount.dependencyCollect;
    try {
      const module = await import(pathToFileURL(entryFile).href);
      if (typeof module[exportName] !== 'function') throw new Error(`no function export "${exportName}"`);
      result[mount.id] = module[exportName];
    } catch (error: any) {
      console.warn(`[doc-comp] ${mount.tagName}: the dependency extractor ${entryFile} did not load: ${String(error?.message ?? error)}`);
    }
  }
  return result;
}

// the components of the doc pages, as loadConfigDoc read them
function compConfigGet(configDoc: any): CompConfig {
  return configDoc.docEntry?.compConfig ?? { docPageList: [], mountList: [] };
}

// a path inside the metadata folder of a doc page (.doc-page/)
function docPageMetaPathIs(filePath: string): boolean {
  return filePath.split(path.sep).includes(DOC_PAGE_META_DIR_NAME);
}

// the backup the edit api keeps beside a configuration file it rewrote
function configurationBackupPathIs(pathsConfiguration: string[], filePath: string): boolean {
  return pathsConfiguration.some((configurationPath) => filePath === `${configurationPath}.bak`);
}

// the asset references of the md/mdx documents among the entries, read from
// disk now (doc_page_impl_asset.md#usage); docPathList names the documents
// to read, every document when empty. contentHash is the hash the manifest
// gives the file, so the page knows which documents changed since.
// nested: the scan of the components' data (their extractors, doc-source-dependency.ts),
// for an item named inside a block (a card of a diagram holding a reference), with the
// text of an item a block names (a diagram itself kept in an item); only for a document
// that says "asset" anywhere, so the others cost no parse
type AssetUsageNestedScan = { configDoc: any; collectByCompId: Record<string, DocSourceDependencyCollect>; assetTextGet?: DocSourceDependencyOptions['assetTextGet'] };
function assetUsageDocListScan(entries: FileEntry[], docPathList: string[], nested?: AssetUsageNestedScan): AssetUsageDoc[] {
  const docPathSet = new Set(docPathList);
  const docList: AssetUsageDoc[] = [];
  for (const entry of entries) {
    if (entry.ext !== 'md' && entry.ext !== 'mdx') continue;
    if (docPathSet.size > 0 && !docPathSet.has(entry.internalPath)) continue;
    if (!fs.existsSync(entry.absPath)) continue;
    const content = sourceEntryBytesRead(entry);
    const text = content.toString('utf-8');
    const usageList: unknown[] = assetUsageListScan(text, entry.internalPath);
    if (nested && /\basset\b/.test(text)) {
      try {
        const { assetRefList } = docSourceDependenciesCollect(text, entry, nested.configDoc, nested.collectByCompId, { assetTextGet: nested.assetTextGet });
        for (const one of assetRefList) usageList.push(assetUsageNestedBuild(text, entry.internalPath, one));
      } catch (error) {
        console.warn(`[doc-asset] usage: ${entry.internalPath}: the data of its components could not be scanned: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    docList.push({
      docPath: entry.internalPath,
      contentHash: textContentHashGet(content),
      usageList,
    });
  }
  return docList;
}

// the local store of the asset service layer as the doc pages the page
// loads describe it now (doc_page_impl_asset.md#the-local-store-folders-fully-reflected):
// the asset store config of each, its folders resolved against the roots
// of the source rules; undefined when no doc page has a store (asset: false)
// the frontend objects and types the doc pages declare (doc_page_impl_obj_frontend.md):
// read from their files now, each doc page with the default asset folder its
// objects keep their assets in
function objectFrontendConfigGet(configDoc: any, configDir: string): ObjectFrontendConfig {
  const docPageList = Array.isArray(configDoc.docEntry?.docPageList) ? configDoc.docEntry.docPageList : [];
  const assetFolderByAlias = new Map<string, string>();
  for (const docPage of assetConfigGet(configDoc, configDir)?.docPageList ?? []) assetFolderByAlias.set(docPage.alias, docPage.folderDefault);
  return objectFrontendConfigOfDocPageListGet(
    docPageList, configDir, assetFolderByAlias, typeDeclaredConfigOfDocGet(docPageList, configDoc.docEntry?.packageList ?? [], configDir).typeList,
    assetStorageConfigGet(configDoc, configDir),
  );
}

// the storage points of the page: the built-in ones, the workspace's and those of its doc pages
// (doc_page_impl_asset_storage.md#declaring-storage-points)
function assetStorageConfigGet(configDoc: any, configDir: string): AssetStorageConfig {
  const docPageList = Array.isArray(configDoc.docEntry?.docPageList) ? configDoc.docEntry.docPageList : [];
  return assetStorageConfigRead({
    docPageInputList: docPageList, workspaceFile: configDoc.docEntry?.assetStorageWorkspaceFile, configDir,
    typeDeclared: configDoc.docEntry?.storageTypeDeclared,
  });
}

// the types the doc pages, their objects and the packages declare (doc_page_impl_type.md#declaring-a-type)
function typeDeclaredConfigOfDocGet(docPageList: any[], packageList: any[], configDir: string): TypeDeclaredConfig {
  const inputList = docPageList.map((docPage: any) => ({ ...docPage, typeFileOfObjectList: objectFrontendTypeFileListGet(docPage) }));
  return typeDeclaredConfigGet(inputList, packageList, configDir);
}

function assetConfigGet(configDoc: any, configDir: string): AssetStoreConfig | undefined {
  const docPageList = configDoc.docEntry?.docPageList;
  if (!Array.isArray(docPageList)) return undefined;
  const storage = assetStorageConfigGet(configDoc, configDir);
  const docPageInputList = docPageList.map((docPage: any) => ({ ...docPage, folderOwnedList: objectFrontendFolderOwnedListGet(docPage, storage) }));
  const assetConfig = assetConfigOfDocPageListGet(docPageInputList, sourceRootAbsPathByPathGet(configDoc, configDir), configDir);
  assetConfig.isFolderLazy = folderManagedIsLazyGet(configDoc);
  assetConfig.storage = storage;
  return assetConfig.docPageList.length > 0 ? assetConfig : undefined;
}

// config "folderManaged" (doc_page_impl_dir.md#managed-folders-made-when-first-used):
//   folderManaged:
//     isLazy: true     default: a managed folder (asset, component, service
//                      folders of a doc page) is made by the first item written
//                      to it, never empty; false: the development server makes
//                      the missing ones of every doc page it loads
export function folderManagedIsLazyGet(configDoc: any, configFile = 'config.yaml'): boolean {
  const section = configDoc?.folderManaged;
  if (section === undefined || section === null) return true;
  if (typeof section !== 'object' || Array.isArray(section) || Object.keys(section).some((key) => key !== 'isLazy')
    || (section.isLazy !== undefined && typeof section.isLazy !== 'boolean')) {
    throw new Error(`[doc-source] config "folderManaged" is { isLazy: true | false } (a yaml boolean): ${configFile}`);
  }
  return section.isLazy !== false;
}

// the managed folders of the doc pages the page loads, absolute, existing or
// not: their asset folders, component folders and service folders (never a
// package's, nor the plain folders of the backend config)
export function folderManagedListGet(configDoc: any, configDir: string): string[] {
  const docPageList = Array.isArray(configDoc.docEntry?.docPageList) ? configDoc.docEntry.docPageList : [];
  const result = new Set<string>();
  for (const folder of assetConfigGet(configDoc, configDir)?.folderList ?? []) result.add(folder.pathAbs);
  for (const folder of objectFrontendConfigGet(configDoc, configDir).folderList) result.add(folder);
  for (const docPage of compConfigGet(configDoc).docPageList) {
    if (docPage.kind === 'docPage') for (const folder of docPage.folderList) result.add(folder);
  }
  for (const docPage of serviceConfigOfDocPageListGet(docPageList).docPageList) {
    for (const folder of docPage.folderList) result.add(folder.pathAbs);
  }
  return [...result];
}

// with folderManaged.isLazy off, the missing managed folders are made (on
// the development server, at every configuration load); the folders made
export function folderManagedEnsure(configDoc: any, configDir: string): string[] {
  if (folderManagedIsLazyGet(configDoc)) return [];
  const madeList: string[] = [];
  for (const folder of folderManagedListGet(configDoc, configDir)) {
    if (fs.existsSync(folder)) continue;
    try {
      fs.mkdirSync(folder, { recursive: true });
      madeList.push(folder);
    } catch (error: any) {
      console.warn(`[doc-source] the managed folder ${folder} could not be made: ${String(error?.message ?? error)}`);
    }
  }
  return madeList;
}

// the local store as the configuration file and the doc pages it reaches
// describe it now (for a tool or a test that has no plugin instance)
export function docAssetConfigLoad(configFile: string): AssetStoreConfig | undefined {
  return assetConfigGet(loadConfigDoc(configFile), path.dirname(configFile));
}

// the full path of a root (~docPageAlias:rootAlias) -> its folder, from the source rules
function sourceRootAbsPathByPathGet(configDoc: any, configDir: string): Map<string, string> {
  const rootAbsPathByPath = new Map<string, string>();
  for (const root of sourceRootListGet(configDoc, configDir)) {
    if (!rootAbsPathByPath.has(root.rootPath)) rootAbsPathByPath.set(root.rootPath, root.rootAbsPath);
  }
  return rootAbsPathByPath;
}

// a file of the asset service layer: an asset store config file of a doc
// page (and the backup / temporary file written beside it), or anything
// inside one of its folders
function assetPathIs(assetConfig: AssetStoreConfig, filePath: string): boolean {
  const isConfigFile = assetConfig.docPageList.some(({ configFile }) => (
    filePath === configFile || filePath === `${configFile}.bak` || filePath === `${configFile}.tmp`
  ));
  if (isConfigFile) return true;
  return assetConfig.folderList.some((folder) => pathIsInside(filePath, folder.pathAbs));
}

// the object a file of a store folder belongs to: walking down the path,
// the first folder named {itemId}(--{name}) that holds item.yaml (or the
// last folder of the path, for the item.yaml being written or removed)
function assetItemIdOfPathGet(folderAbs: string, filePath: string): string {
  const partList = path.relative(folderAbs, filePath).split(path.sep);
  for (let index = 0; index < partList.length - 1; index++) {
    const itemId = itemIdFromDirName(partList[index]);
    if (!itemId) continue;
    const dirAbs = path.join(folderAbs, ...partList.slice(0, index + 1));
    const isObjectFile = index === partList.length - 2 && partList[partList.length - 1].startsWith(ASSET_ITEM_META_NAME);
    if (isObjectFile || fs.existsSync(path.join(dirAbs, ASSET_ITEM_META_NAME))) return itemId;
  }
  return '';
}

function pathIsInside(filePath: string, folder: string): boolean {
  const relative = path.relative(folder, filePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

// a rule whose "pattern" is a glob over source paths, written in its doc
// page in the local form: the glob in the full form of that doc page
function ruleWithFullPattern(rule: any): any {
  const isByPath = rule?.action === 'removeByPath' || rule?.action === 'addTagByPath' || rule?.action === 'setConfigByPath';
  if (!isByPath || typeof rule.pattern !== 'string') return rule;
  return { ...rule, pattern: sourcePathPatternFullGet(rule.pattern, rule.docPageAlias ?? '') };
}

// the root an add rule declares. an addFolder rule must say how it collects
// (collect: recursive | direct | referenced); a file of addFile is a
// document. rootAbsPathByPath remembers the folder of every root (by its
// full path ~docPageAlias:rootAlias) seen so far: the first rule with an
// alias fixes it (for addFile, the folder of the file), a later rule with
// the same alias must name a folder inside it. a rule read without the
// loader (a test, a host) may still write "rootId" for its alias.
function sourceRootOfRule(rule: any, configDir: string, rootAbsPathByPath: Map<string, string>): SourceRoot {
  const absPath = path.resolve(configDir, rule.path);
  const kind = rule.action === 'addFile' ? 'file' : rule.action === 'addManaged' ? 'managed' : 'folder';
  const rootAlias: string = String(rule.alias ?? rule.rootId ?? path.basename(kind === 'file' ? path.dirname(absPath) : absPath));
  const docPageAlias: string = String(rule.docPageAlias ?? '');
  const rootPath = sourcePathBuild(rootAlias, '', docPageAlias);
  let collect: SourceCollectMode = kind === 'managed' ? 'recursive' : 'direct';
  if (kind === 'folder') {
    if (!sourceCollectModeList.includes(rule.collect)) {
      throw new Error(
        `[doc-source] addFolder "${rule.path}": "collect" must be one of ${sourceCollectModeList.join(', ')}`
        + ` (got ${JSON.stringify(rule.collect)})`,
      );
    }
    collect = rule.collect;
  }
  const rootAbsPathOwn = kind === 'file' ? path.dirname(absPath) : absPath;
  const rootAbsPath = rootAbsPathByPath.get(rootPath) ?? rootAbsPathOwn;
  if (!pathIsInside(rootAbsPathOwn, rootAbsPath)) {
    throw new Error(
      `[doc-source] ${rule.action} "${rule.path}": the root ${rootPath} is the folder ${rootAbsPath};`
      + ' a later rule with the same alias must name a path inside it',
    );
  }
  rootAbsPathByPath.set(rootPath, rootAbsPath);
  return { docPageAlias, rootAlias, rootPath, absPath, rootAbsPath, kind, collect };
}

// the roots of every add rule, in rule order
export function sourceRootListGet(configDoc: any, configDir: string): SourceRoot[] {
  const rootAbsPathByPath = new Map<string, string>();
  return (configDoc.source as any[])
    .filter((rule) => rule.action === 'addFolder' || rule.action === 'addFile' || rule.action === 'addManaged')
    .map((rule) => sourceRootOfRule(rule, configDir, rootAbsPathByPath));
}

// the folders of the source: for every addFolder rule its folder, and for a
// recursive or referenced rule every folder below it. removeByPath rules
// remove the folders they cover (a pattern "~root/sub/**" removes what is
// inside ~root/sub and the folder itself).
export function scanSourceDirs(configDoc: any, configDir: string): DirEntry[] {
  const dirByPath = new Map<string, DirEntry>();
  const rootAbsPathByPath = new Map<string, string>();
  for (const ruleRead of configDoc.source as any[]) {
    const rule = ruleWithFullPattern(ruleRead);
    if (rule.action === 'addManaged') {
      // the folders of a virtual root: those its documents are in, and those it keeps
      const root = sourceRootOfRule(rule, configDir, rootAbsPathByPath);
      const rootManaged = docManagedRootOfRuleRead(rule, configDir);
      if (!rootManaged) continue;
      for (const relPath of docManagedDirRelPathListGet(rootManaged, docManagedDocListRead(rootManaged))) {
        const internalPath = sourcePathBuild(root.rootAlias, relPath, root.docPageAlias);
        dirByPath.set(internalPath, {
          docPageAlias: root.docPageAlias, rootAlias: root.rootAlias, relPath, absPath: rootManaged.dirAbs, internalPath, collect: 'recursive', managed: { rootDir: rootManaged.dirAbs },
        });
      }
    } else if (rule.action === 'addFolder' || rule.action === 'addFile') {
      const root = sourceRootOfRule(rule, configDir, rootAbsPathByPath);
      if (root.kind === 'file' || !fs.existsSync(root.absPath)) continue;
      const dirAbsList = root.collect === 'direct' ? [root.absPath] : [root.absPath, ...walkDirs(root.absPath, excludeMatcherOfRule(rule))];
      for (const dirAbs of dirAbsList) {
        const relPath = path.relative(root.rootAbsPath, dirAbs).split(path.sep).join('/');
        const internalPath = sourcePathBuild(root.rootAlias, relPath, root.docPageAlias);
        dirByPath.set(internalPath, { docPageAlias: root.docPageAlias, rootAlias: root.rootAlias, relPath, absPath: dirAbs, internalPath, collect: root.collect });
      }
    } else if (rule.action === 'removeByPath') {
      const regex = globToRegex(rule.pattern);
      for (const dir of [...dirByPath.values()]) {
        if (regex.test(dir.internalPath) || regex.test(`${dir.internalPath}/`)) dirByPath.delete(dir.internalPath);
      }
    }
  }
  const sourceExclude = sourceExcludeGet(configDoc, configDir);
  return [...dirByPath.values()].filter((dir) => dir.managed !== undefined || !sourceExcludePathIs(sourceExclude, dir.absPath));
}

function makeEntry(docPageAlias: string, rootAlias: string, relPath: string, absPath: string, collect: SourceCollectMode): FileEntry {
  const relSlash = relPath.split(path.sep).join('/');
  const name = path.basename(absPath);
  return {
    docPageAlias,
    rootAlias,
    relPath: relSlash,
    name,
    ext: path.extname(name).slice(1).toLowerCase(),
    absPath,
    internalPath: sourcePathBuild(rootAlias, relSlash, docPageAlias),
    collect,
  };
}

// the metadata folder of a doc page (doc_page_impl_dir.md) is never source
const dirNameSkipSet = new Set(['.git', 'node_modules', DOC_PAGE_META_DIR_NAME]);

// the "exclude" patterns of an addFolder rule (doc-source-exclude.ts), or
// undefined without any
function excludeMatcherOfRule(rule: any): ExcludeMatcher | undefined {
  return Array.isArray(rule.exclude) && rule.exclude.length > 0 ? excludeMatcherBuild(rule.exclude) : undefined;
}

// the files below dirAbs. an excluded folder is not entered, so nothing
// inside it can be collected again (as in git); relDir is the path of
// dirAbs from the rule's folder
function walkFiles(dirAbs: string, isRecursive: boolean, exclude?: ExcludeMatcher, relDir = ''): string[] {
  const result: string[] = [];
  for (const item of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (dirNameSkipSet.has(item.name)) continue;
    const itemAbs = path.join(dirAbs, item.name);
    const relPath = relDir === '' ? item.name : `${relDir}/${item.name}`;
    if (item.isDirectory()) {
      if (!isRecursive || exclude?.isExcluded(relPath, true)) continue;
      result.push(...walkFiles(itemAbs, true, exclude, relPath));
    } else if (item.isFile()) {
      // the backup of a file deleted from the page (doc-source-file.ts)
      if (sourceFileBackupNameIs(item.name)) continue;
      if (!exclude?.isExcluded(relPath, false)) result.push(itemAbs);
    }
  }
  return result;
}

function walkDirs(dirAbs: string, exclude?: ExcludeMatcher, relDir = ''): string[] {
  const result: string[] = [];
  for (const item of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (!item.isDirectory() || dirNameSkipSet.has(item.name)) continue;
    const relPath = relDir === '' ? item.name : `${relDir}/${item.name}`;
    if (exclude?.isExcluded(relPath, true)) continue;
    const itemAbs = path.join(dirAbs, item.name);
    result.push(itemAbs, ...walkDirs(itemAbs, exclude, relPath));
  }
  return result;
}

// supports **, *, ? ; matches against full string
function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0001')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/\u0001/g, '.*');
  return new RegExp(`^${escaped}$`);
}

// Optional deployment optimization: retain only the files the side panel
// navigates to, plus every file they statically reach.
//
// roots: side-panel `doc` items and source folders (after side-panel
// exclusions), and the content of inline items. each retained .md/.mdx file is
// scanned by doc-source-dependency.ts; reached documents are scanned in turn,
// other files are retained without parsing. the side panel itself stays
// navigation only. a file collected as "referenced" is never a root: it is
// retained when a document reaches it or an asset version depends on it
// (assetDependencyPathList, the source paths of every version's
// dependencies; doc_page_impl_asset.md#dependencies).
//
// a recognized local target that cannot be resolved is reported, never
// silently dropped. the manifest keeps the order of source rules.
//
// `sourceDependencies` on a side-panel item is the former manual list; it is
// still read, with a deprecation warning, and merged with the discovered files.
//
// textExpand(text): the document text as scanned; asset reference blocks are
// expanded to the data they stand for, so their dependencies are found too.
export function pruneSourceToSidePanel(
  configDoc: any,
  entries: FileEntry[],
  collectByCompId: Record<string, DocSourceDependencyCollect> = {},
  textExpand: (text: string) => string = (text) => text,
  assetDependencyPathList: string[] = [],
): FileEntry[] {
  const sourceIndex = sourceIndexBuild(entries);
  const pathsRetained = new Set<string>();
  const docQueue: FileEntry[] = [];
  const entryRetain = (entry: FileEntry) => {
    if (pathsRetained.has(entry.internalPath)) return;
    pathsRetained.add(entry.internalPath);
    if (entry.ext === 'md' || entry.ext === 'mdx') docQueue.push(entry);
  };
  for (const dependencyPath of assetDependencyPathList) {
    const { entryList } = docTargetResolve(dependencyPath, '', sourceIndex) as { entryList: FileEntry[] };
    if (entryList.length === 0) {
      console.warn(`[doc-source] asset dependency "${dependencyPath}" is not in the collected source; nothing was retained for it.`);
    }
    for (const entry of entryList) entryRetain(entry);
  }
  const collected = (
    result: { dependencyList: DocSourceDependency[]; warningList: string[] },
    sourceLabel: string,
  ) => {
    for (const warning of result.warningList) console.warn(`[doc-source] ${warning}`);
    for (const dependency of result.dependencyList) {
      for (const entry of dependencyEntryListGet(dependency, sourceIndex, sourceLabel)) entryRetain(entry);
    }
  };

  const visit = (nodes: any[]) => {
    for (const node of nodes) {
      if (node?.doc !== undefined) {
        for (const entry of resolveSourceReference(String(node.doc), node.docPageAlias, sourceIndex)) entryRetain(entry);
      }
      if (node?.sourceFolder !== undefined || node?.sourceRoot !== undefined) {
        for (const entry of sourceFolderEntryListGet(node, entries)) entryRetain(entry);
      }
      if (node?.inline !== undefined) {
        const inline = typeof node.inline === 'string' ? { content: node.inline } : node.inline;
        const sourceLabel = `side-panel inline item "${node.id ?? textLocalizedGet(node.text).text}"`;
        collected(
          docSourceDependenciesCollect(
            String(inline?.content ?? ''),
            { internalPath: '', ext: inline?.format === 'md' ? 'md' : 'mdx' },
            configDoc,
            collectByCompId,
          ),
          sourceLabel,
        );
      }
      if (Array.isArray(node?.sourceDependencies)) {
        console.warn(
          `[doc-source] side-panel item "${node.id ?? node.doc ?? ''}": sourceDependencies is deprecated.`
          + ' Files referenced by retained documents are now discovered automatically; remove the list.',
        );
        for (const reference of node.sourceDependencies.map(String)) {
          const entryList = resolveSourceReference(reference, node.docPageAlias, sourceIndex);
          if (entryList.length === 0) {
            console.warn(`[doc-source] sourceDependencies entry not in the collected source: ${reference}`);
          }
          for (const entry of entryList) entryRetain(entry);
        }
      }
      if (Array.isArray(node?.children)) visit(node.children);
    }
  };
  visit(Array.isArray(configDoc.sidePanel?.tree) ? configDoc.sidePanel.tree : []);

  while (docQueue.length > 0) {
    const entry = docQueue.shift()!;
    const text = textExpand(sourceEntryTextRead(entry));
    collected(docSourceDependenciesCollect(text, entry, configDoc, collectByCompId), entry.internalPath);
  }
  return entries.filter((entry) => pathsRetained.has(entry.internalPath));
}

// same rules as at runtime: documents and assets through docTargetResolve
// (DocSourceStore.resolveLink), source targets as source paths (SourceLink),
// local to the document that names them. every match is retained: a build
// cannot know which the reader will pick.
function dependencyEntryListGet(
  dependency: DocSourceDependency,
  sourceIndex: any,
  sourceLabel: string,
): FileEntry[] {
  const declared = `${sourceLabel}: ${dependency.construct} "${dependency.target}"`;
  if (dependency.kind === 'source') {
    const entryList = sourcePathIsRooted(dependency.target)
      ? (docTargetResolve(dependency.target, dependency.sourcePath, sourceIndex, { isLocalFirst: false }) as { entryList: FileEntry[] }).entryList
      : [];
    if (entryList.length === 0) {
      console.warn(
        `[doc-source] ${declared} is not a source path (~root/... or ~page:root/...) of the collected source;`
        + ' nothing was retained for it.',
      );
    }
    return entryList;
  }
  const { entryList } = docTargetResolve(dependency.target, dependency.sourcePath, sourceIndex, { isLocalFirst: false }) as {
    entryList: FileEntry[];
  };
  if (entryList.length === 0 && dependency.kind === 'document') {
    console.warn(`[doc-source] ${declared} is not in the collected source; nothing was retained for it.`);
  }
  if (entryList.length > 1) {
    console.warn(
      `[doc-source] ${declared} matches ${entryList.length} files; all are retained: `
      + entryList.map((entry) => entry.internalPath).join(', '),
    );
  }
  return entryList;
}

// matches page-tree.js convertSourceFolder: the pages of a source folder
// (the loader wrote it in the full form of the node's doc page); files
// collected for reference only are not pages
function sourceFolderEntryListGet(node: any, entries: FileEntry[]): FileEntry[] {
  const pathFolder = node.sourceFolder !== undefined
    ? sourcePathFullGet(sourcePathNormalize(String(node.sourceFolder)), node.docPageAlias ?? '')
    : sourcePathBuild(String(node.sourceRoot), '', node.docPageAlias ?? '');
  if (!sourcePathIsRooted(pathFolder)) return [];
  return entries.filter((entry) => entry.collect !== 'referenced' && sourcePathIsInside(entry.internalPath, pathFolder));
}

// matches page-tree.js resolveDocEntries: the item's doc page first, every
// match otherwise (the page shows them as candidates; a build keeps them)
function resolveSourceReference(reference: string, docPageAlias: string | undefined, sourceIndex: any): FileEntry[] {
  const { entryList } = docTargetResolve(reference.replace(/^\.\//, ''), '', sourceIndex, { docPageAlias: docPageAlias ?? '' }) as { entryList: FileEntry[] };
  return entryList;
}

// ---------- module generation ----------

// the manifest entry of one file without its loader: what the initial module
// and every later "doc-source-change" event carry. the content hash lets the
// page keep its caches for files that did not change; title, tags and
// config travel with it so that a text-only event cannot leave them stale.
export function fileMetadataBuild(entry: FileEntry) {
  const content = sourceEntryBytesRead(entry);
  const text = entry.ext === 'md' || entry.ext === 'mdx' ? content.toString('utf-8') : '';
  return {
    // a managed document: what the page shows of it (its root a virtual one, its mode and form)
    ...(entry.managed ? { managed: docManagedInfoBuild(entry.managed, entry.rootAlias) } : {}),
    docPageAlias: entry.docPageAlias,
    rootAlias: entry.rootAlias,
    relPath: entry.relPath,
    name: entry.name,
    ext: entry.ext,
    title: extractTitle(entry, text),
    internalPath: entry.internalPath,
    collect: entry.collect,
    contentHash: textContentHashGet(content),
    tagList: entry.tagList ?? [],
    configSource: entry.configSource ?? {},
    configFrontmatter: configFrontmatterRead(text, entry.absPath) ?? {},
  };
}

export function dirMetadataBuild(dir: DirEntry) {
  return {
    docPageAlias: dir.docPageAlias,
    rootAlias: dir.rootAlias,
    relPath: dir.relPath,
    internalPath: dir.internalPath,
    collect: dir.collect,
    ...(dir.managed ? { isManaged: true } : {}),
  };
}

function textContentHashGet(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

// the code of fileUrlByPath: one constant per file, its url; the table maps
// every key (a reference without its leading ./) to the constant of its file.
// a key two files claim keeps the file listed later, as one table built key
// by key would
export function fileUrlByPathCodeBuild(attachmentList: DocAttachmentResolved[], urlGet: (absPath: string) => string): string[] {
  const lines: string[] = [];
  const indexByKey = new Map<string, number>();
  attachmentList.forEach((attachment, index) => {
    lines.push(`const docAttachmentUrl${index} = ${JSON.stringify(urlGet(attachment.absPath))};`);
    for (const reference of attachment.referenceList) indexByKey.set(reference.replace(/^\.\//, ''), index);
  });
  const entryList = [...indexByKey].map(([key, index]) => `  ${JSON.stringify(key)}: docAttachmentUrl${index},`);
  lines.push(entryList.length ? `export const fileUrlByPath = {\n${entryList.join('\n')}\n};` : 'export const fileUrlByPath = {};');
  return lines;
}

export function generateModuleCode(
  configDoc: any,
  fileEntries: FileEntry[],
  dirEntries: DirEntry[],
  attachmentList: DocAttachmentResolved[],
  isBuild: boolean,
  services: {
    docSourceEndpoint: string;
    docEditEndpoint: string;
    docAssetEndpoint: string;
    docServiceEndpoint?: string;
    docApiEndpoint?: string;
    docPdfEndpoint?: string;
    assetSnapshot: AssetSnapshot | null;
    moduleId: string;
    compMountList?: CompMount[];
    // the page drivers of the storage types and the auth kinds of the packages: modules the page
    // imports like the components (doc_page_impl_package.md#what-a-package-brings)
    storagePageDriverList?: { typeId: string; entryFile: string; export: string }[];
    authKindList?: AuthKindDeclared[];
    // the drivers of the service backend types of the packages (doc-service-backend-config.ts)
    serviceBackendTypeList?: ServiceBackendTypeDeclared[];
    linkIndex?: DocLinkIndex;
  },
): string {
  const lines: string[] = [];
  // the components of the doc pages: every module a manifest names is a
  // static import (bundled by a build, hot-replaced by vite in development),
  // and the mounts carry their module (doc_page_impl_mdx_comp.md#components-of-a-doc-page)
  const compMountList = services.compMountList ?? [];
  const moduleNameByEntryFile = new Map<string, string>();
  for (const mount of compMountList) {
    if (moduleNameByEntryFile.has(mount.entryFile)) continue;
    const moduleName = `docCompModule${moduleNameByEntryFile.size}`;
    moduleNameByEntryFile.set(mount.entryFile, moduleName);
    lines.push(`import * as ${moduleName} from ${JSON.stringify(normalizeSlashPath(mount.entryFile))};`);
  }
  // the page drivers of the storage types and the auth kinds: static imports too, each handed to
  // the page with what its declaration says
  const moduleNameExtraByEntryFile = new Map<string, string>();
  const moduleNameExtraGet = (entryFile: string): string => {
    if (!moduleNameExtraByEntryFile.has(entryFile)) {
      const moduleName = `docExtraModule${moduleNameExtraByEntryFile.size}`;
      moduleNameExtraByEntryFile.set(entryFile, moduleName);
      lines.push(`import * as ${moduleName} from ${JSON.stringify(normalizeSlashPath(entryFile))};`);
    }
    return moduleNameExtraByEntryFile.get(entryFile)!;
  };
  const storagePageDriverCodeList = (services.storagePageDriverList ?? []).map((one) => (
    `  { typeId: ${JSON.stringify(one.typeId)}, driverCreate: ${moduleNameExtraGet(one.entryFile)}[${JSON.stringify(one.export)}] },`
  ));
  const authKindCodeList = (services.authKindList ?? []).map((one) => (
    `  { id: ${JSON.stringify(one.id)}, label: ${JSON.stringify(one.label)}, description: ${JSON.stringify(one.description)}, typeId: ${JSON.stringify(one.typeId)}, kind: ${moduleNameExtraGet(one.entryFile)}[${JSON.stringify(one.export)}] },`
  ));
  const serviceBackendTypeCodeList = (services.serviceBackendTypeList ?? []).map((one) => (
    `  { id: ${JSON.stringify(one.id)}, label: ${JSON.stringify(one.label)}, description: ${JSON.stringify(one.description)}, driver: ${moduleNameExtraGet(one.entryFile)}[${JSON.stringify(one.export)}] },`
  ));
  lines.push(`export let configDoc = ${JSON.stringify(configDoc)};`);
  lines.push('export const docStoragePageDriverList = [', ...storagePageDriverCodeList, '];');
  lines.push('export const docAuthKindList = [', ...authKindCodeList, '];');
  lines.push('export const docServiceBackendTypeList = [', ...serviceBackendTypeCodeList, '];');
  lines.push('export const docCompMountList = [');
  for (const mount of compMountList) {
    const { manifestFile: _manifestFile, dependencyCollect: _dependencyCollect, ...mountData } = mount;
    lines.push(`  { ...${JSON.stringify({ ...mountData, entryFile: normalizeSlashPath(mount.entryFile) })}, module: ${moduleNameByEntryFile.get(mount.entryFile)} },`);
  }
  lines.push('];');
  // the environment the page runs in (doc_page_impl.md#the-environment)
  lines.push(`export const docEnv = ${JSON.stringify({ kind: isBuild ? 'staticBuild' : 'viteDevServer' })};`);
  lines.push(`export const docSourceEndpoint = ${JSON.stringify(services.docSourceEndpoint)};`);
  lines.push(`export const docEditEndpoint = ${JSON.stringify(services.docEditEndpoint)};`);
  lines.push(`export const docAssetEndpoint = ${JSON.stringify(services.docAssetEndpoint)};`);
  lines.push(`export const docServiceEndpoint = ${JSON.stringify(services.docServiceEndpoint ?? '')};`);
  lines.push(`export const docApiEndpoint = ${JSON.stringify(services.docApiEndpoint ?? '')};`);
  lines.push(`export const docPdfEndpoint = ${JSON.stringify(services.docPdfEndpoint ?? '')};`);
  lines.push(`export const assetSnapshot = ${JSON.stringify(services.assetSnapshot)};`);
  // the bytes of the files components name: a build inlines them as data
  // urls, keyed by source path and by the spelling the reference used; in
  // development the page reads them through the source api instead, and the
  // table only covers files found outside the collected source. each url is
  // written once and every key of its file names it: a file has two keys
  // at least, and a data url repeated per key would carry its bytes as often
  lines.push(...fileUrlByPathCodeBuild(attachmentList, (absPath) => (isBuild
    ? attachmentDataUrlGet(absPath)
    : `/@fs/${normalizeSlashPath(absPath)}`)));
  if (!isBuild) {
    // development: the text of a file is read over http, never imported
    lines.push('async function sourceTextLoad(path) {');
    lines.push(`  const response = await fetch(${JSON.stringify(services.docSourceEndpoint)} + '/file?path=' + encodeURIComponent(path), { cache: 'no-store' });`);
    // a failure of the source api is { code, message, data }; the text of a file is the file itself
    lines.push('  if (!response.ok) {');
    lines.push('    const answer = await response.json().catch(() => undefined);');
    lines.push("    throw new Error(answer?.message || 'the source api answered ' + response.status);");
    lines.push('  }');
    lines.push('  return response.text();');
    lines.push('}');
  }
  lines.push('export let fileManifest = [');
  for (const e of fileEntries) {
    // build: one lazy ?raw import per document, a literal specifier so the
    // bundler finds it. a binary file (an image) has no text to load: its
    // bytes are reached through fileUrlByPath.
    let load: string;
    if (!isBuild) load = `() => sourceTextLoad(${JSON.stringify(e.internalPath)})`;
    // a managed document has no file to import: its text is a module of its own, built from its
    // root (resolveId / load of the plugin), split from the rest as a ?raw import is
    else if (e.managed) load = `() => import(${JSON.stringify(`${DOC_MANAGED_TEXT_MODULE_PREFIX}${encodeURIComponent(e.internalPath)}`)}).then((m) => m.default)`;
    else if (attachmentExtIsBinary(e.ext)) load = `() => Promise.reject(new Error(${JSON.stringify(`${e.internalPath} is not a text file`)}))`;
    else load = `() => import(${JSON.stringify(`${e.absPath}?raw`)}).then((m) => m.default)`;
    lines.push(`  { ...${JSON.stringify(fileMetadataBuild(e))}, load: ${load} },`);
  }
  lines.push('];');
  lines.push(`export let dirManifest = ${JSON.stringify(dirEntries.map(dirMetadataBuild))};`);
  // the link index of the workspace (doc-link-index.ts): the references every
  // document writes, from which the page lists the backlinks of a document
  lines.push(`export let docLinkIndex = ${JSON.stringify(services.linkIndex ?? null)};`);
  if (!isBuild) {
    // the listeners and the latest source data survive a replacement of
    // this module (hot.data), so subscriptions a host keeps stay valid and
    // a subscriber added later gets the current data at once
    lines.push('const listenersDocSource = import.meta.hot?.data.listenersDocSource ?? new Set();');
    lines.push('const listenersDocAsset = import.meta.hot?.data.listenersDocAsset ?? new Set();');
    lines.push('const sourceState = import.meta.hot?.data.sourceState ?? {};');
    lines.push('export function subscribeDocSource(listener) {');
    lines.push('  listenersDocSource.add(listener);');
    lines.push('  if (sourceState.current) listener(sourceState.current);');
    lines.push('  return () => listenersDocSource.delete(listener);');
    lines.push('}');
    lines.push('export function subscribeDocAsset(listener) { listenersDocAsset.add(listener); return () => listenersDocAsset.delete(listener); }');
    // the development server stopped (or came back): vite's client reports
    // its socket; the page turns view-only meanwhile (DocEnvStore)
    lines.push('const listenersDocServer = import.meta.hot?.data.listenersDocServer ?? new Set();');
    lines.push('export function subscribeDocServer(listener) { listenersDocServer.add(listener); return () => listenersDocServer.delete(listener); }');
    // the remote api (doc-api-server.ts): the server forwards a request over
    // the HMR socket, the page answers through it (DocApiStore)
    lines.push('const listenersDocApi = import.meta.hot?.data.listenersDocApi ?? new Set();');
    lines.push('export function subscribeDocApi(listener) { listenersDocApi.add(listener); return () => listenersDocApi.delete(listener); }');
    lines.push('export function docApiSend(event, data) { import.meta.hot?.send(event, data); }');
    lines.push('if (import.meta.hot) {');
    lines.push("  import.meta.hot.on('vite:ws:disconnect', () => { for (const listener of listenersDocServer) listener({ isConnected: false }); });");
    lines.push("  import.meta.hot.on('vite:ws:connect', () => { for (const listener of listenersDocServer) listener({ isConnected: true }); });");
    // a collected file changed: the new manifest metadata arrives as data;
    // the text of a changed file is fetched when the page needs it
    lines.push("  import.meta.hot.on('doc-source-change', (dataNext) => {");
    lines.push(`    if (dataNext.moduleId !== ${JSON.stringify(services.moduleId)}) return;`);
    lines.push('    configDoc = dataNext.configDoc;');
    lines.push('    fileManifest = dataNext.fileManifest.map((entry) => ({ ...entry, load: () => sourceTextLoad(entry.internalPath) }));');
    lines.push('    dirManifest = dataNext.dirManifest;');
    lines.push('    if (dataNext.linkIndex !== undefined) docLinkIndex = dataNext.linkIndex;');
    lines.push('    sourceState.current = { configDoc, fileManifest, dirManifest, linkIndex: docLinkIndex };');
    lines.push('    for (const listener of listenersDocSource) listener(sourceState.current);');
    lines.push('  });');
    lines.push('  import.meta.hot.dispose((data) => {');
    lines.push('    data.listenersDocSource = listenersDocSource;');
    lines.push('    data.listenersDocAsset = listenersDocAsset;');
    lines.push('    data.listenersDocServer = listenersDocServer;');
    lines.push('    data.listenersDocApi = listenersDocApi;');
    lines.push('    data.sourceState = sourceState;');
    lines.push('  });');
    // the module itself was replaced (a genuine regeneration, not a content save)
    lines.push('  import.meta.hot.accept((moduleNext) => {');
    lines.push('    if (!moduleNext) return;');
    lines.push('    const dataNext = { configDoc: moduleNext.configDoc, fileManifest: moduleNext.fileManifest, dirManifest: moduleNext.dirManifest, linkIndex: moduleNext.docLinkIndex };');
    lines.push('    sourceState.current = dataNext;');
    lines.push('    for (const listener of listenersDocSource) listener(dataNext);');
    lines.push('  });');
    // the asset service layer changed on disk: listeners get { itemId, isStoreChanged }
    lines.push("  import.meta.hot.on('doc-asset-change', (dataChange) => {");
    lines.push('    for (const listener of listenersDocAsset) listener(dataChange);');
    lines.push('  });');
    lines.push("  import.meta.hot.on('doc-api-request', (request) => {");
    lines.push('    for (const listener of listenersDocApi) listener(request);');
    lines.push('  });');
    lines.push('}');
  } else {
    lines.push('export function subscribeDocSource() { return () => {}; }');
    lines.push('export function subscribeDocAsset() { return () => {}; }');
    lines.push('export function subscribeDocServer() { return () => {}; }');
    lines.push('export function subscribeDocApi() { return () => {}; }');
    lines.push('export function docApiSend() {}');
  }
  return lines.join('\n');
}

function extractTitle(entry: FileEntry, text: string): string {
  if (entry.ext !== 'md' && entry.ext !== 'mdx') return entry.name;
  const matchFrontmatter = /^---\r?\n[\s\S]*?\btitle:\s*["']?([^"'\r\n]+)["']?\r?\n[\s\S]*?---/.exec(text);
  if (matchFrontmatter) return matchFrontmatter[1].trim();
  const heading = firstLevelOneHeadingGet(text);
  if (heading) return heading;
  return entry.name;
}

function firstLevelOneHeadingGet(text: string): string {
  let fenceCharacter = '';
  let fenceLength = 0;
  for (const line of text.split(/\r?\n/)) {
    const matchFence = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (matchFence) {
      const marker = matchFence[1];
      if (!fenceCharacter) {
        fenceCharacter = marker[0];
        fenceLength = marker.length;
      } else if (marker[0] === fenceCharacter && marker.length >= fenceLength) {
        fenceCharacter = '';
        fenceLength = 0;
      }
      continue;
    }
    if (fenceCharacter) continue;
    const matchHeading = /^ {0,3}#\s+(.+?)\s*$/.exec(line);
    if (matchHeading) return matchHeading[1].replace(/\s+#+\s*$/, '').trim();
  }
  return '';
}

function normalizeSlashPath(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

// "/__doc-edit", or "/base/__doc-edit" when vite serves below a base path
function endpointBuild(base: string | undefined, endpointName: string): string {
  const baseNormalized = String(base ?? '/').replace(/\/+$/, '');
  const basePath = baseNormalized.startsWith('/') || baseNormalized === '' ? baseNormalized : '';
  return `${basePath}/${endpointName}`;
}

// the yaml files a move may have to rewrite (doc-relocate.ts): the side panels and entries the
// configuration loads, and the workspace file, each with the doc page its local paths belong to
function relocateYamlFileListGet(configDoc: any, configDir: string): { file: string; docPageAlias: string; dirPage: string; kind: 'sidePanel' | 'entry' | 'workspace' }[] {
  const docPageList = (configDoc.docEntry?.docPageList ?? []) as any[];
  const entryFileSet = new Set(docPageList.map((docPage) => docPage.entryFile));
  const docPageOfFile = (file: string): any => docPageList
    .filter((one) => pathIsInside(file, one.dirPage))
    .sort((a, b) => b.dirPage.length - a.dirPage.length)[0] ?? docPageList[0];
  const fileList: { file: string; docPageAlias: string; dirPage: string; kind: 'sidePanel' | 'entry' | 'workspace' }[] = collectDocYamlFiles(configDoc).map((file) => ({
    file,
    docPageAlias: docPageOfFile(file)?.alias ?? '',
    dirPage: docPageOfFile(file)?.dirPage ?? path.dirname(file),
    kind: entryFileSet.has(file) ? 'entry' as const : 'sidePanel' as const,
  }));
  const workspaceFile = configDoc.workspace?.file ? path.resolve(configDir, configDoc.workspace.file) : '';
  if (workspaceFile) fileList.push({ file: workspaceFile, docPageAlias: docPageList[0]?.alias ?? '', dirPage: path.dirname(path.dirname(workspaceFile)), kind: 'workspace' });
  return fileList;
}

// the configuration files of the page, as loadConfigDoc recorded them: a
// change of one of them regenerates the manifest and reloads the page
function collectPathsConfiguration(configDoc: any): string[] {
  const fileListConfiguration = configDoc.fileListConfiguration;
  return Array.isArray(fileListConfiguration) ? [...fileListConfiguration] : [];
}

// the yaml files of the document the configuration loads: the entry file and
// every file it reaches (included side panels, source and tag files), absolute
function collectDocYamlFiles(configDoc: any): string[] {
  const fileListLoaded = configDoc.docEntry?.fileListLoaded;
  return Array.isArray(fileListLoaded) ? [...fileListLoaded] : [];
}

// the configuration files plus the source folders and files, so that the
// watcher reports additions and removals inside the source
function collectPathsToWatch(configDoc: any, configDir: string): string[] {
  const result = collectPathsConfiguration(configDoc);
  for (const rule of configDoc.source) {
    if (rule.action === 'addFolder') {
      result.push(path.resolve(configDir, rule.path));
    } else if (rule.action === 'addFile') {
      const filePath = path.resolve(configDir, rule.path);
      result.push(fs.existsSync(filePath) ? filePath : path.dirname(filePath));
    }
  }
  // the component folders of the doc pages: a manifest added or removed
  // there changes the mounts (they usually lie inside a root already)
  for (const folder of compFolderListGet(compConfigGet(configDoc))) {
    if (fs.existsSync(folder)) result.push(folder);
  }
  // the metadata folder of every doc page, so that a managed folder made
  // after the server started (its first component written) is seen too
  for (const docPage of Array.isArray(configDoc.docEntry?.docPageList) ? configDoc.docEntry.docPageList : []) {
    const dirMeta = path.dirname(docPage.entryFile);
    if (path.basename(dirMeta) === DOC_PAGE_META_DIR_NAME && fs.existsSync(dirMeta)) result.push(dirMeta);
  }
  // the folders of the virtual roots a doc-managed.yaml names elsewhere (doc_page_impl_doc_managed.md)
  for (const folder of docManagedFolderListOfConfigGet(configDoc)) {
    if (fs.existsSync(folder)) result.push(folder);
  }
  return result;
}

// the folders vite may serve files from: the source roots and the
// component folders of the doc pages (their modules are imported)
function collectSourceRoots(configDoc: any, configDir: string): string[] {
  const result = new Set<string>([configDir]);
  for (const rule of configDoc.source) {
    if (rule.action === 'addFolder') {
      result.add(path.resolve(configDir, rule.path));
    } else if (rule.action === 'addFile') {
      result.add(path.dirname(path.resolve(configDir, rule.path)));
    }
  }
  for (const folder of compFolderListGet(compConfigGet(configDoc))) result.add(folder);
  // a package lying anywhere: its modules import each other beside the manifest
  for (const item of (configDoc.docEntry?.packageList ?? []) as DocPackageLoaded[]) result.add(item.dir);
  return [...result];
}
