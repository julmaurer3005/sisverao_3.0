const express = require('express');
const cors = require('cors');
const apiRoutes = require('./routes/api');
const { initSchema } = require('./db/schema');

const app = express();
const PORT = process.env.PORT || 3001;

let readyPromise = null;
function ensureReady() {
  if (!readyPromise) {
    readyPromise = initSchema().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

// Middlewares
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Garante que o esquema do banco esteja pronto antes de qualquer rota
app.use(async (req, res, next) => {
  try {
    await ensureReady();
    next();
  } catch (err) {
    res.status(500).json({ error: 'Falha ao inicializar banco de dados: ' + err.message });
  }
});

// Rotas da API
app.use('/api', apiRoutes);

// Rota raiz de verificação
app.get('/', (req, res) => {
  res.json({
    app: 'SISVERÃO API',
    version: '1.0.0',
    cbmrs: 'Operação Verão - CBMRS',
    status: 'online'
  });
});

if (require.main === module) {
  ensureReady()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`🚒 SISVERÃO API rodando na porta ${PORT} (http://localhost:${PORT})`);
      });
    })
    .catch((err) => {
      console.error('❌ Erro fatal ao iniciar SISVERÃO API:', err);
      process.exit(1);
    });
}

module.exports = { app, ensureReady };
