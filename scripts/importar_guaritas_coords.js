/**
 * scripts/importar_guaritas_coords.js
 *
 * Importa todas as guaritas (Litoral Norte, Litoral Sul e Águas Internas)
 * com suas coordenadas geográficas (latitude, longitude) e status ativa (1 = com coordenada, 0 = sem coordenada),
 * além de calcular o centroide (latitude/longitude) de cada balneário.
 */

const fs = require('fs');
const { db } = require('../server/src/db/connection');
const { initSchema } = require('../server/src/db/schema');

function norm(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function main() {
  initSchema();

  const allBalns = db.prepare('SELECT id, nome, cidade, bbm, litoral FROM balnearios').all();
  const insertBaln = db.prepare('INSERT INTO balnearios (nome, cidade, ciagv, bbm, litoral) VALUES (?, ?, ?, ?, ?) RETURNING id');

  function findBalnearioId(cidadeRaw, balnRaw, litoralAtual) {
    const cid = norm(cidadeRaw);
    const baln = norm(balnRaw || cidadeRaw);

    // Litoral Norte canônicos
    if (litoralAtual === 'Norte') {
      if (baln.includes('NOVA TRAMANDAI')) return 7;
      if (baln === 'TRAMANDAI') return 13;
      if (baln.includes('CAPAO NOVO')) return 6;
      if (baln.includes('CAPAO DA CANOA')) return 5;
      if (baln.includes('IMBE NORTE')) return 18;
      if (baln.includes('IMBE SUL')) return 4;
      if (baln.includes('TORRES')) return 3;
      if (baln.includes('ARROIO DO SAL')) return 14;
      if (baln.includes('XANGRI')) return 8;
      if (baln.includes('CIDREIRA')) return 9;
      if (baln.includes('PINHAL')) return 20;
      if (baln.includes('QUINTAO')) return 17;
    }

    // Litoral Sul canônicos
    if (litoralAtual === 'Sul') {
      if (baln.includes('SAO JOSE DO NORTE') || baln.includes('MAR GROSSO')) return 25;
      if (baln.includes('TAVARES')) return 23;
      if (baln.includes('CASSINO')) return 2;
      if (baln.includes('HERMENEGILDO')) return 12;
      if (baln.includes('CHUI')) return 15;
    }

    // Águas Internas mapeamento inteligente
    if (baln.includes('PARQUE NAUTICO')) return allBalns.find(b => norm(b.nome).includes('PRAINHA DA LAGOA') || norm(b.nome).includes('PARQUE NAUTICO'))?.id || 108;
    if (baln.includes('RIO CARREIRO') || baln.includes('CARREIRO')) return 19;
    if (baln.includes('PRAIA NOVA') && (baln.includes('3') || cid.includes('NOVA PALMA'))) return 126;
    if (baln.includes('PRAIA NOVA') && (baln.includes('1') || cid.includes('CACHOEIRA'))) return 21;
    if (baln.includes('PRAINHA DE ROQUE') || cid.includes('ROQUE GONZALES')) return 116;
    if (baln.includes('PASSO DO JULIAO')) return 88;
    if (baln.includes('BACUPARI')) return 111;
    if (baln.includes('LAGOA DOS BARROS')) return 112;
    if (baln.includes('LAGOA BARROS')) return 141;
    if (baln.includes('PASSO DO VERDE') && cid.includes('SANTA MARIA')) return 127;

    // Busca exata por nome + cidade
    const exact = allBalns.find(b => norm(b.nome) === baln && norm(b.cidade) === cid);
    if (exact) return exact.id;

    // Busca exata por nome no mesmo litoral
    const byNameLit = allBalns.find(b => norm(b.nome) === baln && b.litoral === litoralAtual);
    if (byNameLit) return byNameLit.id;

    // Busca parcial no mesmo litoral
    const partial = allBalns.find(b => b.litoral === litoralAtual && (norm(b.nome).includes(baln) || baln.includes(norm(b.nome))) && baln.length > 3);
    if (partial) return partial.id;

    // Cria balneário de AI se não existir (ex: PASSO REAL / TAQUARA / TRIUNFO / MONTENEGRO / ITAQUI)
    const nomeFinal = (balnRaw || cidadeRaw || 'NAO INFORMADO').toUpperCase().trim();
    const cidFinal = (cidadeRaw || nomeFinal).toUpperCase().trim();
    const bbmDefault = litoralAtual === 'Norte' ? '9º BBM' : litoralAtual === 'Sul' ? '3º BBM' : 'AI';
    const created = insertBaln.get(nomeFinal, cidFinal, '1ª CIAGV', bbmDefault, litoralAtual);
    allBalns.push({ id: created.id, nome: nomeFinal, cidade: cidFinal, bbm: bbmDefault, litoral: litoralAtual });
    return created.id;
  }

  const lines = fs.readFileSync('./data/guaritas_coordenadas.csv', 'utf8').split(/\r?\n/);

  let litoralAtual = 'Norte';
  let totalProcessadas = 0;
  let totalAtivas = 0;
  let totalInativas = 0;

  const upsertGuarita = db.prepare(`
    INSERT INTO guaritas (codigo, balneario_id, latitude, longitude, ativa)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(codigo, balneario_id) DO UPDATE SET
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      ativa = excluded.ativa
  `);

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const cols = parseCSVLine(line);
      const col0 = (cols[0] || '').trim();
      const col0Up = norm(col0);

      if (!col0 || col0Up.startsWith('N° GUARITA') || col0Up.startsWith('Nº GUARITA')) continue;
      if (col0Up === 'LITORAL NORTE') { litoralAtual = 'Norte'; continue; }
      if (col0Up === 'LITORAL SUL') { litoralAtual = 'Sul'; continue; }
      if (col0.startsWith('AI')) litoralAtual = 'AI';
      else if (col0.startsWith('LS')) litoralAtual = 'Sul';
      else if (col0.startsWith('LN')) litoralAtual = 'Norte';

      const codigo = col0.toUpperCase();
      const cidade = (cols[1] || '').trim();
      const balneario = (cols[2] || '').trim();
      const coordRaw = (cols[3] || '').trim();

      let lat = null;
      let lng = null;
      let ativa = 0;

      if (coordRaw && coordRaw.includes(',')) {
        const parts = coordRaw.split(',').map(p => parseFloat(p.trim()));
        if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
          lat = parts[0];
          lng = parts[1];
          ativa = 1;
        }
      }

      const bId = findBalnearioId(cidade, balneario, litoralAtual);

      // Remove eventuais duplicatas antigas da mesma guarita em outro balneario_id
      db.prepare('DELETE FROM guaritas WHERE UPPER(codigo) = ? AND balneario_id != ?').run(codigo, bId);

      upsertGuarita.run(codigo, bId, lat, lng, ativa);
      totalProcessadas++;
      if (ativa) totalAtivas++;
      else totalInativas++;
    }

    // Atualiza centroide (latitude/longitude) de cada balneário com base nas guaritas ativas
    db.exec(`
      UPDATE balnearios
      SET
        latitude = (SELECT AVG(g.latitude) FROM guaritas g WHERE g.balneario_id = balnearios.id AND g.ativa = 1 AND g.latitude IS NOT NULL),
        longitude = (SELECT AVG(g.longitude) FROM guaritas g WHERE g.balneario_id = balnearios.id AND g.ativa = 1 AND g.longitude IS NOT NULL)
      WHERE EXISTS (SELECT 1 FROM guaritas g WHERE g.balneario_id = balnearios.id AND g.ativa = 1 AND g.latitude IS NOT NULL);
    `);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('❌ Erro na importação de guaritas:', err);
    process.exit(1);
  }

  const resumo = db.prepare(`
    SELECT b.litoral, COUNT(g.id) as total, SUM(CASE WHEN g.ativa = 1 THEN 1 ELSE 0 END) as ativas, SUM(CASE WHEN g.ativa = 0 THEN 1 ELSE 0 END) as inativas
    FROM guaritas g
    JOIN balnearios b ON b.id = g.balneario_id
    GROUP BY b.litoral
  `).all();

  const balnCoords = db.prepare('SELECT COUNT(*) as c FROM balnearios WHERE latitude IS NOT NULL AND longitude IS NOT NULL').get();

  console.log(`✅ Guaritas processadas: ${totalProcessadas} (${totalAtivas} ativas com GPS | ${totalInativas} inativas sem coordenadas)`);
  console.table(resumo);
  console.log(`📍 Balneários com centroide GPS calculado: ${balnCoords.c}`);
}

main();
