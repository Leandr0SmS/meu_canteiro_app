import { config } from '../config.js';
import { showToast } from './canteiro.js';

const { meuCanteiroApi } = config;

/*
  --------------------------------------------------------------------------------------
  Função para adicionar uma planta no servidor via requisição PUT
  --------------------------------------------------------------------------------------
*/
async function putPlanta(
    inputNomePlanta,
    inputNovoEstrato,
    inputTempoColheita,
    inputEspacamento
) {
    const formData = new FormData();

    formData.append('nome_planta', inputNomePlanta);
    formData.append('estrato', inputNovoEstrato);
    formData.append('tempo_colheita', inputTempoColheita);
    formData.append('espacamento', inputEspacamento);

    const url = meuCanteiroApi + '/planta';
    const response = await fetch(url, {
        method: 'put',
        body: formData
    });
    return response;
}

/*
  --------------------------------------------------------------------------------------
  Função para adicionar uma nova planta 
  --------------------------------------------------------------------------------------
*/
async function adicionarPlanta(onSuccessCallback) {
    const inputNomePlanta = document.getElementById('nomePlanta').value.trim();
    const inputNovoEstrato = document.getElementById('novoEstrato').value;
    const inputTempoColheita = document.getElementById('tempoColheita').value;
    const inputEspacamento = document.getElementById('espacamento').value;

    if (inputNomePlanta === '' || inputNovoEstrato === '') {
        showToast('O nome da planta e o estrato devem ser preenchidos.', 'error');
        return;
    }
    if (
        inputEspacamento === '' ||
        inputTempoColheita === '' ||
        isNaN(inputEspacamento) ||
        isNaN(inputTempoColheita)
    ) {
        showToast('Tempo para colheita e espaçamento precisam ser números!', 'error');
        return;
    }

    try {
        const response = await putPlanta(
            inputNomePlanta,
            inputNovoEstrato,
            inputTempoColheita,
            inputEspacamento
        );

        if (response.status === 200) {
            showToast(`Planta "${inputNomePlanta}" adicionada com sucesso!`, 'success');
            document.getElementById('addForm')?.reset();
            if (typeof onSuccessCallback === 'function') {
                await onSuccessCallback();
            }
        } else if (response.status === 409) {
            showToast('Erro: Planta de mesmo nome já está salva na base.', 'error');
        } else {
            showToast('Erro: Não foi possível salvar a nova planta.', 'error');
        }
    } catch (error) {
        console.error('Error:', error);
        showToast('Erro de conexão ao salvar planta.', 'error');
    }
}

/*
  --------------------------------------------------------------------------------------
  Função para editar uma planta no servidor via requisição POST
  --------------------------------------------------------------------------------------
*/
async function postPlanta(
    inputEditNomePlanta,
    inputEditEstrato,
    inputEditTempoColheita,
    inputEditEspacamento
) {
    const formDataEdit = new FormData();

    formDataEdit.append('nome_planta', inputEditNomePlanta);
    if (inputEditEstrato) formDataEdit.append('estrato', inputEditEstrato);
    if (inputEditTempoColheita !== '') formDataEdit.append('tempo_colheita', inputEditTempoColheita);
    if (inputEditEspacamento !== '') formDataEdit.append('espacamento', inputEditEspacamento);

    const url = meuCanteiroApi + '/planta';
    const response = await fetch(url, {
        method: 'post',
        body: formDataEdit
    });
    return response;
}

/*
  --------------------------------------------------------------------------------------
  Função para editar uma planta existente
  --------------------------------------------------------------------------------------
*/
async function editarPlanta(onSuccessCallback) {
    const inputEditNomePlanta = document.getElementById('nomePlantaEdit').value;
    const inputEditEstrato = document.getElementById('editEstrato').value;
    const inputEditTempoColheita = document.getElementById('editTempoColheita').value;
    const inputEditEspacamento = document.getElementById('editEspacamento').value;

    if (inputEditNomePlanta === '') {
        showToast('O nome da planta deve ser selecionado.', 'error');
        return;
    }

    try {
        const response = await postPlanta(
            inputEditNomePlanta,
            inputEditEstrato,
            inputEditTempoColheita,
            inputEditEspacamento
        );

        if (response.status === 200) {
            showToast(`Planta "${inputEditNomePlanta}" atualizada com sucesso!`, 'success');
            if (typeof onSuccessCallback === 'function') {
                await onSuccessCallback();
            }
        } else {
            showToast('Erro: Não foi possível editar a planta.', 'error');
        }
    } catch (error) {
        console.error('Error:', error);
        showToast('Erro de conexão ao editar planta.', 'error');
    }
}

/*
  --------------------------------------------------------------------------------------
  Função para deletar uma planta do servidor via requisição DELETE
  --------------------------------------------------------------------------------------
*/
async function deleteItem(item) {
    const url = meuCanteiroApi + `/planta?nome_planta=${encodeURIComponent(item)}`;
    const response = await fetch(url, {
        method: 'delete'
    });
    return response;
}

/*
  --------------------------------------------------------------------------------------
  Função para deletar uma planta
  --------------------------------------------------------------------------------------
*/
async function removerPlanta(onSuccessCallback) {
    const inputNomeDelPlanta = document.getElementById('delete_select').value;
    if (inputNomeDelPlanta === '') {
        showToast('Selecione uma planta para deletar.', 'error');
        return;
    }

    try {
        const response = await deleteItem(inputNomeDelPlanta);
        if (response.status === 200) {
            showToast(`Planta "${inputNomeDelPlanta}" removida!`, 'success');
            if (typeof onSuccessCallback === 'function') {
                await onSuccessCallback();
            }
        } else {
            showToast(`Erro ao remover planta (Status ${response.status}).`, 'error');
        }
    } catch (error) {
        console.error('Error:', error);
        showToast('Erro de conexão ao remover planta.', 'error');
    }
}

export { adicionarPlanta, editarPlanta, removerPlanta };
