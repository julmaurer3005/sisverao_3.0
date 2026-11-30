const fs = require('fs');
const { db } = require('../server/src/db/connection.js');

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

const lines86 = fs.readFileSync('data/7op_pagina86.csv', 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
const h0_86 = parseCSVLine(lines86[0]);
const h1_86 = parseCSVLine(lines86[1]);
console.log('=== 7op_pagina86 ===');
console.log('Total colunas:', h1_86.length);
console.log('Linhas de dados:', lines86.length - 2);
console.log('Primeira linha dados:', lines86[2].slice(0, 120));
console.log('Ultima linha dados:', lines86[lines86.length - 1].slice(0, 120));
h1_86.forEach((col, idx) => {
  if (col || h0_86[idx]) {
    console.log(`Col ${idx}: [${h0_86[idx] || ''}] -> ${col}`);
  }
});

const lines87 = fs.readFileSync('data/7op_pagina87.csv', 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
const h0_87 = parseCSVLine(lines87[0]);
const h1_87 = parseCSVLine(lines87[1]);
console.log('\n=== 7op_pagina87 ===');
console.log('Total colunas:', h1_87.length);
console.log('Linhas de dados:', lines87.length - 2);
console.log('Primeira linha dados:', lines87[2].slice(0, 120));
console.log('Ultima linha dados:', lines87[lines87.length - 1].slice(0, 120));
h1_87.forEach((col, idx) => {
  if (col || h0_87[idx]) {
    console.log(`Col ${idx}: [${h0_87[idx] || ''}] -> ${col}`);
  }
});

const op7 = db.prepare('SELECT * FROM operacoes WHERE numero_operacao = 7').get();
console.log('\n=== 7ª Operação no Banco ===', op7);
