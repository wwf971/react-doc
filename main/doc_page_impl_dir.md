<!-- The recommended folder structure of a doc page. Parent document: doc_page_impl.md -->

# The Doc Page Folder

A doc page is self-contained: the documents it shows, the files that describe it (its entry, source rules, side panels, tags, config), the items of its asset store, its own components, and its own service templates and instances can all live in one folder, and that folder is what another doc page includes and what a workspace names ([the workspace](doc_page_impl_source.md#the-workspace)). This document describes the recommended layout of such a folder, of a workspace folder, and of a package folder. It is a convention: the page reads any layout an entry file describes, but a folder laid out this way is found by its folder alone, needs no configuration for its asset, component and service folders, and reads the same everywhere. `react-doc init` creates a folder of each kind laid out this way, and `react-doc dev` serves one ([The command line](doc_page_impl_cli.md)).

The idea is the one of an Obsidian vault. A vault is a plain folder of notes, and everything the application keeps about the vault sits in one hidden folder, `.obsidian/`, beside the notes. A doc page folder keeps its documents as plain files and **everything the page manages for it in `.doc-page/`**: its metadata files, and also the folders of what it carries beyond documents, **code and running things** (components that its documents use, services that its dashboards show) and the items of its asset store, each in a folder of a known name, mounted into the registry of its kind when the doc page is loaded. Opened in a file browser, a doc page folder therefore shows documents and the folders that hold documents, never the folders of the system.

## Layout

```text
my-doc/                          the doc page folder: give this to a workspace file, to config.yaml (docEntry.dir) or to an include
├── guide.md                     documents, in any folders: all that is seen at the top
├── reference/
├── image/                       files the documents use (collected as "referenced")
├── sub-page/                    another doc page, self-contained the same way
│   ├── .doc-page/entry.yaml
│   └── ...
└── .doc-page/                   everything the page manages for the doc page; never part of its source
    ├── entry.yaml               the entry: what makes up the doc page, mostly naming the files below
    ├── source.yaml              source rules (entry: source.file)
    ├── tag.yaml                 tag definitions (entry: tag.file)
    ├── config.yaml              config declarations and variables (entry: config, a { file } item)
    ├── side-panel.yaml          the page side panel (entry: sidePanelById.main.file)
    ├── side-panel-xxx.yaml      side panels of parts, included by side-panel.yaml
    ├── asset.yaml               its asset folders (optional: asset/ below otherwise)
    ├── asset-storage.yaml       the storage points it declares (optional: the built-in ones otherwise)
    ├── comp.yaml                its component folders (optional: comp-mdx/ below otherwise)
    ├── service.yaml             its service folders (optional: the four service-* below otherwise)
    ├── api.yaml                 the apis it declares without code (optional: none otherwise)
    ├── playground.yaml          its playground documents (optional: none otherwise), with their
    ├── playground/              templates (#local-content-kept-out-of-git)
    ├── type.yaml                the types it declares (optional: none otherwise; entry: type, a { file } or a list)
    ├── object-frontend.yaml     other folders for its frontend objects (optional)
    ├── doc-managed.yaml         other folders for its virtual roots (optional: doc-managed/ below otherwise)
    │                            (and packageList of the entry: the packages it needs, by name)
    ├── service-backend.yaml     the config of the service backend, when the page is the one a backend is started for
    ├── dev/                     notes for whoever works on the doc page, never shown by it (#development-notes)
    │   ├── preference.md        its design preferences: how it wants to look and read
    │   └── guide.md             how to work on it (optional): launching, its data, its traps
    ├── hotkey/                  its keyboard maps, one yaml file each (optional: none otherwise)
    │   ├── main.yaml            the map it activates by convention (entry: hotkey.file names another)
    │   └── base.yaml            a map main.yaml includes, or the reader picks instead
    │                            the managed folders, each made by its first item (below):
    ├── asset/                   the asset items of the doc page: its default asset folder
    ├── object-frontend/         its frontend objects, one self-contained folder each (#frontend-objects)
    │   └── {id}--{name}/        object.yaml, and item/: the asset items of the object and their
    │                            item lists, in partitions git may keep out (ASCII only), each
    │                            held by a storage point (doc_page_impl_asset_storage.md)
    ├── doc-managed/             its virtual roots of managed documents (#managed-documents)
    │   └── {rootId}--{alias}/   root.yaml, and its documents flat beside it, named {docId}--{name}
    ├── comp-mdx/                its components: comp.yaml manifests and the modules they name
    │   ├── comp.yaml            the components at the top of the folder
    │   └── table/stock-table/   a group in a group: any folders, each may hold a comp.yaml
    ├── service-template-app/    its app service templates, {templateId}--{name}/
    │   └── productivity/task/   a group in a group: any folder not named {templateId}--{name}
    ├── service-template-infra/  its infra service templates, {templateId}--{name}/, grouped the same way
    ├── service-app/             its app service instances, {templateName}-inst-{serviceId}/
    ├── service-infra/           its infra service instances, created there or provisioned by the kernel
    └── service-backup/          the backups of its service instances (local-backup)
```

What belongs where:

- **The folder itself** is content: documents and the files they use, which the source rules collect, and the doc pages inside it.
- **`.doc-page/`** holds two things, neither of them ever a document. The **metadata files**: the entry and every yaml file it names, and the config files of the services the page uses. The page writes some of them itself (a side-panel label, a moved item, a config value, the folders of the asset store), always in place and with a `{file}.bak` beside the file. And the **managed folders**: the asset folder, the component folder, the service folders, the backups of the service instances (`service-backup/`, the default folder of the local-backup infra service, [the local-backup infra service](doc_page_impl_service_storage.md#the-local-backup-infra-service)). They belong to the doc page as much as its documents do, but are kept by the page, not written by hand, so they sit with the metadata, out of sight.
- What a run writes into `.doc-page/` (the backups, the state of the service runtime kernel `service-kernel.yaml`, `service-backup/`, the provisioned `service-infra/`) is ignored by git; `react-doc init page` writes the `.gitignore` for it. So are playground documents and the partitions of frontend objects holding private data ([Local content kept out of git](#local-content-kept-out-of-git)).

The source scan never enters `.doc-page/`, so a rule collecting the doc page folder recursively (`path: ..`) needs no rule to exclude anything. A managed folder may also be kept elsewhere, named by its config file in `.doc-page/`; such a folder is skipped by the scan all the same. A metadata file names the content by paths relative to itself, so the doc page folder is `..` from `.doc-page/` and a managed folder of the convention is `./comp-mdx`; the asset folders are named by source path instead (`~my-doc/.doc-page/asset`, a root of the doc page by its alias), so that renaming the folder changes nothing inside it ([source paths](doc_page_impl_source.md#source-paths)).

A doc page laid out before the managed folders moved into `.doc-page/` (`comp-mdx/`, `asset/`, `service-*/` beside the documents) is not read the old way: the folder of the former name is reported once in the console with where it goes now, and either moved there or named in the config file of its kind.

The three managed kinds follow one rule, **a convention with a config file over it**: the folder of the known name is used when nothing is said, the config file in `.doc-page/` names other or more folders, and the entry can name another config file (`asset: { file }`, `comp: { file }`, `service: { file }`) or say the doc page has none (`asset: false`, `comp: false`, `service: false`). More files of `.doc-page/` follow the same rule without a managed folder: the keyboard maps and the declared apis ([below](#keyboard-maps-and-declared-apis)), the exceptions of the frontend objects ([below](#frontend-objects)), the types ([below](#types)), and the storage points (`asset-storage.yaml`, `assetStorage: { file }` or `false`: [Declaring storage points](doc_page_impl_asset_storage.md#declaring-storage-points)). The virtual roots of managed documents follow it too: `doc-managed/` by convention, `doc-managed.yaml` naming other folders, `docManaged: { file }` or `false` ([below](#managed-documents)).

### Managed folders made when first used

A managed folder exists only once something is in it. Nothing makes an empty one: not loading the doc page, not naming the folder in a config file, not `react-doc init`. The first item written makes its folder, and every reader takes a folder that does not exist as an empty one. So a new doc page is its documents and a few yaml files, and a folder appears beside them the day it holds something (and git, which keeps no empty folder, sees the same thing as the disk).

```text
the folder                           made by
.doc-page/asset/ (and any asset      the first item written to it (itemCreate); naming it in
  folder asset.yaml names)             asset.yaml, from the Asset service tab, makes nothing
.doc-page/comp-mdx/                  whoever puts the first component there: by hand today
.doc-page/service-app/, service-     the backend, when it creates the first instance of the kind,
  infra/                               or provisions the first infra instance
.doc-page/service-template-app/,     whoever puts the first template there: by hand today
  service-template-infra/
.doc-page/service-backup/            the local-backup infra service, at the first backup
.doc-page/object-frontend/            the first frontend object created in the doc page (the Frontend
                                       objects tab, the insert menu): its folder, object.yaml, item/
.doc-page/doc-managed/               the first virtual root made (the Managed documents tab, the api
                                       source/managedRootCreate): its folder and root.yaml; a root
                                       itself is its root.yaml, its documents come later
```

The rule for anything that writes into a managed folder, now or later (a component or a template brought in from the page, say): **make the folder when writing the first item, never assume it exists, never make it ahead.** The rule for anything that reads one: **a missing folder is empty**, never an error. Since components and templates are put in by hand as often as by the page, the development server watches the metadata folder of every doc page, so a component folder that appears while it runs is mounted at once.

This is the default of an option, `folderManaged.isLazy` of `config.yaml` (`true` when absent). With `false` the development server makes the missing managed folders of every doc page it loads, at every configuration load, and naming an asset folder makes it, for whoever wants the layout visible before it holds anything. The command line has the same choice per run: `react-doc init --folder-empty` writes the managed folders of the scaffold ([The command line](doc_page_impl_cli.md)).

### Asset folders

A doc page laid out this way needs no asset configuration: its items live in `.doc-page/asset/`, named `~root/.doc-page/asset` by the root that collects the folder, and `.doc-page/asset.yaml` is created by the settings panel the first time its folders are changed. To keep items elsewhere, or in several folders, the doc page writes that file itself ([which folders a doc page declares](doc_page_impl_asset.md#which-folders-a-doc-page-declares)). An included doc page brings its asset folders along, whichever way it is included, so its asset blocks resolve inside the page that includes it; an item created from one of its documents goes to its own default folder.

### Component folders

A doc page's own components live in `.doc-page/comp-mdx/`: modules that define components with `compDefine()`, and `comp.yaml` manifests that say which tag name each one answers to and which registry id it has ([Components of a doc page](doc_page_impl_mdx_comp.md#components-of-a-doc-page)). When the doc page is loaded, the development server reads the manifests, bundles the modules, and the page mounts every component into the component registry, so a document of the doc page writes `<StockTable />` or `<!--renderComp=StockTable-->` without the host application registering anything. To keep the components elsewhere, `.doc-page/comp.yaml` names the folders:

```yaml
# .doc-page/comp.yaml (paths relative to this file)
folderList:
  - ./comp-mdx                 # the convention folder, kept
  - ../tool/comp
```

Inside a component folder the components may be grouped by function, a group inside another ([Groups](#groups-in-a-component-or-template-folder)).

The package's own components, the ones every doc page can use (`Tabs`, `Image`, `FileTree`, …), live in `built-in/comp-mdx/` of the project ([The built-in folder](#the-built-in-folder)); they are registered by the package itself, since the page depends on them, and a doc page's components come on top. Between the two come the components of the packages a workspace imports ([Packages](doc_page_impl_package.md)).

### Service folders

A doc page's own service templates and instances live in four folders of its own in `.doc-page/`, by kind ([Where templates and instances come from](doc_page_impl_service.md#where-templates-and-instances-come-from)): `service-template-app/` and `service-template-infra/` hold templates (`{templateId}--{name}/service-template.yaml`), `service-app/` and `service-infra/` hold instances (`{templateName}-inst-{serviceId}/service.yaml`), the latter two being where an instance created from the Services tab goes, and where the service runtime kernel provisions an infra instance a service of the doc page requires. A folder that does not exist is empty, and made when something is created in it. `.doc-page/service.yaml` names other folders:

```yaml
# .doc-page/service.yaml (paths relative to this file; kind app when absent)
templateFolderList:
  - { path: ./service-template-app, kind: app }        # the convention, written out
  - { path: ./service-template-infra, kind: infra }
instanceFolderList:
  - { path: ./service-app, kind: app, isDefault: true }
  - { path: ./service-infra, kind: infra, isDefault: true }
```

The templates of a template folder may be grouped by function, a group inside another; the instance folders stay flat ([Groups](#groups-in-a-component-or-template-folder)).

The same file is where a doc page says **the backends of its page** beside the one of the development server, and **the service templates it relies on** ([Service backends of a page](doc_page_impl_service_dashboard.md#service-backends-of-a-page)):

```yaml
# .doc-page/service.yaml
backendList:                         # where services are asked beside this machine
  - id: cloud                        # lower-case letters, digits, "-"; "local" is reserved
    type: remote-service.subsystem      # a service backend type a package brings
    label: Cloud
    config: { url: https://… }
    auth: { provider: frontend:w6… } # optional: who signs in
requireList:                         # what the doc page relies on, by the name of a template
  - { template: livestream, backend: cloud, note: the channels of the portal }
```

Both keys are the page's: the plugin reads them for every loaded doc page, in development and in a build, and the service backend passes over them. **A file that names neither folder list keeps the convention folders**, so a doc page that only declares a backend writes nothing else.

The service backend reads the same file (or the same convention) when it mounts the doc page: the backend config names the doc page it is started for (`service-backend.yaml`, `docPageList`), and the page tells the backend about every other doc page it loaded, so a doc page included by another brings its services along the way it brings its asset folders. The instances of a doc page are **state**: an instance folder is a copy of a template with the instance's config, and for an infra service its data; an example doc page tracks the instances it demonstrates on purpose (an ignore file in `.doc-page/service-app/` listing them) and ignores what a run creates, in particular everything the kernel provisions into `.doc-page/service-infra/` ([Provisioning](doc_page_impl_service_kernel.md#provisioning)).

### Groups in a component or template folder

A component folder and a template folder (of a doc page, of a backend config, or of the built-in folder) may **group** what they hold in folders by function, and a group may hold groups in turn, to any depth (8 levels are read). A group is only a folder: it has no file of its own, declares nothing, and its name is free; it changes no name, id or reference of what it holds, so moving a component or a template from one group to another changes nothing for the documents and instances that use it.

- **Component folder**: every `comp.yaml` in the folder is read, at its top and in its groups at any depth, a folder before the folders inside it; a manifest beside groups does not end the search, so a group may list its own components and hold more groups. The entries of a manifest are relative to the manifest. `node_modules/`, `dist/` and dot folders are never read.
- **Template folder**: a folder named `{templateId}--{name}` is a template, and nothing inside it is read for templates; any other folder is a group and is read in turn. A template describes itself for the authors of its consumers and dashboards in **`service_{name}.md`** beside its script (`service_local_backup.md`, `service_todo_list.md`; the `-` of the name written `_`, as a component's `comp_{tag}.md`), copied into its instances like the rest. A folder that holds the files of a template (`service-template.yaml`, `service.py`) or contains `--` without being a valid template name is a misnamed template, reported by the scan and skipped, never taken for a group. Template names stay unique across the groups of all folders, since a template is referred to by its name. The registry reports the group of a template (`groupPath`, `connection/cloud`, `''` at the top), and the Services tab shows it on the template's card and sorts the cards by group.
- **Instance folders** are not grouped: an instance is created and provisioned by the backend, at the top of the instance folder of its kind.

```text
built-in/service-template-infra/
├── w55iiudjrez--logging/              a template at the top: groupPath ''
├── storage/                           groupPath storage
│   ├── w55iiudkmpr--sqlite/
│   └── w5f2xw18q2r--local-backup/     service-template.yaml, service.py, service_local_backup.md, icon.svg, dashboard/
└── connection/                        a group of groups
    ├── cloud/      w4wsn192rpt--aws-connection/, w4wswvntoli--google-drive/
    ├── database/   w4wtnuwk115--postgres-connection/
    └── auth/       w4wt98cadnh--cognito-auth/
```

### Keyboard maps and declared apis

A doc page binds keys to apis and declares apis of its own in its metadata folder, as data, so they travel with the doc page wherever it is included or deployed ([Unified api registry](doc_page_impl_api.md)):

- **`.doc-page/hotkey/`** holds its keyboard maps, one yaml file each ([Keyboard maps](doc_page_impl_api_hotkey.md)). `main.yaml` is the map the doc page activates; the other files are resources that the active map includes (`include: [./base.yaml]`), or that the reader picks instead in the settings panel. The entry names another file as the active map with `hotkey: { file: ./hotkey/vim.yaml }`, or `hotkey: false` for none. The maps of every loaded doc page are stacked over the package's default map (`main/hotkey/default.yaml`, named by `config.yaml`) and under the workspace's map (named by the workspace file), the included doc pages below the one that includes them.
- **`.doc-page/api.yaml`** holds the apis the doc page declares without code: aliases of apis of the page with fixed parameters, or sequences of calls ([Declared apis](doc_page_impl_api.md#declared-apis)), read when the file exists; `api: { file }` names another file, `api: false` none.
- **`.doc-page/playground.yaml`** lists its playground documents, documents for trying things out that git ignores, each with a template, normally in `.doc-page/playground/` ([Playground documents](doc_page_impl_test.md#playground-documents)), read when the file exists; `playground: { file }` names another file, `playground: false` none. The document itself lies among the documents, named `*.playground.md`, and is the one file of a doc page a clone is meant not to have.

Both are configuration, like the entry and the side-panel files: a change reloads the page, and they are never collected as documents.

### Folder names of assets

A folder holding the data of an asset item or of a frontend object is named in **ASCII only**. Other characters are what file systems, archives, version control and other machines disagree on (normalization on macOS, code pages on Windows), and these folders travel with a doc page. A name for readers is another matter: the name of an asset or a frontend object, a type's label and a document may be in any language; they are kept in the files, not in the folder name.

```text
name                    its folder
My shelf                {id}--My shelf
営業 report 2           {id}--report 2             the ASCII parts of the name
データベース移行         {id}                       an asset with no ASCII in its name
データベース移行         {id}--db-migration.project  a frontend object: its type, so the folder still says what it holds
```

The store builds these names itself (`itemDirNameBuild`, `objectFrontendDirNameBuild`), so this concerns whoever makes such a folder by hand or by a script of their own. A folder named otherwise by an older version is still read, its id being what counts; it may be renamed by hand, keeping the id at its start, as nothing refers to it by its path.

### Frontend objects

Each [frontend object](doc_page_impl_obj_frontend.md) of a doc page has **a folder of its own**, and all those folders are in one managed folder, `.doc-page/object-frontend/`:

```text
.doc-page/object-frontend/       the folders of the doc page's frontend objects (made by the first one)
└── {id}--{name}/                one object; the name in ASCII (below), and the folder follows it
    ├── object.yaml              what makes the folder an object: id, entry
    ├── type.yaml                optional: the types it brings along
    ├── portal.yaml              optional: the portals it provides (doc_page_impl_portal.md#declaring-a-portal)
    └── item/                    its asset items: an asset folder of the store, owned by the object
        ├── {entryId}/           its entry asset: item.yaml, {versionId}.yaml
        ├── item-list.yaml       an item list: the records of the assets lying here and below
        ├── {itemId}(--{name})/  its other assets, each an ordinary asset item
        ├── book/sci-fi/{itemId}/  in folders of any depth, whose names may say something; a folder may
        │                        keep a list of its own (a partition of the object, which git may keep out)
        └── real/                a partition bound to a storage point other than file-tree:
            ├── partition.yaml   which point holds it; item-list.yaml as everywhere
            ├── item-0001.pack   what the point keeps there (file-pack: its items merged)
            └── .cache/, .tmp/   what a point fetched or is writing: ignored by git
```

**Whatever belongs to an object lies in its folder.** That is the convention the page keeps: a new asset is created in `item/`, one that comes from elsewhere moves there, and one found lying outside is reported. An item could technically lie in any asset folder of the doc page, since an object names its items by id, but only a folder holding everything can be copied, and a person looking for what an object holds should have one place to look. Being in the folder does not make an item part of the object, though: an item put there by hand is reported as of unknown source until the object adopts it, and the same goes for a file dropped into any other folder of the page ([How an asset comes to belong](doc_page_impl_obj_frontend.md#how-an-asset-comes-to-belong)).

The folder **is** the object: nothing else names it, so copying it into the `.doc-page/object-frontend/` of another doc page moves the object, its data and its history with it, as long as that doc page has the components its modes name (the same components, or the package that holds them). It is the reason a type used by one object belongs in the `type.yaml` beside its `object.yaml`, and why its item lists lie among its items ([The item lists](doc_page_impl_obj_frontend.md#the-item-lists)).

**`.doc-page/object-frontend.yaml`** is there for the exceptions: other folders for the object folders (`folderList`, relative to the file; the first is where a new object goes), and objects without a folder of their own (`objectList [{ id, entry }]`), whose items lie in an asset folder of the doc page, gathered in a group folder `{id}--{name}`. The file is read when it exists; `objectFrontend: { file }` of the entry names another file, `objectFrontend: false` says the doc page has no frontend objects. It is written by a person and never collected as a document; a change of it, or of an `object.yaml`, is read again by the page without a reload, as `asset.yaml` is.

The package and the workspace keep a keyboard map each, as one file named explicitly (`hotkey: { file }` of `config.yaml` and of the workspace file; for a workspace, by habit `hotkey.yaml` beside the workspace file in `.doc-workspace/`, [The workspace folder](#the-workspace-folder)).

### Managed documents

A doc page may keep some of its documents itself, in **virtual roots** ([Managed documents](doc_page_impl_doc_managed.md)). Each root is a folder of `.doc-page/doc-managed/`, and is a root of the doc page's source under its alias, so its documents are `~{alias}/{path}` like files; the folder is flat, the path of each document being in its record:

```text
.doc-page/doc-managed/
└── {rootId}--{alias}/                 one root: what makes it one is root.yaml (rootId, alias, name,
    ├── root.yaml                        mode, storage, dirList); copying the folder moves the root
    ├── {docId}--{name}.doc.yaml       the plain form: a record, and the text (mode text) or its
    ├── {docId}--{name}.md               blocks in yaml (mode block)
    └── {docId}--{name}.rdoc           the pack form: one binary file per document
```

The folder names are ASCII, built by the store (the alias is one word; a document's name is the ASCII part of its file name). Like the folders of the asset store, a root's folder is never collected as files by a rule around it, nor reloads the page when it changes: its documents are read by the root's own rule (`addManaged`, added by the loader before the rules of the entry). `.doc-page/doc-managed.yaml` names other folders for the roots (`folderList`, relative to the file; the first is where a new root goes); `docManaged: { file }` of the entry names another file, `docManaged: false` says the doc page has none.

### Types

Types are configuration like side panels and tags, and are declared the same way: **in a yaml file of their own, which the entry can name**, never inside the file of what uses them ([Declaring a type](doc_page_impl_type.md#declaring-a-type) has the grammar).

```text
.doc-page/type.yaml                         the types of a doc page: found by convention
.doc-page/type-{subject}.yaml               several files on their subjects, listed by the entry ("type: [{ file }, { file }]")
.doc-page/object-frontend/{id}--{name}/type.yaml   the types of one object, which travel with its folder
{package}/type.yaml                         the types of a package (this name only, at its top)
built-in/type.yaml                          the types of the page itself
```

Which one depends on who needs the type: several objects or documents of a doc page, one object that may be copied elsewhere, or everyone using a package's components, in which case no copy of it is kept in a doc page. A type of a service template is the exception: it is declared in its script, since a template is code. The entry says `type: { file }`, `type: [...]`, `type: { typeList }` in place, or `type: false`; as for the files beside it, nothing is needed when the convention is followed. A change of a type file reloads the page, as a change of the apis or the tags does, and the file is never collected as a document.

### Development notes

A doc page is built over time, by its author and by agents working for them, and some of what was decided for it is not in any file the page reads: how it wants to look where the framework leaves a choice, what was tried and refused. That goes into `.doc-page/dev/`, plain Markdown for whoever works on the doc page next. The page never reads it: the source scan does not enter `.doc-page/`, so it is not a document, and it travels with the doc page like the rest of its metadata. The folder is made by its first file, as a managed folder is.

```text
.doc-page/dev/
├── preference.md   the design preferences of the doc page: one section per preference, each saying
│                   what (titles of scenes centered), where it is set (a config key, a parameter of a
│                   block, a package's option) and why; the first thing to read before changing how
│                   the doc page looks
└── guide.md        optional: how to work on it, what is particular to it (how its data is changed,
                    what not to touch, how to check a change)
```

The rules:

- **A preference is set where the page reads it, and written down here.** What can be a value (a config key of the page or of a component, `compConfig`; a parameter of a block) is set in the doc page's own config or blocks, so it holds whatever the defaults of react-doc become; `preference.md` names the key and the reason. What cannot be a value yet becomes an option of the component or the package first, never a change of its default for one doc page.
- **It wins over the defaults for that doc page.** Work on the doc page (its documents, its blocks, the components and packages it uses, as far as it uses them) follows its preferences: a new scene, a new block, a new component it uses is made to match them.
- **A preference the author states is recorded there**, in their words made precise, when it is about the doc page rather than about react-doc as a whole; one about every doc page belongs to the design documents of react-doc instead.
- Preferences of the whole workspace, if a workspace has any, go in `.doc-workspace/dev/preference.md` the same way, below those of a doc page.

## Local content kept out of git

Some content belongs to one checkout and not to the project: what a person tries out, and what is private (their own CV, the real data of a client). It is kept in the folders of the doc page like the rest, so the page shows and edits it the same way, and git keeps it out. One rule makes that safe:

**What git keeps out is kept out whole: the content and everything that names it lie in the same ignored place.** The tracked part then never names what a clone lacks (a clone shows nothing broken), and nothing of the private content reaches a commit through a list or an index that git keeps.

```text
what                        where it lies                               what git ignores
a playground document       doc/card-diagram.playground.md              the name *.playground.md (its template,
                                                                        .doc-page/playground/, is tracked)
a partition of a frontend   .doc-page/object-frontend/{id}--{name}/     a folder of item/: its items and the
object                        item/real/   items, item-list.yaml          item list naming them
what a run writes           *.bak, service-kernel.yaml, service-backup/  the .gitignore of .doc-page/
what a storage point        item/{partition}/.cache/, .tmp/              the dot folders of a partition: a cache is
caches or is writing                                                    never the truth (doc_page_impl_asset_storage.md)
```

### Playground documents

A [playground](doc_page_impl_test.md#playground-documents) is a document for trying things out, and two files make one up:

```text
.doc-page/playground/card-diagram.md      the template: tracked by git, what a playground starts from
doc/card-diagram.playground.md            the document: ignored by git, what a reader sees and edits
```

**The name is what keeps it out of git.** The document of a playground must be named `*.playground.md` or `*.playground.mdx`, and a doc page declaring another name gets a problem reported (`[doc-playground]`), with the item skipped. A repository needs one rule in its `.gitignore`, whatever the number of playgrounds; this project has it at its root:

```text
**/*.playground.md
**/*.playground.mdx
```

A doc page in a repository of its own adds the same two lines to its own `.gitignore`. A test (`plugin/doc-playground.test.js`) checks the rule in this project with `git check-ignore`. The template lies in `.doc-page/`, so the source rules never collect it as a document. What names the document (its side panel item, its line in `playground.yaml`) is tracked, and reads a missing document as the normal state of a clone: the item stays and offers to create it from the template.

**A built page** has no development server and nothing to create a document with, so a playground does not exist there at all: `react-doc build` leaves out the document, if the checkout has one, and the side panel item (`playgroundLeaveOut`, `plugin/doc-source.ts`). What one person tried out cannot reach a published page. `react-doc pack` leaves the document out of the npm package in the same way.

### Partitions of a frontend object

A [frontend object](doc_page_impl_obj_frontend.md) may split its items into **partitions**, folders at the top of its item folder, each holding its items and the [item list](doc_page_impl_obj_frontend.md#the-item-lists) recording them. Its type declares them, and says which are kept out of git ([Partitions](doc_page_impl_obj_frontend.md#partitions) has the design conventions):

```text
.doc-page/object-frontend/{id}--Profile/
├── object.yaml
└── item/
    ├── {entryId}/               the entry: name, type, metadata                  tracked
    ├── example/                 the data of the demonstration                    tracked
    │   ├── item-list.yaml
    │   └── {itemId}/ ...
    ├── real/                    the private data of this checkout                ignored
    │   ├── item-list.yaml
    │   └── {itemId}/ ...
    └── playground/              what is tried out without touching the example   ignored
        └── item-list.yaml
```

```text
# .gitignore of the repository: the partitions kept out, of every object, wherever the doc page lies
**/.doc-page/object-frontend/*/item/real/
**/.doc-page/object-frontend/*/item/playground/
```

- **Write the rule with `**/`.** A pattern holding a `/` is read from the folder of its `.gitignore`, so `.doc-page/object-frontend/...` alone misses a doc page that is not at the top of the repository.
- **The page checks it.** A write into a partition its type keeps out of git (`isGitIgnored`) is refused while git does not ignore that folder, so private data never lands where a commit would take it.
- **Every record goes to the list of its partition.** The page records an asset in the nearest list above it, and makes one in the first folder of its path when there is none, so a partition has its own list from its first asset on, also in a fresh clone where the ignored folder did not exist yet. An object split into partitions keeps **no list at the top** of its item folder: an asset of a partition without a list of its own would be recorded there.
- **A clone has the tracked partitions only**, and the object works with them: no record names a missing item, the modes see fewer assets.
- **A built page carries what the checkout holds.** Unlike a playground document, a partition kept out of git is in the snapshot of a static build made in a checkout that has it; build from a clone, or move the partition away first, to publish a page without it ([TODO](doc_page_impl_TODO.md#object-frontend-partition-build)).

## The built-in folder

What the package ships beside the page is laid out like the managed folders of a doc page, in `built-in/` at the root of the project: `built-in/comp-mdx/` (the package's components), `built-in/service-template-app/` and `built-in/service-template-infra/` (the service templates every backend knows: the example app service `note-db`, the built-in infra services `logging` and `sqlite`, the connections). Both are grouped by function ([Groups](#groups-in-a-component-or-template-folder)): the components in `block/` (the block components and code blocks), `diagram/`, `media/` (with `media/image/` holding `image` and `image-grid`), `hierarchy/` (the list and table hierarchies, the file tree), the components the page itself depends on (`text`, `anchor`, `tag`, `multi-lang`, `index`, …) at the top; the templates as above, and `note-db` in `notes/`. The package registers its components by import (`comp-doc/registry/registry.js`), not by manifests, so for them a group is only where the files are. The built-in folder holds templates and components only, never instances: an instance is always created in a doc page or in a folder of a backend config. The service backend finds the built-in folder beside itself; a backend config can name another (`builtIn: path`) or none (`builtIn: false`).

## The package folder

A package is a folder of components and service templates that a workspace imports; what a package is, how it is imported and how its components and templates join the page is in [Packages](doc_page_impl_package.md). This section is its layout. Unlike a doc page folder, nothing in it is optional or renamed by a config file: the names below are the only ones read.

```text
my-package/                      the package folder: give its path to a workspace (packageList)
├── doc-package.yaml             its config, at this fixed name: name, description, packageDependList, all required
├── type.yaml                    optional: the types of its components, at this fixed name
├── asset-storage-type.yaml      optional: its storage types, each with the module of its page driver
├── auth-kind.yaml               optional: its auth kinds, each with the type of its providers and its module
├── doc/
│   ├── README.md                its root document (required)
│   └── xxx.md                   its design documents, one per series of components
├── comp-mdx/                    its components: comp.yaml manifests, the grammar of a doc page's
│   └── {series}/comp.yaml         (Component folders above), grouped by function; beside the code of a
│       {series}/comp-xxx.md       component or series, its document for authors (the demonstrations)
├── service-template-app/        its app service templates, {templateId}--{name}/, grouped as in a doc page
├── service-template-infra/      its infra service templates
├── .doc-page/                   optional: makes it a doc page too (below)
│   ├── entry.yaml               title, homeDoc: ~{name}/doc/README.md
│   ├── source.yaml              the package folder as its root; of comp-mdx/ only the Markdown documents are
│   │                              collected, the templates never are
│   ├── side-panel.yaml          its documents, the demonstrations first
│   └── asset/                   the items its documents show: data of the package, read-only unless it is served alone
└── package.json                 optional: { "type": "module" }, so node reads its .js as ES modules
```

- **Required**: `doc-package.yaml` and `doc/README.md`. The content folders may be absent (nothing of that kind), never moved.
- **Never there**: instance folders (`service-app/`, `service-infra/`): a package holds no running state. In its `.doc-page/`, no `comp-mdx/` and no service folders, and an entry naming `comp`, `service` or `packageList` is refused: its components and templates are the ones at its top, what it needs is `packageDependList`.

Unlike a doc page, a package keeps its code folders at its top: code and templates are what a package is. **A component's document lies in the folder of the component** (or of its series), beside its code, as a template's `service_{name}.md` lies beside its script: what is written for the authors of a component (its usage, with live examples) moves, is copied and is read with it, never gathered elsewhere. `doc/` holds the root document and the design documents of the package, which span its components. A package with `.doc-page/entry.yaml` is also a **doc page**, read-only except while it is served alone: it can be launched, listed in a workspace, or mounted for a while, its documents demonstrating its components ([A package as a doc page](doc_page_impl_package.md#a-package-as-a-doc-page)). `react-doc init package` writes the three files.

The packages of the project live in `package/` at its root, one folder each, which is where a package named by its name is looked for first (`packageSearchDirList` of `config.yaml`); `package/cloud-dev-vis/` is the one the demonstration imports ([its root document](../package/cloud-dev-vis/doc/README.md)).

## Finding the entry from a folder

Where a doc page is named, it can be named by its folder instead of its entry file. The entry is then the first match of:

```text
{folder}/.doc-page/entry.yaml
{folder}/.doc-page/xxx-entry.yaml    the only one there
{folder}/entry.yaml
{folder}/xxx-entry.yaml              the only one there
-> none, or several xxx-entry.yaml in one place: an error naming the folder
```

The last two keep a flat folder, with its entry beside its documents, usable by folder as well. A folder is accepted:

```yaml
# workspace.yaml: a root-level doc page of the workspace
docPageList:
  - alias: my-doc
    dir: ../my-doc              # or  file: ../my-doc/.doc-page/entry.yaml  (exactly one of the two)

# config.yaml: one doc page alone, a virtual workspace (react-doc dev ../my-doc says the same)
docEntry:
  dir: ../my-doc
  alias: my-doc

# a side panel node: another doc page included as a folder of the side panel
- id: sub-page
  include: { dir: ../sub-page, alias: sub }    # relative to the file holding it, here .doc-page/side-panel.yaml
```

Wherever a doc page is named, it gets its **alias** there, the name its files carry in the workspace (`~sub:sub-page/guide.md`); the folder name stands in when none is given (a package: its name), and `alias` is recommended so that the folder can be renamed freely. `configDoc.docEntry.file` is the entry file found, so everything after loading sees one entry file whichever way it was named. The grammar of the entry and of the files it reaches is the subject of [The document entry](doc_page_impl_side_panel.md#the-document-entry).

## One file per section, by convention

Each section of an entry can be written inline or kept in a file of its own that the entry names. For a doc page of any size the recommended form is the second: the entry stays a short table of contents, and each concern has one file to open.

```yaml
# .doc-page/entry.yaml
docEntry:
  title: My Doc
  homeDoc: ~my-doc/guide.md
source:
  file: ./source.yaml
tag:
  file: ./tag.yaml
config:
  - file: ./config.yaml
sidePanelById:
  main:
    file: ./side-panel.yaml
# asset, comp, service, type: absent, the convention; false, none; { file }, another config file
```

```yaml
# .doc-page/source.yaml: paths relative to this file
rules:
  - action: addFolder
    alias: my-doc             # the root: its files are ~my-doc/... inside this doc page
    path: ..                  # the doc page folder: .doc-page/ and the managed folders are skipped by themselves
    collect: recursive
  - action: removeByPath      # a sub doc page collects itself
    pattern: "~my-doc/sub-page/**"
```

This is only a convention. A small doc page may keep everything inline in its entry, as the sub document of the demonstration does, and several sections may share a file; the page reads both the same way.

## Doc pages inside doc pages

A doc page folder inside another one is a doc page of its own: it has its own `.doc-page/`, collects its own folder under its own root alias, and is included by the outer page through a side-panel node naming its folder and its alias in the workspace. The outer page's source excludes the inner folder (`removeByPath`), since the inner entry collects it. Included this way, the inner page brings its source rules, tag definitions, asset folders, components, service folders, keyboard maps and declared apis along; its config declarations come along too, but are shown on a tab of their own in the settings panel without being applied, since only the main doc page's and the workspace's config decide the page ([the doc page layers](doc_page_impl_config.md#the-doc-page-layers)); deployed alone, it is named by its folder in a workspace file or in `config.yaml`, and its config applies. Its roots may carry the same aliases as the outer page's: the doc page alias keeps them apart ([source paths](doc_page_impl_source.md#source-paths)).

## The workspace folder

A deployment of several doc pages side by side is a **workspace**, described by its workspace file ([the workspace file](doc_page_impl_source.md#the-workspace-file)): the list of root-level doc pages with their aliases, the packages it imports, the page values, and what the deployment decides for the whole page, its `config` (the workspace config layer, over the main doc page's, [The workspace layer](doc_page_impl_config.md#the-workspace-layer)) and its keyboard map (`hotkey: { file }`, over the doc pages' maps), never the content of a doc page, so a doc page knows nothing of the workspaces it is part of. The first doc page of its list is the **main doc page**: the one whose config applies, whose entry supplies the page values, and whose roots a local path typed in the page is taken from.

A workspace folder follows the rule of a doc page folder: what the page keeps for the workspace is in one hidden folder, `.doc-workspace/`, and the folder itself shows the doc pages.

```text
my-workspace/                    the workspace folder: config.yaml names it (workspace: { dir })
├── guide/                       a doc page folder (its own .doc-page/ inside)
├── notes/                       another one
└── .doc-workspace/
    ├── workspace.yaml           the workspace file: docPageList [{ alias: guide, dir: ../guide }, ...], packageList, config, hotkey
    ├── hotkey.yaml              its keyboard map, named by workspace.yaml (hotkey: { file: ./hotkey.yaml })
    ├── asset-storage.yaml       the storage points every doc page of the workspace may use (found by this name;
    │                              assetStorage: { file } of workspace.yaml names another, false none)
    └── .gitignore               *.bak: the backups the Workspace tab keeps when it rewrites the file
```

`config.yaml` names the workspace by its folder, `workspace: { dir }`, and the file is the first of `{dir}/.doc-workspace/workspace.yaml`, `{dir}/workspace.yaml`; `workspace: { file }` names a workspace file anywhere. Paths in the workspace file are relative to the file, so a doc page of the workspace folder is `../guide`, as a doc page folder is `..` from its `.doc-page/`. A doc page whose side panel is one root item is shown unfolded under its section by default ([the sole root unfolded](doc_page_impl_side_panel.md#the-sole-root-unfolded)), so a doc page keeps its root item, named like the doc page, and the workspace needs no option for it. The doc page folders may lie anywhere (a workspace names them by path); keeping them in the workspace folder is what makes the folder a thing that can be copied, versioned or deployed whole.

## The demonstration doc page

`example_doc/` follows the convention, and its top shows documents only: its metadata is in `example_doc/.doc-page/` (an entry naming `source.yaml`, `tag.yaml`, `config.yaml` and `side-panel.yaml`, the side panels of two parts, `asset.yaml` naming its two asset folders `~example:example/.doc-page/asset` and `~example:example/.doc-page/asset-archive`, `type.yaml` declaring the types of the reading lists, `service-backend.yaml`), and so are its managed folders: the reading lists themselves in `.doc-page/object-frontend/`, its components in `.doc-page/comp-mdx/` with their manifests, grouped (`comp.yaml` at the top, `panel/comp.yaml` for the side-panel item and the source link, `table/stock-table/comp.yaml` a group in a group), its own app template in a group in a group (`.doc-page/service-template-app/productivity/task/`), its instances in `.doc-page/service-app/`, the infra instances the kernel provisions in `.doc-page/service-infra/`. Its sub document `example_doc/sub-doc/` is a doc page folder with its own `.doc-page/entry.yaml`, written inline. The root of the project is the workspace folder of the demonstration: `main/config.yaml` names it (`workspace: { dir: .. }`), and `.doc-workspace/workspace.yaml` there names the demonstration as the first root doc page under the alias `example`, beside a second one, `example_doc/second-doc/` as `second`, the package `package/cloud-dev-vis/` as a read-only doc page with the demonstrations of its components, and the keyboard map of the workspace, `.doc-workspace/hotkey.yaml`. The demonstration names what it uses of that package in its entry (`packageList: [{ name: cloud-dev-vis }]`). The side panel of `example` includes the sub document as `include: { dir: ../sub-doc, alias: sub }`, and its source rule excludes both folders (`exclude: [sub-doc/, second-doc/]`).

## Implementation

| Place | Role |
| --- | --- |
| `plugin/doc-entry.ts` | `DOC_PAGE_META_DIR_NAME` (`.doc-page`), `docEntryFileFind` (the entry of a folder), `WORKSPACE_META_DIR_NAME` (`.doc-workspace`), `docWorkspaceFileFind` (the workspace file of a folder), the report of a managed folder left beside the documents (`docPageFolderFormerWarn`), `docPageAliasDefaultGet` (the folder name), an `include` naming a folder with its alias, `docPageList` (every doc page loaded, with its alias, roots, and its asset / comp / service / hotkey / api declarations), the `config` and `hotkey` of the workspace file |
| `plugin/doc-asset-store.ts` | `ASSET_CONFIG_FILE_NAME`, `ASSET_FOLDER_DEFAULT_LIST`: the asset store config of a doc page and its defaults |
| `plugin/doc-source.ts` | `workspace` / `docEntry` of `config.yaml`; the source scan skips `.doc-page` (`dirNameSkipSet`) and the managed folders of every doc page; the component manifests mounted into the virtual module |
| `plugin/doc-service-server.ts` | the service folders of a doc page (`.doc-page/service.yaml` or the convention) and the sync of the loaded doc pages to the backend |
| `service-backend/service_kernel.py` | the same service folders, read by the backend (`doc_page_service_folder_list_read`) |
| `.doc-workspace/workspace.yaml`, `.doc-workspace/hotkey.yaml` | the workspace file of the demonstration, in the metadata folder of the project root, with its config and its keyboard map |
| `main/hotkey/default.yaml` | the default keyboard map of the package, named by `config.yaml` (`hotkey.file`) |
| `built-in/` | what the package ships: `comp-mdx/`, `service-template-app/`, `service-template-infra/` |
| `plugin/doc-package.ts` | `PACKAGE_CONFIG_FILE_NAME`, the fixed folders of a package (the rest: [Packages](doc_page_impl_package.md#implementation)) |
| `plugin/doc-hotkey.ts` | `HOTKEY_DIR_NAME` (`hotkey`), `HOTKEY_MAP_DEFAULT_FILE_NAME` (`main.yaml`): the keyboard maps of a doc page, includes expanded; the one map file of the package and of the workspace (`hotkeyMapOfFileGet`) |
| `plugin/doc-api-config.ts` | `API_CONFIG_FILE_NAME` (`api.yaml`): the apis a doc page declares |
| `plugin/doc-object-frontend.ts`, `src/lib/doc-object-frontend.js` | `OBJECT_FRONTEND_CONFIG_FILE_NAME` (`object-frontend.yaml`), `OBJECT_FRONTEND_FOLDER_NAME` (`object-frontend`), `OBJECT_FRONTEND_META_NAME` (`object.yaml`), `OBJECT_FRONTEND_ITEM_FOLDER_NAME` (`item`): the frontend objects of a doc page, and what its object folders hold |
| `plugin/doc-type-config.ts` | `TYPE_CONFIG_FILE_NAME` (`type.yaml`): the types of a doc page, an object, a package |
| `plugin/doc-asset-storage.ts` | `ASSET_STORAGE_CONFIG_FILE_NAME` (`asset-storage.yaml`): the storage points of a workspace and of a doc page; `ASSET_STORAGE_PARTITION_FILE_NAME` (`partition.yaml`): the storage point of a partition |
| `@aws_oa/_doc_page_vault/backend/vault_model.py` | the convention as the [vault service](../backend_remote/vault/doc/README.md#the-model-what-a-root-holds) of the remote backend reads it, outside this repository: how the entry of a folder is found, the convention folders of asset items, frontend objects, managed documents, components and services, and the files a doc page and a workspace start with there (as `react-doc init` writes them). A change of this convention or of the scaffold is a change there, which raises its `MODEL_VERSION` |
| `plugin/doc-managed-store.ts` | `DOC_MANAGED_FOLDER_NAME` (`doc-managed`), `DOC_MANAGED_CONFIG_FILE_NAME` (`doc-managed.yaml`), `DOC_MANAGED_ROOT_FILE_NAME` (`root.yaml`), `docManagedFolderListGet`: the virtual roots of a doc page and what their folders hold |
| `plugin/doc-asset-store.ts`, `plugin/doc-comp-config.ts`, `plugin/doc-service-server.ts` | the convention folders of the three managed kinds: `ASSET_FOLDER_DEFAULT_LIST`, `COMP_FOLDER_DEFAULT_LIST`, `SERVICE_FOLDER_DEFAULT_LIST`, all in `.doc-page/` |
| `plugin/doc-source.ts` | `folderManagedIsLazyGet` (config `folderManaged`), `folderManagedListGet` (the managed folders of the loaded doc pages), `folderManagedEnsure` (made with `isLazy: false`) |
| `frontend/cli/` | `react-doc`: the scaffold of each folder kind, serving a folder, the published package ([The command line](doc_page_impl_cli.md)) |
| `package/` | the packages of the project (`packageSearchDirList` of `config.yaml`), `package/cloud-dev-vis/` the one the demonstration imports, itself a doc page |
