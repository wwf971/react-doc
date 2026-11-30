<!-- What the parser of the code service reads from one commit, and what each entry says. Parent document: README.md. The parser of the backend on AWS is @aws_oa/_doc_page_code/backend/code_parse.py; the formats it reads are those of react-doc itself (main/doc_page_impl_package.md, doc_page_impl_mdx_comp.md, doc_page_impl_type.md). -->

# What a Parse Reads

A **parse** is the list of the things of react-doc one commit declares. The **parser** finds them the way a doc page does when it starts: by reading the **manifests**, the yaml files that declare packages, components and types. It reads files only. **No code of the commit is run**, so a commit of anyone can be parsed safely, and what a component says of itself in its code (its label, where it may be placed) is not in a parse.

<!--renderComp=DiagramText-->
```text
the file tree of a commit
├── main/config.yaml, built-in/ …      the main project   ─┐
├── package/{name}/doc-package.yaml    a package          ─┤  owners: who declares
└── {folder}/.doc-page/entry.yaml      a doc page         ─┘
      each owner declares, in files of fixed names:
        comp-mdx/**/comp.yaml          components
        type.yaml                      types, kinds of data items
        auth-kind.yaml                 auth kinds          (a package)
        asset-storage-type.yaml        storage types       (a package)
        service-template-*/…           service templates
```

## An entry

Every entry has the same frame, and data by its kind:

```text
entryId       {kind}:{name}: its id inside its parse
kind          package | doc-page | comp-mdx | type | auth-kind | asset-storage-type | service-template
name          what a library holds it by: unique among the entries of its kind in one parse
label, description
owner         { kind: main | package | docPage, name, path }: who declares it
path          where in the commit it is declared (a folder, or the file)
data          by kind, below
```

**A name declared twice keeps the first**, as a page does, and the second is a problem of the parse. The owners are read in a fixed order: the main project, the packages by their paths, then the doc pages.

## The owners

| owner | found by | its name |
| --- | --- | --- |
| **the main project** | at the top of the tree: `main/config.yaml`, `main/frontend/cli/doc-cli.js` and `built-in/` (what a checkout of react-doc is found by) | `name` of `main/frontend/package.json` |
| **a package** | any folder with `doc-package.yaml` | its `name` there |
| **a doc page** | any folder with `.doc-page/entry.yaml` that is no package | the path of its folder (a doc page has no name of its own: a workspace gives it an alias) |

A folder below `node_modules/` or `dist/` is never read. A manifest with placeholders (`{{name}}`: a template files are made from) is no manifest.

## The kinds

### `package`

The main project and every package.

```text
data.isMain              true for the main project
data.version             of the main project: version of its package.json
data.packageDependList   of a package: [{ name } | { dir, path, name? }], the packages it needs;
                         one needed by its folder is given its name when the commit holds it
data.isDocPage           the package has documents of its own (.doc-page/entry.yaml)
```

### `doc-page`

`data.title` (its `docEntry.title`), `data.packageList` (the packages its entry names).

### `comp-mdx`

A component type: one entry of a `comp.yaml` manifest. The manifests of a component folder are its own and those of its group folders, any depth to 8. A package's folder is `comp-mdx/`; a doc page's is `.doc-page/comp-mdx/`, or the folders its `.doc-page/comp.yaml` names.

```text
name                     its id: the one its manifest gives, else {owner}/{tagName}
                         (a doc page: {its folder name}/{tagName}, since its alias is a workspace's)
data.tagName             the tag documents write
data.tagNameAliasList    other tags the main project gives it (compRegistry of main/config.yaml)
data.entry, entryPath    its module: as written, and its path in the commit
data.export              what the module exports for it
data.manifestPath        the comp.yaml declaring it
data.isBuiltIn           true: the main project defines it in its own code
```

**The components of the main project have no manifest.** They are registered by its code, and its config names them (`compRegistry`: tag to id). An id no manifest of the commit declares is the main project's own: an entry with `isBuiltIn` and no module. An id a manifest declares is that component under one more tag.

### `type`

A type of the type registry: one entry of a `typeList`, read from `built-in/type.yaml` (the main project), `type.yaml` of a package, `.doc-page/type.yaml` of a doc page, and `type.yaml` beside the `object.yaml` of one of its frontend objects.

```text
name                     its id (example.reading-list)
data.typeKind            object | relation
data.extendList          its parents; one that names none is below frontend.object when it has
                         modes, kinds, partitions or portals, else below core.object / core.relation
data.isObjectFrontend    it is below frontend.object along extendList: a frontend object type
data.isItemKind          it is a kind of data items (below)
data.modeList, kindList, partitionList, portalList     what it declares, shortly
data.declared            the declaration as written (left out of a listing unless asked for)
data.isBuiltIn           declared by the main project
```

**A kind of data items a type declares is a type of its own**, `{typeId}.{kindId}`, below `frontend.item` (`isItemKind`, `typeIdOfKind`, `contentForm`), as the type registry has it. A kind kept to its type (`isInternal`) or held from another type is none.

### `auth-kind`, `asset-storage-type`

What a package declares in `auth-kind.yaml` (`authKindList`) and `asset-storage-type.yaml` (`storageTypeList`): its id as the name, its module (`entry`, `entryPath`, `export`), and `typeId` (the type whose objects are the providers of an auth kind) or `extends` and `panelComp` (a storage type). The storage types the main project brings itself are in its code and not in a parse.

### `service-template`

A folder `{templateId}--{name}` with `service-template.yaml`, below `service-template-app/` or `service-template-infra/` of the main project (`built-in/`), a package or a doc page (`.doc-page/`): `name`, `data.templateId`, `templateKind`, `versionId`, `provision`. Service templates are listed; no library holds them.

## Problems

A manifest that cannot be read never stops a parse. It is a **problem** of the result, `{ path, message }`, and everything else the commit declares is still found:

- a file that is no yaml, or not the mapping or list its place asks for;
- an entry without what names it (a component without `tagName` or its module, a type without `id`);
- a module a manifest names that is not in the commit;
- a name declared twice.

## The parser version

A parse says which parser made it (`parserVersion`, also in the status of the service). The number is raised whenever what a parse finds changes. A commit parsed again by a newer parser has two parses, and a library says which one it imports: nothing a library resolved changes because the parser did.
