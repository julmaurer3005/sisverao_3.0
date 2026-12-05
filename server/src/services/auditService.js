const { execRun } = require('../db/connection');

const SENSITIVE_KEYS = new Set([
  'senha',
  'senha_hash',
  'senha_atual',
  'nova_senha',
  'password',
  'token',
  'authorization'
]);

function getClientIp(req) {
  if (!req) return '';
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.ip || req.socket?.remoteAddress || '';
}

function sanitizePayload(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (depth > 4) return '[truncado]';
  if (typeof value === 'string') {
    return value.length > 2000 ? value.slice(0, 2000) + '… [truncado]' : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizePayload(item, depth + 1));
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = '[OCULTO]';
    } else {
      out[k] = sanitizePayload(v, depth + 1);
    }
  }
  return out;
}

function toJsonString(obj) {
  if (obj === null || obj === undefined) return null;
  try {
    return JSON.stringify(sanitizePayload(obj));
  } catch {
    return null;
  }
}

async function recordAuditLog({
  req = null,
  res = null,
  user = null,
  acao,
  entidade,
  entidadeId = null,
  descricao,
  dadosAnteriores = null,
  dadosNovos = null,
  statusHttp = 200,
  loginTentado = null
}) {
  try {
    const actor = user || req?.user || null;
    const usuarioId = actor?.id ? Number(actor.id) : null;
    const usuarioNome = actor?.nome || null;
    const usuarioNomeGuerra = actor?.nome_guerra || null;
    const usuarioIdFuncional = actor?.id_funcional || null;
    const usuarioEmail = actor?.email || loginTentado || null;
    const usuarioPerfil = actor?.perfil || (actor ? 'USUARIO' : 'ANONIMO');

    const metodoHttp = req?.method || null;
    const rota = req ? (req.originalUrl || req.path || '').split('?')[0] : null;
    const ip = getClientIp(req);
    const userAgent = String(req?.headers?.['user-agent'] || '').slice(0, 300) || null;

    await execRun(
      `INSERT INTO audit_logs (
        usuario_id, usuario_nome, usuario_nome_guerra, usuario_id_funcional,
        usuario_email, usuario_perfil, acao, entidade, entidade_id, descricao,
        dados_anteriores, dados_novos, metodo_http, rota, ip, user_agent, status_http
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      usuarioId,
      usuarioNome,
      usuarioNomeGuerra,
      usuarioIdFuncional,
      usuarioEmail,
      usuarioPerfil,
      String(acao || 'EVENTO').toUpperCase(),
      String(entidade || 'SISTEMA').toUpperCase(),
      entidadeId !== null && entidadeId !== undefined ? String(entidadeId) : null,
      String(descricao || ''),
      toJsonString(dadosAnteriores),
      toJsonString(dadosNovos),
      metodoHttp,
      rota,
      ip,
      userAgent,
      Number(statusHttp || 200)
    );

    if (res && res.locals) {
      res.locals.auditLogged = true;
    }
  } catch (err) {
    console.warn('⚠️ Falha ao gravar audit_log:', err.message);
  }
}

function inferEntidadeFromPath(pathStr) {
  const p = String(pathStr || '').toLowerCase();
  if (p.includes('/usuarios')) return 'USUARIO';
  if (p.includes('/salvamentos')) return 'SALVAMENTO';
  if (p.includes('/operacao')) return 'OPERACAO';
  if (p.includes('/relatorio-geral')) return 'RELATORIO_DIARIO';
  if (p.includes('/balnearios')) return 'BALNEARIO';
  if (p.includes('/painel-tv')) return 'PAINEL_TV';
  if (p.includes('/auth')) return 'AUTENTICACAO';
  return 'SISTEMA';
}

function inferAcaoFromMethod(method) {
  const m = String(method || '').toUpperCase();
  if (m === 'POST') return 'CADASTRO';
  if (m === 'PUT' || m === 'PATCH') return 'EDICAO';
  if (m === 'DELETE') return 'EXCLUSAO';
  return 'EVENTO';
}

// Middleware de segurança: garante que NENHUMA mutação (POST/PUT/PATCH/DELETE) fique sem log
function auditFallbackMiddleware(req, res, next) {
  const method = String(req.method || '').toUpperCase();
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const cleanPath = (req.originalUrl || req.path || '').split('?')[0];

  // Ignora rotas puramente de leitura/parsing/verificação
  if (!isMutation || cleanPath.includes('/parser/') || cleanPath.includes('/verificar-duplicidade')) {
    return next();
  }

  res.on('finish', () => {
    if (res.locals?.auditLogged) return;
    if (res.statusCode < 200 || res.statusCode >= 400) return;

    const acao = inferAcaoFromMethod(method);
    const entidade = inferEntidadeFromPath(cleanPath);
    const idMatch = cleanPath.match(/\/(\d+)(?:\/|$)/);
    const entidadeId = idMatch ? idMatch[1] : null;

    recordAuditLog({
      req,
      res,
      acao,
      entidade,
      entidadeId,
      descricao: `${acao} em ${entidade} (${method} ${cleanPath})`,
      dadosNovos: req.body && Object.keys(req.body).length > 0 ? req.body : null,
      statusHttp: res.statusCode
    });
  });

  next();
}

module.exports = {
  getClientIp,
  sanitizePayload,
  recordAuditLog,
  auditFallbackMiddleware
};
