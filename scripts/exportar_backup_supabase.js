/**
 * Exporta um snapshot completo e compactado (.json.gz) de todas as tabelas
 * do Supabase (PostgreSQL) — utilizado pelo GitHub Actions (backup diário)
 * ou manualmente via `node scripts/exportar_backup_supabase.js`.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { isPostgres, queryAll } = require('../server/src/db/connection');

const TABLES = [
  'operacoes',
  'balnearios',
  'guaritas',
  'salvamentos',
  'salvamento_guarda_vidas',
  'indicadores_diarios',
  'historico_operacoes_resumo',
  'historico_operacoes_diario',
  'frases_buenas',
  'dados_divulgacao_planilha',
  'obitos_mes_cache',
  'painel_tv_efetivo',
  'usuarios',
  'audit_logs'
];

async function main() {
  if (!isPostgres) {
    console.error('❌ Defina a variável DATABASE_URL apontando para o Supabase antes de executar o backup.');
    process.exit(1);
  }

  const now = new Date();
  const dateIso = now.toISOString().slice(0, 10);
  const outDir = path.resolve(__dirname, '..', 'backups');
  fs.mkdirSync(outDir, { recursive: true });

  const snapshot = {
    app: 'SISVERÃO — CBMRS',
    exported_at: now.toISOString(),
    counts: {},
    tables: {}
  };

  for (const table of TABLES) {
    try {
      const rows = await queryAll(`SELECT * FROM ${table} ORDER BY id ASC`);
      snapshot.tables[table] = rows;
      snapshot.counts[table] = rows.length;
      console.log(`✔ ${table}: ${rows.length} registro(s)`);
    } catch (err) {
      console.warn(`⚠️ Tabela ${table} ignorada (${err.message})`);
      snapshot.tables[table] = [];
      snapshot.counts[table] = 0;
    }
  }

  const jsonBuffer = Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8');
  const gzBuffer = zlib.gzipSync(jsonBuffer, { level: 9 });

  const outFile = path.join(outDir, `sisverao_supabase_backup_${dateIso}.json.gz`);
  fs.writeFileSync(outFile, gzBuffer);

  console.log(`\n✅ Backup concluído: ${outFile} (${(gzBuffer.length / 1024).toFixed(1)} KB compactado)`);
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Falha fatal ao exportar backup do Supabase:', err);
  process.exit(1);
});
