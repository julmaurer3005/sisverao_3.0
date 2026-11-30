/**
 * scripts/importar_indicadores_7op.js
 * 
 * Ingestão completa dos indicadores diários (Prevenções, Água-Viva, Pessoas Encontradas e Óbitos)
 * da 7ª Operação Verão (2023/2024), divididos entre Litoral (p86) e Águas Internas (p87).
 */

const fs = require('fs');
const { db } = require('../server/src/db/connection.js');
const { initSchema } = require('../server/src/db/schema.js');

function parseDateIso(rawDate) {
  if (!rawDate) return null;
  const parts = rawDate.split('/');
  if (parts.length !== 3) return null;
  let [d, m, y] = parts;
  d = d.padStart(2, '0');
  m = m.padStart(2, '0');
  if (y.length === 2) y = '20' + y;
  return `${y}-${m}-${d}`;
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function main() {
  console.log('🚀 Iniciando ingestão dos indicadores diários da 7ª Operação Verão (2023/2024)...');
  initSchema();

  // 1. Busca ID da 7ª Operação
  const op7 = db.prepare('SELECT id, numero_operacao, nome, data_inicio FROM operacoes WHERE numero_operacao = 7').get();
  if (!op7) {
    console.error('❌ 7ª Operação Verão não encontrada na tabela operacoes!');
    process.exit(1);
  }
  console.log(`Operação localizada: ID ${op7.id} - ${op7.nome}`);

  const allBalns = db.prepare('SELECT id, nome, cidade, bbm, litoral FROM balnearios').all();
  console.log(`Total de balneários no banco: ${allBalns.length}`);

  // 2. Mapeamento dos 17 Balneários do Litoral (Página 86)
  const mapLitoral = [
    { nomeCsv: 'Torres', id: 3, litoral: 'Norte' },
    { nomeCsv: 'Arroio Do Sal', id: 14, litoral: 'Norte' },
    { nomeCsv: 'Capão Novo', id: 6, litoral: 'Norte' },
    { nomeCsv: 'Capão Da Canoa', id: 5, litoral: 'Norte' },
    { nomeCsv: 'Xangri-Lá', id: 8, litoral: 'Norte' },
    { nomeCsv: 'Imbé Norte', id: 18, litoral: 'Norte' },
    { nomeCsv: 'Imbé Sul', id: 4, litoral: 'Norte' },
    { nomeCsv: 'Tramandaí', id: 13, litoral: 'Norte' },
    { nomeCsv: 'Nova Tramandaí', id: 7, litoral: 'Norte' },
    { nomeCsv: 'Cidreira', id: 9, litoral: 'Norte' },
    { nomeCsv: 'BALNEÁRIO PINHAL', id: 20, litoral: 'Norte' },
    { nomeCsv: 'Quintão', id: 17, litoral: 'Norte' },
    { nomeCsv: 'TAVARES', id: 23, litoral: 'Sul' },
    { nomeCsv: 'MAR GROSSO', id: 25, litoral: 'Sul' },
    { nomeCsv: 'CASSINO', id: 2, litoral: 'Sul' },
    { nomeCsv: 'HERMENEGILDO', id: 12, litoral: 'Sul' },
    { nomeCsv: 'BARRA DO CHUÍ', id: 15, litoral: 'Sul' }
  ];

  // 3. Mapeamento dos 59 Balneários de Águas Internas (Página 87)
  const mapAI = [
    { idx: 1, nome: 'CARAMURU', id: 1 },
    { idx: 2, nome: 'CENTRAL (CALÇADÃO)', id: 10 },
    { idx: 3, nome: 'COSTA DOCE', id: 95 },
    { idx: 4, nome: 'PLATAFORMA', id: 91 },
    { idx: 5, nome: 'TERMINAL TURÍSTICO', id: 94 },
    { idx: 6, nome: 'LAGOA CERQUINHA', id: 147 },
    { idx: 7, nome: 'LAGOA RONDINHA', id: 107 },
    { idx: 8, nome: 'CAMPING MUNICIPAL', id: 130 },
    { idx: 9, nome: 'PRAIA DA PICADA', id: 100 },
    { idx: 10, nome: 'PAREDAO', id: 124 },
    { idx: 11, nome: 'SÃO SIMÃO', id: 115 },
    { idx: 12, nome: 'PRAIA NOVA', id: 21 },
    { idx: 13, nome: 'PRAIA DA USINA', id: 142 },
    { idx: 14, nome: 'PRAINHA DA LAGOA', id: allBalns.find(b => b.nome === 'PRAINHA DA LAGOA')?.id || 149 },
    { idx: 15, nome: 'LAGOA FORTALEZA', id: 109 },
    { idx: 16, nome: 'CRISTAL', id: 101 },
    { idx: 17, nome: 'MAIA FILHO', id: 27 },
    { idx: 18, nome: 'RIO SANTA MARIA', id: 114 },
    { idx: 19, nome: 'CACHOEIRINHA', id: 102 },
    { idx: 20, nome: 'SANTO AMARO', id: 131 },
    { idx: 21, nome: 'FERNANDO SCHILING', id: 118 },
    { idx: 22, nome: 'PAREDÃO', id: 87 },
    { idx: 23, nome: 'RAINHA DO SOL', id: 120 },
    { idx: 24, nome: 'WALDIR BATAGLIN', id: 125 },
    { idx: 25, nome: 'BACUPARI', id: 111 },
    { idx: 26, nome: 'PRAIA ATÍLIO ALÉSSIO', id: 85 },
    { idx: 27, nome: 'PRAIA NOVA ? 3', id: 126 },
    { idx: 28, nome: 'LAGOA BARROS', id: 141 },
    { idx: 29, nome: 'LAGOA PEIXOTO', id: 110 },
    { idx: 30, nome: 'LARANJAL', id: 82 },
    { idx: 31, nome: 'BELÉM NOVO', id: 80 },
    { idx: 32, nome: 'LAMI', id: 81 },
    { idx: 33, nome: 'PASSO DAS TUNAS', id: 86 },
    { idx: 34, nome: 'PRAIA DA CAPILHA', id: 84 },
    { idx: 35, nome: 'INGAZEIROS (RIO JACUÍ)', id: 22 },
    { idx: 36, nome: 'PORTO FERREIRA', id: 97 },
    { idx: 37, nome: 'SANTA VITÓRIA (RIO JACUÍ)', id: 98 },
    { idx: 38, nome: 'CAMPING PÚBLICO', id: 116 },
    { idx: 39, nome: 'AREIAS BRANCAS', id: 113 },
    { idx: 40, nome: 'PASSO DO VERDE', id: 127 },
    { idx: 41, nome: 'LAGO BATUVA', id: 143 },
    { idx: 42, nome: 'LAGOA DOS BARROS', id: 112 },
    { idx: 43, nome: 'JACAQUÁ', id: 28 },
    { idx: 44, nome: 'PRAIA DO ENCONTRO', id: 103 },
    { idx: 45, nome: 'SÃO LOURENÇO DO SUL', id: 83 },
    { idx: 46, nome: 'PASSO DO JULIÃO2', id: 88 },
    { idx: 47, nome: 'PASSO DO VERDE', id: 148 },
    { idx: 48, nome: 'PASSO DO ÚMBU', id: 128 },
    { idx: 49, nome: 'CAMPING CARREIRO', id: 19 },
    { idx: 50, nome: 'CENTRAL (CAMPING)', id: 132 },
    { idx: 51, nome: 'JACAREZINHO', id: 133 },
    { idx: 52, nome: 'PINWEST', id: 104 },
    { idx: 53, nome: 'REBELLO', id: 134 },
    { idx: 54, nome: 'PASSO DO ANGICO', id: 89 },
    { idx: 55, nome: 'MONTE ALEGRE', id: 24 },
    { idx: 56, nome: 'ITAPUÃ', id: 106 },
    { idx: 57, nome: 'PRAIA DA PEDREIRA', id: 136 },
    { idx: 58, nome: 'PRAIA DAS POMBAS', id: 137 },
    { idx: 59, nome: 'PRAIA DE FORA', id: 138 }
  ];

  // 4. Leitura dos arquivos
  const p86Lines = fs.readFileSync('./data/7op_pagina86.csv', 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const p87Lines = fs.readFileSync('./data/7op_pagina87.csv', 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  console.log(`Litoral (p86): ${p86Lines.length - 2} dias de dados.`);
  console.log(`Águas Internas (p87): ${p87Lines.length - 2} dias de dados.`);

  const upsertInd = db.prepare(`
    INSERT INTO indicadores_diarios (
      operacao_id, balneario_id, data_referencia,
      prevencoes, agua_viva, pessoas_encontradas, obitos_mar, obitos_aguas_internas
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(operacao_id, balneario_id, data_referencia) DO UPDATE SET
      prevencoes = excluded.prevencoes,
      agua_viva = excluded.agua_viva,
      pessoas_encontradas = excluded.pessoas_encontradas,
      obitos_mar = excluded.obitos_mar,
      obitos_aguas_internas = excluded.obitos_aguas_internas
  `);

  let totalInseridos = 0;
  const dInicio = new Date(op7.data_inicio + 'T00:00:00');

  // `${dia}_${litoral}` -> { prev, av, pe, ob }
  const metricasPorDiaLit = new Map();

  db.exec('BEGIN TRANSACTION;');
  try {
    for (let r = 2; r < p87Lines.length; r++) {
      const cols87 = parseCSVLine(p87Lines[r]);
      const rawDate = cols87[0];
      const dataIso = parseDateIso(rawDate);
      if (!dataIso) continue;

      const cols86 = (r < p86Lines.length) ? parseCSVLine(p86Lines[r]) : [];

      // Dia da operação (1, 2, ...)
      const dAtual = new Date(dataIso + 'T00:00:00');
      let diaNum = Math.round((dAtual - dInicio) / 86400000) + 1;
      if (diaNum < 1) diaNum = 1;

      const getMetr = (lit) => {
        const k = `${diaNum}_${lit}`;
        if (!metricasPorDiaLit.has(k)) {
          metricasPorDiaLit.set(k, { prev: 0, av: 0, pe: 0, ob: 0 });
        }
        return metricasPorDiaLit.get(k);
      };

      // 4.1 Processa Litoral (17 praias)
      // cols86[0] = data
      // cols86[1..17] = prevencoes (1 + p)
      // cols86[19..35] = agua viva (19 + p)
      // cols86[37..53] = pessoas encontradas (37 + p)
      // cols86[55..71] = obitos mar (55 + p)
      for (let p = 0; p < mapLitoral.length; p++) {
        const item = mapLitoral[p];
        const prev = parseInt(cols86[1 + p] || 0, 10) || 0;
        const av = parseInt(cols86[19 + p] || 0, 10) || 0;
        const pe = parseInt(cols86[37 + p] || 0, 10) || 0;
        const obMar = parseInt(cols86[55 + p] || 0, 10) || 0;

        upsertInd.run(op7.id, item.id, dataIso, prev, av, pe, obMar, 0);
        totalInseridos++;

        const m = getMetr(item.litoral);
        m.prev += prev;
        m.av += av;
        m.pe += pe;
        m.ob += obMar;
      }

      // 4.2 Processa Águas Internas (59 balneários)
      // cols87[0] = data
      // cols87[1..59] = prevencoes (item.idx)
      // cols87[61..119] = pessoas encontradas (60 + item.idx)
      // cols87[121..179] = obitos aguas internas (120 + item.idx)
      for (let a = 0; a < mapAI.length; a++) {
        const item = mapAI[a];
        const prev = parseInt(cols87[item.idx] || 0, 10) || 0;
        const av = 0; // Águas internas não tem água-viva
        const pe = parseInt(cols87[60 + item.idx] || 0, 10) || 0;
        const obAI = parseInt(cols87[120 + item.idx] || 0, 10) || 0;

        upsertInd.run(op7.id, item.id, dataIso, prev, av, pe, 0, obAI);
        totalInseridos++;

        const m = getMetr('AI');
        m.prev += prev;
        m.av += av;
        m.pe += pe;
        m.ob += obAI;
      }
    }

    db.exec('COMMIT;');
    console.log(`✅ ${totalInseridos} registros de indicadores diários inseridos para a 7ª Operação!`);
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('❌ Erro ao inserir indicadores:', err);
    process.exit(1);
  }

  // 5. Atualiza o comparativo acumulado diário em `historico_operacoes_diario` para a 7ª Operação
  console.log('\n📊 Atualizando historico_operacoes_diario com o acumulado da 7ª Operação...');
  db.exec('BEGIN TRANSACTION;');
  try {
    const updateHist = db.prepare(`
      INSERT INTO historico_operacoes_diario (
        dia_operacao, numero_operacao, litoral, salvamentos, obitos, prevencoes, pessoas_encontradas, agua_viva
      ) VALUES (?, 7, ?, 0, ?, ?, ?, ?)
      ON CONFLICT(dia_operacao, numero_operacao, litoral) DO UPDATE SET
        obitos = excluded.obitos,
        prevencoes = excluded.prevencoes,
        pessoas_encontradas = excluded.pessoas_encontradas,
        agua_viva = excluded.agua_viva
    `);

    let acumNorte = { prev: 0, av: 0, pe: 0, ob: 0 };
    let acumSul = { prev: 0, av: 0, pe: 0, ob: 0 };
    let acumAI = { prev: 0, av: 0, pe: 0, ob: 0 };

    for (let dia = 1; dia <= 90; dia++) {
      const mNorte = metricasPorDiaLit.get(`${dia}_Norte`) || { prev: 0, av: 0, pe: 0, ob: 0 };
      const mSul = metricasPorDiaLit.get(`${dia}_Sul`) || { prev: 0, av: 0, pe: 0, ob: 0 };
      const mAI = metricasPorDiaLit.get(`${dia}_AI`) || { prev: 0, av: 0, pe: 0, ob: 0 };

      acumNorte.prev += mNorte.prev;
      acumNorte.av += mNorte.av;
      acumNorte.pe += mNorte.pe;
      acumNorte.ob += mNorte.ob;

      acumSul.prev += mSul.prev;
      acumSul.av += mSul.av;
      acumSul.pe += mSul.pe;
      acumSul.ob += mSul.ob;

      acumAI.prev += mAI.prev;
      acumAI.av += mAI.av;
      acumAI.pe += mAI.pe;
      acumAI.ob += mAI.ob;

      updateHist.run(dia, 'Norte', acumNorte.ob, acumNorte.prev, acumNorte.pe, acumNorte.av);
      updateHist.run(dia, 'Sul', acumSul.ob, acumSul.prev, acumSul.pe, acumSul.av);
      updateHist.run(dia, 'AI', acumAI.ob, acumAI.prev, acumAI.pe, acumAI.av);
    }

    db.exec('COMMIT;');
    console.log('✅ Comparativo acumulado diário da 7ª Operação atualizado para os 90 dias com sucesso!');
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('❌ Erro ao atualizar comparativo acumulado diário:', err);
    process.exit(1);
  }

  // 6. Totalizadores Finais da 7ª Operação
  const totais = db.prepare(`
    SELECT
      SUM(prevencoes) as total_prev,
      SUM(agua_viva) as total_av,
      SUM(pessoas_encontradas) as total_pe,
      SUM(obitos_mar) as total_ob_mar,
      SUM(obitos_aguas_internas) as total_ob_ai
    FROM indicadores_diarios
    WHERE operacao_id = ?
  `).get(op7.id);

  console.log('\n🏆 TOTAIS DA 7ª OPERAÇÃO VERÃO (2023/2024):');
  console.log(`   - Prevenções: ${totais.total_prev?.toLocaleString('pt-BR')}`);
  console.log(`   - Lesões por Água-Viva: ${totais.total_av?.toLocaleString('pt-BR')}`);
  console.log(`   - Pessoas Encontradas: ${totais.total_pe?.toLocaleString('pt-BR')}`);
  console.log(`   - Óbitos Mar: ${totais.total_ob_mar}`);
  console.log(`   - Óbitos Águas Internas: ${totais.total_ob_ai}`);
  console.log(`   - Total Óbitos: ${(totais.total_ob_mar || 0) + (totais.total_ob_ai || 0)}`);
}

main();
