const { queryAll, queryGet } = require('../db/connection');
const { getPhaseDateBounds } = require('./phaseHelper');

/**
 * Retorna os dados completos para a geração dos 3 modelos de cartazes oficiais do Resumo Diário:
 * 1. Consolidado Geral Oficial (Dia + Acumulado + Comparativo + Óbitos) [Verde, Dourado, Azul]
 * 2. Águas Internas Acumulado da Operação (13 BBMs) [Dourado]
 * 3. Águas Internas Atendimentos do Dia (13 BBMs) [Verde]
 */
async function getResumoDiarioCompleto(operacaoId, dataRef, temporada) {
  const op = (operacaoId ? await queryGet('SELECT * FROM operacoes WHERE id = ? LIMIT 1', operacaoId) : null) ||
             await queryGet('SELECT * FROM operacoes WHERE ativa = 1 LIMIT 1');

  const dataAtual = dataRef || new Date().toISOString().split('T')[0];

  // 1. Catálogo fixo de balneários do Litoral Norte e Sul na ordem exata da planilha oficial
  const norteNomes = [
    'TORRES', 'ARROIO DO SAL', 'CAPÃO NOVO', 'CAPÃO DA CANOA', 'XANGRI-LÁ',
    'IMBÉ NORTE', 'IMBÉ SUL', 'TRAMANDAÍ', 'NOVA TRAMANDAÍ', 'CIDREIRA', 'BALNEÁRIO PINHAL', 'QUINTÃO'
  ];

  const sulNomes = [
    'TAVARES', 'SÃO JOSÉ DO NORTE', 'CASSINO', 'HERMENEGILDO', 'BARRA DO CHUÍ'
  ];

  // 2. Busca todos os balneários
  const balnearios = await queryAll('SELECT * FROM balnearios ORDER BY ordem_exibicao ASC');
  const balnMap = new Map();
  balnearios.forEach(b => balnMap.set(b.id, b));

  // 3. Indicadores do Dia (salvamentos + prevenções + água-viva + pessoas encontradas + óbitos)
  const indDiaRows = await queryAll(`
    SELECT 
      i.balneario_id,
      b.nome as balneario_nome,
      b.cidade as municipio,
      b.bbm,
      b.litoral,
      i.prevencoes,
      i.agua_viva,
      i.pessoas_encontradas,
      i.obitos_mar,
      i.obitos_aguas_internas
    FROM indicadores_diarios i
    JOIN balnearios b ON b.id = i.balneario_id
    WHERE i.operacao_id = ? AND i.data_referencia = ?
  `, op.id, dataAtual);

  const mapIndDia = new Map();
  indDiaRows.forEach(r => mapIndDia.set(r.balneario_id, r));

  // Critério SQL (PostgreSQL + SQLite) para identificar ocorrências de óbito em salvamentos
  const isObitoSql = (col = 'tipo_salvamento') =>
    `(UPPER(COALESCE(${col}, '')) LIKE '%MORTE%' OR UPPER(COALESCE(${col}, '')) LIKE '%ÓBITO%' OR UPPER(COALESCE(${col}, '')) LIKE '%OBITO%')`;

  // Salvamentos e Óbitos do Dia agrupados por balneario (óbitos não contam como salvamentos)
  const salvDiaRows = await queryAll(`
    SELECT
      balneario_id,
      SUM(CASE WHEN NOT ${isObitoSql('tipo_salvamento')} THEN 1 ELSE 0 END) as salv_qtd,
      SUM(CASE WHEN ${isObitoSql('tipo_salvamento')} THEN 1 ELSE 0 END) as obito_qtd
    FROM salvamentos
    WHERE operacao_id = ? AND data_ocorrencia = ?
    GROUP BY balneario_id
  `, op.id, dataAtual);

  const mapSalvDia = new Map();
  const mapObitoSalvDia = new Map();
  salvDiaRows.forEach(r => {
    mapSalvDia.set(r.balneario_id, Number(r.salv_qtd) || 0);
    mapObitoSalvDia.set(r.balneario_id, Number(r.obito_qtd) || 0);
  });

  // 4. Indicadores Acumulados até a Data de Referência (respeitando o recorte da fase)
  const phaseBounds = getPhaseDateBounds(op, temporada);
  let dateStartClause = '';
  const paramsIndAcum = [op.id];
  const paramsSalvAcum = [op.id];

  let indAcumRows;
  let salvAcumRows;

  if (phaseBounds) {
    const effectiveEnd = dataAtual < phaseBounds.end ? dataAtual : phaseBounds.end;
    dateStartClause = ' AND i.data_referencia >= ? AND i.data_referencia <= ? ';
    paramsIndAcum.push(phaseBounds.start, effectiveEnd);

    const salvDateClause = ' AND data_ocorrencia >= ? AND data_ocorrencia <= ? ';
    paramsSalvAcum.push(phaseBounds.start, effectiveEnd);

    indAcumRows = await queryAll(`
      SELECT 
        i.balneario_id,
        SUM(i.prevencoes) as total_prev,
        SUM(i.agua_viva) as total_av,
        SUM(i.pessoas_encontradas) as total_pe,
        SUM(i.obitos_mar) as total_ob_mar,
        SUM(i.obitos_aguas_internas) as total_ob_ai
      FROM indicadores_diarios i
      JOIN balnearios b ON b.id = i.balneario_id
      WHERE i.operacao_id = ? ${dateStartClause}
      GROUP BY i.balneario_id
    `, ...paramsIndAcum);

    salvAcumRows = await queryAll(`
      SELECT
        balneario_id,
        SUM(CASE WHEN NOT ${isObitoSql('tipo_salvamento')} THEN 1 ELSE 0 END) as salv_qtd,
        SUM(CASE WHEN ${isObitoSql('tipo_salvamento')} THEN 1 ELSE 0 END) as obito_qtd
      FROM salvamentos
      WHERE operacao_id = ? ${salvDateClause}
      GROUP BY balneario_id
    `, ...paramsSalvAcum);
  } else {
    indAcumRows = await queryAll(`
      SELECT 
        i.balneario_id,
        SUM(i.prevencoes) as total_prev,
        SUM(i.agua_viva) as total_av,
        SUM(i.pessoas_encontradas) as total_pe,
        SUM(i.obitos_mar) as total_ob_mar,
        SUM(i.obitos_aguas_internas) as total_ob_ai
      FROM indicadores_diarios i
      JOIN balnearios b ON b.id = i.balneario_id
      WHERE i.operacao_id = ? AND i.data_referencia <= ?
      GROUP BY i.balneario_id
    `, op.id, dataAtual);

    salvAcumRows = await queryAll(`
      SELECT
        balneario_id,
        SUM(CASE WHEN NOT ${isObitoSql('tipo_salvamento')} THEN 1 ELSE 0 END) as salv_qtd,
        SUM(CASE WHEN ${isObitoSql('tipo_salvamento')} THEN 1 ELSE 0 END) as obito_qtd
      FROM salvamentos
      WHERE operacao_id = ? AND data_ocorrencia <= ?
      GROUP BY balneario_id
    `, op.id, dataAtual);
  }

  const mapIndAcum = new Map();
  indAcumRows.forEach(r => mapIndAcum.set(r.balneario_id, {
    ...r,
    total_prev: Number(r.total_prev) || 0,
    total_av: Number(r.total_av) || 0,
    total_pe: Number(r.total_pe) || 0,
    total_ob_mar: Number(r.total_ob_mar) || 0,
    total_ob_ai: Number(r.total_ob_ai) || 0
  }));

  const mapSalvAcum = new Map();
  const mapObitoSalvAcum = new Map();
  salvAcumRows.forEach(r => {
    mapSalvAcum.set(r.balneario_id, Number(r.salv_qtd) || 0);
    mapObitoSalvAcum.set(r.balneario_id, Number(r.obito_qtd) || 0);
  });

  // --- MONTAGEM DO CARD 1: CONSOLIDADO GERAL (Litoral Norte + Sul + AI) ---
  const CANONICAL_PRAIAS = {
    'TORRES': 3,
    'ARROIO DO SAL': 14,
    'CAPÃO NOVO': 6,
    'CAPÃO DA CANOA': 5,
    'XANGRI-LÁ': 8,
    'IMBÉ NORTE': 18,
    'IMBÉ SUL': 4,
    'TRAMANDAÍ': 13,
    'NOVA TRAMANDAÍ': 7,
    'CIDREIRA': 9,
    'BALNEÁRIO PINHAL': 20,
    'QUINTÃO': 17,
    'TAVARES': 23,
    'SÃO JOSÉ DO NORTE': 25,
    'CASSINO': 2,
    'HERMENEGILDO': 12,
    'BARRA DO CHUÍ': 15
  };

  const montaLinhaLitoral = (nome, isAcumulado) => {
    const nomeNorm = (nome || '').toUpperCase().trim();
    let bId = CANONICAL_PRAIAS[nomeNorm];

    if (!bId) {
      const b = balnearios.find(item => {
        const bNome = (item.nome || '').toUpperCase().trim();
        const bCid = (item.cidade || '').toUpperCase().trim();
        if (item.litoral !== 'Norte' && item.litoral !== 'Sul') return false;
        if (bNome === nomeNorm) return true;
        if (nomeNorm === 'SÃO JOSÉ DO NORTE' && (bNome === 'MAR GROSSO' || bCid === 'SÃO JOSÉ DO NORTE')) return true;
        return false;
      });
      bId = b ? b.id : null;
    }

    if (isAcumulado) {
      const acum = bId ? mapIndAcum.get(bId) : null;
      const salv = bId ? (mapSalvAcum.get(bId) || 0) : 0;
      const indObitos = acum ? ((acum.total_ob_mar || 0) + (acum.total_ob_ai || 0)) : 0;
      const salvObitos = bId ? (mapObitoSalvAcum.get(bId) || 0) : 0;
      return {
        balneario: nome,
        salvamentos: salv,
        prevencoes: acum ? acum.total_prev : 0,
        pessoas_encontradas: acum ? acum.total_pe : 0,
        agua_viva: acum ? acum.total_av : 0,
        obitos: Math.max(indObitos, salvObitos)
      };
    } else {
      const dia = bId ? mapIndDia.get(bId) : null;
      const salv = bId ? (mapSalvDia.get(bId) || 0) : 0;
      const indObitos = dia ? ((dia.obitos_mar || 0) + (dia.obitos_aguas_internas || 0)) : 0;
      const salvObitos = bId ? (mapObitoSalvDia.get(bId) || 0) : 0;
      return {
        balneario: nome,
        salvamentos: salv,
        prevencoes: dia ? dia.prevencoes : 0,
        pessoas_encontradas: dia ? dia.pessoas_encontradas : 0,
        agua_viva: dia ? dia.agua_viva : 0,
        obitos: Math.max(indObitos, salvObitos)
      };
    }
  };

  const diaNorte = norteNomes.map(n => montaLinhaLitoral(n, false));
  const diaSul = sulNomes.map(n => montaLinhaLitoral(n, false));
  const acumNorte = norteNomes.map(n => montaLinhaLitoral(n, true));
  const acumSul = sulNomes.map(n => montaLinhaLitoral(n, true));

  // Somatórios de Litoral Norte (Dia)
  const totDiaNorte = diaNorte.reduce((acc, r) => ({
    salvamentos: acc.salvamentos + r.salvamentos,
    prevencoes: acc.prevencoes + r.prevencoes,
    pessoas_encontradas: acc.pessoas_encontradas + r.pessoas_encontradas,
    agua_viva: acc.agua_viva + r.agua_viva,
    obitos: acc.obitos + r.obitos
  }), { salvamentos: 0, prevencoes: 0, pessoas_encontradas: 0, agua_viva: 0, obitos: 0 });

  // Somatórios de Litoral Sul (Dia)
  const totDiaSul = diaSul.reduce((acc, r) => ({
    salvamentos: acc.salvamentos + r.salvamentos,
    prevencoes: acc.prevencoes + r.prevencoes,
    pessoas_encontradas: acc.pessoas_encontradas + r.pessoas_encontradas,
    agua_viva: acc.agua_viva + r.agua_viva,
    obitos: acc.obitos + r.obitos
  }), { salvamentos: 0, prevencoes: 0, pessoas_encontradas: 0, agua_viva: 0, obitos: 0 });

  // Somatórios de Litoral Norte (Acumulado)
  const totAcumNorte = acumNorte.reduce((acc, r) => ({
    salvamentos: acc.salvamentos + r.salvamentos,
    prevencoes: acc.prevencoes + r.prevencoes,
    pessoas_encontradas: acc.pessoas_encontradas + r.pessoas_encontradas,
    agua_viva: acc.agua_viva + r.agua_viva,
    obitos: acc.obitos + r.obitos
  }), { salvamentos: 0, prevencoes: 0, pessoas_encontradas: 0, agua_viva: 0, obitos: 0 });

  // Somatórios de Litoral Sul (Acumulado)
  const totAcumSul = acumSul.reduce((acc, r) => ({
    salvamentos: acc.salvamentos + r.salvamentos,
    prevencoes: acc.prevencoes + r.prevencoes,
    pessoas_encontradas: acc.pessoas_encontradas + r.pessoas_encontradas,
    agua_viva: acc.agua_viva + r.agua_viva,
    obitos: acc.obitos + r.obitos
  }), { salvamentos: 0, prevencoes: 0, pessoas_encontradas: 0, agua_viva: 0, obitos: 0 });

  // --- MONTAGEM DOS CARDS 2 E 3: ÁGUAS INTERNAS (13 BBMs) ---
  const getBbmNum = (bbmStr) => {
    const m = (bbmStr || '').match(/\d+/);
    return m ? parseInt(m[0], 10) : 999;
  };

  const aiBalnearios = balnearios
    .filter(b => b.litoral === 'AI' && b.ativo !== 0)

    .map(b => ({
      ...b,
      bbmNum: getBbmNum(b.bbm),
      bbm: `${getBbmNum(b.bbm)}º BBM`
    }))
    .sort((a, b) => {
      if (a.bbmNum !== b.bbmNum) return a.bbmNum - b.bbmNum;
      const cidComp = (a.cidade || '').localeCompare(b.cidade || '', 'pt-BR');
      if (cidComp !== 0) return cidComp;
      return (a.nome || '').localeCompare(b.nome || '', 'pt-BR');
    });

  const listaAIDia = aiBalnearios.map(b => {
    const dia = mapIndDia.get(b.id);
    const salv = mapSalvDia.get(b.id) || 0;
    const indObitos = dia ? ((dia.obitos_mar || 0) + (dia.obitos_aguas_internas || 0)) : 0;
    const salvObitos = mapObitoSalvDia.get(b.id) || 0;
    return {
      id: b.id,
      bbm: b.bbm,
      municipio: b.cidade,
      balneario: b.nome,
      salvamentos: salv,
      prevencoes: dia ? dia.prevencoes : 0,
      pessoas_encontradas: dia ? dia.pessoas_encontradas : 0,
      obitos: Math.max(indObitos, salvObitos)
    };
  });

  const listaAIAcum = aiBalnearios.map(b => {
    const acum = mapIndAcum.get(b.id);
    const salv = mapSalvAcum.get(b.id) || 0;
    const indObitos = acum ? ((acum.total_ob_mar || 0) + (acum.total_ob_ai || 0)) : 0;
    const salvObitos = mapObitoSalvAcum.get(b.id) || 0;
    return {
      id: b.id,
      bbm: b.bbm,
      municipio: b.cidade,
      balneario: b.nome,
      salvamentos: salv,
      prevencoes: acum ? acum.total_prev : 0,
      pessoas_encontradas: acum ? acum.total_pe : 0,
      obitos: Math.max(indObitos, salvObitos)
    };
  });

  const totDiaAI = listaAIDia.reduce((acc, r) => ({
    salvamentos: acc.salvamentos + r.salvamentos,
    prevencoes: acc.prevencoes + r.prevencoes,
    pessoas_encontradas: acc.pessoas_encontradas + r.pessoas_encontradas,
    agua_viva: 0,
    obitos: acc.obitos + r.obitos
  }), { salvamentos: 0, prevencoes: 0, pessoas_encontradas: 0, agua_viva: 0, obitos: 0 });

  const totAcumAI = listaAIAcum.reduce((acc, r) => ({
    salvamentos: acc.salvamentos + r.salvamentos,
    prevencoes: acc.prevencoes + r.prevencoes,
    pessoas_encontradas: acc.pessoas_encontradas + r.pessoas_encontradas,
    agua_viva: 0,
    obitos: acc.obitos + r.obitos
  }), { salvamentos: 0, prevencoes: 0, pessoas_encontradas: 0, agua_viva: 0, obitos: 0 });

  const totalDiaGeral = {
    salvamentos: totDiaNorte.salvamentos + totDiaSul.salvamentos + totDiaAI.salvamentos,
    prevencoes: totDiaNorte.prevencoes + totDiaSul.prevencoes + totDiaAI.prevencoes,
    pessoas_encontradas: totDiaNorte.pessoas_encontradas + totDiaSul.pessoas_encontradas + totDiaAI.pessoas_encontradas,
    agua_viva: totDiaNorte.agua_viva + totDiaSul.agua_viva,
    obitos: totDiaNorte.obitos + totDiaSul.obitos + totDiaAI.obitos
  };

  const totalAcumGeral = {
    salvamentos: totAcumNorte.salvamentos + totAcumSul.salvamentos + totAcumAI.salvamentos,
    prevencoes: totAcumNorte.prevencoes + totAcumSul.prevencoes + totAcumAI.prevencoes,
    pessoas_encontradas: totAcumNorte.pessoas_encontradas + totAcumSul.pessoas_encontradas + totAcumAI.pessoas_encontradas,
    agua_viva: totAcumNorte.agua_viva + totAcumSul.agua_viva,
    obitos: totAcumNorte.obitos + totAcumSul.obitos + totAcumAI.obitos
  };

  // Comparativo acumulado entre operações: 7ª, 8ª, 9ª e a operação atual (ex: 10ª)
  // Regra de negócio: O histórico (7ª, 8ª e 9ª) contém exclusivamente dados de ALTA TEMPORADA.
  // Portanto, o comparativo só entra em vigor a partir do 1º dia da Alta Temporada (data_inicio_alta)
  // até o encerramento da Alta Temporada (data_fim_alta), ficando em branco antes/fora desse período.
  const inicioAlta = op.data_inicio_alta || op.data_inicio;
  const fimAlta = op.data_fim_alta || op.data_fim;
  const tempNorm = String(temporada || 'Total').trim().toLowerCase();
  const isFaseForaDaAlta = tempNorm === 'pre' || tempNorm === 'pré' || tempNorm === 'baixa';

  let diaAltaTemporada = null;
  const comparativoAtivo = Boolean(
    inicioAlta &&
    dataAtual >= inicioAlta &&
    (!fimAlta || dataAtual <= fimAlta) &&
    !isFaseForaDaAlta
  );

  if (comparativoAtivo) {
    try {
      const dInicioAlta = new Date(inicioAlta + 'T00:00:00');
      const dAtual = new Date(dataAtual + 'T00:00:00');
      const diffDias = Math.round((dAtual - dInicioAlta) / (1000 * 60 * 60 * 24)) + 1;
      diaAltaTemporada = diffDias >= 1 ? diffDias : null;
    } catch (_) {
      diaAltaTemporada = null;
    }
  }

  let compNorte, compSul, compAI;

  if (comparativoAtivo && diaAltaTemporada !== null) {
    // Busca os acumulados históricos para o N-ésimo dia da Alta Temporada
    // (Se passar do 90º dia registrado na tabela histórica, usa o teto do 90º dia)
    const diaBuscaHist = diaAltaTemporada > 90 ? 90 : diaAltaTemporada;
    const histDiarioRows = await queryAll(`
      SELECT dia_operacao, numero_operacao, litoral, salvamentos, obitos, prevencoes, pessoas_encontradas, agua_viva
      FROM historico_operacoes_diario
      WHERE dia_operacao = ?
    `, diaBuscaHist);

    const mapHistDiario = new Map();
    histDiarioRows.forEach(r => {
      mapHistDiario.set(`${r.numero_operacao}_${r.litoral}`, r);
    });

    const getHistVal = (numOp, lit, metric, fallbackVal = 0) => {
      const key = `${numOp}_${lit}`;
      if (mapHistDiario.has(key)) {
        return Number(mapHistDiario.get(key)[metric]) || 0;
      }
      return fallbackVal;
    };

    // Calcula o acumulado estrito da Alta Temporada da operação atual (de inicioAlta até dataAtual)
    // para não misturar ocorrências da Pré-Operação na 4ª coluna do comparativo
    const indAltaAtualRows = await queryAll(`
      SELECT
        b.litoral,
        SUM(i.prevencoes) as prev,
        SUM(i.agua_viva) as av,
        SUM(i.pessoas_encontradas) as pe,
        SUM(COALESCE(i.obitos_mar, 0) + COALESCE(i.obitos_aguas_internas, 0)) as ob
      FROM indicadores_diarios i
      JOIN balnearios b ON b.id = i.balneario_id
      WHERE i.operacao_id = ? AND i.data_referencia >= ? AND i.data_referencia <= ?
      GROUP BY b.litoral
    `, op.id, inicioAlta, dataAtual);

    const salvAltaAtualRows = await queryAll(`
      SELECT
        b.litoral,
        SUM(CASE WHEN NOT ${isObitoSql('s.tipo_salvamento')} THEN 1 ELSE 0 END) as salv_qtd,
        SUM(CASE WHEN ${isObitoSql('s.tipo_salvamento')} THEN 1 ELSE 0 END) as obito_qtd
      FROM salvamentos s
      JOIN balnearios b ON b.id = s.balneario_id
      WHERE s.operacao_id = ? AND s.data_ocorrencia >= ? AND s.data_ocorrencia <= ?
      GROUP BY b.litoral
    `, op.id, inicioAlta, dataAtual);

    const altaAtual = {
      Norte: { salv: 0, ob: 0, prev: 0, pe: 0, av: 0 },
      Sul: { salv: 0, ob: 0, prev: 0, pe: 0, av: 0 },
      AI: { salv: 0, ob: 0, prev: 0, pe: 0, av: 0 }
    };
    indAltaAtualRows.forEach(r => {
      if (altaAtual[r.litoral]) {
        altaAtual[r.litoral].prev = Number(r.prev) || 0;
        altaAtual[r.litoral].av = Number(r.av) || 0;
        altaAtual[r.litoral].pe = Number(r.pe) || 0;
        altaAtual[r.litoral].ob = Number(r.ob) || 0;
      }
    });
    salvAltaAtualRows.forEach(r => {
      if (altaAtual[r.litoral]) {
        altaAtual[r.litoral].salv = Number(r.salv_qtd) || 0;
        altaAtual[r.litoral].ob = Math.max(altaAtual[r.litoral].ob, Number(r.obito_qtd) || 0);
      }
    });

    compNorte = {
      salvamentos: [getHistVal(7, 'Norte', 'salvamentos', 0), getHistVal(8, 'Norte', 'salvamentos', 0), getHistVal(9, 'Norte', 'salvamentos', 0), altaAtual.Norte.salv],
      obitos: [getHistVal(7, 'Norte', 'obitos', 0), getHistVal(8, 'Norte', 'obitos', 0), getHistVal(9, 'Norte', 'obitos', 0), altaAtual.Norte.ob],
      prevencoes: [getHistVal(7, 'Norte', 'prevencoes', 0).toLocaleString('pt-BR'), getHistVal(8, 'Norte', 'prevencoes', 0).toLocaleString('pt-BR'), getHistVal(9, 'Norte', 'prevencoes', 0).toLocaleString('pt-BR'), altaAtual.Norte.prev.toLocaleString('pt-BR')],
      pessoas_encontradas: [getHistVal(7, 'Norte', 'pessoas_encontradas', 0), getHistVal(8, 'Norte', 'pessoas_encontradas', 0), getHistVal(9, 'Norte', 'pessoas_encontradas', 0), altaAtual.Norte.pe],
      agua_viva: [getHistVal(7, 'Norte', 'agua_viva', 0).toLocaleString('pt-BR'), getHistVal(8, 'Norte', 'agua_viva', 0).toLocaleString('pt-BR'), getHistVal(9, 'Norte', 'agua_viva', 0).toLocaleString('pt-BR'), altaAtual.Norte.av.toLocaleString('pt-BR')]
    };

    compSul = {
      salvamentos: [getHistVal(7, 'Sul', 'salvamentos', 0), getHistVal(8, 'Sul', 'salvamentos', 0), getHistVal(9, 'Sul', 'salvamentos', 0), altaAtual.Sul.salv],
      obitos: [getHistVal(7, 'Sul', 'obitos', 0), getHistVal(8, 'Sul', 'obitos', 0), getHistVal(9, 'Sul', 'obitos', 0), altaAtual.Sul.ob],
      prevencoes: [getHistVal(7, 'Sul', 'prevencoes', 0).toLocaleString('pt-BR'), getHistVal(8, 'Sul', 'prevencoes', 0).toLocaleString('pt-BR'), getHistVal(9, 'Sul', 'prevencoes', 0).toLocaleString('pt-BR'), altaAtual.Sul.prev.toLocaleString('pt-BR')],
      pessoas_encontradas: [getHistVal(7, 'Sul', 'pessoas_encontradas', 0), getHistVal(8, 'Sul', 'pessoas_encontradas', 0), getHistVal(9, 'Sul', 'pessoas_encontradas', 0), altaAtual.Sul.pe],
      agua_viva: [getHistVal(7, 'Sul', 'agua_viva', 0).toLocaleString('pt-BR'), getHistVal(8, 'Sul', 'agua_viva', 0).toLocaleString('pt-BR'), getHistVal(9, 'Sul', 'agua_viva', 0).toLocaleString('pt-BR'), altaAtual.Sul.av.toLocaleString('pt-BR')]
    };

    compAI = {
      salvamentos: [getHistVal(7, 'AI', 'salvamentos', 0), getHistVal(8, 'AI', 'salvamentos', 0), getHistVal(9, 'AI', 'salvamentos', 0), altaAtual.AI.salv],
      obitos: [getHistVal(7, 'AI', 'obitos', 0), getHistVal(8, 'AI', 'obitos', 0), getHistVal(9, 'AI', 'obitos', 0), altaAtual.AI.ob],
      prevencoes: [getHistVal(7, 'AI', 'prevencoes', 0).toLocaleString('pt-BR'), getHistVal(8, 'AI', 'prevencoes', 0).toLocaleString('pt-BR'), getHistVal(9, 'AI', 'prevencoes', 0).toLocaleString('pt-BR'), altaAtual.AI.prev.toLocaleString('pt-BR')],
      pessoas_encontradas: [getHistVal(7, 'AI', 'pessoas_encontradas', 0), getHistVal(8, 'AI', 'pessoas_encontradas', 0), getHistVal(9, 'AI', 'pessoas_encontradas', 0), altaAtual.AI.pe]
    };
  } else {
    // Fora da Alta Temporada (ex: antes do início ou durante Pré/Baixa Temporada): campos em branco
    const blank = ['', '', '', ''];
    compNorte = {
      salvamentos: blank,
      obitos: blank,
      prevencoes: blank,
      pessoas_encontradas: blank,
      agua_viva: blank
    };
    compSul = {
      salvamentos: blank,
      obitos: blank,
      prevencoes: blank,
      pessoas_encontradas: blank,
      agua_viva: blank
    };
    compAI = {
      salvamentos: blank,
      obitos: blank,
      prevencoes: blank,
      pessoas_encontradas: blank
    };
  }

  // Óbitos por Mês — lidos da tabela obitos_mes_cache (alimentada pela sincronização da planilha)
  // Inicializa com zeros; os valores são preenchidos conforme sincronizações realizadas
  const mesesMap = { '11': 0, '12': 0, '01': 0, '02': 0, '03': 0, '04': 0 };
  try {
    const obitosCacheRows = await queryAll(`
      SELECT mes, ano, obitos_doce, obitos_salgada, obitos_total
      FROM obitos_mes_cache
      WHERE operacao_id = ?
    `, op.id);
    obitosCacheRows.forEach(r => {
      if (mesesMap[r.mes] !== undefined) {
        mesesMap[r.mes] = Number(r.obitos_total) || 0;
      }
    });
  } catch (e) {
    // Tabela pode ainda não existir em instâncias antigas; silencia o erro
    console.warn('obitos_mes_cache não disponível:', e.message);
  }

  // Complementa óbitos por mês a partir de ocorrências com MORTE/ÓBITO registradas em salvamentos
  // Respeita o recorte da fase selecionada (ex.: Alta Temporada inicia zerada em 19/12, sem misturar Pré-Operação)
  try {
    let obitosSalvMesRows;
    if (phaseBounds) {
      const effectiveEnd = dataAtual < phaseBounds.end ? dataAtual : phaseBounds.end;
      obitosSalvMesRows = await queryAll(`
        SELECT SUBSTR(data_ocorrencia, 6, 2) AS mes, COUNT(*) AS qtd
        FROM salvamentos
        WHERE operacao_id = ? AND data_ocorrencia >= ? AND data_ocorrencia <= ? AND ${isObitoSql('tipo_salvamento')}
        GROUP BY SUBSTR(data_ocorrencia, 6, 2)
      `, op.id, phaseBounds.start, effectiveEnd);
    } else {
      obitosSalvMesRows = await queryAll(`
        SELECT SUBSTR(data_ocorrencia, 6, 2) AS mes, COUNT(*) AS qtd
        FROM salvamentos
        WHERE operacao_id = ? AND data_ocorrencia <= ? AND ${isObitoSql('tipo_salvamento')}
        GROUP BY SUBSTR(data_ocorrencia, 6, 2)
      `, op.id, dataAtual);
    }
    obitosSalvMesRows.forEach(r => {
      if (mesesMap[r.mes] !== undefined) {
        mesesMap[r.mes] = Math.max(mesesMap[r.mes], Number(r.qtd) || 0);
      }
    });
  } catch (e) {
    console.warn('Falha ao consolidar óbitos mensais de salvamentos:', e.message);
  }

  const anoMatch = (op.nome || '').match(/\d{4}\/\d{4}/);
  const anoOperacao = anoMatch
    ? anoMatch[0]
    : (op.data_inicio && op.data_fim ? `${op.data_inicio.slice(0, 4)}/${op.data_fim.slice(0, 4)}` : '2026/2027');

  return {
    operacao_numero: op.numero_operacao,
    operacao_nome: op.nome,
    ano_operacao: anoOperacao,
    dia_operacao: diaAltaTemporada,
    data_referencia: dataAtual,
    
    // Card 1: Consolidado Geral
    card1_geral: {
      dia: {
        norte: diaNorte,
        sul: diaSul,
        totais: {
          norte: totDiaNorte,
          sul: totDiaSul,
          ai: totDiaAI,
          geral: totalDiaGeral
        }
      },
      acumulado: {
        norte: acumNorte,
        sul: acumSul,
        totais: {
          norte: totAcumNorte,
          sul: totAcumSul,
          ai: totAcumAI,
          geral: totalAcumGeral
        }
      },
      comparativo: {
        ativo: comparativoAtivo,
        dia_operacao: diaAltaTemporada,
        rotulos_operacoes: ['7ª Op. Verão', '8ª Op. Verão', '9ª Op. Verão', `${op.numero_operacao || 10}ª Op. Verão`],
        norte: compNorte,
        sul: compSul,
        ai: compAI
      },
      obitos: {
        mar: (totAcumNorte.obitos || 0) + (totAcumSul.obitos || 0),
        aguas_internas: totAcumAI.obitos || 0,
        mes_novembro: mesesMap['11'],
        mes_dezembro: mesesMap['12'],
        mes_janeiro: mesesMap['01'],
        mes_fevereiro: mesesMap['02'],
        mes_marco: mesesMap['03'],
        mes_abril: mesesMap['04']
      }
    },

    // Card 2: Águas Internas Acumulado (Imagem 2)
    card2_ai_acumulado: {
      itens: listaAIAcum,
      totais: totAcumAI
    },

    // Card 3: Águas Internas Atendimentos do Dia (Imagem 3)
    card3_ai_dia: {
      itens: listaAIDia,
      totais: totDiaAI
    }
  };
}

module.exports = { getResumoDiarioCompleto };
