const { queryAll, queryGet } = require('../db/connection');
const { getPhaseDateBounds } = require('./phaseHelper');

function getHolidayTag(isoDate) {
  if (!isoDate || isoDate.length < 10) return null;
  const mmdd = isoDate.slice(5, 10);
  if (mmdd === '12-25') return 'Natal';
  if (mmdd === '12-31') return 'Véspera Ano Novo';
  if (mmdd === '01-01') return 'Ano Novo';
  // Carnavais aproximados 2024, 2025, 2026, 2027
  if (['2024-02-12', '2024-02-13', '2025-03-03', '2025-03-04', '2026-02-16', '2026-02-17', '2027-02-08', '2027-02-09'].includes(isoDate)) {
    return 'Carnaval';
  }
  return null;
}

function isWeekendIso(isoDate) {
  if (!isoDate) return false;
  const d = new Date(isoDate + 'T12:00:00');
  const day = d.getDay();
  return day === 0 || day === 6;
}

function calcDeltaPct(atual, anterior) {
  if (!anterior || anterior === 0) return null;
  return Number((((atual - anterior) / anterior) * 100).toFixed(1));
}

async function getAnalyticsDashboard(filters = {}) {
  const {
    operacao,
    temporada = 'Total',
    litoral = 'Todos',
    bbm = 'Todos',
    data_inicio,
    data_fim
  } = filters;

  const isTodasOps = operacao === 'todas' || operacao === 'Todas';

  let op = null;
  if (operacao && !isTodasOps) {
    op = await queryGet('SELECT * FROM operacoes WHERE numero_operacao = ? OR id = ? LIMIT 1', Number(operacao) || -1, Number(operacao) || -1);
  }
  if (!op && !isTodasOps) {
    op = await queryGet('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1');
  }
  if (!op && !isTodasOps) {
    op = await queryGet('SELECT * FROM operacoes ORDER BY numero_operacao DESC LIMIT 1');
  }

  // Monta filtros SQL para salvamentos (alias s, balneario b)
  const salvConds = [];
  const salvParams = [];

  // Monta filtros SQL para indicadores_diarios (alias i, balneario b)
  const indConds = [];
  const indParams = [];

  if (!isTodasOps && op) {
    salvConds.push('s.operacao_id = ?');
    salvParams.push(op.id);
    indConds.push('i.operacao_id = ?');
    indParams.push(op.id);
  }

  if (temporada && temporada !== 'Total' && temporada !== 'Todas') {
    if (!isTodasOps && op) {
      const bounds = getPhaseDateBounds(op, temporada);
      if (bounds) {
        salvConds.push('s.data_ocorrencia >= ? AND s.data_ocorrencia <= ?');
        salvParams.push(bounds.start, bounds.end);
        indConds.push('i.data_referencia >= ? AND i.data_referencia <= ?');
        indParams.push(bounds.start, bounds.end);
      } else {
        salvConds.push('s.temporada = ?');
        salvParams.push(temporada);
      }
    } else {
      salvConds.push('s.temporada = ?');
      salvParams.push(temporada);
    }
  }

  if (litoral && litoral !== 'Todos') {
    salvConds.push('b.litoral = ?');
    salvParams.push(litoral);
    indConds.push('b.litoral = ?');
    indParams.push(litoral);
  }

  if (bbm && bbm !== 'Todos') {
    salvConds.push('b.bbm = ?');
    salvParams.push(bbm);
    indConds.push('b.bbm = ?');
    indParams.push(bbm);
  }

  if (data_inicio) {
    salvConds.push('s.data_ocorrencia >= ?');
    salvParams.push(data_inicio);
    indConds.push('i.data_referencia >= ?');
    indParams.push(data_inicio);
  }

  if (data_fim) {
    salvConds.push('s.data_ocorrencia <= ?');
    salvParams.push(data_fim);
    indConds.push('i.data_referencia <= ?');
    indParams.push(data_fim);
  }

  const salvWhere = salvConds.length ? `WHERE ${salvConds.join(' AND ')}` : '';
  const indWhere = indConds.length ? `WHERE ${indConds.join(' AND ')}` : '';

  // 1. KPIs Principais
  const kpiSalv = (await queryGet(`
    SELECT
      COUNT(*) as total_salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
      SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
      SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo,
      SUM(CASE WHEN s.tipo_salvamento LIKE '%MORTE%' THEN 1 ELSE 0 END) as obitos_salv,
      AVG(CASE WHEN s.vitima_idade IS NOT NULL AND s.vitima_idade > 0 THEN s.vitima_idade END) as media_idade
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
  `, ...salvParams)) || {};

  const kpiInd = (await queryGet(`
    SELECT
      COALESCE(SUM(i.prevencoes), 0) as prevencoes,
      COALESCE(SUM(i.agua_viva), 0) as agua_viva,
      COALESCE(SUM(i.pessoas_encontradas), 0) as pessoas_encontradas,
      COALESCE(SUM(i.obitos_mar), 0) as obitos_mar,
      COALESCE(SUM(i.obitos_aguas_internas), 0) as obitos_ai
    FROM indicadores_diarios i
    JOIN balnearios b ON b.id = i.balneario_id
    ${indWhere}
  `, ...indParams)) || {};

  const gvStats = (await queryGet(`
    SELECT COUNT(sgv.id) as total_atuacoes
    FROM salvamento_guarda_vidas sgv
    JOIN salvamentos s ON s.id = sgv.salvamento_id
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
  `, ...salvParams)) || {};

  const totalSalv = Number(kpiSalv.total_salvamentos) || 0;
  const totalMoto = Number(kpiSalv.motoaquatica) || 0;
  const totalHeli = Number(kpiSalv.helicoptero) || 0;
  const totalQuad = Number(kpiSalv.quadriciclo) || 0;
  const totalAtuacoesGv = Number(gvStats.total_atuacoes) || 0;
  const mediaIdadeVal = kpiSalv.media_idade ? Number(Number(kpiSalv.media_idade).toFixed(1)) : 0;

  // Variação % comparada à operação imediatamente anterior (mesmos filtros de litoral/bbm)
  let comparativoAnterior = null;
  if (!isTodasOps && op && op.numero_operacao > 7) {
    const prevOp = await queryGet('SELECT id, numero_operacao FROM operacoes WHERE numero_operacao = ? LIMIT 1', op.numero_operacao - 1);
    if (prevOp) {
      const prevSalvConds = ['s.operacao_id = ?'];
      const prevSalvParams = [prevOp.id];
      const prevIndConds = ['i.operacao_id = ?'];
      const prevIndParams = [prevOp.id];
      if (litoral && litoral !== 'Todos') {
        prevSalvConds.push('b.litoral = ?');
        prevSalvParams.push(litoral);
        prevIndConds.push('b.litoral = ?');
        prevIndParams.push(litoral);
      }
      if (bbm && bbm !== 'Todos') {
        prevSalvConds.push('b.bbm = ?');
        prevSalvParams.push(bbm);
        prevIndConds.push('b.bbm = ?');
        prevIndParams.push(bbm);
      }
      const pSalv = (await queryGet(`
        SELECT COUNT(*) as total, SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as moto
        FROM salvamentos s JOIN balnearios b ON b.id = s.balneario_id
        WHERE ${prevSalvConds.join(' AND ')}
      `, ...prevSalvParams)) || {};
      const pInd = (await queryGet(`
        SELECT COALESCE(SUM(i.prevencoes), 0) as prevencoes, COALESCE(SUM(i.agua_viva), 0) as agua_viva, COALESCE(SUM(i.pessoas_encontradas), 0) as pessoas
        FROM indicadores_diarios i JOIN balnearios b ON b.id = i.balneario_id
        WHERE ${prevIndConds.join(' AND ')}
      `, ...prevIndParams)) || {};

      comparativoAnterior = {
        numero_operacao: prevOp.numero_operacao,
        salvamentos_anterior: Number(pSalv.total) || 0,
        delta_salvamentos_pct: calcDeltaPct(totalSalv, Number(pSalv.total) || 0),
        delta_prevencoes_pct: calcDeltaPct(Number(kpiInd.prevencoes) || 0, Number(pInd.prevencoes) || 0),
        delta_agua_viva_pct: calcDeltaPct(Number(kpiInd.agua_viva) || 0, Number(pInd.agua_viva) || 0),
        delta_pessoas_pct: calcDeltaPct(Number(kpiInd.pessoas_encontradas) || 0, Number(pInd.pessoas) || 0)
      };
    }
  }

  // 2. Comparativo Multi-Operações (7ª x 8ª x 9ª x 10ª acumulado dia-a-dia de Alta Temporada)
  const histConds = ['numero_operacao IN (7, 8, 9)'];
  const histParams = [];
  if (litoral && litoral !== 'Todos') {
    histConds.push('litoral = ?');
    histParams.push(litoral);
  }
  const histRows = await queryAll(`
    SELECT
      dia_operacao,
      numero_operacao,
      SUM(salvamentos) as salvamentos,
      SUM(prevencoes) as prevencoes,
      SUM(agua_viva) as agua_viva,
      SUM(pessoas_encontradas) as pessoas_encontradas,
      SUM(obitos) as obitos
    FROM historico_operacoes_diario
    WHERE ${histConds.join(' AND ')}
    GROUP BY dia_operacao, numero_operacao
    ORDER BY dia_operacao ASC
  `, ...histParams);

  // Calcula curva acumulada da 10ª Operação (se houver registros na Alta Temporada)
  const op10 = await queryGet('SELECT * FROM operacoes WHERE numero_operacao = 10 LIMIT 1');
  const op10DailyMap = new Map();
  let op10MaxDia = 0;
  if (op10 && op10.data_inicio_alta) {
    const startAlta = op10.data_inicio_alta;
    const endAlta = op10.data_fim_alta || '2027-02-28';
    const litFilterSalv = litoral && litoral !== 'Todos' ? ' AND b.litoral = ?' : '';
    const litParams10 = litoral && litoral !== 'Todos' ? [op10.id, startAlta, endAlta, litoral] : [op10.id, startAlta, endAlta];

    const s10Rows = await queryAll(`
      SELECT s.data_ocorrencia as dt, COUNT(*) as qtd
      FROM salvamentos s JOIN balnearios b ON b.id = s.balneario_id
      WHERE s.operacao_id = ? AND s.data_ocorrencia >= ? AND s.data_ocorrencia <= ? ${litFilterSalv}
      GROUP BY s.data_ocorrencia
    `, ...litParams10);

    const i10Rows = await queryAll(`
      SELECT i.data_referencia as dt, SUM(i.prevencoes) as prev, SUM(i.agua_viva) as av, SUM(i.pessoas_encontradas) as pe
      FROM indicadores_diarios i JOIN balnearios b ON b.id = i.balneario_id
      WHERE i.operacao_id = ? AND i.data_referencia >= ? AND i.data_referencia <= ? ${litFilterSalv}
      GROUP BY i.data_referencia
    `, ...litParams10);

    const dInicioAlta = new Date(startAlta + 'T00:00:00');
    const addDay = (dt, patch) => {
      const dAt = new Date(dt + 'T00:00:00');
      const dia = Math.round((dAt - dInicioAlta) / 86400000) + 1;
      if (dia >= 1 && dia <= 90) {
        if (dia > op10MaxDia) op10MaxDia = dia;
        const cur = op10DailyMap.get(dia) || { salv: 0, prev: 0, av: 0, pe: 0 };
        op10DailyMap.set(dia, {
          salv: cur.salv + (Number(patch.salv) || 0),
          prev: cur.prev + (Number(patch.prev) || 0),
          av: cur.av + (Number(patch.av) || 0),
          pe: cur.pe + (Number(patch.pe) || 0)
        });
      }
    };
    s10Rows.forEach(r => addDay(r.dt, { salv: r.qtd }));
    i10Rows.forEach(r => addDay(r.dt, { prev: r.prev, av: r.av, pe: r.pe }));
  }

  const compMap = new Map();
  histRows.forEach(r => {
    if (!compMap.has(r.dia_operacao)) {
      compMap.set(r.dia_operacao, { dia: r.dia_operacao });
    }
    const entry = compMap.get(r.dia_operacao);
    entry[`op${r.numero_operacao}_salv`] = Number(r.salvamentos) || 0;
    entry[`op${r.numero_operacao}_prev`] = Number(r.prevencoes) || 0;
    entry[`op${r.numero_operacao}_av`] = Number(r.agua_viva) || 0;
  });

  let acum10Salv = 0;
  let acum10Prev = 0;
  const comparativoOperacoes = [];
  for (let d = 1; d <= 80; d++) {
    const row = compMap.get(d) || { dia: d };
    if (d <= op10MaxDia) {
      const p10 = op10DailyMap.get(d) || { salv: 0, prev: 0 };
      acum10Salv += p10.salv;
      acum10Prev += p10.prev;
      row.op10_salv = acum10Salv;
      row.op10_prev = acum10Prev;
    }
    comparativoOperacoes.push(row);
  }

  // 3. Série Temporal Diária (Salvamentos vs Prevenções vs Água-Viva)
  const dailySalv = await queryAll(`
    SELECT
      s.data_ocorrencia as data,
      COUNT(*) as salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
      SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
      SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY s.data_ocorrencia
    ORDER BY s.data_ocorrencia ASC
  `, ...salvParams);

  const dailyInd = await queryAll(`
    SELECT
      i.data_referencia as data,
      SUM(i.prevencoes) as prevencoes,
      SUM(i.agua_viva) as agua_viva,
      SUM(i.pessoas_encontradas) as pessoas_encontradas
    FROM indicadores_diarios i
    JOIN balnearios b ON b.id = i.balneario_id
    ${indWhere}
    GROUP BY i.data_referencia
    ORDER BY i.data_referencia ASC
  `, ...indParams);

  const temporalMap = new Map();
  const ensureDate = (dt) => {
    if (!temporalMap.has(dt)) {
      temporalMap.set(dt, {
        data: dt,
        label: dt.slice(5).split('-').reverse().join('/'),
        salvamentos: 0,
        motoaquatica: 0,
        helicoptero: 0,
        quadriciclo: 0,
        prevencoes: 0,
        agua_viva: 0,
        pessoas_encontradas: 0,
        fim_de_semana: isWeekendIso(dt),
        feriado: getHolidayTag(dt)
      });
    }
    return temporalMap.get(dt);
  };
  dailySalv.forEach(r => {
    const item = ensureDate(r.data);
    item.salvamentos = Number(r.salvamentos) || 0;
    item.motoaquatica = Number(r.motoaquatica) || 0;
    item.helicoptero = Number(r.helicoptero) || 0;
    item.quadriciclo = Number(r.quadriciclo) || 0;
  });
  dailyInd.forEach(r => {
    const item = ensureDate(r.data);
    item.prevencoes = Number(r.prevencoes) || 0;
    item.agua_viva = Number(r.agua_viva) || 0;
    item.pessoas_encontradas = Number(r.pessoas_encontradas) || 0;
  });
  const serieTemporal = Array.from(temporalMap.values()).sort((a, b) => a.data.localeCompare(b.data));

  // 4. Equipamentos Empregados & Cruzamento por Bandeira / Litoral
  const bandeiras = (await queryAll(`
    SELECT
      UPPER(s.bandeira) as bandeira,
      COUNT(*) as total,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
      SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
      SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY UPPER(s.bandeira)
    ORDER BY total DESC
  `, ...salvParams)).map(r => ({
    bandeira: r.bandeira,
    total: Number(r.total) || 0,
    motoaquatica: Number(r.motoaquatica) || 0,
    helicoptero: Number(r.helicoptero) || 0,
    quadriciclo: Number(r.quadriciclo) || 0
  }));

  const equipamentosPorLitoral = (await queryAll(`
    SELECT
      b.litoral,
      COUNT(*) as total,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
      SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
      SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY b.litoral
    ORDER BY total DESC
  `, ...salvParams)).map(r => ({
    litoral: r.litoral,
    total: Number(r.total) || 0,
    motoaquatica: Number(r.motoaquatica) || 0,
    helicoptero: Number(r.helicoptero) || 0,
    quadriciclo: Number(r.quadriciclo) || 0
  }));

  // 5. Rankings de Criticidade (Top 10 Praias, Top 10 Guaritas, BBMs)
  const rankingPraias = (await queryAll(`
    SELECT
      b.id,
      b.nome as praia,
      b.cidade,
      b.bbm,
      b.litoral,
      COUNT(s.id) as salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
      SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
      SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY b.id, b.nome, b.cidade, b.bbm, b.litoral
    ORDER BY salvamentos DESC
    LIMIT 10
  `, ...salvParams)).map(r => ({
    ...r,
    salvamentos: Number(r.salvamentos) || 0,
    motoaquatica: Number(r.motoaquatica) || 0,
    helicoptero: Number(r.helicoptero) || 0,
    quadriciclo: Number(r.quadriciclo) || 0
  }));

  const rankingGuaritas = (await queryAll(`
    SELECT
      s.codigo_guarita as guarita,
      b.nome as praia,
      b.cidade,
      b.litoral,
      COUNT(*) as salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY s.codigo_guarita, b.id, b.nome, b.cidade, b.litoral
    HAVING UPPER(TRIM(s.codigo_guarita)) NOT IN ('', 'S/N', 'NAO INFORMADO', 'NÃO INFORMADO')
    ORDER BY salvamentos DESC
    LIMIT 10
  `, ...salvParams)).map(r => ({
    ...r,
    salvamentos: Number(r.salvamentos) || 0,
    motoaquatica: Number(r.motoaquatica) || 0
  }));

  const rankingBbm = (await queryAll(`
    SELECT
      b.bbm,
      COUNT(*) as salvamentos
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY b.bbm
    ORDER BY salvamentos DESC
  `, ...salvParams)).map(r => ({
    bbm: r.bbm,
    salvamentos: Number(r.salvamentos) || 0
  }));

  // 6. Distribuição Horária (08h às 20h) e Direção do Vento
  const horaRows = (await queryAll(`
    SELECT
      CAST(substr(s.hora_ocorrencia, 1, 2) AS INTEGER) as hora_num,
      COUNT(*) as salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY hora_num
    ORDER BY hora_num ASC
  `, ...salvParams)).map(r => ({
    hora_num: Number(r.hora_num),
    salvamentos: Number(r.salvamentos) || 0,
    motoaquatica: Number(r.motoaquatica) || 0
  }));

  const distribuicaoHoraria = [];
  for (let h = 8; h <= 20; h++) {
    const found = horaRows.find(r => r.hora_num === h);
    distribuicaoHoraria.push({
      hora: `${String(h).padStart(2, '0')}h`,
      hora_num: h,
      salvamentos: found ? found.salvamentos : 0,
      motoaquatica: found ? found.motoaquatica : 0,
      pico: h >= 15 && h <= 18
    });
  }

  const ventos = (await queryAll(`
    SELECT
      COALESCE(NULLIF(TRIM(s.vento_direcao), ''), 'Não Informado') as direcao,
      COUNT(*) as quantidade
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY direcao
    ORDER BY quantidade DESC
  `, ...salvParams)).map(r => ({
    direcao: r.direcao,
    quantidade: Number(r.quantidade) || 0
  }));

  // 7. Perfil Demográfico (Faixa Etária x Sexo) e Graus de Afogamento
  const idadeSexoRows = (await queryAll(`
    SELECT
      CASE
        WHEN s.vitima_idade IS NULL THEN 'Não Inf.'
        WHEN s.vitima_idade <= 12 THEN '00-12 (Criança)'
        WHEN s.vitima_idade <= 17 THEN '13-17 (Adolesc.)'
        WHEN s.vitima_idade <= 29 THEN '18-29 (Jovem)'
        WHEN s.vitima_idade <= 45 THEN '30-45 (Adulto)'
        ELSE '46+ anos'
      END as faixa,
      s.vitima_sexo as sexo,
      COUNT(*) as total
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY faixa, sexo
  `, ...salvParams)).map(r => ({ ...r, total: Number(r.total) || 0 }));

  const faixasOrdem = ['00-12 (Criança)', '13-17 (Adolesc.)', '18-29 (Jovem)', '30-45 (Adulto)', '46+ anos', 'Não Inf.'];
  const perfilFaixaEtaria = faixasOrdem.map(faixa => {
    const m = idadeSexoRows.find(r => r.faixa === faixa && r.sexo === 'M')?.total || 0;
    const f = idadeSexoRows.find(r => r.faixa === faixa && r.sexo === 'F')?.total || 0;
    const ni = idadeSexoRows.find(r => r.faixa === faixa && r.sexo !== 'M' && r.sexo !== 'F')?.total || 0;
    return { faixa, masculino: m, feminino: f, outros: ni, total: m + f + ni };
  }).filter(x => x.total > 0 || x.faixa !== 'Não Inf.');

  const grausAfogamento = (await queryAll(`
    SELECT
      CASE
        WHEN s.grau_afogamento IS NULL OR s.grau_afogamento = 0 THEN 'Resgate (Sem Grau)'
        ELSE 'Grau ' || s.grau_afogamento
      END as grau,
      COUNT(*) as total
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY grau
    ORDER BY total DESC
  `, ...salvParams)).map(r => ({ grau: r.grau, total: Number(r.total) || 0 }));

  const topUfs = (await queryAll(`
    SELECT
      COALESCE(NULLIF(UPPER(TRIM(s.vitima_uf)), ''), 'N/I') as uf,
      COUNT(*) as total
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY uf
    ORDER BY total DESC
    LIMIT 8
  `, ...salvParams)).map(r => ({ uf: r.uf, total: Number(r.total) || 0 }));

  const resumoTotaisOperacoes = (await queryAll(`
    SELECT
      numero_operacao,
      MAX(salvamentos) as salvamentos,
      MAX(prevencoes) as prevencoes,
      MAX(agua_viva) as agua_viva,
      MAX(pessoas_encontradas) as pessoas_encontradas,
      MAX(obitos) as obitos
    FROM (
      SELECT
        numero_operacao,
        dia_operacao,
        SUM(salvamentos) as salvamentos,
        SUM(prevencoes) as prevencoes,
        SUM(agua_viva) as agua_viva,
        SUM(pessoas_encontradas) as pessoas_encontradas,
        SUM(obitos) as obitos
      FROM historico_operacoes_diario
      WHERE numero_operacao IN (7, 8, 9) ${litoral && litoral !== 'Todos' ? ' AND litoral = ?' : ''}
      GROUP BY numero_operacao, dia_operacao
    ) AS sub
    GROUP BY numero_operacao
    ORDER BY numero_operacao ASC
  `, ...(litoral && litoral !== 'Todos' ? [litoral] : []))).map(r => ({
    numero_operacao: r.numero_operacao,
    salvamentos: Number(r.salvamentos) || 0,
    prevencoes: Number(r.prevencoes) || 0,
    agua_viva: Number(r.agua_viva) || 0,
    pessoas_encontradas: Number(r.pessoas_encontradas) || 0,
    obitos: Number(r.obitos) || 0
  }));

  // 8. Dados Geoespaciais: Guaritas Ativas (com coordenadas GPS) cruzadas com Salvamentos do filtro atual
  const salvByGuaritaRows = await queryAll(`
    SELECT
      UPPER(TRIM(s.codigo_guarita)) as codigo,
      COUNT(*) as salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
      SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
      SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY UPPER(TRIM(s.codigo_guarita))
  `, ...salvParams);

  const mapSalvGuarita = new Map();
  salvByGuaritaRows.forEach(r => mapSalvGuarita.set(r.codigo, {
    salvamentos: Number(r.salvamentos) || 0,
    motoaquatica: Number(r.motoaquatica) || 0,
    helicoptero: Number(r.helicoptero) || 0,
    quadriciclo: Number(r.quadriciclo) || 0
  }));

  const gConds = ['g.ativa = 1', 'g.latitude IS NOT NULL', 'g.longitude IS NOT NULL'];
  const gParams = [];
  if (litoral && litoral !== 'Todos') {
    gConds.push('b.litoral = ?');
    gParams.push(litoral);
  }
  if (bbm && bbm !== 'Todos') {
    gConds.push('b.bbm = ?');
    gParams.push(bbm);
  }

  const guaritasAtivasRows = await queryAll(`
    SELECT
      g.id,
      g.codigo,
      g.latitude,
      g.longitude,
      b.nome as praia,
      b.cidade,
      b.bbm,
      b.litoral
    FROM guaritas g
    JOIN balnearios b ON b.id = g.balneario_id
    WHERE ${gConds.join(' AND ')}
    ORDER BY g.codigo ASC
  `, ...gParams);

  const mapaGuaritas = guaritasAtivasRows.map(g => {
    const stats = mapSalvGuarita.get(g.codigo.toUpperCase()) || {};
    return {
      id: g.id,
      codigo: g.codigo,
      lat: Number(g.latitude),
      lng: Number(g.longitude),
      praia: g.praia,
      cidade: g.cidade,
      bbm: g.bbm,
      litoral: g.litoral,
      salvamentos: stats.salvamentos || 0,
      motoaquatica: stats.motoaquatica || 0,
      helicoptero: stats.helicoptero || 0,
      quadriciclo: stats.quadriciclo || 0
    };
  });

  const resumoGuaritasRaw = (await queryGet(`
    SELECT
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL THEN 1 ELSE 0 END) as ativas_total,
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL AND b.litoral = 'Norte' THEN 1 ELSE 0 END) as ativas_norte,
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL AND b.litoral = 'Sul' THEN 1 ELSE 0 END) as ativas_sul,
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL AND b.litoral = 'AI' THEN 1 ELSE 0 END) as ativas_ai,
      SUM(CASE WHEN g.ativa = 0 OR g.latitude IS NULL THEN 1 ELSE 0 END) as inativas_total
    FROM guaritas g
    JOIN balnearios b ON b.id = g.balneario_id
  `)) || {};

  const resumoGuaritas = {
    ativas_total: Number(resumoGuaritasRaw.ativas_total) || 0,
    ativas_norte: Number(resumoGuaritasRaw.ativas_norte) || 0,
    ativas_sul: Number(resumoGuaritasRaw.ativas_sul) || 0,
    ativas_ai: Number(resumoGuaritasRaw.ativas_ai) || 0,
    inativas_total: Number(resumoGuaritasRaw.inativas_total) || 0
  };

  return {
    filtro_aplicado: {
      operacao: isTodasOps ? 'todas' : (op ? op.numero_operacao : null),
      operacao_nome: isTodasOps ? 'Todas as Operações' : (op ? op.nome : ''),
      temporada,
      litoral,
      bbm,
      data_inicio: data_inicio || null,
      data_fim: data_fim || null
    },
    kpis: {
      salvamentos_total: totalSalv,
      prevencoes: Number(kpiInd.prevencoes) || 0,
      agua_viva: Number(kpiInd.agua_viva) || 0,
      pessoas_encontradas: Number(kpiInd.pessoas_encontradas) || 0,
      obitos: (Number(kpiSalv.obitos_salv) || 0) + (Number(kpiInd.obitos_mar) || 0) + (Number(kpiInd.obitos_ai) || 0),
      media_idade: mediaIdadeVal,
      total_atuacoes_gv: totalAtuacoesGv,
      media_gvs_por_salvamento: totalSalv ? Number((totalAtuacoesGv / totalSalv).toFixed(2)) : 0,
      equipamentos: {
        motoaquatica: totalMoto,
        helicoptero: totalHeli,
        quadriciclo: totalQuad,
        sem_apoio_motorizado: Math.max(0, totalSalv - Math.min(totalSalv, totalMoto + totalHeli + totalQuad)),
        moto_pct: totalSalv ? Number(((totalMoto / totalSalv) * 100).toFixed(1)) : 0,
        helicoptero_pct: totalSalv ? Number(((totalHeli / totalSalv) * 100).toFixed(1)) : 0,
        quadriciclo_pct: totalSalv ? Number(((totalQuad / totalSalv) * 100).toFixed(1)) : 0
      },
      comparativo_anterior: comparativoAnterior
    },
    comparativo_operacoes: comparativoOperacoes,
    resumo_operacoes: resumoTotaisOperacoes,
    serie_temporal: serieTemporal,
    bandeiras,
    equipamentos_litoral: equipamentosPorLitoral,
    ranking_praias: rankingPraias,
    ranking_guaritas: rankingGuaritas,
    ranking_bbm: rankingBbm,
    distribuicao_horaria: distribuicaoHoraria,
    ventos,
    perfil_faixa_etaria: perfilFaixaEtaria,
    graus_afogamento: grausAfogamento,
    top_ufs: topUfs,
    mapa_guaritas: mapaGuaritas,
    resumo_guaritas: resumoGuaritas
  };
}

module.exports = { getAnalyticsDashboard };
