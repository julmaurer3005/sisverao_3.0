const express = require('express');
const cors = require('cors');
const apiRoutes = require('./routes/api');
const { initSchema } = require('./db/schema');
const {
  securityHeadersMiddleware,
  buildCorsOptions,
  createRateLimiter
} = require('./services/securityService');

const app = express();
const PORT = process.env.PORT || 3001;

// Hardening básico do Express
app.disable('x-powered-by');
app.set('trust proxy', 1);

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

// Middlewares de Segurança e Parsing
app.use(securityHeadersMiddleware);
app.use(cors(buildCorsOptions()));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Proteção contra flood / DoS na API (120 req/min por IP)
app.use('/api', createRateLimiter({
  windowMs: 60_000,
  max: 120,
  keyPrefix: 'api-global',
  message: 'Limite de requisições por minuto excedido. Aguarde alguns segundos.'
}));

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

// Tratamento global de erros (evita vazamento de stack traces em produção)
app.use((err, req, res, next) => {
  if (err?.message && err.message.includes('CORS')) {
    return res.status(403).json({ error: err.message });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload muito grande. O limite máximo por requisição é 2MB.' });
  }
  console.error('❌ Erro não tratado na API:', err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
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
