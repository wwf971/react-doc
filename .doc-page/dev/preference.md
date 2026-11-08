# Design preferences of db-migration

How this doc page wants to look and read, decided by its author. They win over the defaults of react-doc for this doc page, and new work on it (a scene, a block, a component it uses) follows them. Each preference says what it is, where it is set, and why. The convention: react-doc `main/doc_page_impl_dir.md#development-notes`.

## Scene titles

A scene shown alone (focused) has a title above it, in the world of the scene, so it zooms and pans with the cards, as a heading of the page in thick black text.

- **Centered horizontally over the scene**, not at its left.
  Set in `.doc-page/config.yaml`: `compConfig` `SceneTitleAlign: center` for every component drawing scenes (`MigrationExplorer`, `MigrationTour`, and the scene blocks `DiagramERSwitch`, `CardDiagramSwitch` should a document use them). A new component drawing scenes gets the same value.
- **A title says what the scene is on its own**: the kind with the name (`スキーマ対応 — ユーザー → 担当ユーザー`, `PW — 移行元データベース`), the label where it is enough, none for a report, whose stack starts with its own title bar. Set by the generator of the scenes (`pathTitleGet`, cloud-dev-vis `power-platform-migration.md`).
