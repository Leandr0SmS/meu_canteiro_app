import { config } from '../config.js';
const { meuCanteiroApi, agroforestrySystemsDesignAPI } = config;

// Active animation state so we can clean up on re-render or clear
let activeAnimFrameId = null;
let isPlaying = false;

export function stopGrowthAnimation() {
    isPlaying = false;
    if (activeAnimFrameId !== null) {
        cancelAnimationFrame(activeAnimFrameId);
        activeAnimFrameId = null;
    }
}

/*
  --------------------------------------------------------------------------------------
  Função utilitária para exibir notificações Toast não-bloqueantes
  --------------------------------------------------------------------------------------
*/
export function showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('toast--hide');
        setTimeout(() => toast.remove(), 300);
    }, 3400);
}

/*
  --------------------------------------------------------------------------------------
  Função pura para calcular estado de crescimento de uma planta no dia D
  --------------------------------------------------------------------------------------
*/
export function calcularEstadoPlantaNoDia(planta, dia) {
    const diametroMax = Number(planta.diametro || planta.espacamento || 40);
    const tempoColheita = Math.max(1, Number(planta.tempo_colheita || 90));
    const d = Math.max(0, Math.floor(dia));

    if (d === 0) {
        return {
            diametroAtual: Math.max(4, diametroMax * 0.12), // Muda inicial visível (12%)
            progressoPct: 0,
            colheitasRealizadas: 0,
            diasParaProximaColheita: tempoColheita,
            emJanelaDeColheita: false
        };
    }

    const colheitasRealizadas = Math.floor(d / tempoColheita);
    // No dia exato da colheita (d % tempoColheita === 0), a planta atinge 100% da copa em vez de sumir (0)
    const diaCiclo = ((d - 1) % tempoColheita) + 1;
    const frac = diaCiclo / tempoColheita;
    // Crescimento entre 12% (muda replantada) e 100% (copa madura)
    const fatorTamanho = 0.12 + 0.88 * frac;
    const diametroAtual = diametroMax * fatorTamanho;
    const progressoPct = Math.round(frac * 100);
    const diasParaProximaColheita = tempoColheita - diaCiclo;
    const emJanelaDeColheita =
        diaCiclo === tempoColheita ||
        diaCiclo >= tempoColheita - Math.min(4, Math.floor(tempoColheita * 0.05));

    return {
        diametroAtual,
        progressoPct,
        colheitasRealizadas,
        diasParaProximaColheita,
        emJanelaDeColheita
    };
}

/*
  --------------------------------------------------------------------------------------
  Formata dias em texto amigável (Anos, Meses, Dias)
  --------------------------------------------------------------------------------------
*/
export function formatarDuracaoDias(dias) {
    const d = Math.max(0, Math.floor(dias));
    const anos = Math.floor(d / 365);
    const meses = Math.floor((d % 365) / 30);
    const restoDias = (d % 365) % 30;

    const partes = [];
    if (anos > 0) partes.push(`${anos} ${anos === 1 ? 'ano' : 'anos'}`);
    if (meses > 0) partes.push(`${meses} ${meses === 1 ? 'mês' : 'meses'}`);
    if (restoDias > 0 || partes.length === 0) {
        partes.push(`${restoDias} ${restoDias === 1 ? 'dia' : 'dias'}`);
    }
    return partes.join(', ');
}

/*
  --------------------------------------------------------------------------------------
  Função para obter a lista de todas as plantas no servidor via requisição GET 
  e inserir no formulário do canteiro.
  --------------------------------------------------------------------------------------
*/
async function todasPlantas() {
    const urlPlantas = meuCanteiroApi + '/plantas';
    const response = await fetch(urlPlantas);
    if (!response.ok) {
        const message = `An error has occured: ${response.status}`;
        throw new Error(message);
    }
    const plantasData = await response.json();
    return plantasData;
}

/*
  --------------------------------------------------------------------------------------
  Função para obter a lista das plantas 
  e montar o canteiro com as plantas selecionadas.
  --------------------------------------------------------------------------------------
*/
async function montarPlantasCanteiro(canteiro) {
    const canteiroInfoPlantas = { ...canteiro };

    const payload = {
        plantas: canteiro.plantas_canteiro
    };

    const response = await fetch(meuCanteiroApi + '/plantasInfo', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });
    const data = await response.json();
    canteiroInfoPlantas.plantas_canteiro = { plantas: data.plantas };
    return canteiroInfoPlantas;
}

/*
  --------------------------------------------------------------------------------------
  Função para montar canteiro PUT
  --------------------------------------------------------------------------------------
*/
async function criarCanteiro(canteiro) {
    const url = config.agroforestrySystemsDesignAPI + '/canteiro';
    const canteiroMontado = await montarPlantasCanteiro(canteiro);
    try {
        const response = await fetch(url, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(canteiroMontado)
        });
        const data = await response.json();

        if (!response.ok) {
            switch (response.status) {
                case 400:
                    showToast('Erro nos dados enviados. Verifique o formulário.', 'error');
                    break;
                case 404:
                    showToast('Alguma das plantas selecionadas não foi encontrada.', 'error');
                    break;
                case 409:
                    showToast('Já existe um canteiro com esse nome. Escolha outro nome.', 'error');
                    break;
                default:
                    showToast(`Erro inesperado: ${data.message || response.statusText}`, 'error');
                    break;
            }
            throw new Error(`Erro ao criar canteiro: ${response.status}`);
        }

        return data;
    } catch (error) {
        console.error('Erro de rede ou na API:', error);
        showToast('Erro de conexão com o servidor.', 'error');
        throw error;
    }
}

/*
  --------------------------------------------------------------------------------------
  Função para preencher a tabela resumo (#tabela_resultado) e KPIs do Canteiro SAF
  --------------------------------------------------------------------------------------
*/
function inserirLista(dados) {
    const resultTable = document.getElementById('tabela_resultado');
    const kpiContainer = document.getElementById('saf-kpi-cards');
    if (!resultTable) return;

    const ordemEstratos = ['emergente', 'alto', 'medio', 'baixo'];
    const labelsEstrato = {
        emergente: 'Emergente (20% Sombra)',
        alto: 'Alto (40% Sombra)',
        medio: 'Médio (60% Sombra)',
        baixo: 'Baixo (80% Sombra)'
    };
    const badgeColor = {
        emergente: '#2e7d32',
        alto: '#e65100',
        medio: '#1565c0',
        baixo: '#6a1b9a'
    };

    const dadosGrafico = dados.dados_grafico || {};
    let maxDias = 0;
    let totalMudas = 0;

    ordemEstratos.forEach((est) => {
        const lista = dadosGrafico[est] || [];
        totalMudas += lista.length;
        lista.forEach((p) => {
            maxDias = Math.max(maxDias, Number(p.tempo_colheita || 0));
        });
    });

    const areaM2 = ((Number(dados.x_canteiro) * Number(dados.y_canteiro)) / 10000).toFixed(2);

    if (kpiContainer) {
        kpiContainer.innerHTML = `
            <div class="kpi-card">
                <span class="kpi-label">Dimensões do Canteiro</span>
                <strong class="kpi-value">${dados.x_canteiro} × ${dados.y_canteiro} cm (${areaM2} m²)</strong>
            </div>
            <div class="kpi-card">
                <span class="kpi-label">Total de Mudas Distribuídas</span>
                <strong class="kpi-value">${totalMudas} plantas</strong>
            </div>
            <div class="kpi-card">
                <span class="kpi-label">Ciclo Completo do SAF</span>
                <strong class="kpi-value">${maxDias} dias (${formatarDuracaoDias(maxDias)})</strong>
            </div>
        `;
    }

    let html = `
        <thead>
            <tr>
                <th>Estrato Vertical</th>
                <th>Espécie</th>
                <th>Qtd. no Canteiro</th>
                <th>Espaçamento (Diâmetro)</th>
                <th>Ciclo de Colheita</th>
                <th>Ciclos no Período (${maxDias}d)</th>
            </tr>
        </thead>
        <tbody>
    `;

    ordemEstratos.forEach((estrato) => {
        const lista = dadosGrafico[estrato] || [];
        if (lista.length === 0) {
            html += `
                <tr>
                    <td><span class="stratum-badge" style="background:${badgeColor[estrato]}">${labelsEstrato[estrato]}</span></td>
                    <td colspan="5"><em>Espaçamento da planta excede a área disponível neste estrato</em></td>
                </tr>
            `;
        } else {
            const amostra = lista[0];
            const tempo = Number(amostra.tempo_colheita || 1);
            const totalCiclos = Math.max(1, Math.floor(maxDias / tempo));
            html += `
                <tr>
                    <td><span class="stratum-badge" style="background:${badgeColor[estrato]}">${labelsEstrato[estrato]}</span></td>
                    <td><strong>${amostra.nome_planta}</strong></td>
                    <td>${lista.length} mudas</td>
                    <td>${amostra.diametro} cm</td>
                    <td>${tempo} dias (${formatarDuracaoDias(tempo)})</td>
                    <td>${totalCiclos}× colheita(s)</td>
                </tr>
            `;
        }
    });

    html += `</tbody>`;
    resultTable.innerHTML = html;
    resultTable.style.display = 'table';
}

/*
  --------------------------------------------------------------------------------------
  Renderiza a barra de Linha do Tempo de Colheitas (Gantt / Marcos de Colheita)
  --------------------------------------------------------------------------------------
*/
function renderizarLinhaDoTempoColheitas(plantasPorEstrato, maxDias) {
    const timelineEl = document.getElementById('harvest-timeline');
    if (!timelineEl || maxDias <= 0) return;

    const colorMap = {
        emergente: '#2e7d32',
        alto: '#e65100',
        medio: '#1565c0',
        baixo: '#6a1b9a'
    };

    let tracksHtml = `
        <div class="timeline-header">
            <span>Cronograma de Sucessão e Marcos de Colheita (0 a ${maxDias} dias)</span>
            <span class="timeline-legend-hint">Cada marcador indica uma colheita concluída</span>
        </div>
        <div class="timeline-tracks" id="timeline-tracks-container">
            <div class="timeline-cursor" id="timeline-cursor" style="left: 0%;"></div>
    `;

    ['emergente', 'alto', 'medio', 'baixo'].forEach((estrato) => {
        const plantas = plantasPorEstrato[estrato] || [];
        if (plantas.length === 0) return;
        const p = plantas[0];
        const tempo = Number(p.tempo_colheita || 1);
        const numColheitas = Math.floor(maxDias / tempo);
        // Limit visual markers to at most 40 dots so very short cycles stay clean
        const step = Math.max(1, Math.ceil(numColheitas / 40));

        let markersHtml = '';
        for (let c = step; c <= numColheitas; c += step) {
            const diaColheita = c * tempo;
            const leftPct = Math.min(100, (diaColheita / maxDias) * 100).toFixed(2);
            markersHtml += `<span class="harvest-dot" style="left:${leftPct}%; background:${colorMap[estrato]}" title="Colheita #${c} de ${p.nome_planta}: Dia ${diaColheita}"></span>`;
        }

        tracksHtml += `
            <div class="timeline-track-row">
                <div class="timeline-track-label">
                    <span class="dot-indicator" style="background:${colorMap[estrato]}"></span>
                    <strong>${estrato.toUpperCase()}</strong>: ${p.nome_planta} (${tempo}d)
                </div>
                <div class="timeline-track-bar">
                    ${markersHtml}
                </div>
            </div>
        `;
    });

    tracksHtml += `</div>`;
    timelineEl.innerHTML = tracksHtml;
}

/*
  --------------------------------------------------------------------------------------
  Função de alta performance para gerar gráfico do canteiro (60 FPS sem pré-alocar milhares de frames)
  --------------------------------------------------------------------------------------
*/
function criarGrafico(dados) {
    stopGrowthAnimation();

    const workspace = document.getElementById('visualization-workspace');
    if (workspace) workspace.style.display = 'flex';

    // 1. Preenche a tabela resumo e cards KPI
    inserirLista(dados);

    const colorMap = {
        emergente: '#2e7d32',
        alto: '#e65100',
        medio: '#1565c0',
        baixo: '#6a1b9a'
    };

    const ordemEstratos = ['emergente', 'alto', 'medio', 'baixo'];
    const plantasPorEstrato = {};
    let maxDias = 0;

    ordemEstratos.forEach((estrato) => {
        const lista = dados.dados_grafico?.[estrato] || [];
        if (lista.length > 0) {
            plantasPorEstrato[estrato] = lista;
            lista.forEach((planta) => {
                maxDias = Math.max(maxDias, Number(planta.tempo_colheita || 0));
            });
        }
    });

    if (maxDias === 0) maxDias = 365;

    const estratosAtivos = Object.keys(plantasPorEstrato);

    // Escala proporcional do marcador (pixels por cm do canteiro)
    const graphDiv = document.getElementById('graphDiv');
    const getPixelsPerCm = () => {
        const plotWidthPx = (graphDiv && graphDiv._fullLayout && graphDiv._fullLayout._size?.w) || 680;
        const xSpanCm =
            (graphDiv &&
                graphDiv._fullLayout &&
                Math.abs(
                    graphDiv._fullLayout.xaxis.range[1] - graphDiv._fullLayout.xaxis.range[0]
                )) ||
            Number(dados.x_canteiro) ||
            500;
        return plotWidthPx / Math.max(1, xSpanCm);
    };

    // Constrói os arrays das traces para qualquer dia D instantaneamente
    const computarTracesParaDia = (dia) => {
        const pxPerCm = getPixelsPerCm();
        const allSizes = [];
        const allLineWidths = [];
        const allLineColors = [];
        const allCustomData = [];

        estratosAtivos.forEach((estrato) => {
            const plantas = plantasPorEstrato[estrato];
            const sizes = [];
            const lineWidths = [];
            const lineColors = [];
            const customData = [];

            plantas.forEach((planta) => {
                const estado = calcularEstadoPlantaNoDia(planta, dia);
                const sizePx = Math.max(6, estado.diametroAtual * pxPerCm);
                sizes.push(sizePx);
                lineWidths.push(estado.emJanelaDeColheita ? 3 : 1);
                lineColors.push(estado.emJanelaDeColheita ? '#ffd600' : '#1b1b1b');
                customData.push([
                    planta.nome_planta,
                    planta.estrato,
                    `${planta.posicao[0]} cm, ${planta.posicao[1]} cm`,
                    Math.round(estado.diametroAtual),
                    planta.diametro,
                    planta.tempo_colheita,
                    estado.progressoPct,
                    estado.colheitasRealizadas,
                    estado.diasParaProximaColheita,
                    estado.emJanelaDeColheita ? 'COLHEITA PRONTA!' : 'Em crescimento'
                ]);
            });

            allSizes.push(sizes);
            allLineWidths.push(lineWidths);
            allLineColors.push(lineColors);
            allCustomData.push(customData);
        });

        return { allSizes, allLineWidths, allLineColors, allCustomData };
    };

    const estadoInicial = computarTracesParaDia(0);

    const initialTraces = estratosAtivos.map((estrato, idx) => {
        const plantas = plantasPorEstrato[estrato];
        return {
            type: 'scatter',
            mode: 'markers',
            x: plantas.map((p) => parseInt(p.posicao[0], 10)),
            y: plantas.map((p) => parseInt(p.posicao[1], 10)),
            name: `${estrato.toUpperCase()} • ${plantas[0].nome_planta}`,
            marker: {
                size: estadoInicial.allSizes[idx],
                sizemode: 'diameter',
                sizeref: 1,
                color: colorMap[estrato] || 'gray',
                opacity: 0.55,
                line: {
                    width: estadoInicial.allLineWidths[idx],
                    color: estadoInicial.allLineColors[idx]
                }
            },
            customdata: estadoInicial.allCustomData[idx],
            hovertemplate:
                `<b>%{customdata[0]}</b> (%{customdata[1]})<br>` +
                `<b>Status</b>: %{customdata[9]}<br>` +
                `<b>Posição</b>: %{customdata[2]}<br>` +
                `<b>Copa Atual</b>: %{customdata[3]} cm / %{customdata[4]} cm (%{customdata[6]}%)<br>` +
                `<b>Ciclo Colheita</b>: %{customdata[5]} dias (Faltam %{customdata[8]}d)<br>` +
                `<b>Colheitas Concluídas</b>: %{customdata[7]}` +
                `<extra></extra>`
        };
    });

    const layout = {
        xaxis: {
            title: 'Comprimento X (cm)',
            range: [0, Number(dados.x_canteiro)],
            constrain: 'domain',
            scaleanchor: 'y',
            gridcolor: '#e0e8d5'
        },
        yaxis: {
            title: 'Largura Y (cm)',
            range: [0, Number(dados.y_canteiro)],
            constrain: 'domain',
            gridcolor: '#e0e8d5'
        },
        paper_bgcolor: '#f9fff0',
        plot_bgcolor: '#f4fbe8',
        autosize: true,
        height: 460,
        margin: { t: 50, r: 30, b: 60, l: 60 },
        dragmode: 'zoom',
        hovermode: 'closest',
        title: {
            text: `Distribuição Espacial SAF — ${dados.nome_canteiro}`,
            x: 0.5,
            xanchor: 'center',
            font: { size: 17, color: '#382216' }
        },
        legend: {
            font: { size: 12 },
            orientation: 'h',
            x: 0.5,
            xanchor: 'center',
            y: 1.08
        }
    };

    // 2. Renderiza a linha do tempo de colheitas e os controles interativos
    renderizarLinhaDoTempoColheitas(plantasPorEstrato, maxDias);

    const controlsEl = document.getElementById('growth-controls');
    let diaAtual = 0;
    let diasPorSegundo = 30; // Velocidade padrão: 30 dias/seg

    if (controlsEl) {
        controlsEl.innerHTML = `
            <div class="controls-row">
                <button type="button" id="sim-play-btn" class="sim-btn sim-btn--primary">▶ Simular Crescimento</button>
                <button type="button" id="sim-reset-btn" class="sim-btn">↺ Dia 0</button>
                <label class="sim-speed-label" for="sim-speed-select">Velocidade:
                    <select id="sim-speed-select" class="sim-select">
                        <option value="7">1× (1 semana/s)</option>
                        <option value="30" selected>2× (1 mês/s)</option>
                        <option value="90">5× (3 meses/s)</option>
                        <option value="180">10× (6 meses/s)</option>
                        <option value="365">20× (1 ano/s)</option>
                    </select>
                </label>
                <div class="sim-day-badge" id="sim-day-badge">
                    Dia <strong>0</strong> / ${maxDias} <span>(Plantio Inicial)</span>
                </div>
            </div>
            <div class="controls-slider-row">
                <span>Dia 0</span>
                <input type="range" id="sim-day-slider" class="sim-slider" min="0" max="${maxDias}" value="0" step="1" />
                <span>Dia ${maxDias}</span>
            </div>
        `;
    }

    const playBtn = document.getElementById('sim-play-btn');
    const resetBtn = document.getElementById('sim-reset-btn');
    const speedSelect = document.getElementById('sim-speed-select');
    const daySlider = document.getElementById('sim-day-slider');
    const dayBadge = document.getElementById('sim-day-badge');

    const atualizarDiaNaTela = (novoDia) => {
        diaAtual = Math.min(maxDias, Math.max(0, Math.round(novoDia)));
        if (daySlider) daySlider.value = String(diaAtual);
        if (dayBadge) {
            const textoTempo = diaAtual === 0 ? 'Plantio Inicial' : formatarDuracaoDias(diaAtual);
            dayBadge.innerHTML = `Dia <strong>${diaAtual}</strong> / ${maxDias} <span>(${textoTempo})</span>`;
        }
        const cursor = document.getElementById('timeline-cursor');
        if (cursor) {
            cursor.style.left = `${((diaAtual / maxDias) * 100).toFixed(2)}%`;
        }

        if (typeof Plotly !== 'undefined' && graphDiv && estratosAtivos.length > 0) {
            const { allSizes, allLineWidths, allLineColors, allCustomData } =
                computarTracesParaDia(diaAtual);
            Plotly.restyle(graphDiv, {
                'marker.size': allSizes,
                'marker.line.width': allLineWidths,
                'marker.line.color': allLineColors,
                customdata: allCustomData
            });
        }
    };

    if (typeof Plotly !== 'undefined' && graphDiv) {
        Plotly.newPlot(graphDiv, initialTraces, layout, { responsive: true }).then(() => {
            // Ajusta o tamanho real em cm após o layout inicial ser calculado
            atualizarDiaNaTela(diaAtual);

            // Recalcula escala física se o usuário der zoom no gráfico
            graphDiv.on('plotly_relayout', () => {
                atualizarDiaNaTela(diaAtual);
            });
        });
    }

    if (daySlider) {
        daySlider.addEventListener('input', (e) => {
            if (isPlaying) {
                stopGrowthAnimation();
                if (playBtn) playBtn.textContent = '▶ Continuar';
            }
            atualizarDiaNaTela(Number(e.target.value));
        });
    }

    if (speedSelect) {
        speedSelect.addEventListener('change', (e) => {
            diasPorSegundo = Number(e.target.value) || 30;
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            stopGrowthAnimation();
            if (playBtn) playBtn.textContent = '▶ Simular Crescimento';
            atualizarDiaNaTela(0);
        });
    }

    if (playBtn) {
        playBtn.addEventListener('click', () => {
            if (isPlaying) {
                stopGrowthAnimation();
                playBtn.textContent = '▶ Continuar';
                return;
            }

            if (diaAtual >= maxDias) {
                diaAtual = 0;
            }

            isPlaying = true;
            playBtn.textContent = '⏸ Pausar';
            let lastTimestamp = performance.now();
            let diaFlutuante = diaAtual;

            const step = (now) => {
                if (!isPlaying) return;
                const dtSeconds = (now - lastTimestamp) / 1000;
                lastTimestamp = now;

                diaFlutuante += dtSeconds * diasPorSegundo;
                if (diaFlutuante >= maxDias) {
                    atualizarDiaNaTela(maxDias);
                    stopGrowthAnimation();
                    playBtn.textContent = '▶ Simular Novamente';
                    return;
                }

                const proximoInteiro = Math.floor(diaFlutuante);
                if (proximoInteiro !== diaAtual) {
                    atualizarDiaNaTela(proximoInteiro);
                }

                activeAnimFrameId = requestAnimationFrame(step);
            };

            activeAnimFrameId = requestAnimationFrame(step);
        });
    }
}

/*
  --------------------------------------------------------------------------------------
  Função que solicita plantas distribuídas com informações para visualizar o canteiro
  --------------------------------------------------------------------------------------
*/
async function visualizarCanteiro(nomeCanteiro) {
    try {
        const response = await fetch(
            `${config.agroforestrySystemsDesignAPI}/canteiroDestribuido?nome_canteiro=${encodeURIComponent(nomeCanteiro)}`
        );

        if (!response.ok) {
            if (response.status === 404) {
                showToast('Canteiro não encontrado!', 'error');
            } else {
                showToast('Erro ao buscar o canteiro distribuído.', 'error');
            }
            return;
        }

        const dadosCanteiro = await response.json();
        dadosCanteiro.dados_grafico = dadosCanteiro.plantas_canteiro_destribuidas;

        criarGrafico(dadosCanteiro);
    } catch (error) {
        console.error('Erro ao visualizar canteiro distribuído:', error);
        showToast('Erro de conexão com a API.', 'error');
    }
}

/*
  --------------------------------------------------------------------------------------
  Função para buscar todos os canteiros
  --------------------------------------------------------------------------------------
*/
async function carregarCanteiros(select, actions, form) {
    try {
        const response = await fetch(`${config.agroforestrySystemsDesignAPI}/canteiros`);
        if (!response.ok) {
            if (response.status === 404) {
                select.innerHTML = `<option value="">Nenhum canteiro cadastrado</option>`;
                return [];
            }
            throw new Error(`HTTP error! Status: ${response.status}`);
        }

        const data = await response.json();
        const dataCanteiros = data || [];

        select.innerHTML = `<option value="">Selecione um canteiro</option>`;

        for (const c of dataCanteiros) {
            const option = document.createElement('option');
            option.value = c.nome_canteiro;
            option.textContent = c.nome_canteiro;
            select.appendChild(option);
        }

        actions.style.display = 'block';
        form.style.display = 'none';
        return dataCanteiros;
    } catch (err) {
        console.error('Erro ao carregar canteiros:', err);
        showToast('Não foi possível carregar os canteiros existentes.', 'error');
        return [];
    }
}

/*
  --------------------------------------------------------------------------------------
  Função para editar um canteiro
  --------------------------------------------------------------------------------------
*/
async function editarCanteiro(canteiro) {
    const url = `${config.agroforestrySystemsDesignAPI}/canteiro`;
    const canteiroMontado = await montarPlantasCanteiro(canteiro);

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(canteiroMontado)
        });

        const data = await response.json();

        if (!response.ok) {
            showToast(data.message || 'Erro ao editar canteiro.', 'error');
            throw new Error(data.message || 'Erro ao editar canteiro.');
        }

        return data;
    } catch (error) {
        console.error('Erro ao editar canteiro:', error);
        showToast('Erro de conexão ao editar o canteiro.', 'error');
        throw error;
    }
}

/*
  --------------------------------------------------------------------------------------
  Função para deletar um canteiro
  --------------------------------------------------------------------------------------
*/
async function deletarCanteiro(nomeCanteiro) {
    const url = `${agroforestrySystemsDesignAPI}/canteiro?nome_canteiro=${encodeURIComponent(nomeCanteiro)}`;

    try {
        const response = await fetch(url, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json'
            }
        });

        const data = await response.json();

        if (!response.ok) {
            showToast(data.message || 'Erro ao deletar canteiro.', 'error');
            throw new Error(data.message || 'Erro ao deletar canteiro.');
        }

        showToast(data.message || 'Canteiro deletado com sucesso.', 'success');
        return data;
    } catch (error) {
        console.error('Erro ao deletar canteiro:', error);
        showToast('Erro de conexão ao deletar o canteiro.', 'error');
        throw error;
    }
}

export {
    todasPlantas,
    criarCanteiro,
    carregarCanteiros,
    editarCanteiro,
    deletarCanteiro,
    inserirLista,
    criarGrafico,
    visualizarCanteiro
};
