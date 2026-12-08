const express = require('express');
const fs = require('fs');
const router = express.Router();
const { isPostgres, dbPath, queryAll, queryGet, execRun, withTransaction } = require('../db/connection');
const { parseE193Occurrence } = require('../parsers/e193Parser');
const { parseDailyReport } = require('../parsers/dailyReportParser');
const { fetchWeatherForCity } = require('../services/weatherService');
const { isSeaOccurrence, fetchMarineData } = require('../services/marineService');
const { getResumoDiarioCompleto } = require('../services/resumoDiarioService');
const { classifyTemporada, getPhaseDateBounds } = require('../services/phaseHelper');
const { fetchPlanilhaDivulgacao } = require('../services/planilhaDivulgacaoService');
const { getAnalyticsDashboard } = require('../services/analyticsService');
const {
  TOKEN_REFRESH_THRESHOLD_SECONDS,
  hashPassword,
  verifyPassword,
  signToken,
  sanitizeUser,
  requireAuth,
  requireAdmin
} = require('../services/authService');
const { recordAuditLog, auditFallbackMiddleware } = require('../services/auditService');
const {
  createRateLimiter,
  checkLoginLockout,
  validateStrongPassword,
  validateGoogleSheetsUrl
} = require('../services/securityService');

const loginRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyPrefix: 'auth-login',
  message: 'Muitas tentativas de login em sequência. Aguarde 1 minuto e tente novamente.'
});

const getTodayDateIso = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// --- 1. STATUS E OPERAÇÃO ATIVA (PÚBLICO) ---
router.get('/status', async (req, res) => {
  try {
    const op = await queryGet('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1');
    res.json({ status: 'online', engine: isPostgres ? 'postgresql' : 'sqlite', operacao: op });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 1B. AUTENTICAÇÃO (LOGIN PÚBLICO COM PROTEÇÃO ANTI-FORÇA BRUTA) ---
router.post('/auth/login', loginRateLimiter, async (req, res) => {
  try {
    const loginRaw = String(req.body?.login || req.body?.email || '').trim();
    const senha = String(req.body?.senha || '');

    if (!loginRaw || !senha) {
      return res.status(400).json({ error: 'Informe o e-mail (ou ID funcional) e a senha.' });
    }

    // Bloqueio persistente por conta (5 falhas/15min) e por IP (15 falhas/15min)
    const lockout = await checkLoginLockout(req, loginRaw);
    if (lockout.locked) {
      await recordAuditLog({
        req,
        res,
        loginTentado: loginRaw,
        acao: 'LOGIN_BLOQUEADO',
        entidade: 'AUTENTICACAO',
        descricao: `Acesso bloqueado por força bruta (${lockout.reason === 'ip' ? 'IP' : 'conta'} · ${lockout.attempts} falhas recentes) para "${loginRaw}".`,
        statusHttp: 429
      });
      res.setHeader('Retry-After', String(lockout.retryAfterSeconds));
      return res.status(429).json({ error: lockout.message, retry_after_seconds: lockout.retryAfterSeconds });
    }

    const userRow = await queryGet(
      'SELECT * FROM usuarios WHERE LOWER(email) = LOWER(?) OR id_funcional = ? LIMIT 1',
      loginRaw, loginRaw
    );

    if (!userRow || !verifyPassword(senha, userRow.senha_hash)) {
      await recordAuditLog({
        req,
        res,
        user: userRow ? sanitizeUser(userRow) : null,
        loginTentado: loginRaw,
        acao: 'LOGIN_FALHA',
        entidade: 'AUTENTICACAO',
        descricao: `Tentativa de login falhou para "${loginRaw}" (credenciais inválidas).`,
        statusHttp: 401
      });
      return res.status(401).json({ error: 'Credenciais inválidas. Verifique seu e-mail/ID funcional e senha.' });
    }

    if (Number(userRow.ativo) !== 1) {
      await recordAuditLog({
        req,
        res,
        user: sanitizeUser(userRow),
        acao: 'LOGIN_FALHA',
        entidade: 'AUTENTICACAO',
        descricao: `Tentativa de login bloqueada para usuário inativo "${userRow.nome_guerra}" (${userRow.email}).`,
        statusHttp: 403
      });
      return res.status(403).json({ error: 'Usuário desativado. Contate um administrador do SISVERÃO.' });
    }

    const user = sanitizeUser(userRow);
    const token = signToken(user);
    await recordAuditLog({
      req,
      res,
      user,
      acao: 'LOGIN_SUCESSO',
      entidade: 'AUTENTICACAO',
      entidadeId: user.id,
      descricao: `Login realizado com sucesso por ${user.nome_guerra} (${user.perfil}).`,
      statusHttp: 200
    });
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao realizar login: ' + err.message });
  }
});

// A partir daqui, TODAS as rotas da API exigem autenticação
router.use(requireAuth);
router.use(auditFallbackMiddleware);

router.get('/auth/me', (req, res) => {
  const now = Math.floor(Date.now() / 1000);
  const exp = Number(req.tokenDecoded?.exp || 0);
  const refreshed_token = exp > 0 && exp - now < TOKEN_REFRESH_THRESHOLD_SECONDS
    ? signToken(req.user)
    : undefined;
  res.json({ user: req.user, refreshed_token });
});

router.post('/auth/logout', async (req, res) => {
  await recordAuditLog({
    req,
    res,
    acao: 'LOGOUT',
    entidade: 'AUTENTICACAO',
    entidadeId: req.user?.id,
    descricao: `Logout realizado por ${req.user?.nome_guerra || req.user?.email}.`,
    statusHttp: 200
  });
  res.json({ success: true });
});

router.put('/auth/alterar-senha', async (req, res) => {
  try {
    const senhaAtual = String(req.body?.senha_atual || '');
    const novaSenha = String(req.body?.nova_senha || '');

    if (!senhaAtual) {
      return res.status(400).json({ error: 'Informe a senha atual.' });
    }
    const pwdCheck = validateStrongPassword(novaSenha);
    if (!pwdCheck.valid) {
      return res.status(400).json({ error: pwdCheck.error });
    }

    if (novaSenha === senhaAtual) {
      return res.status(400).json({ error: 'A nova senha deve ser diferente da senha atual.' });
    }

    const userRow = await queryGet('SELECT * FROM usuarios WHERE id = ?', req.user.id);
    if (!userRow || !verifyPassword(senhaAtual, userRow.senha_hash)) {
      return res.status(400).json({ error: 'Senha atual incorreta.' });
    }

    const novoHash = hashPassword(novaSenha);
    await execRun(
      'UPDATE usuarios SET senha_hash = ?, trocar_senha = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      novoHash, req.user.id
    );

    const updatedUser = sanitizeUser(await queryGet('SELECT * FROM usuarios WHERE id = ?', req.user.id));

    await recordAuditLog({
      req,
      res,
      acao: 'ALTERAR_SENHA',
      entidade: 'USUARIO',
      entidadeId: req.user.id,
      descricao: `Usuário ${req.user.nome_guerra} alterou a própria senha.`,
      statusHttp: 200
    });

    res.json({ success: true, message: 'Senha alterada com sucesso.', user: updatedUser });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 1C. ADMINISTRAÇÃO DE USUÁRIOS (EXCLUSIVO ADMIN) ---
router.get('/admin/usuarios', requireAdmin, async (req, res) => {
  try {
    const rows = await queryAll(
      `SELECT id, nome, id_funcional, nome_guerra, email, perfil, ativo, trocar_senha, created_at, updated_at
       FROM usuarios
       ORDER BY CASE WHEN perfil = 'ADMIN' THEN 0 ELSE 1 END, LOWER(nome_guerra) ASC`
    );
    res.json(rows.map(sanitizeUser));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/admin/usuarios', requireAdmin, async (req, res) => {
  try {
    const nome = String(req.body?.nome || '').trim();
    const id_funcional = String(req.body?.id_funcional || '').trim();
    const nome_guerra = String(req.body?.nome_guerra || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const perfil = String(req.body?.perfil || 'USUARIO').trim().toUpperCase();
    const senha = String(req.body?.senha || '');
    const ativo = req.body?.ativo === undefined ? 1 : (req.body.ativo ? 1 : 0);

    if (!nome || !id_funcional || !nome_guerra || !email) {
      return res.status(400).json({ error: 'Preencha Nome, ID Funcional, Nome de Guerra e E-mail.' });
    }
    if (!['ADMIN', 'USUARIO'].includes(perfil)) {
      return res.status(400).json({ error: 'Perfil inválido. Utilize ADMIN ou USUARIO.' });
    }
    const pwdCheck = validateStrongPassword(senha);
    if (!pwdCheck.valid) {
      return res.status(400).json({ error: pwdCheck.error });
    }

    const dup = await queryGet(
      'SELECT id, email, id_funcional FROM usuarios WHERE LOWER(email) = LOWER(?) OR id_funcional = ? LIMIT 1',
      email, id_funcional
    );
    if (dup) {
      if (String(dup.email).toLowerCase() === email) {
        return res.status(409).json({ error: 'Já existe um usuário cadastrado com este e-mail.' });
      }
      return res.status(409).json({ error: 'Já existe um usuário cadastrado com este ID Funcional.' });
    }

    const senhaHash = hashPassword(senha);
    const trocarSenha = req.body?.trocar_senha === false ? 0 : 1;
    await execRun(
      `INSERT INTO usuarios (nome, id_funcional, nome_guerra, email, perfil, senha_hash, ativo, trocar_senha)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      nome, id_funcional, nome_guerra, email, perfil, senhaHash, ativo, trocarSenha
    );

    const created = await queryGet('SELECT * FROM usuarios WHERE LOWER(email) = LOWER(?) LIMIT 1', email);
    const createdSafe = sanitizeUser(created);
    await recordAuditLog({
      req,
      res,
      acao: 'CADASTRO',
      entidade: 'USUARIO',
      entidadeId: createdSafe.id,
      descricao: `Cadastrou usuário ${createdSafe.nome_guerra} (${createdSafe.perfil} · ID Func: ${createdSafe.id_funcional}).`,
      dadosNovos: createdSafe,
      statusHttp: 201
    });
    res.status(201).json(createdSafe);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/admin/usuarios/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await queryGet('SELECT * FROM usuarios WHERE id = ?', id);
    if (!existing) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    const nome = String(req.body?.nome ?? existing.nome).trim();
    const id_funcional = String(req.body?.id_funcional ?? existing.id_funcional).trim();
    const nome_guerra = String(req.body?.nome_guerra ?? existing.nome_guerra).trim();
    const email = String(req.body?.email ?? existing.email).trim().toLowerCase();
    const perfil = String(req.body?.perfil ?? existing.perfil).trim().toUpperCase();
    const ativo = req.body?.ativo === undefined ? Number(existing.ativo) : (req.body.ativo ? 1 : 0);
    const novaSenha = req.body?.senha ? String(req.body.senha) : '';

    if (!nome || !id_funcional || !nome_guerra || !email) {
      return res.status(400).json({ error: 'Preencha Nome, ID Funcional, Nome de Guerra e E-mail.' });
    }
    if (!['ADMIN', 'USUARIO'].includes(perfil)) {
      return res.status(400).json({ error: 'Perfil inválido. Utilize ADMIN ou USUARIO.' });
    }
    if (novaSenha) {
      const pwdCheck = validateStrongPassword(novaSenha);
      if (!pwdCheck.valid) {
        return res.status(400).json({ error: pwdCheck.error });
      }
    }

    // Impede remover ou desativar o último ADMIN ativo
    if (existing.perfil === 'ADMIN' && (perfil !== 'ADMIN' || ativo !== 1)) {
      const adminsAtivos = await queryGet(
        "SELECT COUNT(*) AS cnt FROM usuarios WHERE perfil = 'ADMIN' AND ativo = 1 AND id <> ?",
        id
      );
      if (Number(adminsAtivos?.cnt || 0) === 0) {
        return res.status(400).json({ error: 'Não é possível desativar ou rebaixar o único administrador ativo.' });
      }
    }

    const dup = await queryGet(
      'SELECT id, email, id_funcional FROM usuarios WHERE (LOWER(email) = LOWER(?) OR id_funcional = ?) AND id <> ? LIMIT 1',
      email, id_funcional, id
    );
    if (dup) {
      if (String(dup.email).toLowerCase() === email) {
        return res.status(409).json({ error: 'Outro usuário já utiliza este e-mail.' });
      }
      return res.status(409).json({ error: 'Outro usuário já utiliza este ID Funcional.' });
    }

    if (novaSenha) {
      const senhaHash = hashPassword(novaSenha);
      const trocarSenha = req.body?.trocar_senha === false ? 0 : 1;
      await execRun(
        `UPDATE usuarios
         SET nome = ?, id_funcional = ?, nome_guerra = ?, email = ?, perfil = ?, ativo = ?, senha_hash = ?, trocar_senha = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        nome, id_funcional, nome_guerra, email, perfil, ativo, senhaHash, trocarSenha, id
      );
    } else {
      await execRun(
        `UPDATE usuarios
         SET nome = ?, id_funcional = ?, nome_guerra = ?, email = ?, perfil = ?, ativo = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        nome, id_funcional, nome_guerra, email, perfil, ativo, id
      );
    }

    const updated = await queryGet('SELECT * FROM usuarios WHERE id = ?', id);
    const updatedSafe = sanitizeUser(updated);
    await recordAuditLog({
      req,
      res,
      acao: 'EDICAO',
      entidade: 'USUARIO',
      entidadeId: id,
      descricao: `Editou usuário ${updatedSafe.nome_guerra} (${updatedSafe.perfil})${novaSenha ? ' [senha redefinida]' : ''}.`,
      dadosAnteriores: sanitizeUser(existing),
      dadosNovos: updatedSafe,
      statusHttp: 200
    });
    res.json(updatedSafe);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/admin/usuarios/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (id === Number(req.user.id)) {
      return res.status(400).json({ error: 'Você não pode excluir o seu próprio usuário enquanto estiver logado.' });
    }

    const existing = await queryGet('SELECT * FROM usuarios WHERE id = ?', id);
    if (!existing) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    if (existing.perfil === 'ADMIN') {
      const adminsAtivos = await queryGet(
        "SELECT COUNT(*) AS cnt FROM usuarios WHERE perfil = 'ADMIN' AND ativo = 1 AND id <> ?",
        id
      );
      if (Number(adminsAtivos?.cnt || 0) === 0) {
        return res.status(400).json({ error: 'Não é possível excluir o único administrador ativo.' });
      }
    }

    await execRun('DELETE FROM usuarios WHERE id = ?', id);
    await recordAuditLog({
      req,
      res,
      acao: 'EXCLUSAO',
      entidade: 'USUARIO',
      entidadeId: id,
      descricao: `Excluiu usuário ${existing.nome_guerra} (${existing.email} · ID Func: ${existing.id_funcional}).`,
      dadosAnteriores: sanitizeUser(existing),
      statusHttp: 200
    });
    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Listar todas as operações cadastradas (9ª, 10ª, etc.)
router.get('/operacoes', async (req, res) => {
  try {
    const ops = await queryAll('SELECT * FROM operacoes ORDER BY numero_operacao DESC');
    res.json(ops);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Atualizar ou criar operação (definir marcos de alta temporada)
router.put('/operacao', async (req, res) => {
  try {
    const {
      id,
      numero_operacao,
      nome,
      data_inicio,
      data_fim,
      data_inicio_pre,
      data_fim_pre,
      data_inicio_alta,
      data_fim_alta,
      data_inicio_baixa,
      data_fim_baixa,
      ativa
    } = req.body;

    if (id) {
      if (ativa) {
        await execRun('UPDATE operacoes SET ativa = 0 WHERE id != ?', id);
      }
      await execRun(`
        UPDATE operacoes SET
          numero_operacao = COALESCE(?, numero_operacao),
          nome = COALESCE(?, nome),
          data_inicio = COALESCE(?, data_inicio),
          data_fim = COALESCE(?, data_fim),
          data_inicio_pre = COALESCE(?, data_inicio_pre),
          data_fim_pre = COALESCE(?, data_fim_pre),
          data_inicio_alta = COALESCE(?, data_inicio_alta),
          data_fim_alta = COALESCE(?, data_fim_alta),
          data_inicio_baixa = COALESCE(?, data_inicio_baixa),
          data_fim_baixa = COALESCE(?, data_fim_baixa),
          ativa = COALESCE(?, ativa)
        WHERE id = ?
      `,
        numero_operacao ?? null, nome ?? null, data_inicio ?? null, data_fim ?? null,
        data_inicio_pre ?? null, data_fim_pre ?? null,
        data_inicio_alta ?? null, data_fim_alta ?? null, data_inicio_baixa ?? null, data_fim_baixa ?? null,
        ativa !== undefined ? (ativa ? 1 : 0) : null,
        id
      );
    } else if (numero_operacao) {
      if (ativa) {
        await execRun('UPDATE operacoes SET ativa = 0');
      }
      await execRun(`
        INSERT INTO operacoes (
          numero_operacao, nome, data_inicio, data_fim,
          data_inicio_pre, data_fim_pre,
          data_inicio_alta, data_fim_alta, data_inicio_baixa, data_fim_baixa, ativa
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(numero_operacao) DO UPDATE SET
          nome = excluded.nome,
          data_inicio = excluded.data_inicio,
          data_fim = excluded.data_fim,
          data_inicio_pre = excluded.data_inicio_pre,
          data_fim_pre = excluded.data_fim_pre,
          data_inicio_alta = excluded.data_inicio_alta,
          data_fim_alta = excluded.data_fim_alta,
          data_inicio_baixa = excluded.data_inicio_baixa,
          data_fim_baixa = excluded.data_fim_baixa,
          ativa = excluded.ativa
      `,
        numero_operacao,
        nome || `${numero_operacao}ª Operação Verão`,
        data_inicio || data_inicio_pre || '2026-12-01',
        data_fim || data_fim_baixa || '2027-04-15',
        data_inicio_pre || '2026-12-01',
        data_fim_pre || '2026-12-17',
        data_inicio_alta || '2026-12-18',
        data_fim_alta || '2027-02-28',
        data_inicio_baixa || '2027-03-01',
        data_fim_baixa || '2027-04-15',
        ativa ? 1 : 1
      );
    }

    const opAtiva = await queryGet('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1');
    res.json({ success: true, operacao: opAtiva });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 2. HEADER BUENAS ---
router.get('/buenas', async (req, res) => {
  try {
    const frase = await queryGet('SELECT frase FROM frases_buenas ORDER BY RANDOM() LIMIT 1');
    res.json({ frase: frase ? frase.frase : 'Buenas e me espalho!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 3. DASHBOARD & PRELIMINAR DAS 14H ---
router.get('/dashboard', async (req, res) => {
  try {
    const { data, temporada } = req.query; // data: YYYY-MM-DD, temporada: 'Alta' | 'Baixa' | 'Total'
    
    const op = await queryGet('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1');
    if (!op) return res.status(404).json({ error: 'Nenhuma operação ativa' });

    // Data de referência padrão: AUTOMÁTICA (HOJE)
    const dataRef = data || getTodayDateIso();

    // Filtro de temporada (cada fase zera os somatórios)
    const phaseBounds = getPhaseDateBounds(op, temporada);
    let tempFilter = '';
    const params = [op.id];
    if (phaseBounds) {
      tempFilter = ' AND s.data_ocorrencia >= ? AND s.data_ocorrencia <= ? ';
      params.push(phaseBounds.start, phaseBounds.end);
    } else if (temporada && temporada !== 'Total' && temporada !== 'Todas') {
      tempFilter = ' AND s.temporada = ? ';
      params.push(temporada);
    }

    // 3.1 KPIs Acumulados da Operação (dentro da fase selecionada)
    const kpisSalv = (await queryGet(`
      SELECT 
        COUNT(*) as total_salvamentos,
        SUM(CASE WHEN usou_motoaquatica = 1 THEN 1 ELSE 0 END) as total_moto,
        SUM(CASE WHEN usou_helicoptero = 1 THEN 1 ELSE 0 END) as total_helicoptero,
        SUM(CASE WHEN usou_quadriciclo = 1 THEN 1 ELSE 0 END) as total_quadriciclo,
        SUM(CASE WHEN tipo_salvamento LIKE '%MORTE%' THEN 1 ELSE 0 END) as total_obitos
      FROM salvamentos s
      WHERE s.operacao_id = ? ${tempFilter}
    `, ...params)) || {};

    // KPIs de Prevenções e Água Viva (da tabela de indicadores diários, respeitando a fase)
    let kpisInd;
    if (phaseBounds) {
      const effectiveEnd = dataRef < phaseBounds.end ? dataRef : phaseBounds.end;
      kpisInd = (await queryGet(`
        SELECT 
          SUM(prevencoes) as total_prevencoes,
          SUM(agua_viva) as total_agua_viva,
          SUM(pessoas_encontradas) as total_pessoas_encontradas,
          SUM(obitos_mar) as obitos_mar,
          SUM(obitos_aguas_internas) as obitos_ai
        FROM indicadores_diarios
        WHERE operacao_id = ? AND data_referencia >= ? AND data_referencia <= ?
      `, op.id, phaseBounds.start, effectiveEnd)) || {};
    } else {
      kpisInd = (await queryGet(`
        SELECT 
          SUM(prevencoes) as total_prevencoes,
          SUM(agua_viva) as total_agua_viva,
          SUM(pessoas_encontradas) as total_pessoas_encontradas,
          SUM(obitos_mar) as obitos_mar,
          SUM(obitos_aguas_internas) as obitos_ai
        FROM indicadores_diarios
        WHERE operacao_id = ? AND data_referencia <= ?
      `, op.id, dataRef)) || {};
    }

    // 3.2 Dados do Dia Específico (para o Preliminar das 14h)
    const salvDiaRows = await queryAll(`
      SELECT 
        b.nome as balneario,
        b.litoral,
        COUNT(s.id) as salvamentos_dia
      FROM balnearios b
      LEFT JOIN salvamentos s ON s.balneario_id = b.id AND s.data_ocorrencia = ? AND s.operacao_id = ?
      GROUP BY b.id, b.nome, b.litoral, b.ordem_exibicao
      ORDER BY b.ordem_exibicao ASC, b.nome ASC
    `, dataRef, op.id);

    const salvAcumLitoral = await queryAll(`
      SELECT 
        b.litoral,
        COUNT(s.id) as total_salvamentos
      FROM salvamentos s
      JOIN balnearios b ON b.id = s.balneario_id
      WHERE s.operacao_id = ? ${tempFilter} AND s.data_ocorrencia <= ?
      GROUP BY b.litoral
    `, ...params, dataRef);

    const totalSalv = Number(kpisSalv.total_salvamentos) || 0;
    const totalMoto = Number(kpisSalv.total_moto) || 0;
    const totalHeli = Number(kpisSalv.total_helicoptero) || 0;
    const totalQuad = Number(kpisSalv.total_quadriciclo) || 0;

    // Monta estrutura do Preliminar da Manhã (14h)
    const norteBalnearios = [
      'TORRES', 'ARROIO DO SAL', 'CAPÃO NOVO', 'CAPÃO DA CANOA', 'XANGRI-LÁ',
      'IMBÉ NORTE', 'IMBÉ SUL', 'TRAMANDAÍ', 'NOVA TRAMANDAÍ', 'CIDREIRA', 'BALNEÁRIO PINHAL', 'QUINTÃO'
    ];

    const sulBalnearios = [
      'TAVARES', 'SÃO JOSÉ DO NORTE', 'CASSINO', 'HERMENEGILDO', 'BARRA DO CHUÍ'
    ];

    const mapDia = new Map();
    salvDiaRows.forEach(r => mapDia.set(r.balneario.toUpperCase(), Number(r.salvamentos_dia) || 0));

    let totDiaNorte = 0;
    const preliminarNorte = norteBalnearios.map(nome => {
      const qtd = mapDia.get(nome) || 0;
      totDiaNorte += qtd;
      return { balneario: nome, qtd };
    });

    let totDiaSul = 0;
    const preliminarSul = sulBalnearios.map(nome => {
      const qtd = mapDia.get(nome) || 0;
      totDiaSul += qtd;
      return { balneario: nome, qtd };
    });

    const totDiaAI = salvDiaRows
      .filter(r => r.litoral === 'AI')
      .reduce((acc, r) => acc + (Number(r.salvamentos_dia) || 0), 0);

    const totalDiaGeral = totDiaNorte + totDiaSul + totDiaAI;

    let acumNorte = 0, acumSul = 0, acumAI = 0;
    salvAcumLitoral.forEach(r => {
      if (r.litoral === 'Norte') acumNorte = Number(r.total_salvamentos) || 0;
      if (r.litoral === 'Sul') acumSul = Number(r.total_salvamentos) || 0;
      if (r.litoral === 'AI') acumAI = Number(r.total_salvamentos) || 0;
    });

    res.json({
      data_referencia: dataRef,
      temporada_ativa: temporada || 'Total',
      marcos: {
        pre_inicio: op.data_inicio_pre,
        pre_fim: op.data_fim_pre,
        alta_inicio: op.data_inicio_alta,
        alta_fim: op.data_fim_alta,
        baixa_inicio: op.data_inicio_baixa,
        baixa_fim: op.data_fim_baixa
      },
      kpis: {
        salvamentos_total: totalSalv,
        salvamentos_moto: totalMoto,
        salvamentos_helicoptero: totalHeli,
        salvamentos_quadriciclo: totalQuad,
        moto_percentual: totalSalv ? ((totalMoto / totalSalv) * 100).toFixed(1) : 0,
        helicoptero_percentual: totalSalv ? ((totalHeli / totalSalv) * 100).toFixed(1) : 0,
        quadriciclo_percentual: totalSalv ? ((totalQuad / totalSalv) * 100).toFixed(1) : 0,
        prevencoes: Number(kpisInd.total_prevencoes) || 0,
        agua_viva: Number(kpisInd.total_agua_viva) || 0,
        pessoas_encontradas: Number(kpisInd.total_pessoas_encontradas) || 0,
        obitos: (Number(kpisSalv.total_obitos) || 0) + (Number(kpisInd.obitos_mar) || 0) + (Number(kpisInd.obitos_ai) || 0)
      },
      operacao: {
        id: op.id,
        numero: op.numero_operacao,
        nome: op.nome,
        data_inicio: op.data_inicio,
        data_fim: op.data_fim,
        data_inicio_pre: op.data_inicio_pre,
        data_fim_pre: op.data_fim_pre,
        data_inicio_alta: op.data_inicio_alta,
        data_fim_alta: op.data_fim_alta,
        data_inicio_baixa: op.data_inicio_baixa,
        data_fim_baixa: op.data_fim_baixa
      },
      preliminar14h: {
        operacao_numero: op.numero_operacao,
        data: dataRef,
        norte: preliminarNorte,
        total_norte: totDiaNorte,
        sul: preliminarSul,
        total_sul: totDiaSul,
        aguas_internas: totDiaAI,
        total_dia: totalDiaGeral,
        acumulado: {
          norte: acumNorte,
          sul: acumSul,
          ai: acumAI,
          total: acumNorte + acumSul + acumAI
        }
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 4. RESUMO DIÁRIO OFICIAL (BOLETIM DA CHEFIA) ---
router.get('/boletim', async (req, res) => {
  try {
    const { data } = req.query;
    const op = await queryGet('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1');
    const dataRef = data || getTodayDateIso();

    const historico = await queryAll(`
      SELECT numero_operacao, salvamentos_total, prevencoes_total, agua_viva_total, pessoas_encontradas_total, obitos_mar_total, obitos_ai_total
      FROM historico_operacoes_resumo
      WHERE litoral = 'GERAL'
      ORDER BY numero_operacao ASC
    `);

    const obitosMes = await queryAll(`
      SELECT 
        substr(data_ocorrencia, 6, 2) as mes_num,
        COUNT(*) as total
      FROM salvamentos
      WHERE operacao_id = ? AND tipo_salvamento LIKE '%MORTE%'
      GROUP BY mes_num
      ORDER BY mes_num ASC
    `, op.id);

    const mesesNomes = { '12': 'DEZEMBRO', '01': 'JANEIRO', '02': 'FEVEREIRO', '03': 'MARÇO' };
    const obitosFormatados = Object.entries(mesesNomes).map(([num, nome]) => {
      const found = obitosMes.find(m => m.mes_num === num);
      return { mes: nome, quantidade: found ? Number(found.total) : 0 };
    });

    res.json({
      data_referencia: dataRef,
      historico_operacoes: historico,
      obitos_mes: obitosFormatados,
      obitos_locais: {
        mar: 6,
        aguas_internas: 42
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 4.1 RESUMO DIÁRIO COMPLETO (3 CARTAZES OFICIAIS DA CHEFIA) ---
router.get('/resumo-diario-completo', async (req, res) => {
  try {
    const { data, temporada, operacao_id } = req.query;
    const op = operacao_id ? { id: parseInt(operacao_id, 10) } : await queryGet('SELECT id FROM operacoes WHERE ativa = 1 LIMIT 1');
    const result = await getResumoDiarioCompleto(op ? op.id : null, data, temporada);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 4.2 DADOS DA PLANILHA GOOGLE SHEETS PARA O CARD REDES SOCIAIS ---
router.get('/planilha-divulgacao', async (req, res) => {
  try {
    const resultado = await fetchPlanilhaDivulgacao();

    try {
      const op = await queryGet('SELECT id FROM operacoes WHERE ativa = 1 LIMIT 1');
      if (op) {
        const obitosMes = await queryAll(`
          SELECT mes, ano, obitos_doce, obitos_salgada, obitos_total
          FROM obitos_mes_cache
          WHERE operacao_id = ?
          ORDER BY ano, mes
        `, op.id);
        resultado.obitos_por_mes = obitosMes;
      }
    } catch (_) {}

    res.json(resultado);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- 5. EXPLORADOR GERAL DE SALVAMENTOS (COM FILTROS COMPLETOS) ---
router.get('/salvamentos', async (req, res) => {
  try {
    const {
      operacao,
      temporada,
      data_inicio,
      data_fim,
      litoral,
      bbm,
      cidade,
      balneario,
      guarita,
      bandeira,
      usou_moto,
      usou_helicoptero,
      usou_quadriciclo,
      tipo,
      busca,
      pagina = 1,
      limite = 20
    } = req.query;

    const conditions = [];
    const params = [];

    if (operacao && operacao !== 'todas' && operacao !== 'Todas') {
      const opNum = parseInt(operacao, 10) || -1;
      conditions.push('s.operacao_id = (SELECT id FROM operacoes WHERE numero_operacao = ? OR id = ? LIMIT 1)');
      params.push(opNum, opNum);
    } else if (!operacao) {
      conditions.push('s.operacao_id = (SELECT id FROM operacoes WHERE ativa = 1 LIMIT 1)');
    }

    if (temporada && temporada !== 'Total' && temporada !== 'Todas') {
      conditions.push('s.temporada = ?');
      params.push(temporada);
    }
    if (data_inicio) {
      conditions.push('s.data_ocorrencia >= ?');
      params.push(data_inicio);
    }
    if (data_fim) {
      conditions.push('s.data_ocorrencia <= ?');
      params.push(data_fim);
    }
    if (litoral && litoral !== 'Todos') {
      conditions.push('b.litoral = ?');
      params.push(litoral);
    }
    if (bbm && bbm !== 'Todos') {
      conditions.push('b.bbm = ?');
      params.push(bbm);
    }
    if (cidade) {
      conditions.push('LOWER(b.cidade) LIKE LOWER(?)');
      params.push(`%${cidade}%`);
    }
    if (balneario) {
      conditions.push('LOWER(b.nome) LIKE LOWER(?)');
      params.push(`%${balneario}%`);
    }
    if (guarita) {
      conditions.push('s.codigo_guarita = ?');
      params.push(guarita);
    }
    if (bandeira && bandeira !== 'Todas') {
      conditions.push('UPPER(s.bandeira) = UPPER(?)');
      params.push(bandeira);
    }
    if (usou_moto !== undefined && usou_moto !== '') {
      conditions.push('s.usou_motoaquatica = ?');
      params.push(usou_moto === 'true' || usou_moto === '1' ? 1 : 0);
    }
    if (usou_helicoptero !== undefined && usou_helicoptero !== '') {
      conditions.push('s.usou_helicoptero = ?');
      params.push(usou_helicoptero === 'true' || usou_helicoptero === '1' ? 1 : 0);
    }
    if (usou_quadriciclo !== undefined && usou_quadriciclo !== '') {
      conditions.push('s.usou_quadriciclo = ?');
      params.push(usou_quadriciclo === 'true' || usou_quadriciclo === '1' ? 1 : 0);
    }
    if (tipo && tipo !== 'Todos') {
      conditions.push('s.tipo_salvamento = ?');
      params.push(tipo);
    }
    if (busca) {
      conditions.push('(LOWER(s.vitima_nome) LIKE LOWER(?) OR CAST(s.num_ocorrencia AS TEXT) LIKE ? OR LOWER(COALESCE(s.historico_ocorrencia, \'\')) LIKE LOWER(?))');
      params.push(`%${busca}%`, `%${busca}%`, `%${busca}%`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    // Total de itens e contagem de equipamentos empregados no filtro atual
    const countRow = (await queryGet(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as total_moto,
        SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as total_helicoptero,
        SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as total_quadriciclo
      FROM salvamentos s
      JOIN balnearios b ON b.id = s.balneario_id
      ${whereClause}
    `, ...params)) || {};
    const total = Number(countRow.total) || 0;

    // Itens paginados
    const offset = (parseInt(pagina, 10) - 1) * parseInt(limite, 10);
    const itens = await queryAll(`
      SELECT 
        s.id,
        s.operacao_id,
        s.balneario_id,
        s.num_ocorrencia,
        s.temporada,
        s.data_ocorrencia,
        s.hora_ocorrencia,
        s.codigo_guarita,
        s.usou_motoaquatica,
        s.usou_helicoptero,
        s.usou_quadriciclo,
        s.equipamentos_empregados,
        s.tipo_salvamento,
        s.grau_afogamento,
        s.bandeira,
        s.vitima_nome,
        s.vitima_sexo,
        s.vitima_idade,
        s.vitima_naturalidade,
        s.vitima_uf,
        s.temperatura_c,
        s.condicao_clima,
        s.vento_direcao,
        s.historico_ocorrencia,
        b.nome as praia,
        b.cidade,
        b.bbm,
        b.ciagv,
        b.litoral
      FROM salvamentos s
      JOIN balnearios b ON b.id = s.balneario_id
      ${whereClause}
      ORDER BY s.data_ocorrencia DESC, s.hora_ocorrencia DESC
      LIMIT ? OFFSET ?
    `, ...params, parseInt(limite, 10), offset);

    res.json({
      total,
      pagina: parseInt(pagina, 10),
      limite: parseInt(limite, 10),
      paginas: Math.ceil(total / parseInt(limite, 10)),
      contagem_equipamentos: {
        total,
        motoaquatica: Number(countRow.total_moto) || 0,
        helicoptero: Number(countRow.total_helicoptero) || 0,
        quadriciclo: Number(countRow.total_quadriciclo) || 0
      },
      itens
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 6. INTELIGÊNCIA CLIMÁTICA E TIPOLOGIA ---
router.get('/estatisticas', async (req, res) => {
  try {
    const { temporada, operacao } = req.query;
    const isTodasOperacoes = operacao === 'todas' || operacao === 'Todas';

    let op = null;
    if (operacao && !isTodasOperacoes) {
      const opNum = parseInt(operacao, 10) || -1;
      op = await queryGet('SELECT * FROM operacoes WHERE numero_operacao = ? OR id = ? LIMIT 1', opNum, opNum);
    }
    if (!op && !isTodasOperacoes) {
      op = await queryGet('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1');
    }
    if (!op && !isTodasOperacoes) {
      op = await queryGet('SELECT * FROM operacoes ORDER BY numero_operacao DESC LIMIT 1');
    }

    const conditions = [];
    const params = [];

    if (!isTodasOperacoes && op) {
      conditions.push('operacao_id = ?');
      params.push(op.id);
    }

    if (temporada && temporada !== 'Total' && temporada !== 'Todas') {
      if (!isTodasOperacoes && op) {
        const phaseBounds = getPhaseDateBounds(op, temporada);
        if (phaseBounds) {
          conditions.push('data_ocorrencia >= ? AND data_ocorrencia <= ?');
          params.push(phaseBounds.start, phaseBounds.end);
        } else {
          conditions.push('temporada = ?');
          params.push(temporada);
        }
      } else {
        conditions.push('temporada = ?');
        params.push(temporada);
      }
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const equipStats = (await queryGet(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
        SUM(CASE WHEN usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
        SUM(CASE WHEN usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo
      FROM salvamentos
      ${whereSql}
    `, ...params)) || {};
    const totalSalvamentos = Number(equipStats.total) || 0;

    const ventos = (await queryAll(`
      SELECT 
        COALESCE(vento_direcao, 'Não Informado') as direcao,
        COUNT(*) as quantidade
      FROM salvamentos
      ${whereSql}
      GROUP BY direcao
      ORDER BY quantidade DESC
    `, ...params)).map(r => ({ direcao: r.direcao, quantidade: Number(r.quantidade) || 0 }));

    const bandeiras = (await queryAll(`
      SELECT 
        bandeira,
        COUNT(*) as quantidade,
        SUM(CASE WHEN usou_motoaquatica = 1 THEN 1 ELSE 0 END) as com_moto,
        SUM(CASE WHEN usou_helicoptero = 1 THEN 1 ELSE 0 END) as com_helicoptero,
        SUM(CASE WHEN usou_quadriciclo = 1 THEN 1 ELSE 0 END) as com_quadriciclo
      FROM salvamentos
      ${whereSql}
      GROUP BY bandeira
      ORDER BY quantidade DESC
    `, ...params)).map(r => ({
      bandeira: r.bandeira,
      quantidade: Number(r.quantidade) || 0,
      com_moto: Number(r.com_moto) || 0,
      com_helicoptero: Number(r.com_helicoptero) || 0,
      com_quadriciclo: Number(r.com_quadriciclo) || 0
    }));

    const faixaEtaria = (await queryAll(`
      SELECT 
        CASE 
          WHEN vitima_idade IS NULL THEN 'Não Informado'
          WHEN vitima_idade <= 5 THEN '00 - 05 Anos'
          WHEN vitima_idade <= 10 THEN '06 - 10 Anos'
          WHEN vitima_idade <= 15 THEN '11 - 15 Anos'
          WHEN vitima_idade <= 20 THEN '16 - 20 Anos'
          WHEN vitima_idade <= 25 THEN '21 - 25 Anos'
          WHEN vitima_idade <= 30 THEN '26 - 30 Anos'
          WHEN vitima_idade <= 40 THEN '31 - 40 Anos'
          WHEN vitima_idade <= 46 THEN '41 - 46 Anos'
          ELSE 'Acima 46 anos'
        END as faixa,
        vitima_sexo,
        COUNT(*) as total
      FROM salvamentos
      ${whereSql}
      GROUP BY faixa, vitima_sexo
      ORDER BY total DESC
    `, ...params)).map(r => ({ ...r, total: Number(r.total) || 0 }));

    const faixaHoraria = (await queryAll(`
      SELECT 
        CASE 
          WHEN hora_ocorrencia BETWEEN '08:00' AND '10:30' THEN '08:00 x 10:30'
          WHEN hora_ocorrencia BETWEEN '10:31' AND '12:30' THEN '10:31 x 12:30'
          WHEN hora_ocorrencia BETWEEN '12:31' AND '14:30' THEN '12:31 x 14:30'
          WHEN hora_ocorrencia BETWEEN '14:31' AND '16:30' THEN '14:31 x 16:30'
          WHEN hora_ocorrencia BETWEEN '16:31' AND '19:00' THEN '16:31 x 19:00'
          ELSE 'Fora do Horário Padrão'
        END as faixa,
        COUNT(*) as total
      FROM salvamentos
      ${whereSql}
      GROUP BY faixa
      ORDER BY faixa ASC
    `, ...params)).map(r => ({ faixa: r.faixa, total: Number(r.total) || 0 }));

    const tipos = (await queryAll(`
      SELECT 
        tipo_salvamento,
        COALESCE(grau_afogamento, 0) as grau,
        COUNT(*) as total
      FROM salvamentos
      ${whereSql}
      GROUP BY tipo_salvamento, grau
      ORDER BY total DESC
    `, ...params)).map(r => ({ ...r, total: Number(r.total) || 0 }));

    // Estatísticas de Temperatura (°C) e Faixas Térmicas
    const tempStatsRow = (await queryGet(`
      SELECT
        COUNT(temperatura_c) as com_registro,
        AVG(temperatura_c) as media,
        MIN(temperatura_c) as minima,
        MAX(temperatura_c) as maxima
      FROM salvamentos
      ${whereSql}
    `, ...params)) || {};

    const tempOrder = {
      'Até 20°C': 1,
      '20,1°C a 24°C': 2,
      '24,1°C a 28°C': 3,
      '28,1°C a 32°C': 4,
      'Acima de 32°C': 5,
      'Não Informado': 6
    };

    const faixaTemperatura = (await queryAll(`
      SELECT
        CASE
          WHEN temperatura_c IS NULL THEN 'Não Informado'
          WHEN temperatura_c <= 20 THEN 'Até 20°C'
          WHEN temperatura_c <= 24 THEN '20,1°C a 24°C'
          WHEN temperatura_c <= 28 THEN '24,1°C a 28°C'
          WHEN temperatura_c <= 32 THEN '28,1°C a 32°C'
          ELSE 'Acima de 32°C'
        END as faixa,
        COUNT(*) as quantidade
      FROM salvamentos
      ${whereSql}
      GROUP BY faixa
    `, ...params))
      .map(r => ({ faixa: r.faixa, quantidade: Number(r.quantidade) || 0 }))
      .sort((a, b) => (tempOrder[a.faixa] || 99) - (tempOrder[b.faixa] || 99));

    // Estatísticas por Condição do Clima (normalizando capitalização)
    const rawClimaRows = await queryAll(`
      SELECT
        condicao_clima,
        COUNT(*) as quantidade
      FROM salvamentos
      ${whereSql}
      GROUP BY condicao_clima
    `, ...params);

    const climaMap = new Map();
    const formatClimaLabel = (str) => {
      const clean = String(str || '').trim();
      if (!clean) return 'Não Informado';
      return clean
        .toLowerCase()
        .replace(/(?:^|\s)\S/g, (ch) => ch.toUpperCase())
        .replace(/\bDe\b/g, 'de')
        .replace(/\bCom\b/g, 'com')
        .replace(/\bE\b/g, 'e');
    };

    for (const r of rawClimaRows) {
      const label = formatClimaLabel(r.condicao_clima);
      const qtd = Number(r.quantidade) || 0;
      climaMap.set(label, (climaMap.get(label) || 0) + qtd);
    }

    const condicoesClima = Array.from(climaMap.entries())
      .map(([condicao, quantidade]) => ({ condicao, quantidade }))
      .sort((a, b) => {
        if (a.condicao === 'Não Informado') return 1;
        if (b.condicao === 'Não Informado') return -1;
        return b.quantidade - a.quantidade;
      });

    // Estatísticas de Temperatura da Água do Mar (°C — exclusivo ocorrências de mar)
    const tempAguaStatsRow = (await queryGet(`
      SELECT
        COUNT(temperatura_agua_c) as com_registro,
        AVG(temperatura_agua_c) as media,
        MIN(temperatura_agua_c) as minima,
        MAX(temperatura_agua_c) as maxima
      FROM salvamentos
      ${whereSql}
    `, ...params)) || {};

    const tempAguaOrder = {
      'Até 18°C': 1,
      '18,1°C a 20°C': 2,
      '20,1°C a 22°C': 3,
      '22,1°C a 24°C': 4,
      'Acima de 24°C': 5
    };

    const whereAguaSql = whereSql
      ? `${whereSql} AND temperatura_agua_c IS NOT NULL`
      : 'WHERE temperatura_agua_c IS NOT NULL';

    const faixaTemperaturaAgua = (await queryAll(`
      SELECT
        CASE
          WHEN temperatura_agua_c <= 18 THEN 'Até 18°C'
          WHEN temperatura_agua_c <= 20 THEN '18,1°C a 20°C'
          WHEN temperatura_agua_c <= 22 THEN '20,1°C a 22°C'
          WHEN temperatura_agua_c <= 24 THEN '22,1°C a 24°C'
          ELSE 'Acima de 24°C'
        END as faixa,
        COUNT(*) as quantidade
      FROM salvamentos
      ${whereAguaSql}
      GROUP BY faixa
    `, ...params))
      .map(r => ({ faixa: r.faixa, quantidade: Number(r.quantidade) || 0 }))
      .sort((a, b) => (tempAguaOrder[a.faixa] || 99) - (tempAguaOrder[b.faixa] || 99));

    // Breakdown completo de equipamentos utilizados (flags + texto equipamentos_empregados)
    const equipRows = await queryAll(`
      SELECT equipamentos_empregados, usou_motoaquatica, usou_helicoptero, usou_quadriciclo
      FROM salvamentos
      ${whereSql}
    `, ...params);

    const equipMap = new Map();
    let semEquipamento = 0;

    const normalizeEquipToken = (raw) => {
      const upper = String(raw || '').trim().toUpperCase();
      if (!upper || upper === '-' || upper === 'N/I' || upper === 'NAO INFORMADO' || upper === 'NÃO INFORMADO') return null;
      if (/MOTO\s*AQU[ÁA]TICA|JET\s*SKI/.test(upper)) return 'MOTOAQUÁTICA';
      if (/HELIC[ÓO]PTERO|AERONAVE|ARCANJO/.test(upper)) return 'HELICÓPTERO';
      if (/QUADRICICLO/.test(upper)) return 'QUADRICICLO';
      if (/NADADEIRA/.test(upper)) return 'NADADEIRAS';
      if (/FLUTUADOR|RESCUE\s*TUBE|LIFE\s*BELT/.test(upper)) return 'FLUTUADOR';
      return upper;
    };

    for (const r of equipRows) {
      const itemsSet = new Set();
      if (r.equipamentos_empregados) {
        const parts = String(r.equipamentos_empregados).split(/[,;+/]+/);
        for (const p of parts) {
          const norm = normalizeEquipToken(p);
          if (norm) itemsSet.add(norm);
        }
      }
      if (Number(r.usou_motoaquatica) === 1) itemsSet.add('MOTOAQUÁTICA');
      if (Number(r.usou_helicoptero) === 1) itemsSet.add('HELICÓPTERO');
      if (Number(r.usou_quadriciclo) === 1) itemsSet.add('QUADRICICLO');

      if (itemsSet.size === 0) {
        semEquipamento += 1;
      } else {
        for (const item of itemsSet) {
          equipMap.set(item, (equipMap.get(item) || 0) + 1);
        }
      }
    }

    const equipamentosLista = Array.from(equipMap.entries())
      .map(([equipamento, quantidade]) => ({ equipamento, quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade);

    const whereCorrentesSql = whereSql
      ? `${whereSql} AND corrente_direcao IS NOT NULL AND TRIM(corrente_direcao) != ''`
      : "WHERE corrente_direcao IS NOT NULL AND TRIM(corrente_direcao) != ''";

    const marResumoRow = (await queryGet(`
      SELECT
        COUNT(altura_onda_m) as com_onda,
        AVG(altura_onda_m) as onda_media_m,
        MAX(altura_onda_m) as onda_max_m,
        AVG(periodo_onda_s) as periodo_medio_s,
        AVG(corrente_kmh) as corrente_media_kmh,
        MAX(corrente_kmh) as corrente_max_kmh
      FROM salvamentos
      ${whereSql}
    `, ...params)) || {};

    const correnteDirecoes = (await queryAll(`
      SELECT corrente_direcao as direcao, COUNT(*) as quantidade
      FROM salvamentos
      ${whereCorrentesSql}
      GROUP BY corrente_direcao
      ORDER BY quantidade DESC
    `, ...params)).map(r => ({ direcao: r.direcao, quantidade: Number(r.quantidade) || 0 }));

    res.json({
      operacao: op ? { id: op.id, numero_operacao: op.numero_operacao, nome: op.nome } : null,
      total_salvamentos: totalSalvamentos,
      equipamentos: {
        total_salvamentos: totalSalvamentos,
        motoaquatica: Number(equipStats.motoaquatica) || 0,
        helicoptero: Number(equipStats.helicoptero) || 0,
        quadriciclo: Number(equipStats.quadriciclo) || 0,
        sem_registro: semEquipamento,
        lista: equipamentosLista
      },
      temperatura_resumo: {
        com_registro: Number(tempStatsRow.com_registro) || 0,
        media: tempStatsRow.media !== null && tempStatsRow.media !== undefined ? Number(Number(tempStatsRow.media).toFixed(1)) : null,
        minima: tempStatsRow.minima !== null && tempStatsRow.minima !== undefined ? Number(Number(tempStatsRow.minima).toFixed(1)) : null,
        maxima: tempStatsRow.maxima !== null && tempStatsRow.maxima !== undefined ? Number(Number(tempStatsRow.maxima).toFixed(1)) : null
      },
      faixa_temperatura: faixaTemperatura,
      temperatura_agua_resumo: {
        com_registro: Number(tempAguaStatsRow.com_registro) || 0,
        media: tempAguaStatsRow.media !== null && tempAguaStatsRow.media !== undefined ? Number(Number(tempAguaStatsRow.media).toFixed(1)) : null,
        minima: tempAguaStatsRow.minima !== null && tempAguaStatsRow.minima !== undefined ? Number(Number(tempAguaStatsRow.minima).toFixed(1)) : null,
        maxima: tempAguaStatsRow.maxima !== null && tempAguaStatsRow.maxima !== undefined ? Number(Number(tempAguaStatsRow.maxima).toFixed(1)) : null
      },
      faixa_temperatura_agua: faixaTemperaturaAgua,
      mar_resumo: {
        com_registro: Number(marResumoRow.com_onda) || 0,
        onda_media_m: marResumoRow.onda_media_m !== null && marResumoRow.onda_media_m !== undefined ? Number(Number(marResumoRow.onda_media_m).toFixed(2)) : null,
        onda_max_m: marResumoRow.onda_max_m !== null && marResumoRow.onda_max_m !== undefined ? Number(Number(marResumoRow.onda_max_m).toFixed(2)) : null,
        periodo_medio_s: marResumoRow.periodo_medio_s !== null && marResumoRow.periodo_medio_s !== undefined ? Number(Number(marResumoRow.periodo_medio_s).toFixed(1)) : null,
        corrente_media_kmh: marResumoRow.corrente_media_kmh !== null && marResumoRow.corrente_media_kmh !== undefined ? Number(Number(marResumoRow.corrente_media_kmh).toFixed(1)) : null,
        corrente_max_kmh: marResumoRow.corrente_max_kmh !== null && marResumoRow.corrente_max_kmh !== undefined ? Number(Number(marResumoRow.corrente_max_kmh).toFixed(1)) : null
      },
      corrente_direcoes: correnteDirecoes,
      condicoes_clima: condicoesClima,
      ventos,
      bandeiras,
      faixa_etaria: faixaEtaria,
      faixa_horaria: faixaHoraria,
      tipos
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 6.1 DASHBOARD ANALÍTICO (BI MULTI-OPERAÇÕES) ---
router.get('/analytics', async (req, res) => {
  try {
    const result = await getAnalyticsDashboard(req.query);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 6.2 ALERTAS PREDITIVOS DE RISCO CLIMÁTICO ---
router.get('/alertas-risco', async (req, res) => {
  try {
    const totalComVento = Number((await queryGet("SELECT COUNT(*) as c FROM salvamentos WHERE vento_direcao IS NOT NULL AND TRIM(vento_direcao) != ''"))?.c) || 1;
    const ventosHist = await queryAll(`
      SELECT vento_direcao as direcao, COUNT(*) as qtd
      FROM salvamentos
      WHERE vento_direcao IS NOT NULL AND TRIM(vento_direcao) != ''
      GROUP BY vento_direcao
      ORDER BY qtd DESC
    `);
    const mapVentoPct = new Map();
    ventosHist.forEach(v => mapVentoPct.set(v.direcao.toLowerCase(), Number(((Number(v.qtd) / totalComVento) * 100).toFixed(1))));

    const polos = [
      { nome: 'Torres', litoral: 'Norte', lat: -29.338, lon: -49.726 },
      { nome: 'Capão da Canoa', litoral: 'Norte', lat: -29.750, lon: -50.007 },
      { nome: 'Tramandaí', litoral: 'Norte', lat: -29.993, lon: -50.127 },
      { nome: 'Rio Grande', label: 'Cassino (Rio Grande)', litoral: 'Sul', lat: -32.188, lon: -52.150 }
    ];

    const alertas = [];
    const climas = await Promise.all(
      polos.map(async (p) => {
        const [clima, mar] = await Promise.all([
          fetchWeatherForCity(p.nome).catch(() => null),
          fetchMarineData({ latitude: p.lat, longitude: p.lon }).catch(() => null)
        ]);
        return { ...p, clima, mar };
      })
    );

    climas.forEach(({ nome, label, litoral, clima, mar }) => {
      if (!clima && !mar) return;
      const dir = clima?.vento_direcao || '';
      const pctHist = dir ? (mapVentoPct.get(dir.toLowerCase()) || 0) : 0;
      const temp = Number(clima?.temperatura_c) || 0;
      const velKmh = clima?.vento_velocidade_ms ? Math.round(clima.vento_velocidade_ms * 3.6) : 0;

      const ondaM = mar?.altura_onda_m ?? null;
      const periodoS = mar?.periodo_onda_s ?? null;
      const swellM = mar?.swell_onda_m ?? null;
      const aguaC = mar?.temperatura_agua_c ?? null;
      const corrKmh = mar?.corrente_kmh ?? null;
      const corrDir = mar?.corrente_direcao ?? null;

      let nivel = 'baixo';
      const ventoRiscoAlto = (dir.toLowerCase().includes('nordeste') || dir.toLowerCase().includes('leste')) && (velKmh >= 20 || temp >= 27);
      const marRiscoAlto = (ondaM !== null && ondaM >= 1.8) || (ondaM !== null && periodoS !== null && ondaM >= 1.4 && periodoS >= 10) || (corrKmh !== null && corrKmh >= 1.8);
      const marRiscoMedio = (ondaM !== null && ondaM >= 1.3) || (corrKmh !== null && corrKmh >= 1.2);

      if (ventoRiscoAlto || marRiscoAlto) {
        nivel = 'alto';
      } else if (velKmh >= 18 || temp >= 28 || pctHist >= 20 || marRiscoMedio) {
        nivel = 'medio';
      }

      const partesMsg = [];
      if (clima) {
        partesMsg.push(`Vento ${dir} (${velKmh} km/h) e ar ${clima.temperatura_c}°C (${pctHist}% hist.)`);
      }
      if (mar && ondaM !== null) {
        partesMsg.push(`Mar: ondas ${ondaM}m/${periodoS || '-'}s, água ${aguaC ?? '-'}°C, corrente ${corrKmh ?? '-'} km/h (${corrDir || '-'})`);
      }

      alertas.push({
        local: label || nome,
        litoral,
        nivel,
        temperatura_c: clima?.temperatura_c ?? null,
        condicao_clima: clima?.condicao_clima ?? null,
        vento_direcao: dir || null,
        vento_kmh: velKmh,
        pct_historico_vento: pctHist,
        altura_onda_m: ondaM,
        periodo_onda_s: periodoS,
        swell_onda_m: swellM,
        temperatura_agua_c: aguaC,
        corrente_kmh: corrKmh,
        corrente_direcao: corrDir,
        corrente_direcao_graus: mar?.corrente_direcao_graus ?? null,
        mensagem: partesMsg.join(' · ')
      });
    });

    if (alertas.length === 0 && ventosHist.length > 0) {
      const topVento = ventosHist[0];
      const topPct = mapVentoPct.get(topVento.direcao.toLowerCase()) || 0;
      alertas.push({
        local: 'Costa Gaúcha (Inteligência Histórica)',
        litoral: 'Geral',
        nivel: 'medio',
        temperatura_c: null,
        condicao_clima: 'Monitoramento offline',
        vento_direcao: topVento.direcao,
        vento_kmh: null,
        pct_historico_vento: topPct,
        mensagem: `Padrão histórico (7ª–9ª Op.): Vento ${topVento.direcao} concentra ${topPct}% dos salvamentos (${topVento.qtd} ocorrências). Atenção redobrada entre 15h e 18h.`
      });
    }

    res.json({ success: true, atualizado_em: new Date().toISOString(), alertas });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- 6.3 BACKUP 1-CLIQUE DO BANCO DE DADOS ---
router.get('/backup/sqlite', async (req, res) => {
  try {
    const dataTag = getTodayDateIso();
    if (isPostgres) {
      const [operacoes, balnearios, guaritas, salvamentos, guardaVidas, indicadores] = await Promise.all([
        queryAll('SELECT * FROM operacoes ORDER BY id'),
        queryAll('SELECT * FROM balnearios ORDER BY id'),
        queryAll('SELECT * FROM guaritas ORDER BY id'),
        queryAll('SELECT * FROM salvamentos ORDER BY id'),
        queryAll('SELECT * FROM salvamento_guarda_vidas ORDER BY id'),
        queryAll('SELECT * FROM indicadores_diarios ORDER BY id')
      ]);
      res.setHeader('Content-Disposition', `attachment; filename="sisverao_supabase_backup_${dataTag}.json"`);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(JSON.stringify({
        exported_at: new Date().toISOString(),
        engine: 'supabase-postgresql',
        operacoes,
        balnearios,
        guaritas,
        salvamentos,
        salvamento_guarda_vidas: guardaVidas,
        indicadores_diarios: indicadores
      }, null, 2));
    }

    if (!dbPath || !fs.existsSync(dbPath)) {
      return res.status(404).json({ error: 'Arquivo de banco de dados não encontrado.' });
    }
    res.download(dbPath, `sisverao_backup_${dataTag}.sqlite`);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 7. SMART TEXT PARSER (e193), CLIMA AUTOMÁTICO & CONDIÇÕES DO MAR ---
async function resolveMarineForOccurrence({
  codigoGuarita,
  balnearioId,
  praia,
  litoral,
  localOcorrencia,
  dataOcorrencia,
  horaOcorrencia
} = {}) {
  let lat = null;
  let lon = null;
  let resolvedLitoral = litoral || null;

  const gtaClean = String(codigoGuarita || '').trim().toUpperCase();
  if (gtaClean && gtaClean !== 'S/N') {
    const gRow = await queryGet(
      `SELECT g.latitude AS g_lat, g.longitude AS g_lon, b.latitude AS b_lat, b.longitude AS b_lon, b.litoral
       FROM guaritas g
       JOIN balnearios b ON b.id = g.balneario_id
       WHERE UPPER(g.codigo) = ?
       LIMIT 1`,
      gtaClean
    );
    if (gRow) {
      lat = gRow.g_lat ?? gRow.b_lat ?? null;
      lon = gRow.g_lon ?? gRow.b_lon ?? null;
      resolvedLitoral = gRow.litoral || resolvedLitoral;
    }
  }

  if ((lat === null || lon === null) && balnearioId) {
    const bRow = await queryGet('SELECT latitude, longitude, litoral FROM balnearios WHERE id = ? LIMIT 1', balnearioId);
    if (bRow) {
      lat = bRow.latitude ?? null;
      lon = bRow.longitude ?? null;
      resolvedLitoral = bRow.litoral || resolvedLitoral;
    }
  }

  if ((lat === null || lon === null) && praia) {
    const bRow = await queryGet('SELECT latitude, longitude, litoral FROM balnearios WHERE UPPER(nome) = UPPER(?) LIMIT 1', String(praia).trim());
    if (bRow) {
      lat = bRow.latitude ?? null;
      lon = bRow.longitude ?? null;
      resolvedLitoral = bRow.litoral || resolvedLitoral;
    }
  }

  const ehMar = isSeaOccurrence({
    litoral: resolvedLitoral,
    codigoGuarita: gtaClean,
    localOcorrencia
  });

  if (!ehMar || lat === null || lon === null) {
    return {
      eh_mar: ehMar,
      temperatura_agua_c: null,
      altura_onda_m: null,
      periodo_onda_s: null,
      corrente_kmh: null,
      corrente_direcao_graus: null,
      corrente_direcao: null
    };
  }

  const marine = await fetchMarineData({
    latitude: lat,
    longitude: lon,
    dataOcorrencia,
    horaOcorrencia
  });

  return {
    eh_mar: true,
    temperatura_agua_c: marine?.temperatura_agua_c ?? null,
    altura_onda_m: marine?.altura_onda_m ?? null,
    periodo_onda_s: marine?.periodo_onda_s ?? null,
    corrente_kmh: marine?.corrente_kmh ?? null,
    corrente_direcao_graus: marine?.corrente_direcao_graus ?? null,
    corrente_direcao: marine?.corrente_direcao ?? null
  };
}

router.get('/clima', async (req, res) => {
  try {
    const { cidade, guarita, praia, litoral, local_ocorrencia, data, hora } = req.query;
    if (!cidade && !praia) return res.status(400).json({ error: 'Cidade não informada' });

    const [clima, seaInfo] = await Promise.all([
      fetchWeatherForCity(cidade || praia),
      resolveMarineForOccurrence({
        codigoGuarita: guarita,
        praia: praia || cidade,
        litoral,
        localOcorrencia: local_ocorrencia,
        dataOcorrencia: data,
        horaOcorrencia: hora
      })
    ]);

    if (!clima) return res.status(502).json({ error: 'Falha ao consultar clima para esta localidade' });
    res.json({
      success: true,
      clima: {
        ...clima,
        eh_mar: seaInfo.eh_mar,
        temperatura_agua_c: seaInfo.temperatura_agua_c,
        altura_onda_m: seaInfo.altura_onda_m,
        periodo_onda_s: seaInfo.periodo_onda_s,
        corrente_kmh: seaInfo.corrente_kmh,
        corrente_direcao_graus: seaInfo.corrente_direcao_graus,
        corrente_direcao: seaInfo.corrente_direcao
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/parser/e193', async (req, res) => {
  try {
    const { rawText } = req.body;
    if (!rawText) return res.status(400).json({ error: 'Texto bruto não informado' });
    const parsed = parseE193Occurrence(rawText);

    // Tenta encontrar o balneário e a guarita correspondente no banco
    if (parsed.guarita) {
      const codigoLimpo = parsed.guarita.trim().toUpperCase();
      parsed.guarita = codigoLimpo;
      parsed.codigo_guarita = codigoLimpo;
      const guaritaRow = await queryGet(`
        SELECT g.codigo, b.id as balneario_id, b.nome as praia, b.cidade, b.ciagv, b.bbm, b.litoral
        FROM guaritas g
        JOIN balnearios b ON b.id = g.balneario_id
        WHERE UPPER(g.codigo) = ?
        LIMIT 1
      `, codigoLimpo);

      if (guaritaRow) {
        parsed.guarita = guaritaRow.codigo;
        parsed.codigo_guarita = guaritaRow.codigo;
        parsed.balneario_id = guaritaRow.balneario_id;
        parsed.praia = guaritaRow.praia;
        parsed.cidade = guaritaRow.cidade;
        parsed.ciagv = guaritaRow.ciagv;
        parsed.bbm = guaritaRow.bbm;
        parsed.litoral = guaritaRow.litoral;
      }
    }

    // Consulta automática em paralelo: OpenWeatherMap (ar/vento) + Open-Meteo Marine (SOMENTE p/ guaritas do mar)
    const targetCity = parsed.cidade || parsed.praia || 'Tramandaí';
    const [weather, seaInfo] = await Promise.all([
      fetchWeatherForCity(targetCity),
      resolveMarineForOccurrence({
        codigoGuarita: parsed.codigo_guarita || parsed.guarita,
        balnearioId: parsed.balneario_id,
        praia: parsed.praia,
        litoral: parsed.litoral,
        localOcorrencia: parsed.local_ocorrencia,
        dataOcorrencia: parsed.data_ocorrencia,
        horaOcorrencia: parsed.hora_ocorrencia
      })
    ]);

    if (weather) {
      parsed.temperatura_c = weather.temperatura_c;
      parsed.condicao_clima = weather.condicao_clima;
      parsed.vento_graus = weather.vento_graus;
      parsed.vento_velocidade_ms = weather.vento_velocidade_ms;
      parsed.vento_direcao = weather.vento_direcao;
      parsed.clima_online = true;
    }

    parsed.eh_mar = seaInfo.eh_mar;
    parsed.temperatura_agua_c = seaInfo.temperatura_agua_c;
    parsed.altura_onda_m = seaInfo.altura_onda_m;
    parsed.periodo_onda_s = seaInfo.periodo_onda_s;
    parsed.corrente_kmh = seaInfo.corrente_kmh;
    parsed.corrente_direcao_graus = seaInfo.corrente_direcao_graus;
    parsed.corrente_direcao = seaInfo.corrente_direcao;

    res.json({ success: true, data: parsed, clima: weather });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 8. SALVAR OCORRÊNCIA MANUAL OU PARSED ---
router.post('/salvamentos', async (req, res) => {
  try {
    const op = await queryGet('SELECT id, data_inicio_pre, data_fim_pre, data_inicio_alta, data_fim_alta, data_inicio_baixa, data_fim_baixa FROM operacoes WHERE ativa = 1 LIMIT 1');
    const data = req.body;

    const temporada = classifyTemporada(op, data.data_ocorrencia);

    // Se temperatura ou vento não foram informados, tenta buscar via OpenWeatherMap
    if ((!data.temperatura_c || !data.vento_direcao) && (data.cidade || data.praia)) {
      const wFallback = await fetchWeatherForCity(data.cidade || data.praia);
      if (wFallback) {
        if (!data.temperatura_c) data.temperatura_c = wFallback.temperatura_c;
        if (!data.condicao_clima) data.condicao_clima = wFallback.condicao_clima;
        if (!data.vento_graus) data.vento_graus = wFallback.vento_graus;
        if (!data.vento_direcao) data.vento_direcao = wFallback.vento_direcao;
      }
    }

    // Garante que o balneário exista
    let balnearioId = data.balneario_id;
    if (!balnearioId && data.praia && data.cidade) {
      const bRow = await queryGet('SELECT id FROM balnearios WHERE nome = ? AND cidade = ?', data.praia, data.cidade);
      if (bRow) balnearioId = bRow.id;
      else {
        const insB = await queryGet('INSERT INTO balnearios (nome, cidade, ciagv, bbm, litoral) VALUES (?, ?, ?, ?, ?) RETURNING id', data.praia, data.cidade, data.ciagv || '1ª CIAGV', data.bbm || '9º BBM', data.litoral || 'Norte');
        balnearioId = insB.id;
      }
    }

    const codigoGuarita = String(data.codigo_guarita || data.guarita || '').trim().toUpperCase() || 'S/N';

    // Se ainda não encontrou balneario_id mas tem o código da guarita cadastrada, vincula pelo código da guarita
    if (!balnearioId && codigoGuarita !== 'S/N') {
      const gRow = await queryGet('SELECT balneario_id FROM guaritas WHERE UPPER(codigo) = ? LIMIT 1', codigoGuarita);
      if (gRow) balnearioId = gRow.balneario_id;
    }

    // Garante que a guarita exista
    if (codigoGuarita !== 'S/N' && balnearioId) {
      await execRun('INSERT INTO guaritas (codigo, balneario_id, ativa) VALUES (?, ?, 1) ON CONFLICT DO NOTHING', codigoGuarita, balnearioId);
    }

    // Dados oceanográficos do mar (apenas para guaritas/balneários oceânicos)
    const parseOptFloat = (v) => {
      if (v === '' || v === null || v === undefined) return null;
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : null;
    };
    const parseOptInt = (v) => {
      if (v === '' || v === null || v === undefined) return null;
      const n = parseInt(v, 10);
      return Number.isFinite(n) ? n : null;
    };

    let temperaturaAguaC = parseOptFloat(data.temperatura_agua_c);
    let alturaOndaM = parseOptFloat(data.altura_onda_m);
    let periodoOndaS = parseOptFloat(data.periodo_onda_s);
    let correnteKmh = parseOptFloat(data.corrente_kmh);
    let correnteDirecaoGraus = parseOptInt(data.corrente_direcao_graus);
    let correnteDirecao = data.corrente_direcao ? String(data.corrente_direcao).trim() : null;

    if (
      temperaturaAguaC === null ||
      alturaOndaM === null ||
      periodoOndaS === null ||
      correnteKmh === null ||
      correnteDirecao === null
    ) {
      const seaInfo = await resolveMarineForOccurrence({
        codigoGuarita,
        balnearioId,
        praia: data.praia,
        litoral: data.litoral,
        localOcorrencia: data.local_ocorrencia,
        dataOcorrencia: data.data_ocorrencia,
        horaOcorrencia: data.hora_ocorrencia
      });
      if (seaInfo.eh_mar) {
        if (temperaturaAguaC === null) temperaturaAguaC = seaInfo.temperatura_agua_c;
        if (alturaOndaM === null) alturaOndaM = seaInfo.altura_onda_m;
        if (periodoOndaS === null) periodoOndaS = seaInfo.periodo_onda_s;
        if (correnteKmh === null) correnteKmh = seaInfo.corrente_kmh;
        if (correnteDirecaoGraus === null) correnteDirecaoGraus = seaInfo.corrente_direcao_graus;
        if (correnteDirecao === null) correnteDirecao = seaInfo.corrente_direcao;
      }
    }

    const equipTexto = data.equipamentos_empregados || '';
    const usouMoto = data.usou_motoaquatica || /MOTO\s*AQU[ÁA]TICA|JET\s*SKI/i.test(equipTexto) ? 1 : 0;
    const usouHeli = data.usou_helicoptero || /HELIC[ÓO]PTERO|AERONAVE|ARCANJO/i.test(equipTexto) ? 1 : 0;
    const usouQuad = data.usou_quadriciclo || /QUADRICICLO/i.test(equipTexto) ? 1 : 0;

    const result = await queryGet(`
      INSERT INTO salvamentos (
        operacao_id, temporada, num_ocorrencia, data_ocorrencia, hora_ocorrencia,
        hora_registro, dia_semana, balneario_id, codigo_guarita,
        usou_motoaquatica, usou_helicoptero, usou_quadriciclo,
        equipamentos_empregados, tipo_salvamento, grau_afogamento, bandeira,
        perigos_associados, local_ocorrencia, distancia_esquerda_m, distancia_direita_m,
        historico_ocorrencia, gv_preencheu, vitima_nome, vitima_sexo, vitima_idade,
        vitima_naturalidade, vitima_uf, vitima_perfil,
        temperatura_c, temperatura_agua_c, altura_onda_m, periodo_onda_s, corrente_kmh, corrente_direcao_graus, corrente_direcao,
        condicao_clima, vento_graus, vento_direcao
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?
      )
      ON CONFLICT(operacao_id, num_ocorrencia) DO UPDATE SET
        balneario_id = excluded.balneario_id,
        codigo_guarita = excluded.codigo_guarita,
        vitima_nome = excluded.vitima_nome,
        tipo_salvamento = excluded.tipo_salvamento,
        equipamentos_empregados = excluded.equipamentos_empregados,
        usou_motoaquatica = excluded.usou_motoaquatica,
        usou_helicoptero = excluded.usou_helicoptero,
        usou_quadriciclo = excluded.usou_quadriciclo,
        temperatura_agua_c = COALESCE(excluded.temperatura_agua_c, salvamentos.temperatura_agua_c),
        altura_onda_m = COALESCE(excluded.altura_onda_m, salvamentos.altura_onda_m),
        periodo_onda_s = COALESCE(excluded.periodo_onda_s, salvamentos.periodo_onda_s),
        corrente_kmh = COALESCE(excluded.corrente_kmh, salvamentos.corrente_kmh),
        corrente_direcao_graus = COALESCE(excluded.corrente_direcao_graus, salvamentos.corrente_direcao_graus),
        corrente_direcao = COALESCE(excluded.corrente_direcao, salvamentos.corrente_direcao)
      RETURNING id
    `,
      op.id,
      temporada,
      data.num_ocorrencia,
      data.data_ocorrencia,
      data.hora_ocorrencia,
      data.hora_registro || null,
      data.dia_semana || null,
      balnearioId,
      codigoGuarita,
      usouMoto,
      usouHeli,
      usouQuad,
      data.equipamentos_empregados || null,
      data.tipo_salvamento || 'RESGATE',
      data.grau_afogamento || null,
      data.bandeira || 'AMARELA',
      data.perigos_associados || null,
      data.local_ocorrencia || null,
      data.distancia_esquerda_m || 0,
      data.distancia_direita_m || 0,
      data.historico_ocorrencia || null,
      data.gv_preencheu || null,
      data.vitima_nome || 'Não Informado',
      data.vitima_sexo || 'Não Informado',
      data.vitima_idade || null,
      data.vitima_naturalidade || null,
      data.vitima_uf || null,
      data.vitima_perfil ? JSON.stringify(data.vitima_perfil) : null,
      data.temperatura_c || null,
      temperaturaAguaC,
      alturaOndaM,
      periodoOndaS,
      correnteKmh,
      correnteDirecaoGraus,
      correnteDirecao,
      data.condicao_clima || null,
      data.vento_graus || null,
      data.vento_direcao || null
    );

    const salvamentoId = result.id;

    // Guarda-vidas
    if (Array.isArray(data.guarda_vidas)) {
      for (let idx = 0; idx < data.guarda_vidas.length; idx++) {
        const gv = data.guarda_vidas[idx];
        if (gv.id_funcional) {
          await execRun(
            'INSERT INTO salvamento_guarda_vidas (salvamento_id, id_funcional, nome, posto, ordem_atuacao) VALUES (?, ?, ?, ?, ?)',
            salvamentoId, gv.id_funcional, gv.nome || null, gv.posto || null, idx + 1
          );
        }
      }
    }

    const createdSalv = await queryGet('SELECT * FROM salvamentos WHERE id = ?', salvamentoId);
    await recordAuditLog({
      req,
      res,
      acao: 'CADASTRO',
      entidade: 'SALVAMENTO',
      entidadeId: salvamentoId,
      descricao: `Cadastrou salvamento #${createdSalv?.num_ocorrencia || salvamentoId} (${data.data_ocorrencia || ''} · Guarita ${codigoGuarita}).`,
      dadosNovos: { ...(createdSalv || data), guarda_vidas: data.guarda_vidas || [] },
      statusHttp: 200
    });

    res.json({ success: true, salvamento_id: salvamentoId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 8.0 VERIFICAÇÃO ANTI-DUPLICIDADE (APENAS PELO Nº DA OCORRÊNCIA) ---
router.post('/salvamentos/verificar-duplicidade', async (req, res) => {
  try {
    const body = req.body || {};
    const op = await queryGet('SELECT id FROM operacoes WHERE ativa = 1 LIMIT 1');
    if (!op) return res.json({ conflito_numero: null });

    const numOcorr = body.num_ocorrencia ? parseInt(body.num_ocorrencia, 10) : null;

    let conflitoNumero = null;
    if (numOcorr) {
      conflitoNumero = await queryGet(
        `SELECT s.id, s.num_ocorrencia, s.data_ocorrencia, s.hora_ocorrencia, s.codigo_guarita, s.vitima_nome, b.nome AS praia
         FROM salvamentos s
         JOIN balnearios b ON b.id = s.balneario_id
         WHERE s.operacao_id = ? AND s.num_ocorrencia = ?
         LIMIT 1`,
        op.id, numOcorr
      );
    }

    res.json({
      conflito_numero: conflitoNumero || null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 8.1 CONSULTAR, EDITAR E EXCLUIR SALVAMENTO INDIVIDUAL ---
router.get('/salvamentos/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const row = await queryGet(`
      SELECT
        s.*,
        b.nome as praia,
        b.cidade,
        b.bbm,
        b.ciagv,
        b.litoral
      FROM salvamentos s
      JOIN balnearios b ON b.id = s.balneario_id
      WHERE s.id = ?
    `, id);

    if (!row) {
      return res.status(404).json({ error: 'Registro de salvamento não encontrado.' });
    }

    const guardaVidas = await queryAll(`
      SELECT id, id_funcional, nome, posto, ordem_atuacao
      FROM salvamento_guarda_vidas
      WHERE salvamento_id = ?
      ORDER BY ordem_atuacao ASC, id ASC
    `, id);

    res.json({ ...row, guarda_vidas: guardaVidas });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/salvamentos/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await queryGet('SELECT * FROM salvamentos WHERE id = ?', id);
    if (!existing) {
      return res.status(404).json({ error: 'Registro de salvamento não encontrado.' });
    }

    const data = req.body || {};
    const op = await queryGet('SELECT * FROM operacoes WHERE id = ?', existing.operacao_id);

    const numOcorrencia = data.num_ocorrencia !== undefined && data.num_ocorrencia !== ''
      ? parseInt(data.num_ocorrencia, 10)
      : existing.num_ocorrencia;

    const conflict = await queryGet(
      'SELECT id FROM salvamentos WHERE operacao_id = ? AND num_ocorrencia = ? AND id != ?',
      existing.operacao_id, numOcorrencia, id
    );
    if (conflict) {
      return res.status(409).json({
        error: `Já existe outra ocorrência com o nº ${numOcorrencia} nesta operação.`
      });
    }

    const dataOcorrencia = data.data_ocorrencia || existing.data_ocorrencia;
    const horaOcorrencia = data.hora_ocorrencia || existing.hora_ocorrencia;

    let temporada = data.temporada || existing.temporada;
    if (data.data_ocorrencia && data.data_ocorrencia !== existing.data_ocorrencia && data.recalcular_temporada !== false) {
      temporada = classifyTemporada(op, dataOcorrencia);
    } else if (!temporada) {
      temporada = classifyTemporada(op, dataOcorrencia);
    }

    const balnearioId = data.balneario_id ? parseInt(data.balneario_id, 10) : existing.balneario_id;
    const codigoGuarita = String(data.codigo_guarita || data.guarita || existing.codigo_guarita || 'S/N').trim().toUpperCase();

    if (codigoGuarita && balnearioId) {
      await execRun('INSERT INTO guaritas (codigo, balneario_id, ativa) VALUES (?, ?, 1) ON CONFLICT DO NOTHING', codigoGuarita, balnearioId);
    }

    const grauAfogamento =
      data.grau_afogamento === '' || data.grau_afogamento === null || data.grau_afogamento === undefined
        ? null
        : parseInt(data.grau_afogamento, 10);

    const vitimaIdade =
      data.vitima_idade === '' || data.vitima_idade === null || data.vitima_idade === undefined
        ? null
        : parseInt(data.vitima_idade, 10);

    const parseEditFloat = (val, fallback) => {
      if (val === undefined) return fallback;
      if (val === '' || val === null) return null;
      const n = parseFloat(val);
      return Number.isFinite(n) ? n : null;
    };

    const temperaturaC = parseEditFloat(data.temperatura_c, existing.temperatura_c);
    const temperaturaAguaC = parseEditFloat(data.temperatura_agua_c, existing.temperatura_agua_c);
    const alturaOndaM = parseEditFloat(data.altura_onda_m, existing.altura_onda_m);
    const periodoOndaS = parseEditFloat(data.periodo_onda_s, existing.periodo_onda_s);
    const correnteKmh = parseEditFloat(data.corrente_kmh, existing.corrente_kmh);
    const correnteDirecao = data.corrente_direcao !== undefined ? (String(data.corrente_direcao || '').trim() || null) : existing.corrente_direcao;

    await withTransaction(async (tx) => {
      await tx.execRun(`
        UPDATE salvamentos SET
          num_ocorrencia = ?,
          temporada = ?,
          data_ocorrencia = ?,
          hora_ocorrencia = ?,
          balneario_id = ?,
          codigo_guarita = ?,
          equipamentos_empregados = ?,
          usou_motoaquatica = ?,
          usou_helicoptero = ?,
          usou_quadriciclo = ?,
          tipo_salvamento = ?,
          grau_afogamento = ?,
          bandeira = ?,
          historico_ocorrencia = ?,
          vitima_nome = ?,
          vitima_sexo = ?,
          vitima_idade = ?,
          vitima_naturalidade = ?,
          vitima_uf = ?,
          temperatura_c = ?,
          temperatura_agua_c = ?,
          altura_onda_m = ?,
          periodo_onda_s = ?,
          corrente_kmh = ?,
          corrente_direcao = ?,
          condicao_clima = ?,
          vento_direcao = ?
        WHERE id = ?
      `,
        numOcorrencia,
        temporada,
        dataOcorrencia,
        horaOcorrencia,
        balnearioId,
        codigoGuarita,
        data.equipamentos_empregados !== undefined ? (data.equipamentos_empregados || null) : existing.equipamentos_empregados,
        data.usou_motoaquatica ? 1 : 0,
        data.usou_helicoptero ? 1 : 0,
        data.usou_quadriciclo ? 1 : 0,
        data.tipo_salvamento || existing.tipo_salvamento || 'RESGATE',
        isNaN(grauAfogamento) ? null : grauAfogamento,
        (data.bandeira || existing.bandeira || 'AMARELA').toUpperCase(),
        data.historico_ocorrencia !== undefined ? (data.historico_ocorrencia || null) : existing.historico_ocorrencia,
        data.vitima_nome || 'Não Informado',
        data.vitima_sexo || 'Não Informado',
        isNaN(vitimaIdade) ? null : vitimaIdade,
        data.vitima_naturalidade !== undefined ? (data.vitima_naturalidade || null) : existing.vitima_naturalidade,
        data.vitima_uf !== undefined ? (data.vitima_uf || null) : existing.vitima_uf,
        temperaturaC,
        temperaturaAguaC,
        alturaOndaM,
        periodoOndaS,
        correnteKmh,
        correnteDirecao,
        data.condicao_clima !== undefined ? (data.condicao_clima || null) : existing.condicao_clima,
        data.vento_direcao !== undefined ? (data.vento_direcao || null) : existing.vento_direcao,
        id
      );

      if (Array.isArray(data.guarda_vidas)) {
        await tx.execRun('DELETE FROM salvamento_guarda_vidas WHERE salvamento_id = ?', id);
        let ordem = 1;
        for (const gv of data.guarda_vidas) {
          const idFunc = (gv.id_funcional || '').trim();
          const nomeGv = (gv.nome || '').trim();
          if (idFunc || nomeGv) {
            await tx.execRun(
              'INSERT INTO salvamento_guarda_vidas (salvamento_id, id_funcional, nome, posto, ordem_atuacao) VALUES (?, ?, ?, ?, ?)',
              id, idFunc || 'S/ID', nomeGv || null, (gv.posto || '').trim() || null, ordem++
            );
          }
        }
      }
    });

    const updatedSalv = await queryGet('SELECT * FROM salvamentos WHERE id = ?', id);
    await recordAuditLog({
      req,
      res,
      acao: 'EDICAO',
      entidade: 'SALVAMENTO',
      entidadeId: id,
      descricao: `Editou salvamento #${updatedSalv?.num_ocorrencia || existing.num_ocorrencia} (ID ${id} · Guarita ${updatedSalv?.codigo_guarita || '-'}).`,
      dadosAnteriores: existing,
      dadosNovos: updatedSalv,
      statusHttp: 200
    });

    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/salvamentos/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await queryGet('SELECT * FROM salvamentos WHERE id = ?', id);
    if (!existing) {
      return res.status(404).json({ error: 'Registro de salvamento não encontrado.' });
    }
    const existingGvs = await queryAll('SELECT id_funcional, nome, posto FROM salvamento_guarda_vidas WHERE salvamento_id = ?', id);

    await withTransaction(async (tx) => {
      await tx.execRun('DELETE FROM salvamento_guarda_vidas WHERE salvamento_id = ?', id);
      await tx.execRun('DELETE FROM salvamentos WHERE id = ?', id);
    });

    await recordAuditLog({
      req,
      res,
      acao: 'EXCLUSAO',
      entidade: 'SALVAMENTO',
      entidadeId: id,
      descricao: `Excluiu salvamento #${existing.num_ocorrencia} (${existing.data_ocorrencia} · Guarita ${existing.codigo_guarita}).`,
      dadosAnteriores: { ...existing, guarda_vidas: existingGvs },
      statusHttp: 200
    });

    res.json({ success: true, deleted_id: id, num_ocorrencia: existing.num_ocorrencia });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 9. IMPORTAÇÃO DO RELATÓRIO GERAL COM UPSERT (Aba COLAR AQUI) ---
router.post('/relatorio-geral/colar', async (req, res) => {
  try {
    const { rawText } = req.body;
    if (!rawText) return res.status(400).json({ error: 'Texto bruto do relatório não informado' });

    const parsed = parseDailyReport(rawText);
    const op = await queryGet('SELECT id FROM operacoes WHERE ativa = 1 LIMIT 1');
    const allBalns = await queryAll('SELECT id, nome, cidade, bbm, litoral FROM balnearios');

    function resolveBalnearioId(item) {
      const norm = (s) => (s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .trim();

      const balnNorm = norm(item.balneario);
      const munNorm = norm(item.municipio);

      if (balnNorm.includes('NOVA TRAMANDAI')) return 7;
      if (balnNorm === 'TRAMANDAI') return 13;
      if (balnNorm.includes('CAPAO NOVO')) return 6;
      if (balnNorm.includes('PARQUE NAUTICO') || balnNorm.includes('PRAINHA DA LAGOA')) return 108;
      if (balnNorm === 'CAPAO DA CANOA' || (balnNorm.includes('CAPAO DA CANOA') && !balnNorm.includes('NOVO') && !balnNorm.includes('LAGOA'))) return 5;
      if (balnNorm.includes('IMBE NORTE')) return 18;
      if (balnNorm.includes('IMBE SUL')) return 4;
      if (balnNorm.includes('TORRES')) return 3;
      if (balnNorm.includes('ARROIO DO SAL')) return 14;
      if (balnNorm.includes('XANGRI')) return 8;
      if (balnNorm.includes('CIDREIRA') && !balnNorm.includes('FORTALEZA')) return 9;
      if (balnNorm.includes('PINHAL') && !balnNorm.includes('RONDINHA') && !balnNorm.includes('CERQUINHA')) return 20;
      if (balnNorm.includes('QUINTAO')) return 17;

      if (balnNorm.includes('MAR GROSSO') || (balnNorm.includes('SAO JOSE DO NORTE') && !balnNorm.includes('MAR'))) return 25;
      if (balnNorm.includes('TAVARES')) return 23;
      if (balnNorm.includes('CASSINO')) return 2;
      if (balnNorm.includes('HERMENEGILDO')) return 12;
      if (balnNorm.includes('CHUI') || balnNorm.includes('BARRA DO CHUI')) return 15;
      if (balnNorm === 'PORTO' && munNorm.includes('SANTA VITORIA')) return 145;

      if (balnNorm.includes('CERQUINHA')) return 147;
      if (balnNorm.includes('RONDINHA')) return 107;
      if (balnNorm.includes('FORTALEZA')) return 109;
      if (balnNorm.includes('PEIXOTO')) return 110;
      if (balnNorm.includes('BACUPARI')) return 111;
      if (balnNorm.includes('BARROS')) {
        if (munNorm.includes('OSORIO')) return 141;
        return 112;
      }
      if (balnNorm.includes('BELEM NOVO')) return 80;
      if (balnNorm.includes('CEBS')) return 121;
      if (balnNorm.includes('LAMI')) return 81;
      if (balnNorm.includes('LARANJAL')) return 82;
      if (balnNorm.includes('SAO LOURENCO')) return 83;
      if (balnNorm.includes('CAPILHA')) return 84;
      if (balnNorm.includes('ATILIO ALESSIO')) return 85;
      if (balnNorm.includes('TUNAS')) return 86;
      if (balnNorm.includes('PAREDAO')) {
        if (munNorm.includes('CACAPAVA')) return 124;
        return 87;
      }
      if (balnNorm.includes('JULIAO')) return 88;
      if (balnNorm.includes('ANGICO')) return 89;
      if (balnNorm.includes('PRAIA NOVA ? 3')) return 126;
      if (balnNorm.includes('PRAIA NOVA')) return 21;
      if (balnNorm.includes('PLATAFORMA')) return 91;
      if (balnNorm.includes('CARAMURU')) return 1;
      if (balnNorm.includes('CALCADAO')) return 10;
      if (balnNorm.includes('TERMINAL')) return 94;
      if (balnNorm.includes('COSTA DOCE')) return 95;
      if (balnNorm.includes('INGAZEIROS')) return 22;
      if (balnNorm.includes('PORTO FERREIRA')) return 97;
      if (balnNorm.includes('SANTA VITORIA')) return 98;
      if (balnNorm.includes('MONTE ALEGRE')) return 24;
      if (balnNorm.includes('PICADA')) return 100;
      if (balnNorm.includes('CRISTAL')) return 101;
      if (balnNorm.includes('CACHOEIRINHA')) return 102;
      if (balnNorm.includes('ENCONTRO')) return 103;
      if (balnNorm.includes('PINWEST')) return 104;
      if (balnNorm.includes('CARREIRO')) return 19;
      if (balnNorm.includes('ITAPUA')) return 106;
      if (balnNorm.includes('AREIAS BRANCAS')) return 113;
      if (balnNorm.includes('RIO SANTA MARIA')) return 114;
      if (balnNorm.includes('PASSO DO VERDE')) {
        if (munNorm.includes('SANTA MARIA')) return 127;
        const sepe = allBalns.find(b => norm(b.nome).includes('PASSO DO VERDE') && norm(b.cidade).includes('SEPE'));
        if (sepe) return sepe.id;
        return null;
      }
      if (balnNorm.includes('SIMAO')) return 115;
      if (balnNorm.includes('PUBLICO') || balnNorm.includes('ROQUE GONZALES')) return 116;
      if (balnNorm.includes('MAIA FILHO')) return 27;
      if (balnNorm.includes('SCHILING') || balnNorm.includes('JAGUARI')) return 118;
      if (balnNorm.includes('JACAQUA')) return 28;
      if (balnNorm.includes('RAINHA DO SOL')) return 120;
      if (balnNorm.includes('BAIXIO')) return 122;
      if (balnNorm.includes('PONTAL')) return 123;
      if (balnNorm.includes('BATAGLIN')) return 125;
      if (balnNorm.includes('UMBU')) return 128;
      if (balnNorm.includes('CAMPING MUNICIPAL')) return 130;
      if (balnNorm.includes('SANTO AMARO')) return 131;
      if (balnNorm.includes('CAMPING') && munNorm.includes('TAPES')) return 132;
      if (balnNorm.includes('JACAREZINHO')) return 133;
      if (balnNorm.includes('REBELLO')) return 134;
      if (balnNorm.includes('AREAL')) return 135;
      if (balnNorm.includes('PEDREIRA')) return 136;
      if (balnNorm.includes('POMBAS')) return 137;
      if (balnNorm.includes('FORA')) return 138;
      if (balnNorm.includes('USINA')) return 142;
      if (balnNorm.includes('BATUVA')) return 143;
      if (balnNorm.includes('SILVESTRE')) return 144;
      if (balnNorm.includes('MARTINS NUNES')) {
        if (balnNorm.includes('BALNEARIO')) return 129;
        return 146;
      }

      const exact = allBalns.find(b => norm(b.nome) === balnNorm && norm(b.cidade) === munNorm);
      if (exact) return exact.id;

      const exactNome = allBalns.find(b => norm(b.nome) === balnNorm);
      if (exactNome) return exactNome.id;

      return null;
    }

    let inseridos = 0;
    await withTransaction(async (tx) => {
      for (const item of parsed.items) {
        let bId = resolveBalnearioId(item);

        if (!bId) {
          let litoral = 'Norte';
          if (item.bbm.includes('3º')) litoral = 'Sul';
          else if (item.bbm.includes('9º')) litoral = 'Norte';
          else litoral = 'AI';

          const ins = await tx.queryGet(
            'INSERT INTO balnearios (nome, cidade, ciagv, bbm, litoral) VALUES (?, ?, ?, ?, ?) RETURNING id',
            item.balneario.toUpperCase(), item.municipio.toUpperCase(), '1ª CIAGV', item.bbm, litoral
          );
          bId = ins.id;
          allBalns.push({ id: bId, nome: item.balneario.toUpperCase(), cidade: item.municipio.toUpperCase(), bbm: item.bbm, litoral });
        }

        await tx.execRun(`
          INSERT INTO indicadores_diarios (
            operacao_id, balneario_id, data_referencia,
            prevencoes, agua_viva, pessoas_encontradas,
            obitos_mar, obitos_aguas_internas, aph, lesoes_cortes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(operacao_id, balneario_id, data_referencia) DO UPDATE SET
            prevencoes = excluded.prevencoes,
            agua_viva = excluded.agua_viva,
            pessoas_encontradas = excluded.pessoas_encontradas,
            obitos_mar = excluded.obitos_mar,
            obitos_aguas_internas = excluded.obitos_aguas_internas,
            aph = excluded.aph,
            lesoes_cortes = excluded.lesoes_cortes
        `,
          op.id,
          bId,
          parsed.data_referencia,
          item.prev,
          item.lcav,
          item.crpr,
          item.obitos_mar,
          item.obitos_ai,
          item.aph,
          item.lmpc
        );
        inseridos++;
      }
    });

    await recordAuditLog({
      req,
      res,
      acao: 'IMPORTACAO',
      entidade: 'RELATORIO_DIARIO',
      entidadeId: parsed.data_referencia,
      descricao: `Importou Relatório Geral (COLAR AQUI) para ${parsed.data_referencia} (${inseridos} balneários atualizados).`,
      dadosNovos: { data_referencia: parsed.data_referencia, registros_atualizados: inseridos },
      statusHttp: 200
    });

    res.json({
      success: true,
      data_referencia: parsed.data_referencia,
      registros_atualizados: inseridos
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 10. LISTAGEM E GERENCIAMENTO DE BALNEÁRIOS E GUARITAS ---
router.get('/balnearios', async (req, res) => {
  try {
    const { litoral } = req.query;
    let query = 'SELECT * FROM balnearios';
    const params = [];
    if (litoral) {
      query += ' WHERE litoral = ?';
      params.push(litoral);
    }
    query += ' ORDER BY ordem_exibicao ASC, cidade ASC, nome ASC';
    const balnearios = await queryAll(query, ...params);
    res.json(balnearios);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Alterna o status ativo (1 <-> 0) de um balneário individual
router.patch('/balnearios/:id/toggle-ativo', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const current = await queryGet('SELECT id, ativo, nome, cidade, bbm FROM balnearios WHERE id = ?', id);
    if (!current) return res.status(404).json({ error: 'Balneário não encontrado' });

    const novoStatus = current.ativo === 1 ? 0 : 1;
    await execRun('UPDATE balnearios SET ativo = ? WHERE id = ?', novoStatus, id);

    res.json({
      success: true,
      id: current.id,
      nome: current.nome,
      cidade: current.cidade,
      bbm: current.bbm,
      ativo: novoStatus,
      mensagem: novoStatus === 1 ? 'Balneário ativado com sucesso' : 'Balneário desativado (ocultado dos relatórios)'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Define explicitamente o status ativo de um balneário
router.put('/balnearios/:id/status', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { ativo } = req.body;
    const novoStatus = ativo ? 1 : 0;
    await execRun('UPDATE balnearios SET ativo = ? WHERE id = ?', novoStatus, id);
    res.json({ success: true, id, ativo: novoStatus });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Atualização em lote de status de balneários
router.post('/balnearios/batch-status', async (req, res) => {
  try {
    const { ids, ativo } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Lista de IDs inválida' });
    }
    const novoStatus = ativo ? 1 : 0;
    const placeholders = ids.map(() => '?').join(',');
    await execRun(`UPDATE balnearios SET ativo = ? WHERE id IN (${placeholders})`, novoStatus, ...ids);
    res.json({ success: true, updated: ids.length, ativo: novoStatus });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/guaritas', async (req, res) => {
  try {
    const guaritas = await queryAll(`
      SELECT g.codigo, g.latitude, g.longitude, g.ativa, b.nome as praia, b.cidade, b.bbm, b.ciagv, b.litoral
      FROM guaritas g
      JOIN balnearios b ON b.id = g.balneario_id
      ORDER BY g.codigo ASC
    `);
    res.json(guaritas);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 10. PAINEL TV (RELATÓRIO DE DADOS E ESTATÍSTICAS) ---
const DEFAULT_EFETIVO_SHEETS_URL =
  process.env.EFETIVO_SHEETS_URL ||
  'https://docs.google.com/spreadsheets/d/1jYCOTeiK1im9Z5UWkHDtfxe5Gki0qcVyJEPSizZq0no/edit?gid=1689106434#gid=1689106434';

function normalizeSheetsCsvUrl(rawUrl) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  if (trimmed.includes('format=csv') || trimmed.includes('output=csv')) return trimmed;
  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) return trimmed;
  const gidMatch = trimmed.match(/gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : '0';
  return `https://docs.google.com/spreadsheets/d/${idMatch[1]}/export?format=csv&gid=${gid}`;
}

function parseIntSafe(v) {
  if (v === null || v === undefined) return 0;
  const digits = String(v).replace(/\./g, '').replace(/,/g, '.').replace(/[^\d.-]/g, '');
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

async function syncEfetivoFromSheetsUrl(sheetsUrl) {
  const urlCheck = validateGoogleSheetsUrl(sheetsUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    throw new Error(urlCheck.error || 'URL da planilha inválida.');
  }
  const csvUrl = normalizeSheetsCsvUrl(urlCheck.url);
  if (!csvUrl) return null;
  const resp = await fetch(csvUrl, { redirect: 'follow' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} ao consultar planilha de efetivo`);
  const csvText = await resp.text();
  const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;

  const splitCsvLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ',' && !inQuotes) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map(h =>
    h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  );
  const values = splitCsvLine(lines[1]);

  const findVal = (patterns) => {
    for (const pat of patterns) {
      const idx = headers.findIndex(h => pat.test(h));
      if (idx !== -1 && values[idx] !== undefined && values[idx] !== '') return values[idx];
    }
    return null;
  };

  const gvDia = findVal([/total.*dia/, /efetivo.*gv.*dia/, /gv.*dia/]);
  const pctDisp = findVal([/%.*disp/, /percent.*disp/, /disponivel/]);
  const totalEmb = findVal([/embarcado/, /efetivo.*total/]);
  const cbm = findVal([/\bcbm\b/, /gv.*cbm/]);
  const bm = findVal([/\bbm\b/, /brigada/]);
  const gvct = findVal([/\bgvct\b/, /civis/, /temporario/]);

  return {
    efetivo_gv_dia: gvDia !== null ? parseIntSafe(gvDia) : undefined,
    efetivo_gv_disponivel_pct: pctDisp !== null ? String(pctDisp).trim() : undefined,
    efetivo_total_embarcado: totalEmb !== null ? parseIntSafe(totalEmb) : undefined,
    guarda_vidas_cbm: cbm !== null ? parseIntSafe(cbm) : undefined,
    guarda_vidas_bm: bm !== null ? parseIntSafe(bm) : undefined,
    guarda_vidas_gvct: gvct !== null ? parseIntSafe(gvct) : undefined
  };
}

router.get('/painel-tv', async (req, res) => {
  try {
    const temporada = req.query.temporada || 'Total';
    const dataRef = req.query.data || getTodayDateIso();
    const forceSync = req.query.sync === '1';

    const opAtiva = await queryGet('SELECT id FROM operacoes WHERE ativa = 1 LIMIT 1');
    const resumo = await getResumoDiarioCompleto(opAtiva ? opAtiva.id : null, dataRef, temporada);

    // Guaritas ativas da planilha oficial de divulgação (guaritas_norte, guaritas_sul, guaritas_ai)
    let guaritas = { litoral_norte: 0, litoral_sul: 0, aguas_abrigadas: 0, total: 0, fonte: 'cache' };
    try {
      const divRes = await fetchPlanilhaDivulgacao();
      const d = divRes?.dados || {};
      const ln = Number(d.guaritas_norte ?? d.at_lit_norte) || 0;
      const ls = Number(d.guaritas_sul ?? d.at_lit_sul) || 0;
      const aa = Number(d.guaritas_ai ?? d.at_abrigadas) || 0;
      guaritas = {
        litoral_norte: ln,
        litoral_sul: ls,
        aguas_abrigadas: aa,
        total: ln + ls + aa,
        fonte: divRes?.fonte || 'planilha'
      };
    } catch {
      const cache = await queryGet('SELECT at_lit_norte, at_lit_sul, at_abrigadas FROM dados_divulgacao_planilha WHERE id = 1');
      if (cache) {
        const ln = Number(cache.at_lit_norte) || 0;
        const ls = Number(cache.at_lit_sul) || 0;
        const aa = Number(cache.at_abrigadas) || 0;
        guaritas = { litoral_norte: ln, litoral_sul: ls, aguas_abrigadas: aa, total: ln + ls + aa, fonte: 'cache' };
      }
    }

    // Efetivo & Guarda-Vidas (sincronizado ao vivo da aba DADOS do Google Sheets com cache no banco)
    let efetivoRow = await queryGet('SELECT * FROM painel_tv_efetivo WHERE id = 1');
    if (!efetivoRow) {
      await execRun(
        `INSERT INTO painel_tv_efetivo (id, sheets_url, efetivo_gv_dia, efetivo_gv_disponivel_pct, efetivo_total_embarcado, guarda_vidas_cbm, guarda_vidas_bm, guarda_vidas_gvct)
         VALUES (1, ?, 0, '0,00%', 0, 0, 0, 0)`,
        DEFAULT_EFETIVO_SHEETS_URL
      );
      efetivoRow = await queryGet('SELECT * FROM painel_tv_efetivo WHERE id = 1');
    } else if (!efetivoRow.sheets_url) {
      await execRun('UPDATE painel_tv_efetivo SET sheets_url = ? WHERE id = 1', DEFAULT_EFETIVO_SHEETS_URL);
      efetivoRow.sheets_url = DEFAULT_EFETIVO_SHEETS_URL;
    }

    let syncError = null;
    const sheetsUrl = efetivoRow?.sheets_url || DEFAULT_EFETIVO_SHEETS_URL;
    if (sheetsUrl) {
      try {
        const parsed = await syncEfetivoFromSheetsUrl(sheetsUrl);
        if (parsed) {
          const nextGvDia = parsed.efetivo_gv_dia ?? Number(efetivoRow.efetivo_gv_dia || 0);
          const nextPct = parsed.efetivo_gv_disponivel_pct ?? (efetivoRow.efetivo_gv_disponivel_pct || '0,00%');
          const nextEmb = parsed.efetivo_total_embarcado ?? Number(efetivoRow.efetivo_total_embarcado || 0);
          const nextCbm = parsed.guarda_vidas_cbm ?? Number(efetivoRow.guarda_vidas_cbm || 0);
          const nextBm = parsed.guarda_vidas_bm ?? Number(efetivoRow.guarda_vidas_bm || 0);
          const nextGvct = parsed.guarda_vidas_gvct ?? Number(efetivoRow.guarda_vidas_gvct || 0);

          await execRun(
            `UPDATE painel_tv_efetivo
             SET efetivo_gv_dia = ?, efetivo_gv_disponivel_pct = ?, efetivo_total_embarcado = ?,
                 guarda_vidas_cbm = ?, guarda_vidas_bm = ?, guarda_vidas_gvct = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = 1`,
            nextGvDia, nextPct, nextEmb, nextCbm, nextBm, nextGvct
          );
          efetivoRow = await queryGet('SELECT * FROM painel_tv_efetivo WHERE id = 1');
        }
      } catch (err) {
        syncError = err.message;
      }
    }

    const diaGeral = resumo?.card1_geral?.dia?.totais?.geral || {};
    const acumGeral = resumo?.card1_geral?.acumulado?.totais?.geral || {};
    const cbm = Number(efetivoRow?.guarda_vidas_cbm || 0);
    const bm = Number(efetivoRow?.guarda_vidas_bm || 0);
    const gvct = Number(efetivoRow?.guarda_vidas_gvct || 0);

    res.json({
      operacao_numero: resumo.operacao_numero,
      ano_operacao: resumo.ano_operacao,
      data_referencia: resumo.data_referencia || dataRef,
      temporada,
      guaritas,
      salvamentos: {
        acumulado: Number(acumGeral.salvamentos || 0),
        hoje: Number(diaGeral.salvamentos || 0)
      },
      indicadores: {
        prevencoes: Number(acumGeral.prevencoes || 0),
        agua_viva: Number(acumGeral.agua_viva || 0),
        pessoas_encontradas: Number(acumGeral.pessoas_encontradas || 0)
      },
      efetivo: {
        sheets_url: efetivoRow?.sheets_url || '',
        gv_dia: Number(efetivoRow?.efetivo_gv_dia || 0),
        gv_disponivel_pct: efetivoRow?.efetivo_gv_disponivel_pct || '0,00%',
        total_embarcado: Number(efetivoRow?.efetivo_total_embarcado || 0),
        cbm,
        bm,
        gvct,
        guarda_vidas_total: cbm + bm + gvct,
        updated_at: efetivoRow?.updated_at || null
      },
      sync_error: syncError
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/painel-tv/efetivo', async (req, res) => {
  try {
    const existing = await queryGet('SELECT * FROM painel_tv_efetivo WHERE id = 1');
    const rawSheetsUrl = req.body?.sheets_url !== undefined ? String(req.body.sheets_url || '').trim() : (existing?.sheets_url || '');
    const urlCheck = validateGoogleSheetsUrl(rawSheetsUrl);
    if (!urlCheck.valid) {
      return res.status(400).json({ error: urlCheck.error });
    }
    const sheets_url = urlCheck.url;
    const efetivo_gv_dia = req.body?.gv_dia !== undefined ? parseIntSafe(req.body.gv_dia) : Number(existing?.efetivo_gv_dia || 0);
    const efetivo_gv_disponivel_pct = req.body?.gv_disponivel_pct !== undefined
      ? String(req.body.gv_disponivel_pct || '0,00%').trim()
      : (existing?.efetivo_gv_disponivel_pct || '0,00%');
    const efetivo_total_embarcado = req.body?.total_embarcado !== undefined ? parseIntSafe(req.body.total_embarcado) : Number(existing?.efetivo_total_embarcado || 0);
    const guarda_vidas_cbm = req.body?.cbm !== undefined ? parseIntSafe(req.body.cbm) : Number(existing?.guarda_vidas_cbm || 0);
    const guarda_vidas_bm = req.body?.bm !== undefined ? parseIntSafe(req.body.bm) : Number(existing?.guarda_vidas_bm || 0);
    const guarda_vidas_gvct = req.body?.gvct !== undefined ? parseIntSafe(req.body.gvct) : Number(existing?.guarda_vidas_gvct || 0);

    if (!existing) {
      await execRun(
        `INSERT INTO painel_tv_efetivo (id, sheets_url, efetivo_gv_dia, efetivo_gv_disponivel_pct, efetivo_total_embarcado, guarda_vidas_cbm, guarda_vidas_bm, guarda_vidas_gvct, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        sheets_url, efetivo_gv_dia, efetivo_gv_disponivel_pct, efetivo_total_embarcado, guarda_vidas_cbm, guarda_vidas_bm, guarda_vidas_gvct
      );
    } else {
      await execRun(
        `UPDATE painel_tv_efetivo
         SET sheets_url = ?, efetivo_gv_dia = ?, efetivo_gv_disponivel_pct = ?, efetivo_total_embarcado = ?,
             guarda_vidas_cbm = ?, guarda_vidas_bm = ?, guarda_vidas_gvct = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = 1`,
        sheets_url, efetivo_gv_dia, efetivo_gv_disponivel_pct, efetivo_total_embarcado, guarda_vidas_cbm, guarda_vidas_bm, guarda_vidas_gvct
      );
    }

    const updated = await queryGet('SELECT * FROM painel_tv_efetivo WHERE id = 1');
    await recordAuditLog({
      req,
      res,
      acao: 'EDICAO',
      entidade: 'PAINEL_TV',
      entidadeId: '1',
      descricao: `Atualizou dados de efetivo do Painel TV (Embarcado: ${updated?.efetivo_total_embarcado ?? 0}, GV Dia: ${updated?.efetivo_gv_dia ?? 0}).`,
      dadosAnteriores: existing || null,
      dadosNovos: updated,
      statusHttp: 200
    });
    res.json({ success: true, efetivo: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 11. BOLETIM DE TURNO (MANHÃ / TARDE — ABA 'ENVIAR CHEFE') ---
const BOLETIM_TURNO_SHEETS_URL =
  process.env.BOLETIM_TURNO_SHEETS_URL ||
  'https://docs.google.com/spreadsheets/d/1vWdD-Bk7xCc_BM9CjdonpX_WBMsLa6orR0mXMnFWdqU/export?format=csv&gid=1327232851';

function parseBoletimTurnoCsv(csvText) {
  const splitCsvLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ',' && !inQuotes) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };

  const norm = (s) =>
    String(s || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  const makeRegion = (nome) => ({
    nome,
    permanente: 0,
    nao_permanente: 0,
    total_ativadas: 0,
    desativadas: 0,
    inexistentes: 0,
    gvm: 0,
    gvct: 0,
    total_efetivo: 0
  });

  const data = {
    turno: 'Turno Manhã',
    data_referencia: '',
    geral: {
      permanente: 0,
      nao_permanente: 0,
      total_ativadas: 0,
      gvm_total: 0,
      gvct_total: 0,
      efetivo_total: 0
    },
    regioes: {
      norte: makeRegion('LITORAL NORTE'),
      sul: makeRegion('LITORAL SUL'),
      aguas_internas: makeRegion('ÁGUAS INTERNAS')
    }
  };

  let section = 'geral';
  const lines = String(csvText || '').split(/\r?\n/);

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const cols = splitCsvLine(rawLine);
    const colA = (cols[0] || '').trim();
    const colB = (cols[1] || '').trim();
    const key = norm(colA);
    if (!key) continue;

    if (key.includes('turno')) {
      data.turno = colA;
      if (colB) data.data_referencia = colB;
      continue;
    }
    if (key === 'litoral norte') { section = 'norte'; continue; }
    if (key === 'litoral sul') { section = 'sul'; continue; }
    if (key === 'aguas internas') { section = 'aguas_internas'; continue; }

    const val = parseIntSafe(colB);

    if (section === 'geral') {
      if (key.includes('nao permanente')) data.geral.nao_permanente = val;
      else if (key.includes('permanente')) data.geral.permanente = val;
      else if (key.includes('total geral')) data.geral.total_ativadas = val;
    } else {
      const reg = data.regioes[section];
      if (key.includes('nao permanente')) reg.nao_permanente = val;
      else if (key.includes('permanente')) reg.permanente = val;
      else if (key.includes('total ativadas')) reg.total_ativadas = val;
      else if (key.includes('desativada')) reg.desativadas = val;
      else if (key.includes('inexistente')) reg.inexistentes = val;
      else if (key === 'gvm') reg.gvm = val;
      else if (key === 'gvct') reg.gvct = val;
      else if (key === 'total') reg.total_efetivo = val;
    }
  }

  // Totais gerais de efetivo somando as 3 regiões
  const regs = Object.values(data.regioes);
  data.geral.gvm_total = regs.reduce((acc, r) => acc + r.gvm, 0);
  data.geral.gvct_total = regs.reduce((acc, r) => acc + r.gvct, 0);
  data.geral.efetivo_total = regs.reduce((acc, r) => acc + (r.total_efetivo || (r.gvm + r.gvct)), 0);
  if (!data.geral.total_ativadas) {
    data.geral.total_ativadas = data.geral.permanente + data.geral.nao_permanente;
  }

  return data;
}

router.get('/boletim-turno', async (req, res) => {
  try {
    const csvUrl = normalizeSheetsCsvUrl(BOLETIM_TURNO_SHEETS_URL);
    const resp = await fetch(csvUrl, { redirect: 'follow' });
    if (!resp.ok) {
      return res.status(502).json({ error: `Falha ao acessar planilha Google Sheets (HTTP ${resp.status})` });
    }
    const csvText = await resp.text();
    const parsed = parseBoletimTurnoCsv(csvText);
    const opAtiva = await queryGet('SELECT numero_operacao, nome FROM operacoes WHERE ativa = 1 LIMIT 1');

    res.json({
      ...parsed,
      operacao_numero: opAtiva?.numero_operacao || 10,
      operacao_nome: opAtiva?.nome || '10ª Operação Verão',
      updated_at: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao carregar Boletim de Turno: ' + err.message });
  }
});

// --- 12. AUDITORIA E LOGS DO SISTEMA (EXCLUSIVO ADMIN) ---
function buildAuditWhere(queryObj = {}) {
  const clauses = [];
  const params = [];

  if (queryObj.acao && queryObj.acao !== 'TODAS') {
    clauses.push('acao = ?');
    params.push(String(queryObj.acao).trim().toUpperCase());
  }
  if (queryObj.entidade && queryObj.entidade !== 'TODAS') {
    clauses.push('entidade = ?');
    params.push(String(queryObj.entidade).trim().toUpperCase());
  }
  if (queryObj.usuario_id) {
    clauses.push('usuario_id = ?');
    params.push(Number(queryObj.usuario_id));
  }
  if (queryObj.data_inicio) {
    clauses.push('substr(created_at, 1, 10) >= ?');
    params.push(String(queryObj.data_inicio).trim());
  }
  if (queryObj.data_fim) {
    clauses.push('substr(created_at, 1, 10) <= ?');
    params.push(String(queryObj.data_fim).trim());
  }
  if (queryObj.q && String(queryObj.q).trim()) {
    const like = `%${String(queryObj.q).trim().toLowerCase()}%`;
    clauses.push(`(
      LOWER(COALESCE(usuario_nome, '')) LIKE ? OR
      LOWER(COALESCE(usuario_nome_guerra, '')) LIKE ? OR
      LOWER(COALESCE(usuario_id_funcional, '')) LIKE ? OR
      LOWER(COALESCE(usuario_email, '')) LIKE ? OR
      LOWER(COALESCE(descricao, '')) LIKE ? OR
      LOWER(COALESCE(ip, '')) LIKE ? OR
      LOWER(COALESCE(rota, '')) LIKE ?
    )`);
    params.push(like, like, like, like, like, like, like);
  }

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params
  };
}

router.get('/admin/logs', requireAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 50));
    const offset = (page - 1) * limit;

    const { whereSql, params } = buildAuditWhere(req.query);

    const countRow = await queryGet(`SELECT COUNT(*) AS total FROM audit_logs ${whereSql}`, ...params);
    const total = Number(countRow?.total || 0);

    const rows = await queryAll(
      `SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
      ...params, limit, offset
    );

    const resumoRow = await queryGet(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN acao = 'LOGIN_SUCESSO' THEN 1 ELSE 0 END) AS logins_sucesso,
        SUM(CASE WHEN acao = 'LOGIN_FALHA' THEN 1 ELSE 0 END) AS logins_falha,
        SUM(CASE WHEN acao IN ('CADASTRO', 'IMPORTACAO') THEN 1 ELSE 0 END) AS cadastros,
        SUM(CASE WHEN acao IN ('EDICAO', 'ALTERAR_SENHA') THEN 1 ELSE 0 END) AS edicoes,
        SUM(CASE WHEN acao = 'EXCLUSAO' THEN 1 ELSE 0 END) AS exclusoes
       FROM audit_logs ${whereSql}`,
      ...params
    );

    const parseJsonSafe = (str) => {
      if (!str) return null;
      try { return JSON.parse(str); } catch { return str; }
    };

    const logs = rows.map((r) => ({
      ...r,
      id: Number(r.id),
      usuario_id: r.usuario_id !== null && r.usuario_id !== undefined ? Number(r.usuario_id) : null,
      status_http: Number(r.status_http || 200),
      dados_anteriores: parseJsonSafe(r.dados_anteriores),
      dados_novos: parseJsonSafe(r.dados_novos)
    }));

    res.json({
      logs,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      resumo: {
        total: Number(resumoRow?.total || 0),
        logins_sucesso: Number(resumoRow?.logins_sucesso || 0),
        logins_falha: Number(resumoRow?.logins_falha || 0),
        cadastros: Number(resumoRow?.cadastros || 0),
        edicoes: Number(resumoRow?.edicoes || 0),
        exclusoes: Number(resumoRow?.exclusoes || 0)
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao consultar logs de auditoria: ' + err.message });
  }
});

router.get('/admin/logs/export-csv', requireAdmin, async (req, res) => {
  try {
    const { whereSql, params } = buildAuditWhere(req.query);
    const rows = await queryAll(
      `SELECT id, created_at, acao, entidade, entidade_id, usuario_nome_guerra, usuario_nome,
              usuario_id_funcional, usuario_email, usuario_perfil, descricao, metodo_http, rota, status_http, ip
       FROM audit_logs ${whereSql}
       ORDER BY id DESC
       LIMIT 5000`,
      ...params
    );

    const esc = (v) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };

    const header = [
      'ID', 'Data/Hora (UTC)', 'Ação', 'Entidade', 'ID Registro',
      'Nome de Guerra', 'Nome Completo', 'ID Funcional', 'E-mail', 'Perfil',
      'Descrição', 'Método', 'Rota', 'Status HTTP', 'IP'
    ].map(esc).join(';');

    const lines = rows.map((r) => [
      r.id, r.created_at, r.acao, r.entidade, r.entidade_id,
      r.usuario_nome_guerra, r.usuario_nome, r.usuario_id_funcional, r.usuario_email, r.usuario_perfil,
      r.descricao, r.metodo_http, r.rota, r.status_http, r.ip
    ].map(esc).join(';'));

    const csv = '\uFEFF' + [header, ...lines].join('\r\n');
    const filename = `sisverao_auditoria_${getTodayDateIso()}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao exportar CSV de auditoria: ' + err.message });
  }
});

module.exports = router;
