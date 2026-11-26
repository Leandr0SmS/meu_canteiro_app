import { procurarIdCidade, buscarPrevisao, mostrarPrevisao } from './modules/previsao-tempo.js';
import { adicionarPlanta, editarPlanta, removerPlanta } from './modules/plantas.js';
import {
  todasPlantas,
  criarCanteiro,
  carregarCanteiros,
  editarCanteiro,
  deletarCanteiro,
  visualizarCanteiro,
  stopGrowthAnimation,
  showToast
} from './modules/canteiro.js';

/*
  --------------------------------------------------------------------------------------
  Variáveis
  --------------------------------------------------------------------------------------
*/
const forcastBtn = document.getElementById('searchCityBtn');
const addBtn = document.getElementById('addBtn');
const delBtn = document.getElementById('delBtn');
const editBtn = document.getElementById('editBtn');
const toggleBtnSection = document.getElementById('toggleBtnSection');
const toggleBtns = toggleBtnSection.querySelectorAll('.toggleFormBtn');
const selectCanteiro = document.getElementById('select-canteiro');
const canteiroActions = document.getElementById('canteiro-actions');
const criarBtn = document.getElementById('criarCanteiroBtn');
const deletarBtn = document.getElementById('deleteCanteiroBtn');
const salvarBtn = document.getElementById('saveCanteiroBtn');
const form = document.getElementById('canteiro--form');
const visualizarBtn = document.getElementById('visualizarCanteiroBtn');
const limparBtn = document.getElementById('limparVisualizacaoBtn');
const canteiroForm = document.getElementById('canteiro--form');
const weatherForm = document.getElementById('weatherForm');
const weatherForcastDiv = document.getElementById('weatherForcastDiv');
const nomePlantaEditSelect = document.getElementById('nomePlantaEdit');

let todosCanteiros = [];
let catalogoPlantas = [];

/*
  --------------------------------------------------------------------------------------
  Função para recarregar o catálogo de plantas sem dar reload na página inteira
  --------------------------------------------------------------------------------------
*/
async function atualizarCatalogoPlantas() {
  try {
    const data = await todasPlantas();
    catalogoPlantas = data.plantas || [];

    // Limpa selects de estratos do canteiro
    ['baixo', 'medio', 'alto', 'emergente'].forEach((estrato) => {
      const sel = document.getElementById(`canteiro_${estrato}`);
      if (sel) sel.innerHTML = '<option value=""></option>';
    });

    // Limpa selects de edição e deleção de plantas
    const editSel = document.getElementById('nomePlantaEdit');
    const delSel = document.getElementById('delete_select');
    if (editSel) editSel.innerHTML = '';
    if (delSel) delSel.innerHTML = '';

    catalogoPlantas.forEach((planta) => {
      inserirSelectionForm(planta, 'canteiro');
      if (editSel) inserirSelectionForm(planta, 'nomePlantaEdit');
      if (delSel) inserirSelectionForm(planta, 'delete_select');
    });

    preencherCamposEdicaoPlanta();
  } catch (error) {
    console.error('Erro ao carregar catálogo de plantas:', error);
  }
}

/*
  --------------------------------------------------------------------------------------
  Preenche automaticamente os inputs do formulário de Editar Planta ao selecionar uma espécie
  --------------------------------------------------------------------------------------
*/
function preencherCamposEdicaoPlanta() {
  if (!nomePlantaEditSelect) return;
  const nomeSelecionado = nomePlantaEditSelect.value;
  const planta = catalogoPlantas.find((p) => p.nome_planta === nomeSelecionado);
  if (!planta) return;

  const editEstrato = document.getElementById('editEstrato');
  const editTempoColheita = document.getElementById('editTempoColheita');
  const editEspacamento = document.getElementById('editEspacamento');

  if (editEstrato) editEstrato.value = planta.estrato || '';
  if (editTempoColheita) editTempoColheita.value = planta.tempo_colheita ?? '';
  if (editEspacamento) editEspacamento.value = planta.espacamento ?? '';
}

function limparAreaVisualizacao() {
  stopGrowthAnimation();
  if (typeof Plotly !== 'undefined' && document.getElementById('graphDiv')) {
    Plotly.purge('graphDiv');
  }
  const vizWorkspace = document.getElementById('visualization-workspace');
  if (vizWorkspace) vizWorkspace.style.display = 'none';
}

/*
  --------------------------------------------------------------------------------------
  Função para iniciar o ambiente e os eventos
  --------------------------------------------------------------------------------------
*/
start();

function start() {
  // Carrega plantas no formulário do canteiro e nos selects laterais
  atualizarCatalogoPlantas();

  if (nomePlantaEditSelect) {
    nomePlantaEditSelect.addEventListener('change', preencherCamposEdicaoPlanta);
  }

  // Carregando canteiros no selectCanteiros
  carregarCanteiros(selectCanteiro, canteiroActions, canteiroForm).then((canteiros) => {
    todosCanteiros = canteiros;
  });

  /*
  --------------------------------------------------------------------------------------
    Evento para criar novo canteiro
  --------------------------------------------------------------------------------------
  */
  criarBtn.addEventListener('click', () => {
    limparAreaVisualizacao();
    limparFormulario();
    document.getElementById('canteiro_nome').readOnly = false;
    salvarBtn.textContent = 'Salvar Canteiro';
    deletarBtn.style.display = 'none';
    form.style.display = 'block';
    visualizarBtn.style.display = 'none';
    limparBtn.style.display = 'none';
  });

  /*
  --------------------------------------------------------------------------------------
    Evento para salvar canteiro
  --------------------------------------------------------------------------------------
  */
  salvarBtn.addEventListener('click', async () => {
    const nomeInput = document.getElementById('canteiro_nome');
    const nome = nomeInput.value.trim();
    const x = parseInt(document.getElementById('canteiro_x').value, 10);
    const y = parseInt(document.getElementById('canteiro_y').value, 10);

    if (!nome || isNaN(x) || isNaN(y) || x <= 0 || y <= 0) {
      showToast('Nome, Eixo X e Eixo Y devem ser preenchidos com valores positivos!', 'error');
      return;
    }

    const emergente = document.getElementById('canteiro_emergente').value;
    const alto = document.getElementById('canteiro_alto').value;
    const medio = document.getElementById('canteiro_medio').value;
    const baixo = document.getElementById('canteiro_baixo').value;

    if (![emergente, alto, medio, baixo].every(Boolean)) {
      showToast('Todos os 4 estratos devem ser selecionados!', 'error');
      return;
    }

    const canteiro = {
      nome_canteiro: nome,
      x_canteiro: x,
      y_canteiro: y,
      plantas_canteiro: [
        { estrato: 'emergente', id_planta: emergente },
        { estrato: 'alto', id_planta: alto },
        { estrato: 'medio', id_planta: medio },
        { estrato: 'baixo', id_planta: baixo }
      ]
    };

    try {
      if (salvarBtn.textContent.includes('Editar')) {
        nomeInput.readOnly = true;
        await editarCanteiro(canteiro);
        showToast(`Canteiro "${nome}" atualizado com sucesso!`, 'success');
      } else {
        nomeInput.readOnly = false;
        await criarCanteiro(canteiro);
        showToast(`Canteiro "${nome}" criado com sucesso!`, 'success');
      }
    } catch (e) {
      console.error(e);
      return;
    }

    todosCanteiros = await carregarCanteiros(
      document.getElementById('select-canteiro'),
      document.getElementById('canteiro-actions'),
      document.getElementById('canteiro--form')
    );

    // Seleciona e já exibe o canteiro salvo para facilitar visualização imediata
    selectCanteiro.value = nome;
    const salvo = todosCanteiros.find((c) => c.nome_canteiro === nome);
    if (salvo) {
      preencherFormulario(salvo);
      form.style.display = 'block';
      deletarBtn.style.display = 'inline-block';
      visualizarBtn.style.display = 'inline-block';
      visualizarCanteiro(nome);
      limparBtn.style.display = 'inline-block';
    }
  });

  /*
  --------------------------------------------------------------------------------------
    Evento para mudanças no select dos canteiros e preencher formulários
  --------------------------------------------------------------------------------------
  */
  selectCanteiro.addEventListener('change', async function () {
    const nomeSelecionado = this.value;
    visualizarBtn.style.display = 'inline-block';
    limparBtn.style.display = 'inline-block';
    limparAreaVisualizacao();

    if (!nomeSelecionado) {
      limparFormulario();
      document.getElementById('canteiro_nome').readOnly = false;
      salvarBtn.textContent = 'Salvar Canteiro';
      deletarBtn.style.display = 'none';
      form.style.display = 'none';
      return;
    }

    todosCanteiros = await carregarCanteiros(
      document.getElementById('select-canteiro'),
      document.getElementById('canteiro-actions'),
      document.getElementById('canteiro--form')
    );
    selectCanteiro.value = nomeSelecionado;
    const canteiroSelecionado = todosCanteiros.find((c) => c.nome_canteiro === nomeSelecionado);

    if (!canteiroSelecionado) {
      showToast('Canteiro não encontrado na lista.', 'error');
      return;
    }

    preencherFormulario(canteiroSelecionado);

    deletarBtn.style.display = 'inline-block';
    form.style.display = 'block';
  });

  /*
  --------------------------------------------------------------------------------------
    Função que preenche formulários
  --------------------------------------------------------------------------------------
  */
  function preencherFormulario(c) {
    const nomeInput = document.getElementById('canteiro_nome');
    const xInput = document.getElementById('canteiro_x');
    const yInput = document.getElementById('canteiro_y');
    nomeInput.value = c.nome_canteiro;
    nomeInput.readOnly = true;

    xInput.value = c.x_canteiro;
    xInput.readOnly = false;
    yInput.value = c.y_canteiro;
    yInput.readOnly = false;

    const salvarBtn = document.getElementById('saveCanteiroBtn');
    salvarBtn.textContent = 'Editar Canteiro';

    const plantas = c.plantas_canteiro?.plantas || [];
    const estratos = ['emergente', 'alto', 'medio', 'baixo'];

    estratos.forEach((estrato) => {
      const select = document.getElementById(`canteiro_${estrato}`);
      const planta = plantas.find((p) => p.estrato.toLowerCase() === estrato);

      if (planta && select) {
        for (let i = 0; i < select.options.length; i++) {
          const option = select.options[i];
          const optionNome = (option.dataset.nomePlanta || option.textContent).trim().toLowerCase();
          if (optionNome === planta.nome_planta.trim().toLowerCase()) {
            select.selectedIndex = i;
            break;
          }
        }
      }
    });
  }

  /*
  --------------------------------------------------------------------------------------
    Evento para deletar canteiro
  --------------------------------------------------------------------------------------
  */
  deletarBtn.addEventListener('click', async () => {
    const nomeInput = document.getElementById('canteiro_nome');
    const nomeCanteiro = nomeInput.value;

    if (!nomeCanteiro) {
      showToast('Selecione um canteiro para deletar.', 'error');
      return;
    }

    try {
      await deletarCanteiro(nomeCanteiro);

      limparAreaVisualizacao();
      deletarBtn.style.display = 'none';
      document.getElementById('limparVisualizacaoBtn').style.display = 'none';

      todosCanteiros = await carregarCanteiros(
        document.getElementById('select-canteiro'),
        document.getElementById('canteiro-actions'),
        document.getElementById('canteiro--form')
      );

      limparFormulario();
    } catch (err) {
      console.warn('Erro ao tentar deletar:', err);
    }
  });

  /*
    --------------------------------------------------------------------------------------
    Evento para Visualizar canteiro
    --------------------------------------------------------------------------------------
  */
  visualizarBtn.addEventListener('click', () => {
    const selectNome = document.getElementById('canteiro_nome');
    const nomeCanteiro = selectNome.value;

    if (!nomeCanteiro) {
      showToast('Selecione um canteiro.', 'error');
      return;
    }

    visualizarCanteiro(nomeCanteiro);
    document.getElementById('limparVisualizacaoBtn').style.display = 'inline-block';
  });

  limparBtn.addEventListener('click', () => {
    const selectNome = document.getElementById('canteiro_nome');
    limparAreaVisualizacao();

    limparBtn.style.display = 'none';
    document.getElementById('canteiro--form').style.display = 'none';
    selectNome.readOnly = false;
    salvarBtn.textContent = 'Salvar Canteiro';

    carregarCanteiros(
      document.getElementById('select-canteiro'),
      document.getElementById('canteiro-actions'),
      document.getElementById('canteiro--form')
    );
  });

  /*
    --------------------------------------------------------------------------------------
    Eventos de Adicionar, Editar e Deletar Planta (atualizam selects in-place sem reload)
    --------------------------------------------------------------------------------------
  */
  addBtn.addEventListener('click', function (event) {
    event.preventDefault();
    adicionarPlanta(atualizarCatalogoPlantas);
  });

  editBtn.addEventListener('click', function (event) {
    event.preventDefault();
    editarPlanta(atualizarCatalogoPlantas);
  });

  delBtn.addEventListener('click', function (event) {
    event.preventDefault();
    removerPlanta(atualizarCatalogoPlantas);
  });

  /*
    --------------------------------------------------------------------------------------
    Método para eventos de clicar no #searchCityBtn (Previsão do tempo)
    --------------------------------------------------------------------------------------
  */
  forcastBtn.addEventListener('click', async function () {
    const cityName = document.getElementById('cityWeather').value.trim();
    const forcastDaysInput = document.getElementById('forcastDays').value;

    if (forcastBtn.textContent === 'Retornar') {
      weatherForm.reset();
      weatherForcastDiv.innerHTML = '';
      forcastBtn.innerText = 'Previsão';
      weatherForm.style.display = 'flex';
    } else if (forcastBtn.textContent === 'Previsão') {
      if (cityName === '') {
        showToast('O nome da cidade deve ser preenchido.', 'error');
      } else if (forcastDaysInput > 6) {
        showToast('O número máximo de dias para previsão é 6.', 'error');
      } else {
        try {
          const cityId = await procurarIdCidade(cityName);
          const data = await buscarPrevisao(cityId, forcastDaysInput);
          mostrarPrevisao(data);
          forcastBtn.innerText = 'Retornar';
        } catch (err) {
          showToast('Não foi possível obter a previsão para esta cidade.', 'error');
        }
      }
    }
  });

  /*
    --------------------------------------------------------------------------------------
    Método para ouvir eventos de clicar nos .toggleFormBtn
    --------------------------------------------------------------------------------------
  */
  toggleBtns.forEach((button) => {
    button.addEventListener('click', function toggleBtnLogic(event) {
      event.preventDefault();

      const btn = event.currentTarget;
      const btnId = btn.id;
      const icon = btn.querySelector('img');
      const formId = btnId.substring(0, btnId.indexOf('_'));
      const targetForm = document.getElementById(formId);

      if (btn.value === 'true') {
        targetForm.style.display = 'none';
        if (icon) icon.src = './resources/images/expand_more.svg';
        btn.value = 'false';
      } else {
        toggleBtns.forEach((b) => {
          if (b.value === 'true') {
            b.value = 'false';
            const fId = b.id.substring(0, b.id.indexOf('_'));
            const f = document.getElementById(fId);
            if (f) f.style.display = 'none';
            const i = b.querySelector('img');
            if (i) i.src = './resources/images/expand_more.svg';
          }
        });
        targetForm.style.display = 'flex';
        if (icon) icon.src = './resources/images/expand_less.svg';
        btn.value = 'true';
        preencherCamposEdicaoPlanta();
      }
    });
  });
}

/*
  --------------------------------------------------------------------------------------
  Função para inserir <option> nos <selects> dos formulários.
  --------------------------------------------------------------------------------------
*/
function inserirSelectionForm(planta, formId) {
  if (formId === 'canteiro') {
    const select = document.getElementById(`${formId}_${planta.estrato}`);
    if (!select) return;
    const option = document.createElement('option');
    option.text = `${planta.nome_planta} (${planta.espacamento}cm • ${planta.tempo_colheita}d)`;
    option.value = `${planta.id_planta}`;
    option.dataset.nomePlanta = planta.nome_planta;
    select.add(option);
  } else {
    const select = document.getElementById(formId);
    if (!select) return;
    const option = document.createElement('option');
    option.text = `${planta.nome_planta}`;
    option.value = `${planta.nome_planta}`;
    select.add(option);
  }
}

/*
  --------------------------------------------------------------------------------------
  Função para limpar formulário canteiro.
  --------------------------------------------------------------------------------------
*/
function limparFormulario() {
  document.getElementById('canteiro_nome').value = '';
  document.getElementById('canteiro_x').value = '';
  document.getElementById('canteiro_y').value = '';

  const estratos = ['baixo', 'medio', 'alto', 'emergente'];
  estratos.forEach((estrato) => {
    const select = document.getElementById(`canteiro_${estrato}`);
    if (select) select.value = '';
  });
}
