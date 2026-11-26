import express from 'express';
import cors from 'cors';
import canteiroRoutes from './routes/canteiro.js';
import sequelize from './config/db.js';
import { populateDb } from './config/populateDb.js';
import swaggerUi from 'swagger-ui-express';
import { specs } from './config/swagger.js';

const app = express();
app.use(cors());
app.use(express.json());

// Swagger documentation route
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs));
app.use('/', canteiroRoutes);

app.get('/', (req, res) => {
  res.redirect('/api-docs');
});

sequelize.sync().then(async () => {
  console.log('Banco de dados sincronizado');
  await populateDb();
  if (process.env.NODE_ENV !== 'test') {
    const PORT = process.env.PORT || 5001;
    app.listen(PORT, () => {
      console.log(`API Agroforestry rodando em http://localhost:${PORT}`);
    });
  }
}).catch(error => {
  console.error('Erro ao sincronizar banco:', error);
});

export default app;