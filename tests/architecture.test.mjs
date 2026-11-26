import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Ensure backends don't auto-bind ports on import before we control the lifecycle
process.env.NODE_ENV = 'test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');

// Import Backend 1 (Plant Catalog) modules
import sequelize1 from '../backend/meu_canteiro_back_end/src/config/db.js';
import { populateDb as populateDb1 } from '../backend/meu_canteiro_back_end/src/config/populateDb.js';
import Planta from '../backend/meu_canteiro_back_end/src/models/Planta.js';
import Estrato from '../backend/meu_canteiro_back_end/src/models/Estrato.js';
import {
  getPlantas,
  addPlanta,
  updatePlanta,
  deletePlanta,
  getInfoPlantas
} from '../backend/meu_canteiro_back_end/src/controllers/plantasController.js';

// Import Backend 2 (Agroforestry Design) modules
import sequelize2 from '../backend/agroforestry_systems_design/src/config/db.js';
import { populateDb as populateDb2 } from '../backend/agroforestry_systems_design/src/config/populateDb.js';
import Canteiro from '../backend/agroforestry_systems_design/src/models/canteiro.js';
import {
  createCanteiro,
  getCanteiro,
  getAllCanteiros,
  updateCanteiro,
  deleteCanteiro,
  getCanteiroDistribuido
} from '../backend/agroforestry_systems_design/src/controllers/canteiroController.js';
import {
  calcularEstadoPlantaNoDia,
  formatarDuracaoDias
} from '../frontend/meu_canteiro_front_end/modules/canteiro.js';

// Helper to invoke an Express controller handler in-process without opening TCP sockets
async function callController(handler, { body = {}, query = {}, params = {} } = {}) {
  const req = { body, query, params };
  let statusCode = 200;
  let jsonBody = null;

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      jsonBody = payload;
      return this;
    }
  };

  await handler(req, res);
  return { status: statusCode, data: jsonBody };
}

test.before(async () => {
  await sequelize1.sync();
  await populateDb1();

  await sequelize2.sync();
  await populateDb2();
});

test.after(async () => {
  await sequelize1.close();
  await sequelize2.close();
});

test('1. Electron Startup & Packaging Configuration Checks', () => {
  const mainJs = fs.readFileSync(path.join(rootDir, 'electron', 'main.js'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const indexHtml = fs.readFileSync(
    path.join(rootDir, 'frontend', 'meu_canteiro_front_end', 'index.html'),
    'utf8'
  );

  // Verify ELECTRON_RUN_AS_NODE is passed to spawned child processes
  assert.match(mainJs, /ELECTRON_RUN_AS_NODE:\s*['"]1['"]/);
  assert.match(mainJs, /const nodePath\s*=\s*process\.execPath/);

  // Verify bundled node.exe is no longer required in extraResources
  const extraResources = pkgJson.build?.extraResources || [];
  const hasBundledNodeExe = extraResources.some((r) => r.from?.includes('node.exe'));
  assert.equal(hasBundledNodeExe, false, 'package.json should not bundle standalone node.exe');

  // Verify Plotly script uses defer so HTML parsing is not blocked
  assert.match(indexHtml, /<script\s+defer\s+src="https:\/\/cdn\.plot\.ly\/plotly/);

  // Verify splash screen file exists with the app image and is wired in electron/main.js
  const splashPath = path.join(rootDir, 'frontend', 'meu_canteiro_front_end', 'splash.html');
  assert.equal(fs.existsSync(splashPath), true, 'splash.html should exist');
  const splashHtml = fs.readFileSync(splashPath, 'utf8');
  assert.match(splashHtml, /saf_bg\.png/);
  assert.match(mainJs, /createSplashWindow\(\)/);
  assert.match(mainJs, /splashWindow\.close\(\)/);
});

test('2. Backend 1 (Plant Catalog): Bulk Seeding & GET /plantas', async () => {
  const estratoCount = await Estrato.count();
  assert.equal(estratoCount, 4, 'Should have 4 vertical strata seeded');

  const plantaCount = await Planta.count();
  assert.ok(plantaCount >= 22, 'Should have at least 22 initial plants seeded');

  const res = await callController(getPlantas);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.data.plantas));
  assert.ok(res.data.plantas.length >= 22);
});

test('3. Backend 1 (Plant Catalog): POST /plantasInfo enriches plants with stratum shade %', async () => {
  const allRes = await callController(getPlantas);
  const { plantas } = allRes.data;

  const emergentePlant = plantas.find((p) => p.estrato === 'emergente');
  const baixoPlant = plantas.find((p) => p.estrato === 'baixo');
  assert.ok(emergentePlant && baixoPlant);

  const infoRes = await callController(getInfoPlantas, {
    body: {
      plantas: [
        { id_planta: emergentePlant.id_planta, estrato: 'emergente' },
        { id_planta: baixoPlant.id_planta, estrato: 'baixo' }
      ]
    }
  });

  assert.equal(infoRes.status, 200);
  assert.equal(infoRes.data.plantas.length, 2);

  const enrichedEmergente = infoRes.data.plantas.find((p) => p.estrato === 'emergente');
  const enrichedBaixo = infoRes.data.plantas.find((p) => p.estrato === 'baixo');
  assert.equal(enrichedEmergente.sombra, 20);
  assert.equal(enrichedBaixo.sombra, 80);
});

test('4. Backend 1 (Plant Catalog): Full Plant Lifecycle (PUT, POST, DELETE /planta)', async () => {
  // Clean up any leftover test plants from previous runs
  await Planta.destroy({ where: { nome_planta: '__Test_Planta_SAF_Lifecycle' } });
  const testPlantName = '__Test_Planta_SAF_Lifecycle';

  // 1. Create plant (addPlanta)
  const createRes = await callController(addPlanta, {
    body: {
      nome_planta: testPlantName,
      estrato: 'medio',
      tempo_colheita: '110',
      espacamento: '45'
    }
  });
  assert.equal(createRes.status, 200);
  assert.equal(createRes.data.nome_planta, testPlantName);
  assert.equal(createRes.data.tempo_colheita, 110);

  // 2. Duplicate plant check should return 409 Conflict
  const dupRes = await callController(addPlanta, {
    body: {
      nome_planta: testPlantName,
      estrato: 'medio',
      tempo_colheita: '110',
      espacamento: '45'
    }
  });
  assert.equal(dupRes.status, 409);

  // 3. Update plant (updatePlanta)
  const updateRes = await callController(updatePlanta, {
    body: {
      nome_planta: testPlantName,
      estrato: 'alto',
      tempo_colheita: '150',
      espacamento: '60'
    }
  });
  assert.equal(updateRes.status, 200);

  // Verify update persisted in SQLite
  const updatedInDb = await Planta.findOne({ where: { nome_planta: testPlantName } });
  assert.equal(updatedInDb.estrato, 'alto');
  assert.equal(updatedInDb.tempo_colheita, 150);
  assert.equal(updatedInDb.espacamento, 60);

  // 4. Delete plant (deletePlanta)
  const delRes = await callController(deletePlanta, {
    query: { nome_planta: testPlantName }
  });
  assert.equal(delRes.status, 200);

  const afterDel = await Planta.findOne({ where: { nome_planta: testPlantName } });
  assert.equal(afterDel, null);
});

test('5. Backend 2 (Agroforestry Design): Infinite Loop Regression Test on Small Y Dimension', () => {
  // Previously, when y_canteiro was small relative to espacamento (e.g. y_canteiro = 80, espacamento = 60),
  // while (espacamento_x < espacamento) hit `if (espacamento_y < espacamento) continue;` and looped forever!
  const mockCanteiro = Canteiro.build({
    nome_canteiro: 'SmallYTest',
    x_canteiro: 300,
    y_canteiro: 80,
    plantas_canteiro: {
      plantas: [
        { espacamento: 60, estrato: 'baixo', nome_planta: 'Taioba', sombra: 80, tempo_colheita: 75 },
        { espacamento: 50, estrato: 'medio', nome_planta: 'Almeirão', sombra: 60, tempo_colheita: 70 },
        { espacamento: 100, estrato: 'alto', nome_planta: 'Mandioca', sombra: 40, tempo_colheita: 365 },
        { espacamento: 200, estrato: 'emergente', nome_planta: 'Coco', sombra: 20, tempo_colheita: 1095 }
      ]
    }
  });

  const start = Date.now();
  const distribuido = mockCanteiro.distribuirPlantas();
  const elapsedMs = Date.now() - start;

  assert.ok(elapsedMs < 500, `distribuirPlantas should finish instantaneously (took ${elapsedMs}ms)`);
  assert.ok(distribuido && typeof distribuido === 'object');
  assert.ok(Array.isArray(distribuido.baixo));
  assert.ok(Array.isArray(distribuido.medio));
});

test('6. Backend 2 (Agroforestry Design): Full Canteiro Lifecycle (Create, Edit JSON, Distribute, Delete)', async () => {
  const testCanteiroName = `__Test_Canteiro_SAF_${Date.now()}`;

  const initialPlantsPayload = {
    plantas: [
      { espacamento: 200, estrato: 'emergente', nome_planta: 'Coco', sombra: 20, tempo_colheita: 1095 },
      { espacamento: 60, estrato: 'alto', nome_planta: 'Mandioca', sombra: 40, tempo_colheita: 365 },
      { espacamento: 50, estrato: 'medio', nome_planta: 'Pimentão', sombra: 60, tempo_colheita: 112 },
      { espacamento: 40, estrato: 'baixo', nome_planta: 'Abóbora', sombra: 80, tempo_colheita: 90 }
    ]
  };

  // 1. Create Canteiro (PUT /canteiro -> createCanteiro)
  const createRes = await callController(createCanteiro, {
    body: {
      nome_canteiro: testCanteiroName,
      x_canteiro: 600,
      y_canteiro: 300,
      plantas_canteiro: initialPlantsPayload
    }
  });
  assert.equal(createRes.status, 200);
  assert.equal(createRes.data.nome_canteiro, testCanteiroName);

  // 2. Edit Canteiro (POST /canteiro -> updateCanteiro with JSON payload)
  const updatedPlantsPayload = {
    plantas: [
      { espacamento: 300, estrato: 'emergente', nome_planta: 'Embaúba', sombra: 20, tempo_colheita: 1095 },
      { espacamento: 60, estrato: 'alto', nome_planta: 'Mandioca', sombra: 40, tempo_colheita: 365 },
      { espacamento: 50, estrato: 'medio', nome_planta: 'Pimentão', sombra: 60, tempo_colheita: 112 },
      { espacamento: 40, estrato: 'baixo', nome_planta: 'Abóbora', sombra: 80, tempo_colheita: 90 }
    ]
  };

  const editRes = await callController(updateCanteiro, {
    body: {
      nome_canteiro: testCanteiroName,
      x_canteiro: 900,
      y_canteiro: 400,
      plantas_canteiro: updatedPlantsPayload
    }
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.data.x_canteiro, 900);
  assert.equal(editRes.data.y_canteiro, 400);
  assert.equal(editRes.data.plantas_canteiro.plantas[0].nome_planta, 'Embaúba');

  // 3. Get Distributed Canteiro coordinates (GET /canteiroDestribuido -> getCanteiroDistribuido)
  const distRes = await callController(getCanteiroDistribuido, {
    query: { nome_canteiro: testCanteiroName }
  });
  assert.equal(distRes.status, 200);
  assert.equal(distRes.data.nome_canteiro, testCanteiroName);
  assert.ok(distRes.data.plantas_canteiro_destribuidas.baixo.length > 0);
  assert.ok(distRes.data.plantas_canteiro_destribuidas.medio.length > 0);
  assert.ok(distRes.data.plantas_canteiro_destribuidas.alto.length > 0);

  // 4. Delete Canteiro (DELETE /canteiro -> deleteCanteiro)
  const delRes = await callController(deleteCanteiro, {
    query: { nome_canteiro: testCanteiroName }
  });
  assert.equal(delRes.status, 200);

  // Verify deletion
  const getAfterDel = await callController(getCanteiro, {
    query: { nome_canteiro: testCanteiroName }
  });
  assert.equal(getAfterDel.status, 404);
});

test('7. Frontend Plant Growth Engine & Harvest Cycle Math (calcularEstadoPlantaNoDia)', () => {
  const abobora = { nome_planta: 'Abóbora', estrato: 'baixo', diametro: 40, tempo_colheita: 90 };

  // Day 0: initial seedling is visible (> 0 cm) with 0% harvest progress
  const dia0 = calcularEstadoPlantaNoDia(abobora, 0);
  assert.ok(dia0.diametroAtual > 0, 'Day 0 seedling should be visible (> 0cm)');
  assert.equal(dia0.progressoPct, 0);
  assert.equal(dia0.colheitasRealizadas, 0);
  assert.equal(dia0.emJanelaDeColheita, false);

  // Day 45 (50% of 90-day cycle)
  const dia45 = calcularEstadoPlantaNoDia(abobora, 45);
  assert.equal(dia45.progressoPct, 50);
  assert.equal(dia45.colheitasRealizadas, 0);
  assert.ok(dia45.diametroAtual > dia0.diametroAtual);

  // Day 90 (Exact Harvest Day #1): Canopy must reach 100% full diameter (40 cm) instead of vanishing to 0!
  const dia90 = calcularEstadoPlantaNoDia(abobora, 90);
  assert.equal(dia90.diametroAtual, 40, 'Plant must be at full 40cm diameter on harvest day 90');
  assert.equal(dia90.progressoPct, 100);
  assert.equal(dia90.colheitasRealizadas, 1);
  assert.equal(dia90.diasParaProximaColheita, 0);
  assert.equal(dia90.emJanelaDeColheita, true);

  // Day 91 (Day 1 of Cycle #2): Replanted / new cycle starts small and grows toward Harvest #2
  const dia91 = calcularEstadoPlantaNoDia(abobora, 91);
  assert.ok(dia91.diametroAtual < dia90.diametroAtual);
  assert.equal(dia91.colheitasRealizadas, 1);
  assert.equal(dia91.diasParaProximaColheita, 89);

  // Check human-friendly duration formatter
  assert.equal(formatarDuracaoDias(0), '0 dias');
  assert.equal(formatarDuracaoDias(420), '1 ano, 1 mês, 25 dias');
});

test('8. Frontend UI & Visualization Workspace Wiring Checks', () => {
  const indexHtml = fs.readFileSync(
    path.join(rootDir, 'frontend', 'meu_canteiro_front_end', 'index.html'),
    'utf8'
  );
  const canteiroJs = fs.readFileSync(
    path.join(rootDir, 'frontend', 'meu_canteiro_front_end', 'modules', 'canteiro.js'),
    'utf8'
  );
  const plantasJs = fs.readFileSync(
    path.join(rootDir, 'frontend', 'meu_canteiro_front_end', 'modules', 'plantas.js'),
    'utf8'
  );

  // Verify index.html includes the new visualization workspace elements
  assert.match(indexHtml, /id="visualization-workspace"/);
  assert.match(indexHtml, /id="saf-kpi-cards"/);
  assert.match(indexHtml, /id="growth-controls"/);
  assert.match(indexHtml, /id="harvest-timeline"/);

  // Verify canteiro.js uses real-time Plotly.restyle + requestAnimationFrame instead of pre-allocating frames
  assert.match(canteiroJs, /Plotly\.restyle/);
  assert.match(canteiroJs, /requestAnimationFrame/);
  assert.equal(canteiroJs.includes('Plotly.addFrames'), false, 'Should not use slow Plotly.addFrames');

  // Verify plantas.js no longer calls blocking window.location.reload()
  assert.equal(
    plantasJs.includes('window.location.reload()'),
    false,
    'plantas.js should update in-place without window.location.reload()'
  );
});

