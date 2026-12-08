/**
 * Serviço de Condições Oceanográficas (Open-Meteo Marine API)
 * Fonte: https://marine-api.open-meteo.com/v1/marine (100% gratuito, sem API key)
 * Escopo: EXCLUSIVO para guaritas/balneários de MAR (Litoral Norte e Litoral Sul).
 */

function degreesToDirection(deg) {
  if (deg === null || deg === undefined || !Number.isFinite(Number(deg))) return null;
  const dirs = ['Norte', 'Nordeste', 'Leste', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'];
  const idx = Math.floor(((Number(deg) + 22.5) % 360) / 45);
  return dirs[idx];
}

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

function pickHourlyValue(arr, idx, decimals = 1) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  let val = arr[Math.min(arr.length - 1, idx)];
  if (val === null || val === undefined) {
    val = arr.find((v) => v !== null && v !== undefined);
  }
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return null;
  return decimals === 0 ? Math.round(Number(val)) : Number(Number(val).toFixed(decimals));
}

async function fetchMarineData({ latitude, longitude, dataOcorrencia, horaOcorrencia } = {}) {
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

  const hourlyVars = [
    'sea_surface_temperature',
    'wave_height',
    'wave_period',
    'swell_wave_height',
    'ocean_current_velocity',
    'ocean_current_direction'
  ].join(',');

  const url =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${seaLat}&longitude=${seaLon}` +
    `&hourly=${hourlyVars}&cell_selection=sea&timezone=America%2FSao_Paulo${dateParam}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!resp.ok) return null;
    const json = await resp.json();
    const hourly = json?.hourly;
    if (!hourly) return null;

    const targetIdx = getClosestHourIndex(horaOcorrencia);
    const dirGraus = pickHourlyValue(hourly.ocean_current_direction, targetIdx, 0);

    return {
      temperatura_agua_c: pickHourlyValue(hourly.sea_surface_temperature, targetIdx, 1),
      altura_onda_m: pickHourlyValue(hourly.wave_height, targetIdx, 2),
      periodo_onda_s: pickHourlyValue(hourly.wave_period, targetIdx, 1),
      swell_onda_m: pickHourlyValue(hourly.swell_wave_height, targetIdx, 2),
      corrente_kmh: pickHourlyValue(hourly.ocean_current_velocity, targetIdx, 1),
      corrente_direcao_graus: dirGraus,
      corrente_direcao: degreesToDirection(dirGraus)
    };
  } catch (err) {
    console.warn('⚠️ Falha ao consultar Open-Meteo Marine API:', err.message);
    return null;
  }
}

async function fetchSeaTemperature(opts) {
  const data = await fetchMarineData(opts);
  return data ? data.temperatura_agua_c : null;
}

module.exports = {
  degreesToDirection,
  isSeaOccurrence,
  fetchMarineData,
  fetchSeaTemperature
};
