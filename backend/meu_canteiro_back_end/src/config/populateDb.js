import Estrato from '../models/Estrato.js';
import Planta from '../models/Planta.js';
import { estratosData, plantasData } from './initData.js';

export async function populateDb() {
  // Popula Estratos e Plantas em paralelo/lote (bulkCreate) se estiverem vazios
  const estratoCount = await Estrato.count();
  if (estratoCount === 0) {
    const estratosRows = Object.entries(estratosData).map(
      ([nome_estrato, porcentagem_sombra]) => ({ nome_estrato, porcentagem_sombra })
    );
    await Estrato.bulkCreate(estratosRows);
  }

  // Popula Plantas em uma única transação se estiver vazio
  const plantaCount = await Planta.count();
  if (plantaCount === 0) {
    await Planta.bulkCreate(plantasData);
  }
}