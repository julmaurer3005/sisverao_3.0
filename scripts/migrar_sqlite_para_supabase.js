/**
 * scripts/migrar_sqlite_para_supabase.js
 *
 * Migra todos os dados do banco local SQLite (data/sisverao.sqlite)
 * para o PostgreSQL do Supabase (definido em DATABASE_URL no .env).
 *
 * Uso:
 *   1. Preencha DATABASE_URL no arquivo .env (ou na variável de ambiente)
 *   2. Execute: node scripts/migrar_sqlite_para_supabase.js
 */

require('dotenv').config();
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Pool } = require('pg');
const { POSTGRES_SCHEMA_SQL } = require('../server/src/db/schema');

async function migrateTable(sqliteDb, pgClient, tableName, columns, conflictClause = 'ON CONFLICT DO NOTHING', batchSize = 300) {
  const rows = sqliteDb.prepare(`SELECT ${columns.join(', ')} FROM ${tableName}`).all();
  if (rows.length === 0) {
    console.log(`  - ${tableName}: 0 registros (pulado)`);
    return 0;
  }

  let migrated = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const values = [];
    const valueGroups = chunk.map((row, rIdx) => {
      const placeholders = columns.map((col, cIdx) => {
        values.push(row[col] === undefined ? null : row[col]);
        return `$${rIdx * columns.length + cIdx + 1}`;
      });
      return `(${placeholders.join(', ')})`;
    });

    const sql = `INSERT INTO ${tableName} (${columns.join(', ')}) VALUES ${valueGroups.join(', ')} ${conflictClause}`;
    await pgClient.query(sql, values);
    migrated += chunk.length;
  }

  console.log(`  ✅ ${tableName}: ${migrated} registros migrados`);
  return migrated;
}

async function resetSequence(pgClient, tableName) {
  await pgClient.query(`
    SELECT setval(
      pg_get_serial_sequence('${tableName}', 'id'),
      COALESCE((SELECT MAX(id) FROM ${tableName}), 1),
      true
    );
  `);
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!databaseUrl) {
    console.error('❌ Defina a variável DATABASE_URL (URI PostgreSQL do Supabase) no arquivo .env antes de rodar a migração.');
    process.exit(1);
  }

  const sqlitePath = path.resolve(__dirname, '../data/sisverao.sqlite');
  console.log(`📂 Lendo SQLite local: ${sqlitePath}`);
  const sqliteDb = new DatabaseSync(sqlitePath, { readOnly: true });

  console.log('🔌 Conectando ao PostgreSQL (Supabase)...');
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false }
  });

  const client = await pool.connect();
  try {
    console.log('🛠️  Criando tabelas e índices no Supabase...');
    await client.query(POSTGRES_SCHEMA_SQL);

    await client.query('BEGIN');

    await migrateTable(sqliteDb, client, 'operacoes', [
      'id', 'numero_operacao', 'nome', 'data_inicio', 'data_fim',
      'data_inicio_pre', 'data_fim_pre', 'data_inicio_alta', 'data_fim_alta',
      'data_inicio_baixa', 'data_fim_baixa', 'ativa', 'created_at'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'balnearios', [
      'id', 'nome', 'cidade', 'ciagv', 'bbm', 'litoral',
      'latitude', 'longitude', 'ordem_exibicao', 'ativo'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'guaritas', [
      'id', 'codigo', 'balneario_id', 'latitude', 'longitude', 'ativa'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'salvamentos', [
      'id', 'operacao_id', 'temporada', 'num_ocorrencia', 'data_ocorrencia', 'hora_ocorrencia',
      'hora_registro', 'dia_semana', 'balneario_id', 'codigo_guarita',
      'usou_motoaquatica', 'usou_helicoptero', 'usou_quadriciclo',
      'equipamentos_empregados', 'tipo_salvamento', 'grau_afogamento', 'bandeira',
      'perigos_associados', 'local_ocorrencia', 'distancia_esquerda_m', 'distancia_direita_m',
      'historico_ocorrencia', 'gv_preencheu', 'vitima_nome', 'vitima_sexo', 'vitima_idade',
      'vitima_naturalidade', 'vitima_uf', 'vitima_perfil', 'temperatura_c', 'condicao_clima',
      'vento_graus', 'vento_direcao', 'created_at'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'salvamento_guarda_vidas', [
      'id', 'salvamento_id', 'id_funcional', 'nome', 'posto', 'ordem_atuacao'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'indicadores_diarios', [
      'id', 'operacao_id', 'balneario_id', 'data_referencia',
      'prevencoes', 'agua_viva', 'pessoas_encontradas',
      'obitos_mar', 'obitos_aguas_internas', 'aph', 'lesoes_cortes', 'insolacao', 'embarcacao_deriva'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'historico_operacoes_diario', [
      'id', 'dia_operacao', 'numero_operacao', 'litoral',
      'salvamentos', 'obitos', 'prevencoes', 'pessoas_encontradas', 'agua_viva'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'historico_operacoes_resumo', [
      'id', 'numero_operacao', 'temporada', 'litoral', 'balneario_nome', 'dia_operacao',
      'salvamentos_total', 'prevencoes_total', 'agua_viva_total',
      'pessoas_encontradas_total', 'obitos_mar_total', 'obitos_ai_total'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'frases_buenas', ['id', 'frase'], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'dados_divulgacao_planilha', [
      'id', 'resgate', 'agua_viva', 'pes_encontra', 'prevencao', 'morte_mar', 'morte_doce',
      'area_cober_doce', 'descoberta_doce', 'coberta_salga', 'descoberta_salg',
      'nao_balizada', 'at_lit_norte', 'at_lit_sul', 'at_abrigadas', 'total', 'data_planilha', 'updated_at'
    ], 'ON CONFLICT (id) DO NOTHING');

    await migrateTable(sqliteDb, client, 'obitos_mes_cache', [
      'id', 'operacao_id', 'mes', 'ano', 'obitos_doce', 'obitos_salgada', 'obitos_total', 'data_snapshot', 'updated_at'
    ], 'ON CONFLICT (id) DO NOTHING');

    const seqTables = [
      'operacoes', 'balnearios', 'guaritas', 'salvamentos', 'salvamento_guarda_vidas',
      'indicadores_diarios', 'historico_operacoes_diario', 'historico_operacoes_resumo',
      'frases_buenas', 'obitos_mes_cache'
    ];
    for (const t of seqTables) {
      await resetSequence(client, t);
    }

    await client.query('COMMIT');
    console.log('\n🎉 Migração SQLite -> Supabase concluída com sucesso!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Erro durante a migração:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
