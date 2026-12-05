const crypto = require('crypto');
const { queryGet, execRun } = require('../db/connection');

const AUTH_SECRET = process.env.AUTH_SECRET || process.env.JWT_SECRET || 'sisverao-cbmrs-auth-secret-v1';
const TOKEN_TTL_SECONDS = 24 * 60 * 60; // 24 horas (duração de plantão)
const TOKEN_REFRESH_THRESHOLD_SECONDS = 6 * 60 * 60; // Renova silenciosamente quando faltar < 6h

if (process.env.VERCEL && !process.env.AUTH_SECRET && !process.env.JWT_SECRET) {
  console.warn('⚠️ AVISO DE SEGURANÇA: defina AUTH_SECRET nas Environment Variables da Vercel.');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({
    sub: user.id,
    email: user.email,
    id_funcional: user.id_funcional,
    nome_guerra: user.nome_guerra,
    perfil: user.perfil,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS
  }));
  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64UrlEncode(signature)}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;

  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', AUTH_SECRET).update(`${header}.${payload}`).digest()
  );

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(payload));
    const now = Math.floor(Date.now() / 1000);
    if (!decoded.exp || decoded.exp < now) return null;
    return decoded;
  } catch {
    return null;
  }
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    nome: row.nome,
    id_funcional: row.id_funcional,
    nome_guerra: row.nome_guerra,
    email: row.email,
    perfil: row.perfil,
    ativo: Number(row.ativo),
    trocar_senha: Number(row.trocar_senha || 0),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

async function ensureDefaultAdmin() {
  const existing = await queryGet('SELECT COUNT(*) AS cnt FROM usuarios');
  if (Number(existing?.cnt || 0) > 0) return;

  const email = (process.env.ADMIN_EMAIL || 'admin@cbm.rs.gov.br').trim().toLowerCase();
  const idFuncional = (process.env.ADMIN_ID_FUNCIONAL || '0000000').trim();
  const senha = process.env.ADMIN_PASSWORD || 'admin123';
  const senhaHash = hashPassword(senha);

  await execRun(
    `INSERT INTO usuarios (nome, id_funcional, nome_guerra, email, perfil, senha_hash, ativo)
     VALUES (?, ?, ?, ?, 'ADMIN', ?, 1)`,
    'Administrador SISVERÃO', idFuncional, 'ADMIN', email, senhaHash
  );
  console.log(`👤 Usuário ADMIN inicial criado (${email} / ID Funcional: ${idFuncional}).`);
}

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Autenticação necessária. Faça login para continuar.' });
    }

    const decoded = verifyToken(token);
    if (!decoded || !decoded.sub) {
      return res.status(401).json({ error: 'Sessão expirada ou inválida. Faça login novamente.' });
    }

    const userRow = await queryGet('SELECT * FROM usuarios WHERE id = ?', decoded.sub);
    if (!userRow || Number(userRow.ativo) !== 1) {
      return res.status(401).json({ error: 'Usuário inativo ou não encontrado.' });
    }

    req.user = sanitizeUser(userRow);
    req.tokenDecoded = decoded;
    next();
  } catch (err) {
    res.status(500).json({ error: 'Erro ao validar autenticação: ' + err.message });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.perfil !== 'ADMIN') {
    return res.status(403).json({ error: 'Acesso restrito a administradores.' });
  }
  next();
}

module.exports = {
  TOKEN_TTL_SECONDS,
  TOKEN_REFRESH_THRESHOLD_SECONDS,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  sanitizeUser,
  ensureDefaultAdmin,
  requireAuth,
  requireAdmin
};
