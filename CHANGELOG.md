## [1.11.1](https://github.com/chulit/sonar-agent/compare/v1.11.0...v1.11.1) (2026-12-21)


### Bug Fixes

* **dispatcher:** attach file and inject prompt via Antigravity commands ([724eff5](https://github.com/chulit/sonar-agent/commit/724eff538adfd0131c422cd9708864cfbf543a6d))

# [1.11.0](https://github.com/chulit/sonar-agent/compare/v1.10.2...v1.11.0) (2026-10-11)


### Features

* **webview:** add local fix marking, optimistic metrics, and server reconciliation ([38c7bca](https://github.com/chulit/sonar-agent/commit/38c7bca9eb5ba8153aab3157eac5dac2f2be77c2))

## [1.10.2](https://github.com/chulit/sonar-agent/compare/v1.10.1...v1.10.2) (2026-10-11)


### Bug Fixes

* **webview:** restore issue card checkboxes and selection styling ([c85a44e](https://github.com/chulit/sonar-agent/commit/c85a44eba90f4527b0fbd604ce8a7efc5276556b))

# [1.10.0](https://github.com/chulit/sonar-agent/compare/v1.9.0...v1.10.0) (2026-10-10)

### Features

- add new code measures support and period switcher ([4b7b52d](https://github.com/chulit/sonar-agent/commit/4b7b52d))
- add new code issues drilldown and AI remediation scoping ([e227165](https://github.com/chulit/sonar-agent/commit/e227165))
- add new code quality gate evaluation and ambient status bar ([5c81b05](https://github.com/chulit/sonar-agent/commit/5c81b05))
- **webview:** overhaul sidebar UI layout, modularize webview assets, and refine typography ([cf5550f](https://github.com/chulit/sonar-agent/commit/cf5550f))

# [1.9.0](https://github.com/chulit/sonar-agent/compare/v1.8.0...v1.9.0) (2026-10-10)

### Features

- **ui:** add bento health rings and quality gate celebration animations ([924f8d5](https://github.com/chulit/sonar-agent/commit/924f8d5))
- **git-guard:** add pre-commit git stage guard against unresolved issues ([7d4feb5](https://github.com/chulit/sonar-agent/commit/7d4feb5))
- **coverage:** add test generator from coverage gap ([028b55e](https://github.com/chulit/sonar-agent/commit/028b55e))
- **editor:** add inline codelens and sonar explain prompt flow ([1edc4a3](https://github.com/chulit/sonar-agent/commit/1edc4a3))
- **editor:** add 1-click clean current file with ai ([b20c952](https://github.com/chulit/sonar-agent/commit/b20c952))
- **ui:** add persistent Status Bar item for Quality Gate and demo status ([50b4e88](https://github.com/chulit/sonar-agent/commit/50b4e88))
- **demo:** add interactive demo mode onboarding and sample issue triage ([8e1dbf7](https://github.com/chulit/sonar-agent/commit/8e1dbf7))

### Bug Fixes

- **quality:** resolve SonarCloud reliability bug and code smells ([fdf618d](https://github.com/chulit/sonar-agent/commit/fdf618d))
- **core:** resolve unhandled promises and expand test coverage ([3d0d442](https://github.com/chulit/sonar-agent/commit/3d0d442))

# [1.8.0](https://github.com/chulit/sonar-agent/compare/v1.7.1...v1.8.0) (2026-10-10)

### Features

- **ci:** add SonarCloud scan workflow with code coverage reporting ([0f8c71b](https://github.com/chulit/sonar-agent/commit/0f8c71b))

## [1.7.1](https://github.com/chulit/sonar-agent/compare/v1.7.0...v1.7.1) (2026-10-10)

### Bug Fixes

- **tests:** resolve duplicated lines density for SonarCloud quality gate ([8e136da](https://github.com/chulit/sonar-agent/commit/8e136da))
- update package-lock.json for coverage dependency ([a77a7d9](https://github.com/chulit/sonar-agent/commit/a77a7d9))

# [1.7.0](https://github.com/chulit/sonar-agent/compare/v1.6.1...v1.7.0) (2026-10-10)

### Bug Fixes

- revert coverage dependency (breaks CI) ([70b274b](https://github.com/chulit/sonar-agent/commit/70b274bc2b01c61404b6e870c2cb5bc63c1a43f9))

### Features

- enable coverage reporting for SonarCloud ([d374262](https://github.com/chulit/sonar-agent/commit/d37426224f940d7db829545f09ad3ff5494154ae))
- enable coverage reporting for SonarCloud ([ae2a9ad](https://github.com/chulit/sonar-agent/commit/ae2a9ad22c84c69122daa77a2e8fd936ea3e5e93))
- enable coverage reporting for SonarCloud ([1b2a457](https://github.com/chulit/sonar-agent/commit/1b2a45710ea23a9c037ba542e5b9eb721179500f))

## [1.6.1](https://github.com/chulit/sonar-agent/compare/v1.6.0...v1.6.1) (2026-10-10)

### Bug Fixes

- reduce cognitive complexity and workflow vulnerabilities ([05bb8db](https://github.com/chulit/sonar-agent/commit/05bb8db5be433e1657d3cd38326787c116fa9ad8))
- reduce cognitive complexity and workflow vulnerabilities ([301e2ac](https://github.com/chulit/sonar-agent/commit/301e2ac36c6d92e56077bb077b4b4b3f58b688f3))

# [1.6.0](https://github.com/chulit/sonar-agent/compare/v1.5.1...v1.6.0) (2026-10-10)

### Features

- SonarCloud org support + 10.x taxonomy (clean branch from v1.5.1) ([278e0f5](https://github.com/chulit/sonar-agent/commit/278e0f593b93f06543feda700f2535c460cdd564))
- SonarCloud org support + 10.x taxonomy (clean branch from v1.5.1) ([980055f](https://github.com/chulit/sonar-agent/commit/980055ffd1ace19ea10854f0e24c7e240e36adea))
- SonarCloud org support + 10.x taxonomy (clean branch from v1.5.1) ([5a78f3b](https://github.com/chulit/sonar-agent/commit/5a78f3b859aec38657dd0654fad3ed9c8380694c))
- SonarCloud org support + 10.x taxonomy (clean branch from v1.5.1) ([2d6fd40](https://github.com/chulit/sonar-agent/commit/2d6fd40ee58e5fead7e8d4ca7637bc3b9e1b41d1))
- SonarCloud org support + 10.x taxonomy (clean branch from v1.5.1) ([39deb85](https://github.com/chulit/sonar-agent/commit/39deb851af99da136f4e1d0b6f512e620c88c020))
- SonarCloud org support + 10.x taxonomy (clean branch from v1.5.1) ([5a8c322](https://github.com/chulit/sonar-agent/commit/5a8c32261a5763fc12fdebb5c278d00c8690fce6))
- SonarCloud org support + 10.x taxonomy (clean branch from v1.5.1) ([a0f615c](https://github.com/chulit/sonar-agent/commit/a0f615c8cfb8399f73d3aa65d5165d2a3a5dd1e5))

## [1.5.1](https://github.com/chulit/sonar-agent/compare/v1.5.0...v1.5.1) (2026-10-09)

### Bug Fixes

- **dispatcher:** harden direct-send paths and honest clipboard fallbacks ([0beb983](https://github.com/chulit/sonar-agent/commit/0beb983b2e7399a847be47b0595bf7a6ce6a6c15))

# [1.5.0](https://github.com/chulit/sonar-agent/compare/v1.4.0...v1.5.0) (2026-10-09)

### Features

- **issues:** add issue lifecycle actions (transitions, assign, comment) ([3a00ef3](https://github.com/chulit/sonar-agent/commit/3a00ef397f39b25579ac829bdd0c0dda1a88da5c))
- **issues:** add issue lifecycle actions (transitions, assign, comment) ([892f53d](https://github.com/chulit/sonar-agent/commit/892f53de3dac49cc9bd7246973fb813edf7f96f1))
- **issues:** add issue lifecycle actions (transitions, assign, comment) ([3641ffa](https://github.com/chulit/sonar-agent/commit/3641ffa0c37626b8df095fbd4fb63c96c1d6c184))
- **issues:** lifecycle actions in sidebar webview ([0eda54f](https://github.com/chulit/sonar-agent/commit/0eda54f01b536ee53be9a66c396fb31b36ef6439))
- **issues:** lifecycle actions webview (extract menu assets to module) ([a4036a5](https://github.com/chulit/sonar-agent/commit/a4036a505c4c7a6c958f02d64abc3b6023162398))

# [1.4.0](https://github.com/chulit/sonar-agent/compare/v1.3.0...v1.4.0) (2026-10-09)

### Features

- **ui:** add Quality Gate status widget to sidebar ([81c3574](https://github.com/chulit/sonar-agent/commit/81c3574f610105a2fd47d469739b9b210e38b29c))
- **ui:** quality gate banner in sidebar webview ([435aadb](https://github.com/chulit/sonar-agent/commit/435aadb7ce429d5bc8d45d55d4de58f484115071))

# [1.3.0](https://github.com/chulit/sonar-agent/compare/v1.2.0...v1.3.0) (2026-09-22)

### Features

- **ui:** add Select All master checkbox to issue lists ([9475713](https://github.com/chulit/sonar-agent/commit/947571321e5a18b377b3ebc3d02b8a189bb46a53))

# [1.2.0](https://github.com/chulit/sonar-agent/compare/v1.1.0...v1.2.0) (2026-09-21)

### Bug Fixes

- **dispatcher:** direct Antigravity dispatch to extension panel and prevent Copilot hijacking ([6ea2bdb](https://github.com/chulit/sonar-agent/commit/6ea2bdba3b330eac0c88fed7b44f90dacdd39b5d))
- **dispatcher:** support Codex extension API dispatch and avoid attaching open file ([c1f29cd](https://github.com/chulit/sonar-agent/commit/c1f29cdf666191370fe79a013bc78714c1039a33))

### Features

- **agent-dispatch:** kirim prompt dan konteks ke claude code ([8cf66ed](https://github.com/chulit/sonar-agent/commit/8cf66ede65d4a6862abef684acbeaac94225d2ac))
- **dispatcher:** integrate google.google-antigravity extension discovery and dispatch ([30582db](https://github.com/chulit/sonar-agent/commit/30582dba3d51456d788d9d8d1492987f6063a398))

# [1.1.0](https://github.com/chulit/sonar-agent/compare/v1.0.0...v1.1.0) (2026-09-20)

### Bug Fixes

- **dispatcher:** safely narrow diagnostic code when mapping issue ([8af9067](https://github.com/chulit/sonar-agent/commit/8af90671af115aa3ba716c5e0945e692b72d3625))
- **docs:** add marketplace and open-vsx badges to readme ([6b40d9f](https://github.com/chulit/sonar-agent/commit/6b40d9ff8e92f7d1fa8b63bc7fc9f35023d6a49d))
- **quality:** resolve TypeScript test errors and clean code smells ([fd67901](https://github.com/chulit/sonar-agent/commit/fd679010d50e857409802cac131279112fbcab7f))
- **scan:** pass active binding to sonar-scanner CLI ([88047b9](https://github.com/chulit/sonar-agent/commit/88047b941d0979a7092a291de1bbd1c480a24490))
- **scan:** resolve static analysis and typing issues in local scanner ([98e0ce7](https://github.com/chulit/sonar-agent/commit/98e0ce79494b3a0b60bb721af0675489def395f2))

### Features

- **client:** fetch security review rating for hotspots and remove redundant endpoint ([19bdd44](https://github.com/chulit/sonar-agent/commit/19bdd44e2ed675fe02ae9d4c7fbfdb998edbbfd0))
- **current-code:** add Current Code tab with SonarLint feed and CLI scan ([a3fa40c](https://github.com/chulit/sonar-agent/commit/a3fa40c03c01b6c7029fa562b3af47c70b2de2d2))
- **dispatcher:** add Codex Agent integration and focus command dispatch ([5987f81](https://github.com/chulit/sonar-agent/commit/5987f81319d3ef3068745a45139855e5936eddba))

# [1.1.0](https://github.com/chulit/sonar-agent/compare/v1.0.0...v1.1.0) (2026-09-20)

### Bug Fixes

- **dispatcher:** safely narrow diagnostic code when mapping issue ([8af9067](https://github.com/chulit/sonar-agent/commit/8af90671af115aa3ba716c5e0945e692b72d3625))
- **quality:** resolve TypeScript test errors and clean code smells ([fd67901](https://github.com/chulit/sonar-agent/commit/fd679010d50e857409802cac131279112fbcab7f))
- **scan:** pass active binding to sonar-scanner CLI ([88047b9](https://github.com/chulit/sonar-agent/commit/88047b941d0979a7092a291de1bbd1c480a24490))
- **scan:** resolve static analysis and typing issues in local scanner ([98e0ce7](https://github.com/chulit/sonar-agent/commit/98e0ce79494b3a0b60bb721af0675489def395f2))

### Features

- **client:** fetch security review rating for hotspots and remove redundant endpoint ([19bdd44](https://github.com/chulit/sonar-agent/commit/19bdd44e2ed675fe02ae9d4c7fbfdb998edbbfd0))
- **current-code:** add Current Code tab with SonarLint feed and CLI scan ([a3fa40c](https://github.com/chulit/sonar-agent/commit/a3fa40c03c01b6c7029fa562b3af47c70b2de2d2))
- **dispatcher:** add Codex Agent integration and focus command dispatch ([5987f81](https://github.com/chulit/sonar-agent/commit/5987f81319d3ef3068745a45139855e5936eddba))

# 1.0.0 (2026-09-20)

### Bug Fixes

- **client:** sort duplications and coverage metrics and enable accepted issues drilldown ([597ee48](https://github.com/chulit/sonar-agent/commit/597ee48ec16c7e5613d56534bfd5527fc9a87b67))
- **config:** register profiles and activeProfileId settings so profile writes succeed ([2e394cf](https://github.com/chulit/sonar-agent/commit/2e394cf5fa938450a23e9595dd53718a8ae69090))
- **webview:** improve initial state sync and fix settings gear icon ([6a72a53](https://github.com/chulit/sonar-agent/commit/6a72a538f730d2281530201e71246b25fbea8a41))
- **webview:** transition immediately to connected view on credentials and fetch measures in parallel ([9c5960b](https://github.com/chulit/sonar-agent/commit/9c5960b422e7175935921768276e7baaadc6edfd))

### Features

- add searchable project combobox and fix project selection persistence ([29ada1b](https://github.com/chulit/sonar-agent/commit/29ada1b55c46f80eb6f318246d8046fa7b84bb9c))
- **agent:** implement dynamic agent discovery, focus dispatch, and Claude Code support ([7f854b8](https://github.com/chulit/sonar-agent/commit/7f854b84c1b6b5b1b99853756ea18e71bd025647))
- **assets:** add flat Sonar wave icon and update branding ([a170965](https://github.com/chulit/sonar-agent/commit/a17096561b49fe916176ed3bc569e9dfe7e2fa57))
- complete Ticket 01 - project scaffold and onboarding connection ([2d02dd4](https://github.com/chulit/sonar-agent/commit/2d02dd4de04ae032cfe5d48a60e9ddd6d0f9a195))
- complete Ticket 02 - auto-detection of project config and project key picker ([ec38110](https://github.com/chulit/sonar-agent/commit/ec381102f5370f9efeae8b270eab3b8941e4bc45))
- complete Ticket 03 - overall code metrics dashboard with container queries ([18ca0d4](https://github.com/chulit/sonar-agent/commit/18ca0d45b7f7070e3b871b7c7a46ae07e08c75b5))
- complete Ticket 04 - issues drilldown and local file navigation ([9cf2000](https://github.com/chulit/sonar-agent/commit/9cf20004088821158fd641ee6d4a09aa6fe203a5))
- complete Tickets 05, 06, 07 - rule enrichment, batch send, and coverage/duplications actions ([ad23cfc](https://github.com/chulit/sonar-agent/commit/ad23cfce3969b7f7cf6c072657a56e429ece1f24))
- **config:** add interactive connection quickpick and credentials wizard ([437844c](https://github.com/chulit/sonar-agent/commit/437844c2fdafef1b09f9c146e0127dcace21cd7a))
- **logging:** add Sonar Agent LogOutputChannel with automatic URL and token redaction ([b9537d3](https://github.com/chulit/sonar-agent/commit/b9537d3a0528a9f753b1b8a6d47279f6affd4887))
- **profiles:** add connection profile store with per-profile secrets ([fff4b12](https://github.com/chulit/sonar-agent/commit/fff4b12cd49cf92866b5f4e5203ba899582de089))
- **profiles:** add profile switcher UI with manage menu and no-profiles state ([cfd26c0](https://github.com/chulit/sonar-agent/commit/cfd26c048fe57510e121f4a408e0f86227ef1fc2))
- **profiles:** migrate legacy single connection and demote properties to suggestion ([e990b84](https://github.com/chulit/sonar-agent/commit/e990b843d0c225541f30b75473d97316bae1268d))
- **webview:** add reactive issues filter bar for severity, author, file, rule, and tests ([62d3fe3](https://github.com/chulit/sonar-agent/commit/62d3fe37855792db26982bff1cdefe1cddb19de1))
