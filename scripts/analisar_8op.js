const fs = require('fs');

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

const lines96 = fs.readFileSync('data/8op_pagina96.csv', 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
const h0_96 = parseCSVLine(lines96[0]);
const h1_96 = parseCSVLine(lines96[1]);
console.log('=== 8op_pagina96 (Litoral) ===');
console.log('Total colunas:', h1_96.length);
console.log('Linhas de dados:', lines96.length - 2);
h1_96.forEach((col, idx) => {
  if (col || h0_96[idx]) {
    console.log(`Col ${idx}: [${h0_96[idx] || ''}] -> ${col}`);
  }
});

const lines97 = fs.readFileSync('data/8op_pagina97.csv', 'utf8').split('\n').map(l => l.trim()).filter(Boolean);
const h0_97 = parseCSVLine(lines97[0]);
const h1_97 = parseCSVLine(lines97[1]);
console.log('\n=== 8op_pagina97 (Aguas Internas) ===');
console.log('Total colunas:', h1_97.length);
console.log('Linhas de dados:', lines97.length - 2);
h1_97.forEach((col, idx) => {
  if (col || h0_97[idx]) {
    console.log(`Col ${idx}: [${h0_97[idx] || ''}] -> ${col}`);
  }
});
