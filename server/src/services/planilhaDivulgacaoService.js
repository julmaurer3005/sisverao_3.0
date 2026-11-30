const { db } = require('../db/connection');

const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/1FPeSDlMxwN8A4pKmy0y3-L6P15ixW4C8LfvYUmH_cYc/export?format=csv&gid=0';

/**
 * Faz fetch da planilha Google Sheets e retorna os campos mapeados:
 * - Campos Pretos (Água Doce):
 *    - Total: MORTE DOCE
 *    - Monitorada: AREA COBER DOCE
 *    - Não Monitorada: DESCOBERTA DOCE
 * - Campos Vermelhos (Água Salgada):
 *    - Total: MORTE MAR
 *    - Monitorada: COBERTA SALGA
 *    - Não Monitorada: DESCOBERTA SALG
 * - Campos Verdes (Guaritas Ativadas):
 *    - Litoral Norte: at lit nort
 *    - Litoral Sul: at lit sul
 *    - Águas Internas: at abrigadas
 *    - Total: total
 * - Demais dados (se necessário sincronizar):
 *    - Resgate, Água-Viva, Pessoas Encontradas, Prevenção, Data
 */
async function fetchPlanilhaDivulgacao() {
  try {
    const response = await fetch(SHEET_CSV_URL, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) {
      throw new Error(`Erro ao acessar planilha Google Sheets: status ${response.status}`);
    }

    const csvText = await response.text();
    const lines = csvText.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      throw new Error('Planilha retornou formato inválido ou sem linhas de dados');
    }

    // Processa cabeçalho e linha de dados
    const headers = lines[0].split(',').map(h => h.trim().toUpperCase());
    const values = lines[1].split(',').map(v => v.trim());

    const getVal = (colName) => {
      const idx = headers.findIndex(h => h === colName.toUpperCase() || h.includes(colName.toUpperCase()));
      if (idx === -1 || idx >= values.length) return 0;
      const raw = values[idx];
      if (!raw) return 0;
      // Trata números formatados como "9.916" ou "37.571" ou "42"
      const cleaned = raw.replace(/\./g, '').replace(/\s+/g, '');
      const parsed = parseInt(cleaned, 10);
      return isNaN(parsed) ? raw : parsed;
    };

    const getRaw = (colName) => {
      const idx = headers.findIndex(h => h === colName.toUpperCase() || h.includes(colName.toUpperCase()));
      return (idx !== -1 && idx < values.length) ? values[idx] : '';
    };

    const dados = {
      // Campos Pretos - Água Doce
      obitos_doce_total: getVal('MORTE DOCE') || 0,
      obitos_doce_monitorada: getVal('AREA COBER DOCE') || 0,
      obitos_doce_nao_monitorada: getVal('DESCOBERTA DOCE') || 0,

      // Campos Vermelhos - Água Salgada
      obitos_salgada_total: getVal('MORTE MAR') || 0,
      obitos_salgada_monitorada: getVal('COBERTA SALGA') || 0,
      obitos_salgada_nao_monitorada: getVal('DESCOBERTA SALG') || 0,

      // Campos Verdes - Guaritas Ativadas
      guaritas_norte: getVal('at lit nort') || 0,
      guaritas_sul: getVal('at lit sul') || 0,
      guaritas_ai: getVal('at abrigadas') || 0,
      guaritas_total: getVal('total') || 0,

      // Outros indicadores da planilha
      resgate: getVal('RESGATE') || 0,
      agua_viva: getRaw('AGUA VIVA'),
      pessoas_encontradas: getVal('PES ENCONTRA') || 0,
      prevencao: getRaw('PREVENÇÃO'),
      nao_balizada: getVal('NAO BALIZADA') || 0,
      data_planilha: getRaw('data') || '',
      updated_at: new Date().toISOString()
    };

    // Salva no banco de dados para cache offline
    try {
      db.prepare(`
        INSERT INTO dados_divulgacao_planilha (
          id, resgate, agua_viva, pes_encontra, prevencao, morte_mar, morte_doce,
          area_cober_doce, descoberta_doce, coberta_salga, descoberta_salg,
          nao_balizada, at_lit_norte, at_lit_sul, at_abrigadas, total, data_planilha, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          resgate = excluded.resgate,
          agua_viva = excluded.agua_viva,
          pes_encontra = excluded.pes_encontra,
          prevencao = excluded.prevencao,
          morte_mar = excluded.morte_mar,
          morte_doce = excluded.morte_doce,
          area_cober_doce = excluded.area_cober_doce,
          descoberta_doce = excluded.descoberta_doce,
          coberta_salga = excluded.coberta_salga,
          descoberta_salg = excluded.descoberta_salg,
          nao_balizada = excluded.nao_balizada,
          at_lit_norte = excluded.at_lit_norte,
          at_lit_sul = excluded.at_lit_sul,
          at_abrigadas = excluded.at_abrigadas,
          total = excluded.total,
          data_planilha = excluded.data_planilha,
          updated_at = excluded.updated_at
      `).run(
        dados.resgate,
        String(dados.agua_viva),
        dados.pessoas_encontradas,
        String(dados.prevencao),
        dados.obitos_salgada_total,
        dados.obitos_doce_total,
        dados.obitos_doce_monitorada,
        dados.obitos_doce_nao_monitorada,
        dados.obitos_salgada_monitorada,
        dados.obitos_salgada_nao_monitorada,
        dados.nao_balizada,
        dados.guaritas_norte,
        dados.guaritas_sul,
        dados.guaritas_ai,
        dados.guaritas_total,
        dados.data_planilha,
        dados.updated_at
      );
    } catch (e) {
      console.warn('Erro ao salvar cache da planilha no SQLite:', e.message);
    }

    // Upsert de óbitos por mês na tabela obitos_mes_cache
    // A planilha tem apenas um snapshot acumulado; usamos a data da planilha para identificar o mês
    try {
      const dataStr = dados.data_planilha; // formato "DD/MM/YYYY"
      if (dataStr && dataStr.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
        const [dd, mm, yyyy] = dataStr.split('/');
        const mesStr = mm;    // ex: '11', '12', '01'
        const anoNum = parseInt(yyyy, 10);
        const obitosTotalMes = (dados.obitos_doce_total || 0) + (dados.obitos_salgada_total || 0);

        // Busca operação ativa para vincular ao cache
        const opAtiva = db.prepare('SELECT id FROM operacoes WHERE ativa = 1 LIMIT 1').get();
        if (opAtiva) {
          db.prepare(`
            INSERT INTO obitos_mes_cache (operacao_id, mes, ano, obitos_doce, obitos_salgada, obitos_total, data_snapshot, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(operacao_id, mes, ano) DO UPDATE SET
              obitos_doce = excluded.obitos_doce,
              obitos_salgada = excluded.obitos_salgada,
              obitos_total = excluded.obitos_total,
              data_snapshot = excluded.data_snapshot,
              updated_at = excluded.updated_at
          `).run(
            opAtiva.id,
            mesStr,
            anoNum,
            dados.obitos_doce_total || 0,
            dados.obitos_salgada_total || 0,
            obitosTotalMes,
            dataStr,
            dados.updated_at
          );
          console.log(`✅ Óbitos por mês atualizados: ${mesStr}/${anoNum} — doce=${dados.obitos_doce_total} salgada=${dados.obitos_salgada_total} total=${obitosTotalMes}`);
        }
      }
    } catch (e) {
      console.warn('Erro ao salvar obitos_mes_cache:', e.message);
    }

    return { success: true, fonte: 'online', dados };
  } catch (err) {
    console.warn('Aviso: Falha ao buscar planilha online, verificando cache local...', err.message);

    // Fallback: busca do cache SQLite
    try {
      const row = db.prepare('SELECT * FROM dados_divulgacao_planilha WHERE id = 1').get();
      if (row) {
        return {
          success: true,
          fonte: 'cache',
          dados: {
            obitos_doce_total: row.morte_doce,
            obitos_doce_monitorada: row.area_cober_doce,
            obitos_doce_nao_monitorada: row.descoberta_doce,
            obitos_salgada_total: row.morte_mar,
            obitos_salgada_monitorada: row.coberta_salga,
            obitos_salgada_nao_monitorada: row.descoberta_salg,
            guaritas_norte: row.at_lit_norte,
            guaritas_sul: row.at_lit_sul,
            guaritas_ai: row.at_abrigadas,
            guaritas_total: row.total,
            resgate: row.resgate,
            agua_viva: row.agua_viva,
            pessoas_encontradas: row.pes_encontra,
            prevencao: row.prevencao,
            nao_balizada: row.nao_balizada,
            data_planilha: row.data_planilha,
            updated_at: row.updated_at
          }
        };
      }
    } catch (_) {}

    // Fallback final com os números padrão zerados da operação
    return {
      success: true,
      fonte: 'padrao',
      dados: {
        obitos_doce_total: 0,
        obitos_doce_monitorada: 0,
        obitos_doce_nao_monitorada: 0,
        obitos_salgada_total: 0,
        obitos_salgada_monitorada: 0,
        obitos_salgada_nao_monitorada: 0,
        guaritas_norte: 199,
        guaritas_sul: 29,
        guaritas_ai: 43,
        guaritas_total: 271,
        data_planilha: '29/11/2026'
      }
    };
  }
}

module.exports = { fetchPlanilhaDivulgacao };
