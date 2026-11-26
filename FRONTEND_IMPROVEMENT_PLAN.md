# Frontend & Plant Growth Visualization Improvement Plan

This document outlines the analysis and step-by-step implementation plan to improve the **Frontend UI/UX (`frontend/meu_canteiro_front_end`)** and the **Plant Spatial & Temporal Growth Graphic (`criarGrafico` in `modules/canteiro.js`)**.

---

## 1. Current Diagnosis & Bottlenecks

### 1.1. Visualization & Animation Performance (`modules/canteiro.js`)
1. **Heavy Frame Pre-Computation Freezes the Browser**:
   - Currently, `criarGrafico(dados)` loops from `dia = 0` to `maxDias` (`for (let dia = 0; dia <= maxDias; dia++)`) and pre-generates a full Plotly `frame` (with 4 scatter traces) and a slider step for **every single day**.
   - When long-cycle species are selected (e.g., *Juçara* at `2555` days or *Amora* at `1800` days), the frontend allocates **2,556 frames (>10,200 trace objects)** and registers them via `Plotly.addFrames()`. This freezes the UI thread for several seconds and consumes excessive memory.
2. **Invalid Playback Frame Duration (`0.5ms`)**:
   - The Plotly `Play` button configures `frame: { duration: 0.5, redraw: true }` and `transition: { duration: 0.1 }`. Since browsers render at 60 FPS (~16.6ms per frame), requesting a full SVG redraw every `0.5ms` saturates the main thread and causes choppy, unpredictable playback speeds.
3. **Inaccurate Physical Canopy Sizing (`sizeref: 2`)**:
   - Marker diameters use `sizemode: 'diameter'` with a hardcoded pixel divisor (`sizeref: 2`). Because Plotly marker sizes are in **screen pixels (`px`)** rather than **axis data coordinates (`cm`)**, a plant with `espacamento: 200` always renders at `100px` regardless of whether the bed is $200\text{ cm} \times 100\text{ cm}$ or $2000\text{ cm} \times 1000\text{ cm}$, and markers do not scale when zooming in/out.
4. **Harvest Day Disappearance (`dia % tempo_colheita === 0`)**:
   - Plant growth is calculated as `const ciclo = dia % tempo; const tamanhoAtual = (diametro * ciclo / tempo);`.
   - On the exact harvest day (`dia === tempo_colheita`, including `dia === maxDias` at the end of the slider), `dia % tempo` evaluates to `0`, causing the mature plant marker to vanish (`size = 0`) right when it reaches harvest.
5. **No Distinction Between Short-Cycle Replanting and Perennial Canopy Persistence**:
   - In an Agroforestry System (SAF), short/medium cycle crops (`baixo` / `medio`) go through multiple harvest/replanting cycles while tall/emergent perennials (`alto` / `emergente`) establish a permanent canopy and yield recurring harvests. The visualization currently resets even 7-year emergent trees back to size `0` and provides no harvest cycle counter.
6. **Top-Down View Only (No Vertical Stratum or Harvest Timeline View)**:
   - The scatter plot only shows $(X, Y)$ positions from above. It does not visually communicate the **vertical heights/strata** (`emergente > alto > medio > baixo`) or a clear chronological **Harvest Schedule / Timeline**.

### 1.2. Frontend UI/UX & Code Quality (`index.html`, `main.js`, `styles.css`, `modules/plantas.js`)
1. **Dead Code for Results Table (`#tabela_resultado` & `inserirLista`)**:
   - `index.html` contains `<table id="tabela_resultado"></table>` (hidden via `display: none` in `styles.css`), and `modules/canteiro.js` defines `inserirLista()`, which is never called. Users cannot see how many plants of each species were placed in the bed or their total harvest cycles.
2. **Blocking `alert()` Dialogs & Full Page Reloads (`window.location.reload()`)**:
   - In `modules/plantas.js`, adding, editing, or deleting a plant triggers a native `alert()` followed by `window.location.reload()`. In Electron on Windows, native `alert()`/`confirm()` dialogs block the renderer process and can cause input focus lockups.
3. **Edit Plant Form Does Not Pre-Fill Current Plant Data**:
   - Selecting a plant in `#nomePlantaEdit` leaves `Estrato`, `Tempo para colheita`, and `Espaçamento` empty instead of loading the selected plant's existing attributes.
4. ** Broken Canteiro Edit Request (`editarCanteiro`)**:
   - `editarCanteiro()` sends `URLSearchParams(formData)` with undefined fields (`id_planta_emergente`, etc.) instead of calling `montarPlantasCanteiro()` and sending JSON to `POST /canteiro`.
5. **Rigid Single-Column Layout (`min-width: 50rem`)**:
   - Forms use `min-width: 50rem` in a vertical stack, forcing excessive scrolling in the `1200x800` Electron window instead of using a responsive two-column desktop dashboard layout.

---

## 2. Step-by-Step Implementation Plan

```mermaid
flowchart TD
    S1["Phase 1: High-Performance Growth Engine\n(Replace 2,500+ Plotly frames with real-time\nrequestAnimationFrame + speed controls)"]
    S2["Phase 2: True Spatial & Ecological Modeling\n(Coordinate-accurate canopy scaling,\nharvest cycle tracking, harvest pulse)"]
    S3["Phase 3: SAF Analytics & Multi-View Dashboard\n(Activate #tabela_resultado summary,\nHarvest Timeline Bar & Vertical Profile)"]
    S4["Phase 4: Frontend UX & State Polish\n(Fix editarCanteiro, auto-fill Edit Plant form,\nreplace alert/reload with Toast & live DOM updates)"]

    S1 --> S2 --> S3 --> S4
```

---

### Phase 1: High-Performance Growth Animation Engine (`modules/canteiro.js`)

- [ ] **Step 1.1: Replace Pre-Allocated Plotly Frames with Real-Time `Plotly.restyle` Animation**
  - **Goal**: Eliminate the 3–8 second freeze when clicking **"Visualizar"** on beds with long-cycle trees.
  - **Implementation**:
    - Render the initial Plotly scatter plot (`Plotly.newPlot`) with **only 4 traces** (one per stratum: `emergente`, `alto`, `medio`, `baixo`) and **zero pre-allocated `fig.frames`**.
    - Build a lightweight custom HTML Timeline Controller bar directly below `#graphDiv` containing:
      - **Play / Pause button**
      - **Speed selector**: `1x (7 dias/s)`, `2x (30 dias/s)`, `5x (90 dias/s)`, `10x (180 dias/s)`
      - **Interactive Day Slider** (`<input type="range" min="0" max="${maxDias}">`)
      - **Live Day & Year Counter badge** (e.g., `Dia 420 / 2555 (1 ano, 1 mês e 25 dias)`)
    - Use `requestAnimationFrame` during playback to compute the current day's marker sizes and update the chart at a smooth 60 FPS using `Plotly.restyle('graphDiv', { 'marker.size':sizesByTrace, customdata: customDataByTrace })`.

---

### Phase 2: True Spatial & Ecological Modeling (`modules/canteiro.js`)

- [ ] **Step 2.1: Coordinate-Accurate Canopy Scaling (cm to plot pixels)**
  - **Goal**: Ensure a plant with `espacamento: 200` (200 cm diameter) physically spans 200 units on the $X/Y$ axes and scales accurately when the user zooms or resizes the chart.
  - **Implementation**:
    - Calculate `sizeref` dynamically based on the plot's rendered pixel width (`_fullLayout._size.w`) and the visible axis span (`xaxis.range[1] - xaxis.range[0]`):
      $$\text{pixelsPerCm} = \frac{\text{plotInnerWidthPx}}{X_{\max} - X_{\min}}, \quad \text{diametroPx} = \text{diametroCm} \times \text{pixelsPerCm}$$
    - Attach a `plotly_relayout` listener on `#graphDiv` so zooming or panning automatically recalculates marker pixel sizes to stay locked to physical bed coordinates.

- [ ] **Step 2.2: Improved Growth Math, Harvest Milestones & Cycle Counter**
  - **Goal**: Prevent plants from disappearing (`size = 0`) on their harvest day and show clear harvest cycle status.
  - **Implementation**:
    - Update the growth calculation for day $d$ and harvest time $T$:
      - At $d = 0$: show a minimum seedling marker size (e.g., 10% of max diameter) so all planted positions are visible at Day 0.
      - For $d > 0$:
        - Compute completed harvest count: $\text{colheitasRealizadas} = \lfloor d / T \rfloor$.
        - Compute current cycle day: $\text{diaCiclo} = ((d - 1) \bmod T) + 1$ (ranges from $1 \dots T$, so on harvest day $d = k \cdot T$, $\text{diaCiclo} = T$ and the plant is at **100% full size** instead of `0`).
      - When a plant is within a harvest window ($\text{diaCiclo} = T$ or within 3 days of harvest), highlight its marker border (`marker.line.width = 3`, gold/bright green ring) to visually signal **"Ready for Harvest!"**.
    - Enrich the hover tooltip (`hovertemplate`) with:
      - **Current Growth %**: `%{customdata[5]}%`
      - **Completed Harvests**: `%{customdata[6]} colheita(s)`
      - **Days Until Next Harvest**: `%{customdata[7]} dias`

---

### Phase 3: SAF Analytics Table & Multi-View Visualization (`index.html`, `modules/canteiro.js`, `styles.css`)

- [ ] **Step 3.1: Activate & Populate `#tabela_resultado` (SAF Planning Summary Table)**
  - **Goal**: Turn the unused `#tabela_resultado` element into an actionable agroforestry planning table whenever a canteiro is visualized.
  - **Implementation**:
    - Display `#tabela_resultado` above or alongside `#graphDiv` with columns:
      1. **Estrato** (Badge with stratum color: `Emergente`, `Alto`, `Médio`, `Baixo`)
      2. **Espécie (`nome_planta`)**
      3. **Qtd. de Plantas no Canteiro** (`plantas.length` calculated by the spatial distribution algorithm)
      4. **Espaçamento / Diâmetro** (`espacamento` cm)
      5. **Sombra / Ocupação** (`sombra` %)
      6. **Ciclo de Colheita** (`tempo_colheita` dias)
      7. **Total de Ciclos no Período** ($\lfloor \text{maxDias} / \text{tempo\_colheita} \rfloor$ harvests over the bed's full timeline)

- [ ] **Step 3.2: Add a Harvest Timeline / Vertical Stratum Strip**
  - **Goal**: Help the user understand *vertical stratification* and *temporal succession* at a glance.
  - **Implementation**:
    - Render a compact **Harvest Timeline Bar** showing each of the 4 strata as horizontal tracks from Day `0` to `maxDias`, with markers indicating every harvest event along the timeline and a vertical cursor line synced with the current slider day.

---

### Phase 4: Frontend UX, State Management & Bug Fixes (`main.js`, `modules/plantas.js`, `modules/canteiro.js`, `styles.css`)

- [ ] **Step 4.1: Fix `editarCanteiro` API Payload (`modules/canteiro.js`)**
  - **Implementation**: Update `editarCanteiro(canteiro)` to enrich plant IDs via `await montarPlantasCanteiro(canteiro)` and send `JSON.stringify(canteiroMontado)` with `Content-Type: application/json` to `POST /canteiro`, matching API 2's controller contract.

- [ ] **Step 4.2: Auto-Populate Edit Plant Form When Selecting a Species (`main.js`)**
  - **Implementation**: Store the fetched `plantas` list in state. When the user changes `#nomePlantaEdit`, find the matching plant object and automatically populate `#editEstrato`, `#editTempoColheita`, and `#editEspacamento` with its current values.

- [ ] **Step 4.3: Replace Blocking `alert()` and `window.location.reload()` with In-Place Updates & Toast Notifications**
  - **Implementation**:
    - Add a non-blocking Toast notification component (`showToast(message, type)`) in place of `alert()`.
    - After creating, editing, or deleting a plant in `modules/plantas.js`, re-fetch `todasPlantas()` and refresh the `<select>` options in-place instead of calling `window.location.reload()`.

- [ ] **Step 4.4: Responsive Desktop Dashboard Layout (`styles.css` & `index.html`)**
  - **Implementation**:
    - Replace fixed `min-width: 50rem` form rules with a responsive CSS Grid/Flexbox dashboard layout so the 1200x800 Electron window displays the Canteiro Controls & Summary Table cleanly alongside the Interactive Plotly Growth Chart.
    - Bundle `plotly-3.0.1.min.js` locally in `frontend/meu_canteiro_front_end/resources/` for fast, offline-ready rendering.
