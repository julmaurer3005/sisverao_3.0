const { isPostgres, db, execSql } = require('./connection');

const POSTGRES_SCHEMA_SQL = `
  -- 1. Operações
  CREATE TABLE IF NOT EXISTS operacoes (
    id SERIAL PRIMARY KEY,
    numero_operacao INTEGER NOT NULL UNIQUE,
    nome TEXT NOT NULL,
    data_inicio TEXT NOT NULL,
    data_fim TEXT NOT NULL,
    data_inicio_pre TEXT,
    data_fim_pre TEXT,
    data_inicio_alta TEXT NOT NULL,
    data_fim_alta TEXT NOT NULL,
    data_inicio_baixa TEXT NOT NULL,
    data_fim_baixa TEXT NOT NULL,
    ativa INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- 2. Balneários / Praias
  CREATE TABLE IF NOT EXISTS balnearios (
    id SERIAL PRIMARY KEY,
    nome TEXT NOT NULL,
    cidade TEXT NOT NULL,
    ciagv TEXT NOT NULL,
    bbm TEXT NOT NULL,
    litoral TEXT NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    ordem_exibicao INTEGER DEFAULT 0,
    ativo INTEGER NOT NULL DEFAULT 1,
    UNIQUE(nome, cidade, bbm)
  );

  -- 3. Guaritas
  CREATE TABLE IF NOT EXISTS guaritas (
    id SERIAL PRIMARY KEY,
    codigo TEXT NOT NULL,
    balneario_id INTEGER NOT NULL REFERENCES balnearios(id) ON DELETE RESTRICT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    ativa INTEGER DEFAULT 1,
    UNIQUE(codigo, balneario_id)
  );

  -- 4. Tabela Principal de Salvamentos
  CREATE TABLE IF NOT EXISTS salvamentos (
    id SERIAL PRIMARY KEY,
    operacao_id INTEGER NOT NULL REFERENCES operacoes(id),
    temporada TEXT NOT NULL DEFAULT 'Alta',
    num_ocorrencia INTEGER NOT NULL,
    data_ocorrencia TEXT NOT NULL,
    hora_ocorrencia TEXT NOT NULL,
    hora_registro TEXT,
    dia_semana TEXT,
    balneario_id INTEGER NOT NULL REFERENCES balnearios(id),
    codigo_guarita TEXT NOT NULL,
    usou_motoaquatica INTEGER NOT NULL DEFAULT 0,
    usou_helicoptero INTEGER NOT NULL DEFAULT 0,
    usou_quadriciclo INTEGER NOT NULL DEFAULT 0,
    equipamentos_empregados TEXT,
    tipo_salvamento TEXT NOT NULL DEFAULT 'RESGATE',
    grau_afogamento INTEGER,
    bandeira TEXT NOT NULL,
    perigos_associados TEXT,
    local_ocorrencia TEXT,
    distancia_esquerda_m INTEGER DEFAULT 0,
    distancia_direita_m INTEGER DEFAULT 0,
    historico_ocorrencia TEXT,
    gv_preencheu TEXT,
    vitima_nome TEXT DEFAULT 'Não Informado',
    vitima_sexo TEXT DEFAULT 'Não Informado',
    vitima_idade INTEGER,
    vitima_naturalidade TEXT,
    vitima_uf TEXT,
    vitima_perfil TEXT,
    temperatura_c DOUBLE PRECISION,
    temperatura_agua_c DOUBLE PRECISION,
    altura_onda_m DOUBLE PRECISION,
    periodo_onda_s DOUBLE PRECISION,
    corrente_kmh DOUBLE PRECISION,
    corrente_direcao_graus INTEGER,
    corrente_direcao TEXT,
    condicao_clima TEXT,
    vento_graus INTEGER,
    vento_direcao TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(operacao_id, num_ocorrencia)
  );

  -- 5. Guarda-Vidas que Atuaram no Salvamento (1:N)
  CREATE TABLE IF NOT EXISTS salvamento_guarda_vidas (
    id SERIAL PRIMARY KEY,
    salvamento_id INTEGER NOT NULL REFERENCES salvamentos(id) ON DELETE CASCADE,
    id_funcional TEXT NOT NULL,
    nome TEXT,
    posto TEXT,
    ordem_atuacao INTEGER DEFAULT 1
  );

  -- 6. Indicadores Diários / Acumulados por Balneário
  CREATE TABLE IF NOT EXISTS indicadores_diarios (
    id SERIAL PRIMARY KEY,
    operacao_id INTEGER NOT NULL REFERENCES operacoes(id),
    balneario_id INTEGER NOT NULL REFERENCES balnearios(id),
    data_referencia TEXT NOT NULL,
    prevencoes INTEGER DEFAULT 0,
    agua_viva INTEGER DEFAULT 0,
    pessoas_encontradas INTEGER DEFAULT 0,
    obitos_mar INTEGER DEFAULT 0,
    obitos_aguas_internas INTEGER DEFAULT 0,
    aph INTEGER DEFAULT 0,
    lesoes_cortes INTEGER DEFAULT 0,
    insolacao INTEGER DEFAULT 0,
    embarcacao_deriva INTEGER DEFAULT 0,
    UNIQUE(operacao_id, balneario_id, data_referencia)
  );

  -- 7. Histórico Consolidado de Operações Anteriores
  CREATE TABLE IF NOT EXISTS historico_operacoes_resumo (
    id SERIAL PRIMARY KEY,
    numero_operacao INTEGER NOT NULL,
    temporada TEXT NOT NULL DEFAULT 'Total',
    litoral TEXT NOT NULL,
    balneario_nome TEXT,
    dia_operacao INTEGER,
    salvamentos_total INTEGER DEFAULT 0,
    prevencoes_total INTEGER DEFAULT 0,
    agua_viva_total INTEGER DEFAULT 0,
    pessoas_encontradas_total INTEGER DEFAULT 0,
    obitos_mar_total INTEGER DEFAULT 0,
    obitos_ai_total INTEGER DEFAULT 0
  );

  -- 8. Frases Buenas
  CREATE TABLE IF NOT EXISTS frases_buenas (
    id SERIAL PRIMARY KEY,
    frase TEXT NOT NULL
  );

  -- 9. Histórico Comparativo Diário das Operações
  CREATE TABLE IF NOT EXISTS historico_operacoes_diario (
    id SERIAL PRIMARY KEY,
    dia_operacao INTEGER NOT NULL,
    numero_operacao INTEGER NOT NULL,
    litoral TEXT NOT NULL,
    salvamentos INTEGER DEFAULT 0,
    obitos INTEGER DEFAULT 0,
    prevencoes INTEGER DEFAULT 0,
    pessoas_encontradas INTEGER DEFAULT 0,
    agua_viva INTEGER DEFAULT 0,
    UNIQUE(dia_operacao, numero_operacao, litoral)
  );

  -- 10. Cache dos Dados de Divulgação (Planilha Google Sheets Oficial)
  CREATE TABLE IF NOT EXISTS dados_divulgacao_planilha (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    resgate INTEGER,
    agua_viva TEXT,
    pes_encontra INTEGER,
    prevencao TEXT,
    morte_mar INTEGER,
    morte_doce INTEGER,
    area_cober_doce INTEGER,
    descoberta_doce INTEGER,
    coberta_salga INTEGER,
    descoberta_salg INTEGER,
    nao_balizada INTEGER,
    at_lit_norte INTEGER,
    at_lit_sul INTEGER,
    at_abrigadas INTEGER,
    total INTEGER,
    data_planilha TEXT,
    updated_at TEXT
  );

  -- 11. Cache de Óbitos por Mês
  CREATE TABLE IF NOT EXISTS obitos_mes_cache (
    id SERIAL PRIMARY KEY,
    operacao_id INTEGER NOT NULL REFERENCES operacoes(id),
    mes TEXT NOT NULL,
    ano INTEGER NOT NULL,
    obitos_doce INTEGER DEFAULT 0,
    obitos_salgada INTEGER DEFAULT 0,
    obitos_total INTEGER DEFAULT 0,
    data_snapshot TEXT,
    updated_at TEXT,
    UNIQUE(operacao_id, mes, ano)
  );

  -- 12. Usuários do Sistema (Login e Controle de Acesso)
  CREATE TABLE IF NOT EXISTS usuarios (
    id SERIAL PRIMARY KEY,
    nome TEXT NOT NULL,
    id_funcional TEXT NOT NULL UNIQUE,
    nome_guerra TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    perfil TEXT NOT NULL DEFAULT 'USUARIO',
    senha_hash TEXT NOT NULL,
    ativo INTEGER NOT NULL DEFAULT 1,
    trocar_senha INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- 13. Dados de Efetivo & Guarda-Vidas do Painel TV (Planilha Sheets / Edição)
  CREATE TABLE IF NOT EXISTS painel_tv_efetivo (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    sheets_url TEXT,
    efetivo_gv_dia INTEGER DEFAULT 0,
    efetivo_gv_disponivel_pct TEXT DEFAULT '0,00%',
    efetivo_total_embarcado INTEGER DEFAULT 0,
    guarda_vidas_cbm INTEGER DEFAULT 0,
    guarda_vidas_bm INTEGER DEFAULT 0,
    guarda_vidas_gvct INTEGER DEFAULT 0,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- 14. Logs de Auditoria (Acessos, Cadastros, Edições e Exclusões)
  CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER,
    usuario_nome TEXT,
    usuario_nome_guerra TEXT,
    usuario_id_funcional TEXT,
    usuario_email TEXT,
    usuario_perfil TEXT,
    acao TEXT NOT NULL,
    entidade TEXT NOT NULL,
    entidade_id TEXT,
    descricao TEXT NOT NULL,
    dados_anteriores TEXT,
    dados_novos TEXT,
    metodo_http TEXT,
    rota TEXT,
    ip TEXT,
    user_agent TEXT,
    status_http INTEGER DEFAULT 200,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- Índices
  CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_acao ON audit_logs(acao);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_entidade ON audit_logs(entidade);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_usuario ON audit_logs(usuario_id);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_data ON salvamentos(operacao_id, data_ocorrencia);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_temporada ON salvamentos(operacao_id, temporada);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_balneario ON salvamentos(balneario_id);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_bandeira ON salvamentos(bandeira);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_guarita ON salvamentos(codigo_guarita);
  CREATE INDEX IF NOT EXISTS idx_sgv_salvamento ON salvamento_guarda_vidas(salvamento_id);
  CREATE INDEX IF NOT EXISTS idx_sgv_funcional ON salvamento_guarda_vidas(id_funcional);
  CREATE INDEX IF NOT EXISTS idx_indicadores_ref ON indicadores_diarios(operacao_id, data_referencia);
`;

const SQLITE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS operacoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    numero_operacao INTEGER NOT NULL UNIQUE,
    nome TEXT NOT NULL,
    data_inicio TEXT NOT NULL,
    data_fim TEXT NOT NULL,
    data_inicio_pre TEXT,
    data_fim_pre TEXT,
    data_inicio_alta TEXT NOT NULL,
    data_fim_alta TEXT NOT NULL,
    data_inicio_baixa TEXT NOT NULL,
    data_fim_baixa TEXT NOT NULL,
    ativa INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS balnearios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    cidade TEXT NOT NULL,
    ciagv TEXT NOT NULL,
    bbm TEXT NOT NULL,
    litoral TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    ordem_exibicao INTEGER DEFAULT 0,
    ativo INTEGER NOT NULL DEFAULT 1,
    UNIQUE(nome, cidade, bbm)
  );

  CREATE TABLE IF NOT EXISTS guaritas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo TEXT NOT NULL,
    balneario_id INTEGER NOT NULL REFERENCES balnearios(id) ON DELETE RESTRICT,
    latitude REAL,
    longitude REAL,
    ativa INTEGER DEFAULT 1,
    UNIQUE(codigo, balneario_id)
  );

  CREATE TABLE IF NOT EXISTS salvamentos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operacao_id INTEGER NOT NULL REFERENCES operacoes(id),
    temporada TEXT NOT NULL DEFAULT 'Alta',
    num_ocorrencia INTEGER NOT NULL,
    data_ocorrencia TEXT NOT NULL,
    hora_ocorrencia TEXT NOT NULL,
    hora_registro TEXT,
    dia_semana TEXT,
    balneario_id INTEGER NOT NULL REFERENCES balnearios(id),
    codigo_guarita TEXT NOT NULL,
    usou_motoaquatica INTEGER NOT NULL DEFAULT 0,
    usou_helicoptero INTEGER NOT NULL DEFAULT 0,
    usou_quadriciclo INTEGER NOT NULL DEFAULT 0,
    equipamentos_empregados TEXT,
    tipo_salvamento TEXT NOT NULL DEFAULT 'RESGATE',
    grau_afogamento INTEGER,
    bandeira TEXT NOT NULL,
    perigos_associados TEXT,
    local_ocorrencia TEXT,
    distancia_esquerda_m INTEGER DEFAULT 0,
    distancia_direita_m INTEGER DEFAULT 0,
    historico_ocorrencia TEXT,
    gv_preencheu TEXT,
    vitima_nome TEXT DEFAULT 'Não Informado',
    vitima_sexo TEXT DEFAULT 'Não Informado',
    vitima_idade INTEGER,
    vitima_naturalidade TEXT,
    vitima_uf TEXT,
    vitima_perfil TEXT,
    temperatura_c REAL,
    temperatura_agua_c REAL,
    altura_onda_m REAL,
    periodo_onda_s REAL,
    corrente_kmh REAL,
    corrente_direcao_graus INTEGER,
    corrente_direcao TEXT,
    condicao_clima TEXT,
    vento_graus INTEGER,
    vento_direcao TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(operacao_id, num_ocorrencia)
  );

  CREATE TABLE IF NOT EXISTS salvamento_guarda_vidas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    salvamento_id INTEGER NOT NULL REFERENCES salvamentos(id) ON DELETE CASCADE,
    id_funcional TEXT NOT NULL,
    nome TEXT,
    posto TEXT,
    ordem_atuacao INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS indicadores_diarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operacao_id INTEGER NOT NULL REFERENCES operacoes(id),
    balneario_id INTEGER NOT NULL REFERENCES balnearios(id),
    data_referencia TEXT NOT NULL,
    prevencoes INTEGER DEFAULT 0,
    agua_viva INTEGER DEFAULT 0,
    pessoas_encontradas INTEGER DEFAULT 0,
    obitos_mar INTEGER DEFAULT 0,
    obitos_aguas_internas INTEGER DEFAULT 0,
    aph INTEGER DEFAULT 0,
    lesoes_cortes INTEGER DEFAULT 0,
    insolacao INTEGER DEFAULT 0,
    embarcacao_deriva INTEGER DEFAULT 0,
    UNIQUE(operacao_id, balneario_id, data_referencia)
  );

  CREATE TABLE IF NOT EXISTS historico_operacoes_resumo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    numero_operacao INTEGER NOT NULL,
    temporada TEXT NOT NULL DEFAULT 'Total',
    litoral TEXT NOT NULL,
    balneario_nome TEXT,
    dia_operacao INTEGER,
    salvamentos_total INTEGER DEFAULT 0,
    prevencoes_total INTEGER DEFAULT 0,
    agua_viva_total INTEGER DEFAULT 0,
    pessoas_encontradas_total INTEGER DEFAULT 0,
    obitos_mar_total INTEGER DEFAULT 0,
    obitos_ai_total INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS frases_buenas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    frase TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS historico_operacoes_diario (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dia_operacao INTEGER NOT NULL,
    numero_operacao INTEGER NOT NULL,
    litoral TEXT NOT NULL,
    salvamentos INTEGER DEFAULT 0,
    obitos INTEGER DEFAULT 0,
    prevencoes INTEGER DEFAULT 0,
    pessoas_encontradas INTEGER DEFAULT 0,
    agua_viva INTEGER DEFAULT 0,
    UNIQUE(dia_operacao, numero_operacao, litoral)
  );

  CREATE TABLE IF NOT EXISTS dados_divulgacao_planilha (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    resgate INTEGER,
    agua_viva TEXT,
    pes_encontra INTEGER,
    prevencao TEXT,
    morte_mar INTEGER,
    morte_doce INTEGER,
    area_cober_doce INTEGER,
    descoberta_doce INTEGER,
    coberta_salga INTEGER,
    descoberta_salg INTEGER,
    nao_balizada INTEGER,
    at_lit_norte INTEGER,
    at_lit_sul INTEGER,
    at_abrigadas INTEGER,
    total INTEGER,
    data_planilha TEXT,
    updated_at TEXT
  );

  CREATE TABLE IF NOT EXISTS obitos_mes_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operacao_id INTEGER NOT NULL REFERENCES operacoes(id),
    mes TEXT NOT NULL,
    ano INTEGER NOT NULL,
    obitos_doce INTEGER DEFAULT 0,
    obitos_salgada INTEGER DEFAULT 0,
    obitos_total INTEGER DEFAULT 0,
    data_snapshot TEXT,
    updated_at TEXT,
    UNIQUE(operacao_id, mes, ano)
  );

  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    id_funcional TEXT NOT NULL UNIQUE,
    nome_guerra TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    perfil TEXT NOT NULL DEFAULT 'USUARIO',
    senha_hash TEXT NOT NULL,
    ativo INTEGER NOT NULL DEFAULT 1,
    trocar_senha INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS painel_tv_efetivo (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    sheets_url TEXT,
    efetivo_gv_dia INTEGER DEFAULT 0,
    efetivo_gv_disponivel_pct TEXT DEFAULT '0,00%',
    efetivo_total_embarcado INTEGER DEFAULT 0,
    guarda_vidas_cbm INTEGER DEFAULT 0,
    guarda_vidas_bm INTEGER DEFAULT 0,
    guarda_vidas_gvct INTEGER DEFAULT 0,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    usuario_nome TEXT,
    usuario_nome_guerra TEXT,
    usuario_id_funcional TEXT,
    usuario_email TEXT,
    usuario_perfil TEXT,
    acao TEXT NOT NULL,
    entidade TEXT NOT NULL,
    entidade_id TEXT,
    descricao TEXT NOT NULL,
    dados_anteriores TEXT,
    dados_novos TEXT,
    metodo_http TEXT,
    rota TEXT,
    ip TEXT,
    user_agent TEXT,
    status_http INTEGER DEFAULT 200,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_acao ON audit_logs(acao);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_entidade ON audit_logs(entidade);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_usuario ON audit_logs(usuario_id);

  CREATE INDEX IF NOT EXISTS idx_salvamentos_data ON salvamentos(operacao_id, data_ocorrencia);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_temporada ON salvamentos(operacao_id, temporada);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_balneario ON salvamentos(balneario_id);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_bandeira ON salvamentos(bandeira);
  CREATE INDEX IF NOT EXISTS idx_salvamentos_guarita ON salvamentos(codigo_guarita);
  CREATE INDEX IF NOT EXISTS idx_sgv_salvamento ON salvamento_guarda_vidas(salvamento_id);
  CREATE INDEX IF NOT EXISTS idx_sgv_funcional ON salvamento_guarda_vidas(id_funcional);
  CREATE INDEX IF NOT EXISTS idx_indicadores_ref ON indicadores_diarios(operacao_id, data_referencia);
`;

async function initSchema() {
  const { ensureDefaultAdmin } = require('../services/authService');

  if (isPostgres) {
    await execSql(POSTGRES_SCHEMA_SQL);
    await execSql('ALTER TABLE painel_tv_efetivo ADD COLUMN IF NOT EXISTS guarda_vidas_bm INTEGER DEFAULT 0;');
    await execSql('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS trocar_senha INTEGER NOT NULL DEFAULT 0;');
    await execSql('ALTER TABLE salvamentos ADD COLUMN IF NOT EXISTS temperatura_agua_c DOUBLE PRECISION;');
    await execSql('ALTER TABLE salvamentos ADD COLUMN IF NOT EXISTS altura_onda_m DOUBLE PRECISION;');
    await execSql('ALTER TABLE salvamentos ADD COLUMN IF NOT EXISTS periodo_onda_s DOUBLE PRECISION;');
    await execSql('ALTER TABLE salvamentos ADD COLUMN IF NOT EXISTS corrente_kmh DOUBLE PRECISION;');
    await execSql('ALTER TABLE salvamentos ADD COLUMN IF NOT EXISTS corrente_direcao_graus INTEGER;');
    await execSql('ALTER TABLE salvamentos ADD COLUMN IF NOT EXISTS corrente_direcao TEXT;');
    await ensureDefaultAdmin();
    console.log('✅ Esquema PostgreSQL (Supabase) inicializado com sucesso.');
    return;
  }

  db.exec(SQLITE_SCHEMA_SQL);

  const cols = db.prepare('PRAGMA table_info(operacoes)').all().map(c => c.name);
  if (!cols.includes('data_inicio_pre')) {
    db.exec('ALTER TABLE operacoes ADD COLUMN data_inicio_pre TEXT;');
  }
  if (!cols.includes('data_fim_pre')) {
    db.exec('ALTER TABLE operacoes ADD COLUMN data_fim_pre TEXT;');
  }

  const salvCols = db.prepare('PRAGMA table_info(salvamentos)').all().map(c => c.name);
  if (!salvCols.includes('usou_helicoptero')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN usou_helicoptero INTEGER NOT NULL DEFAULT 0;');
  }
  if (!salvCols.includes('usou_quadriciclo')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN usou_quadriciclo INTEGER NOT NULL DEFAULT 0;');
  }
  if (!salvCols.includes('temperatura_agua_c')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN temperatura_agua_c REAL;');
  }
  if (!salvCols.includes('altura_onda_m')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN altura_onda_m REAL;');
  }
  if (!salvCols.includes('periodo_onda_s')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN periodo_onda_s REAL;');
  }
  if (!salvCols.includes('corrente_kmh')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN corrente_kmh REAL;');
  }
  if (!salvCols.includes('corrente_direcao_graus')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN corrente_direcao_graus INTEGER;');
  }
  if (!salvCols.includes('corrente_direcao')) {
    db.exec('ALTER TABLE salvamentos ADD COLUMN corrente_direcao TEXT;');
  }

  const guaritaCols = db.prepare('PRAGMA table_info(guaritas)').all().map(c => c.name);
  if (!guaritaCols.includes('latitude')) {
    db.exec('ALTER TABLE guaritas ADD COLUMN latitude REAL;');
  }
  if (!guaritaCols.includes('longitude')) {
    db.exec('ALTER TABLE guaritas ADD COLUMN longitude REAL;');
  }

  const painelCols = db.prepare('PRAGMA table_info(painel_tv_efetivo)').all().map(c => c.name);
  if (!painelCols.includes('guarda_vidas_bm')) {
    db.exec('ALTER TABLE painel_tv_efetivo ADD COLUMN guarda_vidas_bm INTEGER DEFAULT 0;');
  }

  const userCols = db.prepare('PRAGMA table_info(usuarios)').all().map(c => c.name);
  if (!userCols.includes('trocar_senha')) {
    db.exec('ALTER TABLE usuarios ADD COLUMN trocar_senha INTEGER NOT NULL DEFAULT 0;');
  }

  await ensureDefaultAdmin();
  console.log('✅ Esquema do banco de dados SQLite inicializado com sucesso.');
}

module.exports = { initSchema, POSTGRES_SCHEMA_SQL };
