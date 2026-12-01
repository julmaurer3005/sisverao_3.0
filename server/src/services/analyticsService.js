const { db } = require('../db/connection');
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

function getAnalyticsDashboard(filters = {}) {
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
    op = db.prepare('SELECT * FROM operacoes WHERE numero_operacao = ? OR id = ? LIMIT 1').get(operacao, operacao);
  }
  if (!op && !isTodasOps) {
    op = db.prepare('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1').get();
  }
  if (!op && !isTodasOps) {
    op = db.prepare('SELECT * FROM operacoes ORDER BY numero_operacao DESC LIMIT 1').get();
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
  const kpiSalv = db.prepare(`
    SELECT
      COUNT(*) as total_salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica,
      SUM(CASE WHEN s.usou_helicoptero = 1 THEN 1 ELSE 0 END) as helicoptero,
      SUM(CASE WHEN s.usou_quadriciclo = 1 THEN 1 ELSE 0 END) as quadriciclo,
      SUM(CASE WHEN s.tipo_salvamento LIKE '%MORTE%' THEN 1 ELSE 0 END) as obitos_salv,
      ROUND(AVG(CASE WHEN s.vitima_idade IS NOT NULL AND s.vitima_idade > 0 THEN s.vitima_idade END), 1) as media_idade
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
  `).get(...salvParams) || {};

  const kpiInd = db.prepare(`
    SELECT
      COALESCE(SUM(i.prevencoes), 0) as prevencoes,
      COALESCE(SUM(i.agua_viva), 0) as agua_viva,
      COALESCE(SUM(i.pessoas_encontradas), 0) as pessoas_encontradas,
      COALESCE(SUM(i.obitos_mar), 0) as obitos_mar,
      COALESCE(SUM(i.obitos_aguas_internas), 0) as obitos_ai
    FROM indicadores_diarios i
    JOIN balnearios b ON b.id = i.balneario_id
    ${indWhere}
  `).get(...indParams) || {};

  const gvStats = db.prepare(`
    SELECT COUNT(sgv.id) as total_atuacoes
    FROM salvamento_guarda_vidas sgv
    JOIN salvamentos s ON s.id = sgv.salvamento_id
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
  `).get(...salvParams) || {};

  const totalSalv = kpiSalv.total_salvamentos || 0;
  const totalMoto = kpiSalv.motoaquatica || 0;
  const totalHeli = kpiSalv.helicoptero || 0;
  const totalQuad = kpiSalv.quadriciclo || 0;
  const totalAtuacoesGv = gvStats.total_atuacoes || 0;

  // Variação % comparada à operação imediatamente anterior (mesmos filtros de litoral/bbm)
  let comparativoAnterior = null;
  if (!isTodasOps && op && op.numero_operacao > 7) {
    const prevOp = db.prepare('SELECT id, numero_operacao FROM operacoes WHERE numero_operacao = ? LIMIT 1').get(op.numero_operacao - 1);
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
      const pSalv = db.prepare(`
        SELECT COUNT(*) as total, SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as moto
        FROM salvamentos s JOIN balnearios b ON b.id = s.balneario_id
        WHERE ${prevSalvConds.join(' AND ')}
      `).get(...prevSalvParams) || {};
      const pInd = db.prepare(`
        SELECT COALESCE(SUM(i.prevencoes), 0) as prevencoes, COALESCE(SUM(i.agua_viva), 0) as agua_viva, COALESCE(SUM(i.pessoas_encontradas), 0) as pessoas
        FROM indicadores_diarios i JOIN balnearios b ON b.id = i.balneario_id
        WHERE ${prevIndConds.join(' AND ')}
      `).get(...prevIndParams) || {};

      comparativoAnterior = {
        numero_operacao: prevOp.numero_operacao,
        salvamentos_anterior: pSalv.total || 0,
        delta_salvamentos_pct: calcDeltaPct(totalSalv, pSalv.total || 0),
        delta_prevencoes_pct: calcDeltaPct(kpiInd.prevencoes || 0, pInd.prevencoes || 0),
        delta_agua_viva_pct: calcDeltaPct(kpiInd.agua_viva || 0, pInd.agua_viva || 0),
        delta_pessoas_pct: calcDeltaPct(kpiInd.pessoas_encontradas || 0, pInd.pessoas || 0)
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
  const histRows = db.prepare(`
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
  `).all(...histParams);

  // Calcula curva acumulada da 10ª Operação (se houver registros na Alta Temporada)
  const op10 = db.prepare('SELECT * FROM operacoes WHERE numero_operacao = 10 LIMIT 1').get();
  const op10DailyMap = new Map();
  let op10MaxDia = 0;
  if (op10 && op10.data_inicio_alta) {
    const startAlta = op10.data_inicio_alta;
    const endAlta = op10.data_fim_alta || '2027-02-28';
    const litFilterSalv = litoral && litoral !== 'Todos' ? ' AND b.litoral = ?' : '';
    const litParams10 = litoral && litoral !== 'Todos' ? [op10.id, startAlta, endAlta, litoral] : [op10.id, startAlta, endAlta];

    const s10Rows = db.prepare(`
      SELECT s.data_ocorrencia as dt, COUNT(*) as qtd
      FROM salvamentos s JOIN balnearios b ON b.id = s.balneario_id
      WHERE s.operacao_id = ? AND s.data_ocorrencia >= ? AND s.data_ocorrencia <= ? ${litFilterSalv}
      GROUP BY s.data_ocorrencia
    `).all(...litParams10);

    const i10Rows = db.prepare(`
      SELECT i.data_referencia as dt, SUM(i.prevencoes) as prev, SUM(i.agua_viva) as av, SUM(i.pessoas_encontradas) as pe
      FROM indicadores_diarios i JOIN balnearios b ON b.id = i.balneario_id
      WHERE i.operacao_id = ? AND i.data_referencia >= ? AND i.data_referencia <= ? ${litFilterSalv}
      GROUP BY i.data_referencia
    `).all(...litParams10);

    const dInicioAlta = new Date(startAlta + 'T00:00:00');
    const addDay = (dt, patch) => {
      const dAt = new Date(dt + 'T00:00:00');
      const dia = Math.round((dAt - dInicioAlta) / 86400000) + 1;
      if (dia >= 1 && dia <= 90) {
        if (dia > op10MaxDia) op10MaxDia = dia;
        const cur = op10DailyMap.get(dia) || { salv: 0, prev: 0, av: 0, pe: 0 };
        op10DailyMap.set(dia, {
          salv: cur.salv + (patch.salv || 0),
          prev: cur.prev + (patch.prev || 0),
          av: cur.av + (patch.av || 0),
          pe: cur.pe + (patch.pe || 0)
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
    entry[`op${r.numero_operacao}_salv`] = r.salvamentos || 0;
    entry[`op${r.numero_operacao}_prev`] = r.prevencoes || 0;
    entry[`op${r.numero_operacao}_av`] = r.agua_viva || 0;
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
  const dailySalv = db.prepare(`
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
  `).all(...salvParams);

  const dailyInd = db.prepare(`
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
  `).all(...indParams);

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
    item.salvamentos = r.salvamentos || 0;
    item.motoaquatica = r.motoaquatica || 0;
    item.helicoptero = r.helicoptero || 0;
    item.quadriciclo = r.quadriciclo || 0;
  });
  dailyInd.forEach(r => {
    const item = ensureDate(r.data);
    item.prevencoes = r.prevencoes || 0;
    item.agua_viva = r.agua_viva || 0;
    item.pessoas_encontradas = r.pessoas_encontradas || 0;
  });
  const serieTemporal = Array.from(temporalMap.values()).sort((a, b) => a.data.localeCompare(b.data));

  // 4. Equipamentos Empregados & Cruzamento por Bandeira / Litoral
  const bandeiras = db.prepare(`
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
  `).all(...salvParams);

  const equipamentosPorLitoral = db.prepare(`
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
  `).all(...salvParams);

  // 5. Rankings de Criticidade (Top 10 Praias, Top 10 Guaritas, BBMs)
  const rankingPraias = db.prepare(`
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
    GROUP BY b.id
    ORDER BY salvamentos DESC
    LIMIT 10
  `).all(...salvParams);

  const rankingGuaritas = db.prepare(`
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
    GROUP BY s.codigo_guarita, b.id
    HAVING UPPER(TRIM(s.codigo_guarita)) NOT IN ('', 'S/N', 'NAO INFORMADO', 'NÃO INFORMADO')
    ORDER BY salvamentos DESC
    LIMIT 10
  `).all(...salvParams);

  const rankingBbm = db.prepare(`
    SELECT
      b.bbm,
      COUNT(*) as salvamentos
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY b.bbm
    ORDER BY salvamentos DESC
  `).all(...salvParams);

  // 6. Distribuição Horária (08h às 20h) e Direção do Vento
  const horaRows = db.prepare(`
    SELECT
      CAST(substr(s.hora_ocorrencia, 1, 2) AS INTEGER) as hora_num,
      COUNT(*) as salvamentos,
      SUM(CASE WHEN s.usou_motoaquatica = 1 THEN 1 ELSE 0 END) as motoaquatica
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY hora_num
    ORDER BY hora_num ASC
  `).all(...salvParams);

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

  const ventos = db.prepare(`
    SELECT
      COALESCE(NULLIF(TRIM(s.vento_direcao), ''), 'Não Informado') as direcao,
      COUNT(*) as quantidade
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY direcao
    ORDER BY quantidade DESC
  `).all(...salvParams);

  // 7. Perfil Demográfico (Faixa Etária x Sexo) e Graus de Afogamento
  const idadeSexoRows = db.prepare(`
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
  `).all(...salvParams);

  const faixasOrdem = ['00-12 (Criança)', '13-17 (Adolesc.)', '18-29 (Jovem)', '30-45 (Adulto)', '46+ anos', 'Não Inf.'];
  const perfilFaixaEtaria = faixasOrdem.map(faixa => {
    const m = idadeSexoRows.find(r => r.faixa === faixa && r.sexo === 'M')?.total || 0;
    const f = idadeSexoRows.find(r => r.faixa === faixa && r.sexo === 'F')?.total || 0;
    const ni = idadeSexoRows.find(r => r.faixa === faixa && r.sexo !== 'M' && r.sexo !== 'F')?.total || 0;
    return { faixa, masculino: m, feminino: f, outros: ni, total: m + f + ni };
  }).filter(x => x.total > 0 || x.faixa !== 'Não Inf.');

  const grausAfogamento = db.prepare(`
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
  `).all(...salvParams);

  const topUfs = db.prepare(`
    SELECT
      COALESCE(NULLIF(UPPER(TRIM(s.vitima_uf)), ''), 'N/I') as uf,
      COUNT(*) as total
    FROM salvamentos s
    JOIN balnearios b ON b.id = s.balneario_id
    ${salvWhere}
    GROUP BY uf
    ORDER BY total DESC
    LIMIT 8
  `).all(...salvParams);

  const resumoTotaisOperacoes = db.prepare(`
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
    )
    GROUP BY numero_operacao
    ORDER BY numero_operacao ASC
  `).all(...(litoral && litoral !== 'Todos' ? [litoral] : []));

  // 8. Dados Geoespaciais: Guaritas Ativas (com coordenadas GPS) cruzadas com Salvamentos do filtro atual
  const salvByGuaritaRows = db.prepare(`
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
  `).all(...salvParams);

  const mapSalvGuarita = new Map();
  salvByGuaritaRows.forEach(r => mapSalvGuarita.set(r.codigo, r));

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

  const guaritasAtivasRows = db.prepare(`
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
  `).all(...gParams);

  const mapaGuaritas = guaritasAtivasRows.map(g => {
    const stats = mapSalvGuarita.get(g.codigo.toUpperCase()) || {};
    return {
      id: g.id,
      codigo: g.codigo,
      lat: g.latitude,
      lng: g.longitude,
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

  const resumoGuaritas = db.prepare(`
    SELECT
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL THEN 1 ELSE 0 END) as ativas_total,
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL AND b.litoral = 'Norte' THEN 1 ELSE 0 END) as ativas_norte,
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL AND b.litoral = 'Sul' THEN 1 ELSE 0 END) as ativas_sul,
      SUM(CASE WHEN g.ativa = 1 AND g.latitude IS NOT NULL AND b.litoral = 'AI' THEN 1 ELSE 0 END) as ativas_ai,
      SUM(CASE WHEN g.ativa = 0 OR g.latitude IS NULL THEN 1 ELSE 0 END) as inativas_total
    FROM guaritas g
    JOIN balnearios b ON b.id = g.balneario_id
  `).get() || {};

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
      prevencoes: kpiInd.prevencoes || 0,
      agua_viva: kpiInd.agua_viva || 0,
      pessoas_encontradas: kpiInd.pessoas_encontradas || 0,
      obitos: (kpiSalv.obitos_salv || 0) + (kpiInd.obitos_mar || 0) + (kpiInd.obitos_ai || 0),
      media_idade: kpiSalv.media_idade || 0,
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
