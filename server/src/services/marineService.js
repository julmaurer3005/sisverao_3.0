/**
 * Serviço de Temperatura da Água do Mar (Sea Surface Temperature — SST)
 * Fonte: Open-Meteo Marine API (100% gratuito, sem chave, resolução costeira c/ cell_selection=sea)
 * Escopo: EXCLUSIVO para guaritas/balneários de MAR (Litoral Norte e Litoral Sul).
 */

function isSeaOccurrence({ litoral, codigoGuarita, localOcorrencia } = {}) {
  const lit = String(litoral || '').trim().toUpperCase();
  const gta = String(codigoGuarita || '').trim().toUpperCase();
  const loc = String(localOcorrencia || '').trim().toUpperCase();

  // Exclui explicitamente Águas Internas (rios, lagoas, barragens, açudes)
  if (lit === 'AI' || lit.includes('INTERNA') || lit.includes('ABRIGADA')) return false;
  if (/^AI\d/i.test(gta)) return false;
  if (/\b(RIO|LAGOA|LAGO|BARRAGEM|A[ÇC]UDE|ARROIO|PISCINA|BALNE[ÁA]RIO\s+FLUVIAL)\b/i.test(loc)) return false;

  if (lit === 'NORTE' || lit === 'SUL') return true;
  if (/^(LN|LS)\d/i.test(gta)) return true;
  if (loc === 'MAR') return true;

  return false;
}

function getClosestHourIndex(horaStr) {
  if (!horaStr || typeof horaStr !== 'string') {
    const now = new Date();
    return now.getHours();
  }
  const m = horaStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 12;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (min >= 30 && h < 23) h += 1;
  return Math.max(0, Math.min(23, h));
}

async function fetchSeaTemperature({ latitude, longitude, dataOcorrencia, horaOcorrencia } = {}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  // Na costa do RS o Oceano Atlântico fica a sudeste/leste da faixa de areia.
  // Deslocamos ~3 km mar adentro + cell_selection=sea para nunca cair em célula terrestre.
  const seaLat = (lat - 0.015).toFixed(4);
  const seaLon = (lon + 0.035).toFixed(4);

  const isIsoDate = typeof dataOcorrencia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dataOcorrencia.trim());
  const dateParam = isIsoDate
    ? `&start_date=${dataOcorrencia.trim()}&end_date=${dataOcorrencia.trim()}`
    : '&forecast_days=1';

  const url =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${seaLat}&longitude=${seaLon}` +
    `&hourly=sea_surface_temperature&cell_selection=sea&timezone=America%2FSao_Paulo${dateParam}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!resp.ok) return null;
    const json = await resp.json();
    const temps = json?.hourly?.sea_surface_temperature;
    if (!Array.isArray(temps) || temps.length === 0) return null;

    const targetIdx = Math.min(temps.length - 1, getClosestHourIndex(horaOcorrencia));
    let val = temps[targetIdx];

    // Fallback para hora vizinha caso o índice exato venha nulo
    if (val === null || val === undefined) {
      val = temps.find((v) => v !== null && v !== undefined);
    }
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return null;

    return Number(Number(val).toFixed(1));
  } catch (err) {
    console.warn('⚠️ Falha ao consultar Open-Meteo Marine API:', err.message);
    return null;
  }
}

module.exports = {
  isSeaOccurrence,
  fetchSeaTemperature
};
