import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Layers, Crosshair } from 'lucide-react';

const REGION_VIEWS = {
  rs: { center: [-30.65, -51.6], zoom: 7, label: 'Todo RS' },
  norte: { center: [-29.85, -50.08], zoom: 9, label: 'Litoral Norte' },
  sul: { center: [-32.55, -52.35], zoom: 8, label: 'Litoral Sul' },
  ai: { center: [-30.1, -52.8], zoom: 7, label: 'Águas Internas' }
};

export default function MapaCalorRS({ guaritas = [], resumoGuaritas = {} }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const tileLayerRef = useRef(null);

  const [mostrarZeradas, setMostrarZeradas] = useState(true);
  const [mapStyle, setMapStyle] = useState('dark'); // 'dark' | 'streets'

  // Inicializa o mapa Leaflet uma única vez
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: REGION_VIEWS.norte.center,
      zoom: REGION_VIEWS.norte.zoom,
      zoomControl: true,
      scrollWheelZoom: true
    });

    tileLayerRef.current = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        maxZoom: 18
      }
    ).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Alterna estilo do mapa (Dark vs Claro OpenStreetMap)
  useEffect(() => {
    if (!mapRef.current || !tileLayerRef.current) return;
    mapRef.current.removeLayer(tileLayerRef.current);
    const url =
      mapStyle === 'dark'
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    tileLayerRef.current = L.tileLayer(url, {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18
    }).addTo(mapRef.current);
  }, [mapStyle]);

  // Atualiza círculos de calor e marcadores de guaritas ativas
  useEffect(() => {
    if (!layerGroupRef.current) return;
    layerGroupRef.current.clearLayers();

    const maxSalv = Math.max(1, ...guaritas.map(g => g.salvamentos || 0));

    // Ordena para que guaritas com mais salvamentos fiquem por cima
    const sorted = [...guaritas].sort((a, b) => (a.salvamentos || 0) - (b.salvamentos || 0));

    sorted.forEach((g) => {
      if (typeof g.lat !== 'number' || typeof g.lng !== 'number') return;
      const salv = g.salvamentos || 0;
      if (salv === 0 && !mostrarZeradas) return;

      let fillColor = '#2ec4b6';
      let color = '#14b8a6';
      let radius = 4.5;
      let fillOpacity = 0.65;

      if (salv > 0) {
        const ratio = salv / maxSalv;
        radius = Math.max(7, Math.min(26, 7 + ratio * 19));
        if (salv >= 15 || ratio >= 0.55) {
          fillColor = '#ef233c';
          color = '#fca5a5';
          fillOpacity = 0.82;
        } else if (salv >= 5 || ratio >= 0.2) {
          fillColor = '#fb923c';
          color = '#fed7aa';
          fillOpacity = 0.78;
        } else {
          fillColor = '#ffb703';
          color = '#fef08a';
          fillOpacity = 0.75;
        }
      }

      const circle = L.circleMarker([g.lat, g.lng], {
        radius,
        color,
        weight: salv > 0 ? 1.5 : 1,
        fillColor,
        fillOpacity
      });

      const equipLine = [
        g.motoaquatica ? `Motoaquática: ${g.motoaquatica}` : null,
        g.helicoptero ? `Helicóptero: ${g.helicoptero}` : null,
        g.quadriciclo ? `Quadriciclo: ${g.quadriciclo}` : null
      ].filter(Boolean).join(' • ');

      circle.bindPopup(`
        <div style="font-family: Arial, sans-serif; min-width: 190px; color: #0f172a;">
          <div style="font-weight: 800; font-size: 13px; color: #b91c1c; margin-bottom: 3px;">
            Guarita ${g.codigo}
          </div>
          <div style="font-size: 12px; font-weight: 600;">${g.praia} — ${g.cidade}</div>
          <div style="font-size: 11px; color: #475569; margin-bottom: 6px;">${g.bbm} • ${g.litoral === 'AI' ? 'Águas Internas' : 'Litoral ' + g.litoral}</div>
          <div style="font-size: 12px; padding: 4px 6px; background: #f1f5f9; border-radius: 4px; margin-bottom: 4px;">
            <strong>Salvamentos (filtro):</strong> ${salv}
          </div>
          ${equipLine ? `<div style="font-size: 11px; color: #0369a1; margin-bottom: 4px;">${equipLine}</div>` : ''}
          <div style="font-size: 10px; color: #64748b;">GPS: ${g.lat.toFixed(5)}, ${g.lng.toFixed(5)}</div>
        </div>
      `);

      circle.addTo(layerGroupRef.current);
    });
  }, [guaritas, mostrarZeradas]);

  const handleFlyTo = (key) => {
    const view = REGION_VIEWS[key];
    if (mapRef.current && view) {
      mapRef.current.flyTo(view.center, view.zoom, { duration: 0.7 });
    }
  };

  const comOcorrencia = guaritas.filter(g => (g.salvamentos || 0) > 0).length;

  return (
    <div className="form-card" style={{ padding: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
        <div>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.05rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.45rem', margin: 0 }}>
            <MapPin size={18} color="#ef233c" />
            Mapa de Calor — Costa Gaúcha & Águas Internas (Guaritas Ativas)
          </h3>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {resumoGuaritas.ativas_total || guaritas.length} guaritas ativas com GPS (Norte: {resumoGuaritas.ativas_norte || 0} &bull; Sul: {resumoGuaritas.ativas_sul || 0} &bull; AI: {resumoGuaritas.ativas_ai || 0}) &bull; {comOcorrencia} com resgates no filtro atual
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {Object.entries(REGION_VIEWS).map(([key, v]) => (
            <button
              key={key}
              type="button"
              className="btn-secondary"
              onClick={() => handleFlyTo(key)}
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.74rem' }}
            >
              <Crosshair size={12} /> {v.label}
            </button>
          ))}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setMapStyle(s => (s === 'dark' ? 'streets' : 'dark'))}
            style={{ padding: '0.3rem 0.6rem', fontSize: '0.74rem', borderColor: 'rgba(56, 189, 248, 0.4)', color: '#38bdf8' }}
          >
            <Layers size={12} /> {mapStyle === 'dark' ? 'Mapa Claro' : 'Mapa Escuro'}
          </button>
        </div>
      </div>

      {/* Legenda + Toggle */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.75rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
        <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#2ec4b6', display: 'inline-block' }} /> Guarita Ativa (0 salv.)
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ffb703', display: 'inline-block' }} /> 1–4 salv.
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 11, height: 11, borderRadius: '50%', background: '#fb923c', display: 'inline-block' }} /> 5–14 salv.
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#ef233c', display: 'inline-block' }} /> Crítica (15+ salv.)
          </span>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer', color: 'white' }}>
          <input
            type="checkbox"
            checked={mostrarZeradas}
            onChange={(e) => setMostrarZeradas(e.target.checked)}
          />
          Exibir guaritas ativas sem ocorrências
        </label>
      </div>

      {/* Container Leaflet */}
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '430px',
          borderRadius: '10px',
          overflow: 'hidden',
          border: '1px solid var(--border-color)',
          zIndex: 1
        }}
      />
    </div>
  );
}
