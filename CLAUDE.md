# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Aily Blockly is a hardware development IDE for Arduino/MCU programming with AI-assisted capabilities. It combines visual Blockly programming with a Monaco code editor, targeting both non-professional and professional embedded developers.

**Current branch `feature/web-saas-migration`** is transitioning from a pure Electron desktop app to a hybrid architecture with a web SaaS backend.

## Tech Stack

- **Desktop shell**: Electron 35 (main process in plain JS at `electron/`)
- **Frontend**: Angular 19 (standalone components, lazy-loaded routes, SCSS)
- **UI library**: ng-zorro-antd (Ant Design, dark theme)
- **Visual programming**: Blockly 11 with custom plugins
- **Code editor**: Monaco Editor (C++/Arduino)
- **Backend API** (new, `apps/api/`): NestJS 10, Prisma, PostgreSQL, Redis/BullMQ, S3-compatible storage
- **Shared types**: `packages/shared/` — TypeScript types shared between frontend and API
- **i18n**: ngx-translate with JSON files in `public/i18n/`

## Build & Development Commands

### Desktop (Electron) Mode
```bash
# Install dependencies (two package.json files)
npm i && cd electron && npm i && cd ..

# Dev server + Electron (serves Angular on :4200, then launches Electron)
npm run electron

# Production build (Angular build + electron-builder package)
npm run build
```

### Web SaaS Mode (new architecture)
```bash
# Start infrastructure (Postgres, Redis, MinIO)
docker compose -f docker/docker-compose.yml up -d

# API server
cd apps/api
npm ci
npx prisma generate --schema=../../prisma/schema.prisma
npx prisma migrate dev --schema=../../prisma/schema.prisma
npm run start:dev    # NestJS dev server on :3000

# Frontend (from repo root)
npm start            # Angular dev server on :4200
```

### Type Checking
```bash
# Frontend (Angular)
npx ng build --configuration=production

# API
cd apps/api && npm run typecheck

# Shared package
cd packages/shared && npm run typecheck
```

### Prisma (database)
```bash
cd apps/api
npm run prisma:generate   # Generate client from schema
npm run prisma:migrate    # Run migrations
npm run prisma:push       # Push schema to DB (no migration)
npm run prisma:studio     # Visual DB browser
```

## Architecture

### Two-Process Electron Model
- **Main process** (`electron/main.js`): Window management, IPC handlers, serial port access, PTY terminal, OAuth protocol handling (`ailyblockly://`), auto-updates. All in plain JS (no build step).
- **Renderer** (`src/`): Angular SPA communicating with main process via `window.electronAPI` exposed by `electron/preload.js`.
- **Preload bridge** (`electron/preload.js`): Exposes `ipcRenderer`, `path`, `SerialPort`, `terminal`, `iWindow`, `subWindow`, `oauth` APIs to renderer.

### Web SaaS Architecture (in progress)
- `apps/api/` — NestJS backend with modules: `compile`, `project`, `file`, `config`, `terminal`
- `packages/shared/` — Shared TypeScript types (project, compile, config, websocket)
- `prisma/schema.prisma` — Database schema
- `docker/` — Docker Compose for local dev (Postgres, Redis, MinIO) + compile worker Dockerfiles (ESP32, STM32, NRF5)
- `src/environments/` — Angular environment configs switching between desktop and web API modes
- `src/app/services/platform-adapter.service.ts` — Abstracts Electron vs. Web platform differences

### Frontend Structure (`src/app/`)
- **`pages/`**: Top-level pages — `guide` (welcome), `project-new` (wizard), `playground` (examples)
- **`editors/`**: `blockly-editor/` (visual programming) and `code-editor/` (Monaco)
- **`tools/`**: Bottom panel tools — `aily-chat` (AI assistant), `serial-monitor`, `terminal`, `simulator`, `model-store`, `cloud-space`
- **`windows/`**: Sub-windows opened separately — `settings`, `about`, `model-deploy`, `model-train`
- **`services/`**: 30+ services (see key services below)
- **`configs/`**: Runtime configuration — `api.config.ts` (dynamic API URLs), `board.config.ts`, `ai-config.ts`
- **`components/`**: Shared UI components
- **`interceptors/`**: HTTP auth interceptor with JWT token injection and refresh

### Key Services
| Service | Responsibility |
|---------|---------------|
| `ProjectService` | Project lifecycle, board/library management, file I/O |
| `ConfigService` | App configuration, data loading, region settings |
| `BuilderService` | Compilation orchestration |
| `CmdService` | Command execution with streaming output |
| `SerialService` | Serial port communication |
| `AuthService` | OAuth (GitHub, WeChat), JWT tokens |
| `UiService` | UI state, tool panels, window management |
| `ActionService` | Decoupled event dispatch (`dispatch`/`dispatchWithFeedback`) |
| `PlatformAdapterService` | Abstracts Electron vs Web platform |
| `WsCompileService` | WebSocket-based remote compilation |
| `WsTerminalService` | WebSocket terminal for web mode |

### Routing (lazy-loaded)
```
/main/guide              — Welcome page
/main/project-new        — Project creation
/main/playground/list    — Example browser
/main/blockly-editor     — Blockly visual editor
/main/code-editor        — Monaco code editor
/settings, /about        — Sub-windows
/model-deploy/sscma      — SSCMA model deployment
/model-train/vision/*    — Vision model training
```

### Blockly Integration
- Custom renderer: `aily-zelos` theme
- Custom plugins at `src/app/editors/blockly-editor/components/blockly/plugins/`:
  - `block-plus-minus` — Dynamic block inputs
  - `continuous-toolbox` — Scrollable toolbox
  - `toolbox-search` — Search within toolbox
- Custom fields at `src/app/editors/blockly-editor/components/blockly/custom-field/`
- Code generation produces Arduino C++ from blocks

### API Configuration
`src/app/configs/api.config.ts` uses dynamic getters with runtime-updatable base URLs. Default API: `https://api.aily.pro`, registry: `https://registry.diandeng.tech`.

## Conventions

- **Angular components**: Standalone (no NgModules), SCSS styles, tests skipped by default (see `angular.json` schematics)
- **TypeScript**: `strict: false`, target ES2022, bundler module resolution
- **Component prefix**: `app-`
- **File associations**: `.abi` files are Aily Blockly project files
- **Child tools** (`child/`): Bundled Node.js, 7z, and aily-builder compiler — extracted at install time
- **Platform setup for dev**: On Windows, extract `child/windows/*.7z` to `child/node` and `child/aily-builder`. On macOS, copy `child/macos/*` to `child/`.

## CI Pipeline

GitHub Actions (`.github/workflows/ci.yml`) runs on push to `main`/`feature/*`:
1. Matrix typecheck: `web` (Angular build), `api` (tsc), `shared` (tsc)
2. Build API (`nest build`)
3. Build web (Angular production build)

Node.js 22 required.
