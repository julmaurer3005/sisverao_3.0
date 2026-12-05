const { isPostgres, queryGet } = require('../db/connection');
const { getClientIp } = require('./auditService');

// Configurações de proteção contra força bruta (persistente via audit_logs)
const LOGIN_WINDOW_MINUTES = 15;
const MAX_FAILED_PER_ACCOUNT = 5;
const MAX_FAILED_PER_IP = 15;

// Rate limit em memória por janela (proteção contra flood/DoS por instância)
const rateBuckets = new Map();

function cleanupRateBuckets(now) {
  if (rateBuckets.size < 1000) return;
  for (const [key, entry] of rateBuckets.entries()) {
    if (entry.resetAt <= now) rateBuckets.delete(key);
  }
}

function createRateLimiter({ windowMs = 60_000, max = 120, keyPrefix = 'api', message = 'Muitas requisições. Aguarde alguns instantes e tente novamente.' }) {
  return (req, res, next) => {
    const now = Date.now();
    cleanupRateBuckets(now);

    const ip = getClientIp(req) || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    let entry = rateBuckets.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + windowMs };
      rateBuckets.set(key, entry);
    } else {
      entry.count += 1;
    }

    const remaining = Math.max(0, max - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message,
        retry_after_seconds: retryAfterSec
      });
    }

    next();
  };
}

// Cabeçalhos de segurança HTTP (equivalente ao Helmet, sem dependências externas)
function securityHeadersMiddleware(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  next();
}

// CORS restrito a origens autorizadas (same-origin, Vercel do projeto, localhost ou ALLOWED_ORIGINS)
function buildCorsOptions() {
  const envOrigins = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    origin(origin, callback) {
      // Requisições same-origin / server-to-server não enviam header Origin
      if (!origin) return callback(null, true);
      if (envOrigins.includes(origin)) return callback(null, true);
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return callback(null, true);
      if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) return callback(null, true);
      return callback(new Error('Origem não autorizada pela política CORS.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600
  };
}

// Bloqueio persistente contra força bruta no Login (funciona em Vercel Serverless + Supabase)
async function checkLoginLockout(req, loginRaw) {
  const ip = getClientIp(req) || '';
  const loginNorm = String(loginRaw || '').trim().toLowerCase();
  const cutoffIso = new Date(Date.now() - LOGIN_WINDOW_MINUTES * 60 * 1000).toISOString();
  // Formata compatível com CURRENT_TIMESTAMP ("YYYY-MM-DD HH:MM:SS") e ISO
  const cutoffSql = cutoffIso.replace('T', ' ').slice(0, 19);

  try {
    // 1. Verifica tentativas falhas para a mesma conta/login
    if (loginNorm) {
      const acctRow = await queryGet(
        `SELECT COUNT(*) AS cnt FROM audit_logs
         WHERE acao = 'LOGIN_FALHA'
           AND (LOWER(COALESCE(usuario_email, '')) = ? OR LOWER(COALESCE(usuario_id_funcional, '')) = ?)
           AND replace(substr(created_at, 1, 19), 'T', ' ') >= ?`,
        loginNorm, loginNorm, cutoffSql
      );
      const acctFails = Number(acctRow?.cnt || 0);
      if (acctFails >= MAX_FAILED_PER_ACCOUNT) {
        return {
          locked: true,
          reason: 'account',
          attempts: acctFails,
          retryAfterSeconds: LOGIN_WINDOW_MINUTES * 60,
          message: `Muitas tentativas de login inválidas para esta conta (${acctFails}x). Aguarde ${LOGIN_WINDOW_MINUTES} minutos para tentar novamente.`
        };
      }
    }

    // 2. Verifica tentativas falhas do mesmo IP (proteção contra credential stuffing)
    if (ip) {
      const ipRow = await queryGet(
        `SELECT COUNT(*) AS cnt FROM audit_logs
         WHERE acao = 'LOGIN_FALHA'
           AND ip = ?
           AND replace(substr(created_at, 1, 19), 'T', ' ') >= ?`,
        ip, cutoffSql
      );
      const ipFails = Number(ipRow?.cnt || 0);
      if (ipFails >= MAX_FAILED_PER_IP) {
        return {
          locked: true,
          reason: 'ip',
          attempts: ipFails,
          retryAfterSeconds: LOGIN_WINDOW_MINUTES * 60,
          message: `IP temporariamente bloqueado por excesso de tentativas de acesso inválidas (${ipFails}x). Aguarde ${LOGIN_WINDOW_MINUTES} minutos.`
        };
      }
    }
  } catch (err) {
    console.warn('⚠️ Erro ao verificar lockout de login:', err.message);
  }

  return { locked: false };
}

// Política de senha segura (mínimo 8 caracteres, com letras e números)
function validateStrongPassword(password) {
  const s = String(password || '');
  if (s.length < 8) {
    return { valid: false, error: 'A senha deve ter no mínimo 8 caracteres.' };
  }
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) {
    return { valid: false, error: 'A senha deve conter pelo menos uma letra e um número.' };
  }
  return { valid: true };
}

// Proteção contra SSRF: permite apenas URLs HTTPS do Google Sheets
function validateGoogleSheetsUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return { valid: true, url: '' };
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'A URL da planilha deve usar HTTPS.' };
    }
    if (parsed.hostname !== 'docs.google.com' || !parsed.pathname.startsWith('/spreadsheets/')) {
      return { valid: false, error: 'Apenas links oficiais do Google Sheets (https://docs.google.com/spreadsheets/...) são permitidos.' };
    }
    return { valid: true, url: s };
  } catch {
    return { valid: false, error: 'URL da planilha inválida.' };
  }
}

module.exports = {
  LOGIN_WINDOW_MINUTES,
  MAX_FAILED_PER_ACCOUNT,
  MAX_FAILED_PER_IP,
  createRateLimiter,
  securityHeadersMiddleware,
  buildCorsOptions,
  checkLoginLockout,
  validateStrongPassword,
  validateGoogleSheetsUrl
};
