# Architecture & Developer Guide (`Meu Canteiro App`)

Welcome to **Meu Canteiro App**! This guide explains the domain concepts, evolution, directory structure, system architecture, data flows, and development workflows of the project so new developers can get productive quickly.

---

## 1. Domain Overview: Agroforestry Systems (SAF)

The core goal of this application is to help plan **Agroforestry Systems (Sistemas Agroflorestais — SAF)** by combining plants of different **vertical strata** (`estratos`) and **harvest cycles** (`tempo_colheita`) to optimize space, sunlight, and time.

Each plant species has:
- **Vertical Stratum (`estrato`)**: Determines its canopy height and shade tolerance/requirement (`porcentagem_sombra`):
  - `emergente` (Emergent layer — 20% shade / needs 80% sunlight)
  - `alto` (High layer — 40% shade)
  - `medio` (Medium layer — 60% shade)
  - `baixo` (Low layer — 80% shade)
- **Spacing (`espacamento`)**: Required distance/diameter per plant (in cm).
- **Harvest Time (`tempo_colheita`)**: Number of days from planting to harvest.

By combining one species from each of the 4 strata into a planting bed (`canteiro`) of dimensions $X \times Y$, the system calculates how many plants of each species fit in the bed according to their shade percentage and spacing, distributes their $(x, y)$ coordinates, and renders an interactive time-lapse simulation using **Plotly.js** showing plant growth and harvest cycles day by day.

---

## 2. Architectural Evolution

The project originally started as **three separate web repositories/microservices**:
1. **`meu_canteiro_back_end`** (formerly a Python/Flask API, later migrated to Node.js/Express + Sequelize/SQLite): Manages the **Plant Catalog** and **Strata**.
2. **`agroforestry_systems_design`** (Node.js/Express + Sequelize/SQLite): Manages **Planting Beds (`Canteiros`)** and executes the **spatial distribution algorithm**.
3. **`meu_canteiro_front_end`** (Vanilla ES6 JavaScript, HTML5, CSS3, Plotly.js): The client UI that orchestrates calls between both backend APIs and external weather APIs.

### Transition to Electron Desktop App
To distribute the application as a self-contained desktop executable without requiring end users to manually install Node.js, Docker, or start multiple servers, the project was unified into a **monorepo wrapped by Electron**:
- On startup, the **Electron Main Process** (`electron/main.js`) spawns both Express backend servers as child processes (`localhost:5000` and `localhost:5001`).
- It polls both TCP ports until they are accepting connections (`waitForPort`).
- Once both local servers are ready, Electron opens a `BrowserWindow` loading `frontend/meu_canteiro_front_end/index.html`.
- When the user closes the desktop app, Electron terminates both backend child processes (`taskkill` on Windows / `SIGTERM` on Unix).

---

## 3. Repository Structure

```text
meu_canteiro_app/
├── package.json                  # Root Electron configuration, scripts, and electron-builder rules
├── installer.nsh                 # Custom NSIS Windows installer macro
├── build-resources/              # Portable binaries bundled into production builds
│   └── node.exe                  # Standalone Node runtime used by packaged Electron app to spawn backends
├── electron/                     # Electron Desktop Wrapper
│   ├── main.js                   # Main process: spawns backends, waits for ports 5000/5001, manages window
│   └── preload.js                # Context-isolated preload script exposing window.api
├── backend/
│   ├── meu_canteiro_back_end/    # API 1 (Port 5000): Plant & Stratum Catalog Service
│   │   ├── package.json
│   │   ├── database/             # Local SQLite database (database.sqlite)
│   │   └── src/
│   │       ├── app.js            # Express app entry point, Sequelize sync & DB seeding
│   │       ├── config/           # DB config (db.js), seed data (initData.js, populateDb.js), Swagger, Winston logger
│   │       ├── controllers/      # Business logic (plantasController.js, mock canteirosController.js)
│   │       ├── models/           # Sequelize models: Planta.js, Estrato.js
│   │       ├── routes/           # Express routers: planta.js, canteiro.js
│   │       └── schemas/          # Response serializers (plantas.js)
│   └── agroforestry_systems_design/ # API 2 (Port 5001): Canteiro Management & Spatial Distribution Service
│       ├── package.json
│       ├── database/             # Local SQLite database (database.sqlite)
│       └── src/
│           ├── app.js            # Express app entry point, Sequelize sync & DB seeding
│           ├── config/           # DB config, seed data (populateDb.js), Swagger, Winston logger
│           ├── controllers/      # Canteiro CRUD & distribution trigger (canteiroController.js)
│           ├── models/           # Canteiro.js (includes Canteiro.prototype.distribuirPlantas algorithm)
│           ├── routes/           # Express router (canteiro.js)
│           └── schemas/          # Response serializers (canteiro.js)
└── frontend/
    └── meu_canteiro_front_end/   # Client UI (Vanilla JS + Plotly.js)
        ├── index.html            # Main application layout (Canteiro workspace + collapsible sidebar forms)
        ├── styles.css            # Application styling
        ├── config.js             # API base URLs (localhost:5000, localhost:5001, BrasilAPI, etc.)
        ├── main.js               # DOM event listeners, UI state orchestration, form population
        ├── modules/
        │   ├── canteiro.js       # Canteiro CRUD calls, multi-API orchestration, and Plotly.js time-lapse animation
        │   ├── plantas.js        # Plant CRUD calls to API 1 (Port 5000)
        │   └── previsao-tempo.js # Weather forecast integration via BrasilAPI (CPTEC/INPE)
        └── resources/            # Icons, images, and static assets
```

---

## 4. System Architecture & Data Flow

```mermaid
flowchart TD
    subgraph Electron["Electron Desktop Shell (electron/main.js)"]
        MainProc["Electron Main Process"]
        Renderer["BrowserWindow (Renderer Process)\nfrontend/meu_canteiro_front_end"]
    end

    subgraph Backends["Local Node.js Child Processes"]
        API1["API 1: meu_canteiro_back_end\nExpress Server (Port 5000)"]
        API2["API 2: agroforestry_systems_design\nExpress Server (Port 5001)"]
        DB1[("SQLite DB\nPlanta & Estrato")]
        DB2[("SQLite DB\nCanteiro")]
    end

    subgraph External["External Web Services"]
        BrasilAPI["BrasilAPI (CPTEC/INPE)\n6-Day Weather Forecast"]
        PlotlyCDN["Plotly.js CDN\n(plotly-3.0.1.min.js)"]
    end

    MainProc -->|"1. spawn(nodePath, app.js)"| API1
    MainProc -->|"1. spawn(nodePath, app.js)"| API2
    MainProc -->|"2. waitForPort(5000 & 5001)\n3. loadFile(index.html)"| Renderer

    API1 --- DB1
    API2 --- DB2

    Renderer -->|"CRUD /planta, /plantas\nPOST /plantasInfo"| API1
    Renderer -->|"CRUD /canteiro, /canteiros\nGET /canteiroDestribuido"| API2
    Renderer -->|"GET /cidade & /clima/previsao"| BrasilAPI
    Renderer -.->|"Loads library"| PlotlyCDN
```

### Key Workflow: Creating and Visualizing a Planting Bed (`Canteiro`)

Because the two backends do not communicate with each other directly, **the Frontend acts as the orchestrator** between API 1 (`:5000`) and API 2 (`:5001`):

```mermaid
sequenceDiagram
    actor User
    participant UI as Frontend (modules/canteiro.js)
    participant API1 as API 1: Plant Catalog (:5000)
    participant API2 as API 2: Canteiro Design (:5001)

    Note over User, API2: Phase 1: Creating a Canteiro
    User->>UI: Enters Name, X, Y & selects 1 Plant per Stratum (IDs)
    UI->>API1: POST /plantasInfo { plantas: [{ id_planta, estrato }, ...] }
    API1-->>UI: Full plant details enriched with stratum shade % (sombra)
    UI->>API2: PUT /canteiro { nome_canteiro, x_canteiro, y_canteiro, plantas_canteiro }
    API2-->>UI: 200 OK (Saved in API 2 SQLite DB)

    Note over User, API2: Phase 2: Visualizing Spatial & Temporal Distribution
    User->>UI: Clicks "Visualizar"
    UI->>API2: GET /canteiroDestribuido?nome_canteiro=...
    Note right of API2: Runs Canteiro.prototype.distribuirPlantas()<br/>Calculates grid coordinates [x, y] per plant
    API2-->>UI: Returns plantas_canteiro_destribuidas grouped by stratum
    UI->>UI: criarGrafico() generates Plotly frames (Day 0 to max tempo_colheita)
    UI-->>User: Renders interactive 2D scatter plot with Play/Pause time slider
```

---

## 5. Deep Dive into the Components

### 5.1. Electron Main Process (`electron/main.js`)
- **Binary Resolution**:
  - In development (`!app.isPackaged`), it uses `process.execPath` to spawn the backends.
  - In production (`app.isPackaged`), it uses a bundled `node.exe` copied from `build-resources/node.exe` into `process.resourcesPath`.
- **Startup Synchronization**: `startBackends()` spawns both backends with `stdio: 'inherit'` and uses `waitForPort(5000)` and `waitForPort(5001)` (30s timeout) before creating the `BrowserWindow`.
- **Logging**: Writes startup diagnostics and uncaught exceptions to `~/meu_canteiro_log.txt`.
- **Process Cleanup**: Hooks into `before-quit` and `quit` events to run `taskkill /pid <pid> /f /t` on Windows (or `SIGTERM` on Linux/macOS) so orphaned Node processes don't keep ports 5000/5001 locked after closing the window.

### 5.2. Backend 1: Plant Catalog (`backend/meu_canteiro_back_end`)
- **Port**: `5000` (Swagger UI available at `http://localhost:5000/api-docs`)
- **Database**: SQLite via Sequelize (`backend/meu_canteiro_back_end/database/database.sqlite`). Automatically seeded on first run via `src/config/populateDb.js` and `src/config/initData.js` with 4 strata and 22 default Brazilian agroforestry species.
- **Models**:
  - `Estrato` (`nome_estrato` PK, `porcentagem_sombra`)
  - `Planta` (`id_planta` PK, `nome_planta` Unique, `tempo_colheita`, `espacamento`, `estrato` FK)
- **Endpoints (`src/routes/planta.js`)**:
  - `GET /plantas`: Lists all registered plants.
  - `PUT /planta`: Creates a new plant (accepts `multipart/form-data` via `multer`).
  - `POST /planta`: Updates an existing plant by `nome_planta`.
  - `DELETE /planta?nome_planta=...`: Deletes a plant by name.
  - `POST /plantasInfo`: Accepts an array of `{ id_planta, estrato }` and joins `Planta` with `Estrato` to return the complete attributes (`espacamento`, `estrato`, `nome_planta`, `sombra`, `tempo_colheita`) needed by API 2.

### 5.3. Backend 2: Agroforestry Design (`backend/agroforestry_systems_design`)
- **Port**: `5001` (Swagger UI available at `http://localhost:5001/api-docs`)
- **Database**: SQLite via Sequelize (`backend/agroforestry_systems_design/database/database.sqlite`). Seeded on first run with sample beds (`Canteiro1`, `Canteiro2`).
- **Model (`src/models/canteiro.js`)**:
  - `Canteiro` (`id_canteiro` PK, `nome_canteiro` Unique, `x_canteiro`, `y_canteiro`, `plantas_canteiro` JSON).
- **Spatial Distribution Algorithm (`Canteiro.prototype.distribuirPlantas`)**:
  1. Sorts the selected plants by harvest time (`tempo_colheita` ascending, prioritizing faster crops).
  2. Calculates total bed area: $\text{Area} = X \times Y$.
  3. Calculates available area for each stratum based on its shade/occupancy percentage: $\text{Stratum Area} = \text{Area} \times (\text{sombra} / 100)$.
  4. Computes individual plant area ($\text{espacamento}^2$) and determines how many plants fit (`num_plantas_possiveis`).
  5. Distributes the plants into an $(X, Y)$ grid while ensuring horizontal and vertical spacing (`espacamento_x`, `espacamento_y`) are at least the plant's minimum `espacamento`.
- **Endpoints (`src/routes/canteiro.js`)**:
  - `GET /canteiros`: Lists all saved planting beds.
  - `GET /canteiro?nome_canteiro=...`: Fetches a specific bed by name.
  - `PUT /canteiro`: Creates a new planting bed.
  - `POST /canteiro`: Updates an existing planting bed.
  - `DELETE /canteiro?nome_canteiro=...`: Deletes a planting bed by name.
  - `GET /canteiroDestribuido?nome_canteiro=...`: Loads the bed, executes `distribuirPlantas()`, and returns the coordinate arrays per stratum.

### 5.4. Frontend (`frontend/meu_canteiro_front_end`)
- **Architecture**: Modular ES6 (`type="module"` in `index.html`) without a bundler step.
- **Time-Lapse Simulation (`criarGrafico` in `modules/canteiro.js`)**:
  - Uses **Plotly.js** to create a 2D scatter plot representing the physical bed ($0 \dots X$, $0 \dots Y$).
  - Generates animation frames for every day from `dia = 0` up to `maxDias` (the longest `tempo_colheita` among the 4 plants).
  - For each day, a plant's marker diameter grows linearly using modulo arithmetic:
    $$\text{ciclo} = \text{dia} \bmod \text{tempo\_colheita}, \quad \text{tamanhoAtual} = \frac{\text{diametro} \times \text{ciclo}}{\text{tempo\_colheita}}$$
    This visually demonstrates multiple harvest cycles of short-cycle crops (like pumpkin or radish) occurring while long-cycle emergent trees (like coconut or eucalyptus) are still maturing!
- **Weather Forecast (`modules/previsao-tempo.js`)**:
  - Queries `https://brasilapi.com.br/api/cptec/v1/cidade/{cityName}` to resolve the CPTEC city ID, then fetches a 1-to-6-day weather forecast from `/clima/previsao/{cityId}/{days}`.

---

## 6. Getting Started (Developer Setup)

### Prerequisites
- **Node.js** (v18+ recommended)
- **npm**

### Installing Dependencies
Because the repository contains the root Electron shell plus two independent backend packages, install dependencies in all three directories:

```powershell
# 1. Install root Electron dependencies
npm install

# 2. Install API 1 (Plant Catalog) dependencies
cd backend/meu_canteiro_back_end
npm install

# 3. Install API 2 (Agroforestry Design) dependencies
cd ../agroforestry_systems_design
npm install
cd ../..
```

### Running in Development Mode
From the root directory:

```powershell
# Starts Electron and automatically opens Chrome DevTools (--dev)
npm run dev

# Or start without DevTools:
npm start
```

> **Note on Running Backends Independently**:  
> If you want to work on or test the backends standalone (outside Electron), you can start each backend in its own terminal with `npm run dev` (uses `nodemon`) and open `frontend/meu_canteiro_front_end/index.html` via a local static server. While running, you can explore their interactive Swagger documentation at:
> - **Plant Catalog API**: http://localhost:5000/api-docs
> - **Agroforestry Design API**: http://localhost:5001/api-docs

### Building the Windows Installer
To package the app into `dist/` (NSIS installer, portable executable, and zip):

```powershell
npm run build
```

`electron-builder` packages `electron/**/*` and copies `build-resources/node.exe`, `frontend/`, and `backend/` into the app's `resources/` directory (`extraResources` in `package.json`).

---

## 7. Known Technical Debt & Tips for New Contributors

When contributing to or refactoring this codebase, keep the following technical details in mind:

1. **Editing a Canteiro (`editarCanteiro` in `frontend/meu_canteiro_front_end/modules/canteiro.js`)**:
   - Currently, `criarCanteiro` calls `montarPlantasCanteiro(canteiro)` and sends a JSON payload to `PUT /canteiro`.
   - However, `editarCanteiro` sends `application/x-www-form-urlencoded` (`new URLSearchParams(formData)`) with undefined fields (`canteiro.id_planta_emergente`, etc.) to `POST /canteiro`, whereas API 2 (`agroforestry_systems_design`) only registers `express.json()` and expects `{ nome_canteiro, x_canteiro, y_canteiro, plantas_canteiro }`. Updating `editarCanteiro` to call `montarPlantasCanteiro(canteiro)` and send `JSON.stringify(canteiroMontado)` with `'Content-Type': 'application/json'` will fix canteiro editing.
2. **Spatial Distribution Loop (`distribuirPlantas` in `backend/agroforestry_systems_design/src/models/canteiro.js`)**:
   - In the `while (espacamento_x < espacamento)` loop (line 64), if `espacamento_y < espacamento` becomes true (e.g., when a bed's $Y$ dimension is smaller than twice the plant's spacing), `continue` skips incrementing `num_plantas_y`, which can cause an infinite loop locking the port 5001 worker. Always validate that $X$ and $Y$ are large enough for the selected plant spacings or add a loop termination guard.
3. **Offline / External CDN Dependency**:
   - `index.html` loads Plotly (`https://cdn.plot.ly/plotly-3.0.1.min.js`) from a remote CDN. Bundling `plotly.min.js` locally in `frontend/meu_canteiro_front_end/resources/` would allow the Canteiro visualizer to work 100% offline.
4. **Development Mode Process Spawning (`electron/main.js`)**:
   - When running unpackaged (`!app.isPackaged`), `nodePath` defaults to `process.execPath` (which is `electron.exe`). While Electron can execute Node scripts when `ELECTRON_RUN_AS_NODE=1` is set (or via system `node`), setting `ELECTRON_RUN_AS_NODE: '1'` in the `spawn` environment options ensures `electron.exe` behaves strictly as a Node.js binary rather than launching extra Electron instances in development.
5. **Unused Mock Route in API 1**:
   - `backend/meu_canteiro_back_end/src/routes/canteiro.js` and `canteirosController.js` are legacy mock stubs on port 5000. Actual canteiro persistence lives in API 2 (`backend/agroforestry_systems_design` on port 5001).

---

## 8. Roadmap: Windows Startup Optimization & Architecture Improvement Plan

On Windows, the application currently experiences slow cold startup times because Electron blocks window creation while spawning two external `node.exe` processes from unpacked directories (`extraResources`), waiting for sequential database initialization, and downloading a 3.5 MB remote script (`plotly.min.js`) in `<head>`.

Below is the step-by-step action plan to optimize startup performance and modernize the architecture, divided into **Phase 1 (Quick Wins)**, **Phase 2 (Bug Fixes & Stability)**, and **Phase 3 (Target Unified Architecture)**.

```mermaid
flowchart LR
    P1["Phase 1: Fast Startup\n(Non-blocking UI, ELECTRON_RUN_AS_NODE,\nbulkCreate, Local Plotly)"] --> P2["Phase 2: Bug Fixes\n(Fix editarCanteiro payload,\nGuard distribuirPlantas loop)"] --> P3["Phase 3: Unified Architecture\n(Merge 2 Backends into 1,\nSingle SQLite in userData, ASAR)"]
```

### Phase 1: Quick Wins for Fast Windows Startup (Cut Launch Time by ~60–75%)

- [ ] **Step 1.1: Eliminate Bundled `node.exe` via `ELECTRON_RUN_AS_NODE=1` (`electron/main.js`)**
  - **Problem**: In development, `process.execPath` launches two full Chromium/Electron instances without `ELECTRON_RUN_AS_NODE=1`. In production, shipping a separate `build-resources/node.exe` adds ~80 MB and triggers extra Windows Defender binary scans.
  - **Action**: Always use `process.execPath` as the runtime binary and pass `ELECTRON_RUN_AS_NODE: '1'` in the `spawn()` environment options for both backends. Remove `build-resources/node.exe` from `extraResources` in `package.json`.

- [ ] **Step 1.2: Decouple Window Creation from Backend Boot (`electron/main.js` & `frontend/`)**
  - **Problem**: `createWindow()` awaits `startBackends()` before creating `BrowserWindow`, leaving the user staring at nothing for several seconds.
  - **Action**: Instantiate and display `BrowserWindow` immediately in `createWindow()` (showing a lightweight loading indicator in `index.html`), while `startBackends()` runs concurrently. Reduce `waitForPort` polling interval from `200ms` to `50ms`.

- [ ] **Step 1.3: Optimize Database Seeding & Listen Order (`backend/*/src/app.js` & `populateDb.js`)**
  - **Problem**: `meu_canteiro_back_end/src/config/populateDb.js` runs 26 individual `await Model.create(...)` queries inside `for` loops before `app.listen(5000)` is even called.
  - **Action**: Replace sequential `.create()` loops with single transactional `Estrato.bulkCreate(...)` and `Planta.bulkCreate(...)` calls. Start `app.listen()` immediately or bind port listening as soon as `sequelize.sync()` finishes.

- [ ] **Step 1.4: Bundle `plotly.min.js` Locally (`frontend/meu_canteiro_front_end/index.html`)**
  - **Problem**: `<script src="https://cdn.plot.ly/plotly-3.0.1.min.js"></script>` in `<head>` blocks HTML parsing while downloading 3.5 MB over the network, and breaks visualization when offline.
  - **Action**: Save `plotly-3.0.1.min.js` locally under `frontend/meu_canteiro_front_end/resources/js/plotly-3.0.1.min.js` and load it with `defer`.

---

### Phase 2: Core Bug Fixes & Stability

- [ ] **Step 2.1: Fix `editarCanteiro` Request Format (`frontend/meu_canteiro_front_end/modules/canteiro.js`)**
  - **Problem**: `editarCanteiro()` currently sends `URLSearchParams(formData)` with undefined fields (`id_planta_emergente`, etc.) to `POST /canteiro`, while API 2 expects `application/json` with `{ nome_canteiro, x_canteiro, y_canteiro, plantas_canteiro }`.
  - **Action**: Update `editarCanteiro(canteiro)` to call `await montarPlantasCanteiro(canteiro)` and send `JSON.stringify(canteiroMontado)` with `headers: { 'Content-Type': 'application/json' }`.

- [ ] **Step 2.2: Prevent Infinite Loop in `distribuirPlantas` (`backend/agroforestry_systems_design/src/models/canteiro.js`)**
  - **Problem**: Inside `while (espacamento_x < espacamento)`, the check `if (espacamento_y < espacamento) continue;` skips incrementing `num_plantas_y`, causing an infinite loop that freezes API 2 whenever a bed's $Y$ dimension is small relative to plant spacing.
  - **Action**: Replace `continue` with `break` (or validate grid bounds upfront) so plants that exceed the Y-axis spacing gracefully stop subdividing rows.

---

### Phase 3: Target Desktop Architecture (Long-Term Consolidation)

- [ ] **Step 3.1: Merge Both Backends into a Single Express / IPC Service**
  - **Problem**: Running two separate Node.js servers (`:5000` and `:5001`) with duplicated dependencies (`express`, `sequelize`, `sqlite3`, `swagger-ui-express`, `winston`) wastes memory, disk space (~200 MB), and doubles cold startup time.
  - **Action**: Consolidate `Planta`, `Estrato`, and `Canteiro` models, routes, and controllers into a single backend service (or invoke controllers directly in the Electron Main Process via `ipcMain.handle` / `ipcRenderer.invoke`).

- [ ] **Step 3.2: Unified SQLite Database in `app.getPath('userData')`**
  - **Problem**: Storing `.sqlite` files inside the app installation directory fails if installed in read-only directories (e.g., `C:\Program Files`) and wipes user data on app updates. Also, separate DBs force `Canteiro` to store denormalized JSON snapshots of plants.
  - **Action**: Move the SQLite storage path to `path.join(app.getPath('userData'), 'database.sqlite')` (passed via environment variable `DB_PATH` from Electron's main process) and link `Canteiro` directly to `Planta` via relational foreign keys.

- [ ] **Step 3.3: Package Application with ASAR (`package.json`)**
  - **Problem**: Copying `backend/` and `frontend/` via `extraResources` leaves 15,000+ loose files on the Windows NTFS filesystem, causing heavy Windows Defender real-time scan delays on launch.
  - **Action**: Include `frontend/**/*` and the unified `backend/**/*` in `build.files` (inside `app.asar`) and use `asarUnpack` only for native binary addons (`**/node_modules/sqlite3/**`).

