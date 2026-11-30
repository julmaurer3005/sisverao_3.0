/**
 * scripts/importar_historico_salvamentos.js
 * 
 * Importa o histórico completo de salvamentos das últimas 3 operações (7ª, 8ª e 9ª)
 * para a base relacional SQLite do SISVERÃO.
 * 
 * - Garante a criação/atualização das operações 7, 8 e 9 na tabela `operacoes`.
 * - Preserva a 10ª Operação intacta e com seus dados zerados.
 * - Trata as variações de colunas entre a 7ª Operação e as 8ª/9ª Operações.
 * - Faz match relacional inteligente com a tabela `balnearios`.
 * - Popula a tabela `salvamento_guarda_vidas` (relação 1:N com as matrículas dos GVs).
 * - Calcula o comparativo acumulado diário na tabela `historico_operacoes_diario`.
 */

const fs = require('fs');
const path = require('path');
const { db } = require('../server/src/db/connection.js');
const { initSchema } = require('../server/src/db/schema.js');

function parseCSVLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (c === ',' && !inQuotes) {
      result.push(cur.trim().replace(/^"|"$/g, ''));
      cur = '';
    } else {
      cur += c;
    }
  }
  result.push(cur.trim().replace(/^"|"$/g, ''));
  return result;
}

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

const OP_CONFIGS = [
  {
    numero: 7,
    nome: '7ª Operação Verão 2023/2024',
    data_inicio: '2023-12-16',
    data_fim: '2024-03-31',
    data_inicio_alta: '2023-12-16',
    data_fim_alta: '2024-02-28',
    data_inicio_baixa: '2024-03-01',
    data_fim_baixa: '2024-03-31',
    caminhos: [
      'C:/Users/JU RA/.gemini/antigravity/brain/abaac85a-c79e-4573-926a-02458e5614b9/.user_uploaded/media_1796002083340_4647ff91.csv',
      'C:/Users/JU RA/Downloads/7 op Salvamentos Geral - Página85.csv'
    ]
  },
  {
    numero: 8,
    nome: '8ª Operação Verão 2024/2025',
    data_inicio: '2024-12-21',
    data_fim: '2025-03-31',
    data_inicio_alta: '2024-12-21',
    data_fim_alta: '2025-02-28',
    data_inicio_baixa: '2025-03-01',
    data_fim_baixa: '2025-03-31',
    caminhos: [
      'C:/Users/JU RA/.gemini/antigravity/brain/abaac85a-c79e-4573-926a-02458e5614b9/.user_uploaded/media_1796002087920_7a8f3bf9.csv',
      'C:/Users/JU RA/Downloads/8 op Salvamentos Geral - Página95.csv',
      'C:/Users/JU RA/Downloads/8 op Salvamentos Geral - SALVAMENTOS.csv'
    ]
  },
  {
    numero: 9,
    nome: '9ª Operação Verão 2025/2026',
    data_inicio: '2025-12-20',
    data_fim: '2026-03-31',
    data_inicio_alta: '2025-12-20',
    data_fim_alta: '2026-02-18',
    data_inicio_baixa: '2026-02-19',
    data_fim_baixa: '2026-03-31',
    caminhos: [
      'C:/Users/JU RA/.gemini/antigravity/brain/abaac85a-c79e-4573-926a-02458e5614b9/.user_uploaded/media_1796002073176_e897c1df.csv',
      'C:/Users/JU RA/Downloads/9 op Salvamentos Geral - Página97 (1).csv',
      'C:/Users/JU RA/Downloads/9 op Salvamentos Geral - SALVAMENTOS.csv'
    ]
  }
];

function main() {
  console.log('🚀 Iniciando importação histórica das 7ª, 8ª e 9ª Operações...');
  initSchema();

  // 1. Cadastra/atualiza as operações 7, 8, 9
  const upsertOp = db.prepare(`
    INSERT INTO operacoes (
      numero_operacao, nome, data_inicio, data_fim,
      data_inicio_alta, data_fim_alta, data_inicio_baixa, data_fim_baixa, ativa
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
    ON CONFLICT(numero_operacao) DO UPDATE SET
      nome = excluded.nome,
      data_inicio = excluded.data_inicio,
      data_fim = excluded.data_fim,
      data_inicio_alta = excluded.data_inicio_alta,
      data_fim_alta = excluded.data_fim_alta,
      data_inicio_baixa = excluded.data_inicio_baixa,
      data_fim_baixa = excluded.data_fim_baixa
  `);

  for (const op of OP_CONFIGS) {
    upsertOp.run(
      op.numero, op.nome, op.data_inicio, op.data_fim,
      op.data_inicio_alta, op.data_fim_alta, op.data_inicio_baixa, op.data_fim_baixa
    );
  }

  // Garante que apenas a 10ª fique ativa
  db.prepare('UPDATE operacoes SET ativa = 0 WHERE numero_operacao != 10').run();
  db.prepare('UPDATE operacoes SET ativa = 1 WHERE numero_operacao = 10').run();

  const operacoesDb = db.prepare('SELECT id, numero_operacao, nome, ativa FROM operacoes').all();
  console.log('Operações cadastradas no banco:');
  console.table(operacoesDb);

  // 2. Carrega catálogo de balneários
  const balnearios = db.prepare('SELECT id, nome, cidade, ciagv, bbm, litoral FROM balnearios').all();
  console.log(`Catálogo de balneários carregado: ${balnearios.length} balneários.`);

  const findBalneario = (praia, cidade, bbm, litoral, ciagv) => {
    const pUpper = (praia || '').toUpperCase().trim();
    const cUpper = (cidade || '').toUpperCase().trim();
    const bUpper = (bbm || '').toUpperCase().trim();

    // 1. Praia + Cidade + BBM
    let found = balnearios.find(b => b.nome.toUpperCase() === pUpper && b.cidade.toUpperCase() === cUpper && b.bbm.toUpperCase() === bUpper);
    if (found) return found.id;

    // 2. Praia + Cidade
    found = balnearios.find(b => b.nome.toUpperCase() === pUpper && b.cidade.toUpperCase() === cUpper);
    if (found) return found.id;

    // 3. Praia + BBM
    found = balnearios.find(b => b.nome.toUpperCase() === pUpper && b.bbm.toUpperCase() === bUpper);
    if (found) return found.id;

    // 4. Cidade + BBM
    found = balnearios.find(b => b.cidade.toUpperCase() === cUpper && b.bbm.toUpperCase() === bUpper);
    if (found) return found.id;

    // 5. Cidade única
    found = balnearios.find(b => b.cidade.toUpperCase() === cUpper);
    if (found) return found.id;

    // 6. Praia única
    found = balnearios.find(b => b.nome.toUpperCase() === pUpper);
    if (found) return found.id;

    // Se não encontrou, insere novo
    try {
      const ins = db.prepare(`
        INSERT INTO balnearios (nome, cidade, ciagv, bbm, litoral)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(nome, cidade, bbm) DO UPDATE SET ciagv=excluded.ciagv
        RETURNING id
      `).get(pUpper || cUpper, cUpper || 'NÃO INFORMADO', ciagv || '1ª CIAGV', bUpper || '9º BBM', litoral || 'Norte');
      if (ins && ins.id) {
        balnearios.push({ id: ins.id, nome: pUpper, cidade: cUpper, ciagv: ciagv, bbm: bUpper, litoral: litoral });
        return ins.id;
      }
    } catch (_) {
      const row = db.prepare('SELECT id FROM balnearios WHERE nome = ? AND cidade = ? AND bbm = ?').get(pUpper, cUpper, bUpper);
      if (row) return row.id;
    }

    return null;
  };

  // Preparação dos statements
  const insertGuarita = db.prepare(`
    INSERT OR IGNORE INTO guaritas (codigo, balneario_id, ativa)
    VALUES (?, ?, 1)
  `);

  const insertSalvamento = db.prepare(`
    INSERT INTO salvamentos (
      operacao_id, temporada, num_ocorrencia, data_ocorrencia, hora_ocorrencia,
      balneario_id, codigo_guarita, usou_motoaquatica,
      vitima_nome, vitima_sexo, vitima_idade,
      bandeira, tipo_salvamento, grau_afogamento,
      temperatura_c, condicao_clima, vento_graus, vento_direcao
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(operacao_id, num_ocorrencia) DO UPDATE SET
      temporada = excluded.temporada,
      data_ocorrencia = excluded.data_ocorrencia,
      hora_ocorrencia = excluded.hora_ocorrencia,
      balneario_id = excluded.balneario_id,
      codigo_guarita = excluded.codigo_guarita,
      usou_motoaquatica = excluded.usou_motoaquatica,
      vitima_nome = excluded.vitima_nome,
      vitima_sexo = excluded.vitima_sexo,
      vitima_idade = excluded.vitima_idade,
      bandeira = excluded.bandeira,
      tipo_salvamento = excluded.tipo_salvamento,
      grau_afogamento = excluded.grau_afogamento,
      temperatura_c = excluded.temperatura_c,
      condicao_clima = excluded.condicao_clima,
      vento_graus = excluded.vento_graus,
      vento_direcao = excluded.vento_direcao
    RETURNING id
  `);

  const insertGv = db.prepare(`
    INSERT INTO salvamento_guarda_vidas (salvamento_id, id_funcional, ordem_atuacao)
    VALUES (?, ?, ?)
  `);

  const deleteGv = db.prepare(`
    DELETE FROM salvamento_guarda_vidas WHERE salvamento_id = ?
  `);

  // 3. Processamento de cada Operação
  for (const opConfig of OP_CONFIGS) {
    const opDb = db.prepare('SELECT id FROM operacoes WHERE numero_operacao = ?').get(opConfig.numero);
    if (!opDb) {
      console.error(`❌ Operação ${opConfig.numero} não encontrada no banco!`);
      continue;
    }
    const operacaoId = opDb.id;

    // Encontra o arquivo CSV existente
    let csvPath = null;
    for (const p of opConfig.caminhos) {
      if (fs.existsSync(p)) {
        csvPath = p;
        break;
      }
    }

    if (!csvPath) {
      console.error(`❌ Arquivo CSV da ${opConfig.nome} não encontrado em nenhum dos caminhos esperados.`);
      continue;
    }

    console.log(`\n========================================================`);
    console.log(`📥 Importando ${opConfig.nome} a partir de:`);
    console.log(`   ${csvPath}`);
    console.log(`========================================================`);

    const fileContent = fs.readFileSync(csvPath, 'utf8');
    const lines = fileContent.split(/\r?\n/).filter(l => l.trim().length > 0);
    console.log(`Total de linhas no CSV: ${lines.length}`);

    let totalInseridos = 0;
    let totalGvs = 0;
    const isOp7 = opConfig.numero === 7;

    db.exec('BEGIN TRANSACTION;');
    try {
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const cols = parseCSVLine(line);
        if (cols.length < 10) continue;

        const numOco = parseInt(cols[1], 10);
        if (isNaN(numOco) || numOco <= 0) continue;

        const rawData = cols[2];
        const dataIso = parseDateIso(rawData);
        if (!dataIso) continue;

        const horario = cols[3] || '12:00';
        const cidade = (cols[4] || 'NÃO INFORMADO').toUpperCase().trim();
        const praia = (cols[5] || cols[4] || 'NÃO INFORMADO').toUpperCase().trim();
        const guarita = (cols[6] || 'S/N').toUpperCase().trim();
        const nomeVitima = cols[7] || 'Não Informado';
        const sexoVitima = cols[8] || 'Não Informado';
        const idadeVitima = cols[9] && !isNaN(parseInt(cols[9], 10)) ? parseInt(cols[9], 10) : null;
        const bandeira = cols[10] || 'AMARELA';
        const tipo = cols[11] || 'RESGATE';

        let usouMoto = 0;
        let ciagv = '1ª CIAGV';
        let bbm = '9º BBM';
        let litoral = 'Norte';
        let grauAfogamento = null;
        let temp = null;
        let condClima = null;
        let ventoGraus = null;
        let ventoDirecao = null;
        let gvColStart = 30;
        let gvColEnd = 44;

        if (isOp7) {
          // Estrutura 7ª Operação
          usouMoto = cols[0].toUpperCase() === 'TRUE' ? 1 : 0;
          ciagv = cols[13] || '1ª CIAGV';
          bbm = cols[17] || '9º BBM';
          litoral = cols[18] || 'Norte';
          
          if (cols[23] && cols[23].includes('Grau')) {
            const m = cols[23].match(/\d+/);
            if (m) grauAfogamento = parseInt(m[0], 10);
          }
          gvColStart = 24;
          gvColEnd = 29;
        } else {
          // Estrutura 8ª e 9ª Operação
          usouMoto = cols[0].toUpperCase() === 'SIM' ? 1 : 0;
          if (cols[13]) {
            const m = cols[13].match(/[\d.]+/);
            if (m) temp = parseFloat(m[0]);
          }
          condClima = cols[14] || null;
          if (cols[15] && !isNaN(parseInt(cols[15], 10))) {
            ventoGraus = parseInt(cols[15], 10);
          }
          ventoDirecao = cols[16] || null;
          ciagv = cols[17] || '1ª CIAGV';
          bbm = cols[21] || '9º BBM';
          litoral = cols[22] || 'Norte';

          if (cols[28] && cols[28].includes('Grau')) {
            const m = cols[28].match(/\d+/);
            if (m) grauAfogamento = parseInt(m[0], 10);
          }
          gvColStart = 30;
          gvColEnd = 44;
        }

        // Normalização de Litoral
        const litLower = litoral.toLowerCase();
        if (litLower.includes('sul')) litoral = 'Sul';
        else if (litLower.includes('ai') || litLower.includes('intern') || litLower.includes('abrig')) litoral = 'AI';
        else litoral = 'Norte';

        // Determinação da Temporada (Alta / Baixa)
        let temporada = 'Alta';
        if (dataIso >= opConfig.data_inicio_baixa && dataIso <= opConfig.data_fim_baixa) {
          temporada = 'Baixa';
        }

        // Match balneário
        const balnearioId = findBalneario(praia, cidade, bbm, litoral, ciagv);
        if (!balnearioId) {
          console.warn(`Aviso: Balneário não mapeado para ${praia} - ${cidade}`);
          continue;
        }

        // Insere guarita
        insertGuarita.run(guarita, balnearioId);

        // Insere salvamento
        const resSalv = insertSalvamento.get(
          operacaoId,
          temporada,
          numOco,
          dataIso,
          horario,
          balnearioId,
          guarita,
          usouMoto,
          nomeVitima,
          sexoVitima,
          idadeVitima,
          bandeira,
          tipo,
          grauAfogamento,
          temp,
          condClima,
          ventoGraus,
          ventoDirecao
        );

        const salvId = resSalv ? resSalv.id : null;
        if (salvId) {
          totalInseridos++;
          deleteGv.run(salvId);

          let ordem = 1;
          for (let c = gvColStart; c <= gvColEnd && c < cols.length; c++) {
            const idFunc = cols[c];
            if (idFunc && idFunc.trim() && idFunc !== '0' && idFunc !== '-' && idFunc.toLowerCase() !== 'preencha') {
              insertGv.run(salvId, idFunc.trim(), ordem++);
              totalGvs++;
            }
          }
        }
      }

      db.exec('COMMIT;');
      console.log(`✅ ${opConfig.nome}: ${totalInseridos} salvamentos e ${totalGvs} atuações de GVs gravados com sucesso!`);
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error(`❌ Erro ao importar ${opConfig.nome}:`, err);
    }
  }

  // 4. Calcula e consolida o acumulado diário em `historico_operacoes_diario`
  console.log('\n📊 Consolidando comparativo diário acumulado (historico_operacoes_diario)...');
  db.exec('BEGIN TRANSACTION;');
  try {
    const insertHistDiario = db.prepare(`
      INSERT INTO historico_operacoes_diario (
        dia_operacao, numero_operacao, litoral, salvamentos, obitos, prevencoes, pessoas_encontradas, agua_viva
      ) VALUES (?, ?, ?, ?, 0, 0, 0, 0)
      ON CONFLICT(dia_operacao, numero_operacao, litoral) DO UPDATE SET
        salvamentos = excluded.salvamentos
    `);

    for (const opConfig of OP_CONFIGS) {
      const opDb = db.prepare('SELECT id FROM operacoes WHERE numero_operacao = ?').get(opConfig.numero);
      if (!opDb) continue;

      // Pega todos os salvamentos da operação com data e litoral
      const salvamentos = db.prepare(`
        SELECT s.data_ocorrencia, b.litoral
        FROM salvamentos s
        JOIN balnearios b ON b.id = s.balneario_id
        WHERE s.operacao_id = ?
        ORDER BY s.data_ocorrencia ASC
      `).all(opDb.id);

      if (salvamentos.length === 0) continue;

      const dInicio = new Date(opConfig.data_inicio + 'T00:00:00');
      const ultData = salvamentos[salvamentos.length - 1].data_ocorrencia;
      const dFim = new Date(ultData + 'T00:00:00');
      const maxDias = Math.max(1, Math.floor((dFim - dInicio) / 86400000) + 1);

      console.log(`   ${opConfig.nome}: ${salvamentos.length} salvamentos cobrindo ${maxDias} dias.`);

      // Contagem diária por litoral
      const countPorDiaLit = new Map(); // `${dia}_${lit}` -> count
      for (const s of salvamentos) {
        const dOco = new Date(s.data_ocorrencia + 'T00:00:00');
        let diaNum = Math.floor((dOco - dInicio) / 86400000) + 1;
        if (diaNum < 1) diaNum = 1;
        const key = `${diaNum}_${s.litoral}`;
        countPorDiaLit.set(key, (countPorDiaLit.get(key) || 0) + 1);
      }

      // Acumula dia a dia até maxDias (ou 90 dias)
      let acumNorte = 0;
      let acumSul = 0;
      let acumAI = 0;

      for (let dia = 1; dia <= Math.max(maxDias, 90); dia++) {
        acumNorte += (countPorDiaLit.get(`${dia}_Norte`) || 0);
        acumSul += (countPorDiaLit.get(`${dia}_Sul`) || 0);
        acumAI += (countPorDiaLit.get(`${dia}_AI`) || 0);

        insertHistDiario.run(dia, opConfig.numero, 'Norte', acumNorte);
        insertHistDiario.run(dia, opConfig.numero, 'Sul', acumSul);
        insertHistDiario.run(dia, opConfig.numero, 'AI', acumAI);
      }
    }

    db.exec('COMMIT;');
    console.log('✅ Comparativo diário acumulado gerado para todos os dias das 3 operações!');
  } catch (e) {
    db.exec('ROLLBACK;');
    console.error('❌ Erro ao gerar comparativo diário acumulado:', e);
  }

  // 5. Validação final no banco
  console.log('\n========================================================');
  console.log('🏁 RESULTADOS FINAIS NO BANCO DE DADOS:');
  console.log('========================================================');
  const resumoSalvamentos = db.prepare(`
    SELECT o.numero_operacao, o.nome, o.ativa, COUNT(s.id) as total_salvamentos
    FROM operacoes o
    LEFT JOIN salvamentos s ON s.operacao_id = o.id
    GROUP BY o.id
    ORDER BY o.numero_operacao ASC
  `).all();
  console.table(resumoSalvamentos);

  const totalGvDb = db.prepare('SELECT count(*) as count FROM salvamento_guarda_vidas').get().count;
  console.log(`Total de guarda-vidas vinculados (1:N): ${totalGvDb}`);

  const totalHistDiario = db.prepare('SELECT count(*) as count FROM historico_operacoes_diario').get().count;
  console.log(`Total de registros no comparativo diário acumulado: ${totalHistDiario}`);
}

if (require.main === module) {
  main();
}
