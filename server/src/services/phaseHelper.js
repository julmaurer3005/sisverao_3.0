/**
 * Helper centralizado para as 3 fases da Operação Verão:
 * - 'Pre' (Pré-Operação / Pré-Temporada)
 * - 'Alta' (Alta Temporada)
 * - 'Baixa' (Baixa Temporada)
 *
 * A cada mudança de fase, os somatórios acumulados são zerados,
 * considerando apenas os registros dentro do intervalo de datas daquela fase.
 */

function classifyTemporada(op, dataIso) {
  if (!op || !dataIso) return 'Alta';

  if (op.data_inicio_pre && op.data_fim_pre) {
    if (dataIso >= op.data_inicio_pre && dataIso <= op.data_fim_pre) {
      return 'Pre';
    }
  }

  if (op.data_inicio_alta && op.data_fim_alta) {
    if (dataIso >= op.data_inicio_alta && dataIso <= op.data_fim_alta) {
      return 'Alta';
    }
  }

  if (op.data_inicio_baixa && op.data_fim_baixa) {
    if (dataIso >= op.data_inicio_baixa && dataIso <= op.data_fim_baixa) {
      return 'Baixa';
    }
  }

  // Fallback cronológico caso a data esteja fora dos intervalos exatos
  if (op.data_fim_pre && dataIso <= op.data_fim_pre) return 'Pre';
  if (op.data_fim_alta && dataIso <= op.data_fim_alta) return 'Alta';
  return 'Baixa';
}

function getPhaseDateBounds(op, temporada) {
  if (!op || !temporada || temporada === 'Total' || temporada === 'Todas') {
    return null;
  }

  const norm = String(temporada).trim().toLowerCase();
  if (norm === 'pre' || norm === 'pré') {
    if (op.data_inicio_pre && op.data_fim_pre) {
      return { start: op.data_inicio_pre, end: op.data_fim_pre };
    }
    return null;
  }

  if (norm === 'alta') {
    if (op.data_inicio_alta && op.data_fim_alta) {
      return { start: op.data_inicio_alta, end: op.data_fim_alta };
    }
    return null;
  }

  if (norm === 'baixa') {
    if (op.data_inicio_baixa && op.data_fim_baixa) {
      return { start: op.data_inicio_baixa, end: op.data_fim_baixa };
    }
    return null;
  }

  return null;
}

module.exports = { classifyTemporada, getPhaseDateBounds };
