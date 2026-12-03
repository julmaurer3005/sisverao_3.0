import React, { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  Camera, RefreshCw, Maximize2, Minimize2, Settings, Check, AlertCircle,
  Calendar, ChevronLeft, ChevronRight, Link2, Save
} from 'lucide-react';
import ResponsivePosterStage from './ResponsivePosterStage';
import logoVeraoTotal from '../assets/logo_verao_total.png';
import brasaoCbmrs from '../assets/brasao_cbmrs.png';

const FASE_LABELS = {
  Pre: 'Pré-Operação',
  Alta: 'Alta Temporada',
  Baixa: 'Baixa Temporada',
  Total: 'Operação Completa'
};

export default function PainelTvTab({ temporada, dataRef, onDataChange, operacaoAtiva }) {
  const cardRef = useRef(null);
  const tvContainerRef = useRef(null);
  const dateInputRef = useRef(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Formulário de efetivo / Google Sheets
  const [form, setForm] = useState({
    sheets_url: '',
    gv_dia: 0,
    gv_disponivel_pct: '0,00%',
    total_embarcado: 0,
    cbm: 0,
    bm: 0,
    gvct: 0
  });

  const getTodayIso = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const formatDateBr = (iso) => {
    if (!iso) return '';
    const parts = String(iso).split('-');
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  const showToast = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback({ type: '', text: '' }), 4000);
  };

  const loadPainel = async (forceSync = false) => {
    if (forceSync) setSyncing(true);
    else setLoading(true);

    try {
      const params = new URLSearchParams();
      if (temporada) params.append('temporada', temporada);
      if (dataRef) params.append('data', dataRef);
      if (forceSync) params.append('sync', '1');

      const res = await fetch(`/api/painel-tv?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        throw new Error(json?.error || 'Erro ao carregar dados do Painel TV');
      }

      setData(json);
      if (json.efetivo) {
        setForm({
          sheets_url: json.efetivo.sheets_url || '',
          gv_dia: Number(json.efetivo.gv_dia || 0),
          gv_disponivel_pct: json.efetivo.gv_disponivel_pct || '0,00%',
          total_embarcado: Number(json.efetivo.total_embarcado || 0),
          cbm: Number(json.efetivo.cbm || 0),
          bm: Number(json.efetivo.bm || 0),
          gvct: Number(json.efetivo.gvct || 0)
        });
      }

      if (forceSync) {
        if (json.sync_error) {
          showToast('error', `Guaritas e salvamentos atualizados, mas houve erro na planilha de efetivo: ${json.sync_error}`);
        } else {
          showToast('success', 'Dados sincronizados com sucesso!');
        }
      }
    } catch (err) {
      showToast('error', err.message || 'Falha ao carregar Painel TV.');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadPainel(false);
  }, [temporada, dataRef, operacaoAtiva?.id]);

  // Atualização automática a cada 60 segundos quando estiver em Tela Cheia (TV)
  useEffect(() => {
    if (!isFullscreen) return;
    const timer = setInterval(() => {
      loadPainel(true);
    }, 60000);
    return () => clearInterval(timer);
  }, [isFullscreen, temporada, dataRef]);

  // Sincroniza estado se o usuário apertar ESC para sair da tela cheia
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && tvContainerRef.current?.requestFullscreen) {
        await tvContainerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback caso o navegador bloqueie Fullscreen API
      setIsFullscreen(prev => !prev);
    }
  };

  const handlePrevDay = () => {
    const cur = dataRef || getTodayIso();
    const d = new Date(cur + 'T12:00:00');
    d.setDate(d.getDate() - 1);
    onDataChange && onDataChange(d.toISOString().split('T')[0]);
  };

  const handleNextDay = () => {
    const cur = dataRef || getTodayIso();
    const d = new Date(cur + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    onDataChange && onDataChange(d.toISOString().split('T')[0]);
  };

  const handleDownloadPng = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const dataUrl = await toPng(cardRef.current, { cacheBust: true, pixelRatio: 2 });
      const link = document.createElement('a');
      link.download = `relatorio-estatisticas-tv-${data?.operacao_numero || 10}op-${dataRef || getTodayIso()}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error('Erro ao gerar PNG do Painel TV:', err);
      showToast('error', 'Erro ao gerar imagem PNG.');
    } finally {
      setDownloading(false);
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await fetch('/api/painel-tv/efetivo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar dados de efetivo');
      showToast('success', 'Dados de efetivo salvos com sucesso!');
      await loadPainel(Boolean(form.sheets_url));
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setSavingConfig(false);
    }
  };

  const opNumero = data?.operacao_numero || operacaoAtiva?.numero_operacao || 10;
  const anoOp = data?.ano_operacao || '2026/2027';
  const faseLabel = FASE_LABELS[temporada] || 'Operação Completa';
  const dataExibicao = formatDateBr(data?.data_referencia || dataRef || getTodayIso());

  const guaritasNorte = Number(data?.guaritas?.litoral_norte || 0);
  const guaritasSul = Number(data?.guaritas?.litoral_sul || 0);
  const guaritasAbrigadas = Number(data?.guaritas?.aguas_abrigadas || 0);
  const guaritasTotal = guaritasNorte + guaritasSul + guaritasAbrigadas;

  const gvDia = Number(data?.efetivo?.gv_dia || 0);
  const gvDispPct = data?.efetivo?.gv_disponivel_pct || '0,00%';
  const totalEmbarcado = Number(data?.efetivo?.total_embarcado || 0);
  const gvCbm = Number(data?.efetivo?.cbm || 0);
  const gvBm = Number(data?.efetivo?.bm || 0);
  const gvGvct = Number(data?.efetivo?.gvct || 0);
  const gvTotal = gvCbm + gvBm + gvGvct;

  const salvAcum = Number(data?.salvamentos?.acumulado || 0);
  const salvHoje = Number(data?.salvamentos?.hoje || 0);

  const prevencoes = Number(data?.indicadores?.prevencoes || 0);
  const aguaViva = Number(data?.indicadores?.agua_viva || 0);
  const pessoasEncontradas = Number(data?.indicadores?.pessoas_encontradas || 0);

  // Estilo compartilhado dos blocos azuis e pílulas
  const boxStyle = {
    background: '#07215A',
    borderRadius: '4px',
    padding: '14px 20px 20px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    boxShadow: '0 4px 12px rgba(7, 33, 90, 0.18)'
  };

  const boxTitleStyle = {
    color: '#ffffff',
    fontSize: '21px',
    fontWeight: 800,
    textAlign: 'center',
    letterSpacing: '0.02em',
    marginBottom: '10px',
    lineHeight: 1.15
  };

  const labelStyle = {
    color: '#ffffff',
    fontSize: '14px',
    fontWeight: 700,
    textAlign: 'center',
    marginBottom: '6px',
    whiteSpace: 'nowrap'
  };

  const whitePillStyle = {
    background: '#ffffff',
    color: '#1e293b',
    border: '1.5px solid #991b1b',
    borderRadius: '999px',
    height: '46px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '24px',
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.08)'
  };

  const renderPosterCard = () => (
    <div
      ref={cardRef}
      style={{
        width: '1120px',
        background: '#f1f5f9',
        fontFamily: 'Arial, Helvetica, sans-serif',
        overflow: 'hidden',
        borderRadius: isFullscreen ? '0px' : '6px',
        boxShadow: '0 18px 42px rgba(0, 0, 0, 0.55)'
      }}
    >
      {/* CABEÇALHO OFICIAL AZUL MARINHO */}
      <div style={{
        background: '#07215A',
        padding: '12px 26px',
        display: 'grid',
        gridTemplateColumns: '210px 1fr 150px 92px',
        alignItems: 'center',
        gap: '14px'
      }}>
        {/* Logo Operação Verão Total */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <img
            src={logoVeraoTotal}
            alt="Operação Verão Total"
            style={{ height: '110px', width: 'auto', display: 'block', objectFit: 'contain' }}
          />
        </div>

        {/* Título Central */}
        <div style={{ textAlign: 'center', color: '#ffffff', lineHeight: 1.25 }}>
          <div style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '0.01em' }}>
            {opNumero}ª Operação Verão {anoOp} - CBMRS
          </div>
          <div style={{ fontSize: '21px', fontWeight: 700 }}>
            Relatório de Dados e Estatísticas
          </div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#e2e8f0' }}>
            {faseLabel}
          </div>
        </div>

        {/* Data em Destaque */}
        <div style={{
          textAlign: 'right',
          color: '#FCD34D',
          fontSize: '21px',
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums'
        }}>
          {dataExibicao}
        </div>

        {/* Brasão Oficial CBMRS */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
          <img
            src={brasaoCbmrs}
            alt="Brasão CBMRS"
            style={{ height: '78px', width: '78px', objectFit: 'contain', display: 'block' }}
          />
        </div>
      </div>

      {/* GRID 2 COLUNAS x 3 LINHAS */}
      <div style={{
        padding: '20px 26px 24px',
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '18px 26px'
      }}>
        {/* 1. GUARITAS ATIVAS */}
        <div style={boxStyle}>
          <div style={boxTitleStyle}>
            GUARITAS ATIVAS - <span style={{ color: '#4ADE80' }}>{guaritasTotal.toLocaleString('pt-BR')}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
            <div>
              <div style={labelStyle}>Litoral Norte</div>
              <div style={whitePillStyle}>{guaritasNorte.toLocaleString('pt-BR')}</div>
            </div>
            <div>
              <div style={labelStyle}>Litoral Sul</div>
              <div style={whitePillStyle}>{guaritasSul.toLocaleString('pt-BR')}</div>
            </div>
            <div>
              <div style={labelStyle}>Águas Abrigadas</div>
              <div style={whitePillStyle}>{guaritasAbrigadas.toLocaleString('pt-BR')}</div>
            </div>
          </div>
        </div>

        {/* 2. EFETIVO DE GUARDA-VIDAS */}
        <div style={boxStyle}>
          <div style={boxTitleStyle}>EFETIVO DE GUARDA-VIDAS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '28px', padding: '0 22px' }}>
            <div>
              <div style={labelStyle}>Total do Dia</div>
              <div style={whitePillStyle}>{gvDia.toLocaleString('pt-BR')}</div>
            </div>
            <div>
              <div style={labelStyle}>% Disponível</div>
              <div style={whitePillStyle}>{gvDispPct}</div>
            </div>
          </div>
        </div>

        {/* 3. SALVAMENTOS */}
        <div style={boxStyle}>
          <div style={boxTitleStyle}>SALVAMENTOS</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '28px', padding: '0 22px' }}>
            <div>
              <div style={labelStyle}>Acumulado</div>
              <div style={whitePillStyle}>{salvAcum.toLocaleString('pt-BR')}</div>
            </div>
            <div>
              <div style={labelStyle}>Hoje</div>
              <div style={whitePillStyle}>{salvHoje.toLocaleString('pt-BR')}</div>
            </div>
          </div>
        </div>

        {/* 4. PREVENÇÕES / ÁGUA-VIVA / PESSOAS ENCONTRADAS */}
        <div style={boxStyle}>
          <div style={boxTitleStyle}>PREVEN/ÁGUA-VIVA/PES ENCON</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
            <div>
              <div style={labelStyle}>Prevenções</div>
              <div style={{
                ...whitePillStyle,
                background: '#F5820D',
                color: '#111827',
                border: '1.5px solid #c2410c'
              }}>
                {prevencoes.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div style={labelStyle}>Lesão p/ Água-Viva</div>
              <div style={{
                ...whitePillStyle,
                background: '#8E24AA',
                color: '#ffffff',
                border: '1.5px solid #6b21a8'
              }}>
                {aguaViva.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div style={labelStyle}>Pessoas Encontradas</div>
              <div style={{
                ...whitePillStyle,
                background: '#2196F3',
                color: '#111827',
                border: '1.5px solid #1d4ed8'
              }}>
                {pessoasEncontradas.toLocaleString('pt-BR')}
              </div>
            </div>
          </div>
        </div>

        {/* 5. EFETIVO TOTAL EMBARCADO */}
        <div style={boxStyle}>
          <div style={boxTitleStyle}>EFETIVO TOTAL EMBARCADO</div>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '6px' }}>
            <div style={{ ...whitePillStyle, width: '210px' }}>
              {totalEmbarcado.toLocaleString('pt-BR')}
            </div>
          </div>
        </div>

        {/* 6. GUARDA-VIDAS (CBM / BM / GVCT) */}
        <div style={boxStyle}>
          <div style={boxTitleStyle}>
            GUARDA-VIDAS - <span style={{ color: '#4ADE80' }}>{gvTotal.toLocaleString('pt-BR')}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
            <div>
              <div style={labelStyle}>CBM</div>
              <div style={whitePillStyle}>{gvCbm.toLocaleString('pt-BR')}</div>
            </div>
            <div>
              <div style={labelStyle}>BM</div>
              <div style={whitePillStyle}>{gvBm.toLocaleString('pt-BR')}</div>
            </div>
            <div>
              <div style={labelStyle}>GVCT</div>
              <div style={whitePillStyle}>{gvGvct.toLocaleString('pt-BR')}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
      {/* Barra de Controles */}
      <div style={{
        width: '100%',
        maxWidth: '1120px',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        padding: '0.9rem 1.15rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem'
      }}>
        <div>
          <h2 style={{ fontSize: '1.1rem', color: '#f8fafc', margin: 0, fontFamily: 'var(--font-heading)' }}>
            Painel TV — Relatório de Dados e Estatísticas
          </h2>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>
            Guaritas ativas sincronizadas da planilha oficial &bull; Salvamentos e Prevenções automáticos do SISVERÃO.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          {/* Stepper de Data */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            background: '#080d1a',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-sm)',
            padding: '2px'
          }}>
            <button
              type="button"
              onClick={handlePrevDay}
              style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: '0.3rem 0.4rem', display: 'flex' }}
              title="Dia anterior"
            >
              <ChevronLeft size={16} />
            </button>
            <div
              onClick={() => dateInputRef.current?.showPicker ? dateInputRef.current.showPicker() : dateInputRef.current?.focus()}
              style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.25rem 0.5rem', cursor: 'pointer' }}
            >
              <Calendar size={14} color="var(--cbm-yellow)" />
              <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                {dataExibicao}
              </span>
              <input
                ref={dateInputRef}
                type="date"
                value={dataRef || getTodayIso()}
                onChange={(e) => onDataChange && onDataChange(e.target.value)}
                style={{ position: 'absolute', opacity: 0, inset: 0, cursor: 'pointer' }}
              />
            </div>
            <button
              type="button"
              onClick={handleNextDay}
              style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: '0.3rem 0.4rem', display: 'flex' }}
              title="Próximo dia"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            onClick={() => loadPainel(true)}
            disabled={syncing}
            className="btn-secondary"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
            title="Atualizar dados do banco e planilhas Google Sheets"
          >
            <RefreshCw size={14} className={syncing ? 'spin' : ''} />
            {syncing ? 'Sincronizando...' : 'Sincronizar'}
          </button>

          <button
            onClick={() => setShowConfig(s => !s)}
            className="btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              fontSize: '0.8rem',
              borderColor: showConfig ? 'var(--cbm-yellow)' : undefined,
              color: showConfig ? 'var(--cbm-yellow)' : undefined
            }}
          >
            <Settings size={14} />
            Efetivo / Planilha
          </button>

          <button
            onClick={handleDownloadPng}
            disabled={downloading}
            className="btn-secondary"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
          >
            <Camera size={14} />
            {downloading ? 'Gerando...' : 'Baixar PNG'}
          </button>

          <button
            onClick={handleToggleFullscreen}
            className="btn-primary"
            style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
            title="Abrir este painel em tela cheia para exibição permanente em TV"
          >
            <Maximize2 size={14} />
            Exibir na TV
          </button>
        </div>
      </div>

      {/* Feedback */}
      {feedback.text && (
        <div style={{
          width: '100%',
          maxWidth: '1120px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.7rem 1rem',
          borderRadius: '10px',
          fontSize: '0.85rem',
          background: feedback.type === 'error' ? 'rgba(239, 35, 60, 0.14)' : 'rgba(46, 196, 182, 0.14)',
          border: `1px solid ${feedback.type === 'error' ? 'rgba(239, 35, 60, 0.45)' : 'rgba(46, 196, 182, 0.45)'}`,
          color: feedback.type === 'error' ? '#fecaca' : '#99f6e4'
        }}>
          {feedback.type === 'error' ? <AlertCircle size={16} /> : <Check size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Gaveta de Configuração de Efetivo / Link Google Sheets */}
      {showConfig && (
        <form
          onSubmit={handleSaveConfig}
          style={{
            width: '100%',
            maxWidth: '1120px',
            background: 'var(--bg-card)',
            border: '1px solid rgba(255, 183, 3, 0.35)',
            borderRadius: 'var(--radius-md)',
            padding: '1.15rem 1.35rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.9rem'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ color: 'var(--cbm-yellow)', fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Link2 size={16} />
              Configuração de Efetivo & Guarda-Vidas (Planilha Google Sheets ou Edição Manual)
            </strong>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              Quando tiver o link da planilha Google Sheets, cole abaixo para sincronização automática.
            </span>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
              Link da Planilha Google Sheets (opcional)
            </label>
            <input
              type="url"
              value={form.sheets_url}
              onChange={(e) => setForm({ ...form, sheets_url: e.target.value })}
              placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.14)',
                background: '#080d1a',
                color: '#f8fafc',
                fontSize: '0.86rem'
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '0.25rem' }}>
                Efetivo GV — Total do Dia
              </label>
              <input
                type="number"
                min="0"
                value={form.gv_dia}
                onChange={(e) => setForm({ ...form, gv_dia: parseInt(e.target.value, 10) || 0 })}
                style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '0.25rem' }}>
                Efetivo GV — % Disponível
              </label>
              <input
                type="text"
                value={form.gv_disponivel_pct}
                onChange={(e) => setForm({ ...form, gv_disponivel_pct: e.target.value })}
                placeholder="ex: 98,90%"
                style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '0.25rem' }}>
                Efetivo Total Embarcado
              </label>
              <input
                type="number"
                min="0"
                value={form.total_embarcado}
                onChange={(e) => setForm({ ...form, total_embarcado: parseInt(e.target.value, 10) || 0 })}
                style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '0.25rem' }}>
                Guarda-Vidas CBM
              </label>
              <input
                type="number"
                min="0"
                value={form.cbm}
                onChange={(e) => setForm({ ...form, cbm: parseInt(e.target.value, 10) || 0 })}
                style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '0.25rem' }}>
                Guarda-Vidas BM
              </label>
              <input
                type="number"
                min="0"
                value={form.bm}
                onChange={(e) => setForm({ ...form, bm: parseInt(e.target.value, 10) || 0 })}
                style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '0.25rem' }}>
                Guarda-Vidas GVCT
              </label>
              <input
                type="number"
                min="0"
                value={form.gvct}
                onChange={(e) => setForm({ ...form, gvct: parseInt(e.target.value, 10) || 0 })}
                style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
            <button type="button" onClick={() => setShowConfig(false)} className="btn-secondary" style={{ padding: '0.45rem 0.9rem' }}>
              Fechar
            </button>
            <button type="submit" disabled={savingConfig} className="btn-primary" style={{ padding: '0.45rem 1rem' }}>
              <Save size={14} />
              {savingConfig ? 'Salvando...' : 'Salvar Dados'}
            </button>
          </div>
        </form>
      )}

      {/* PALCO DO CARTAZ / MODO TV TELA CHEIA */}
      <div
        ref={tvContainerRef}
        style={isFullscreen ? {
          position: 'fixed',
          inset: 0,
          background: '#050b18',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          zIndex: 2000
        } : {
          width: '100%',
          display: 'flex',
          justifyContent: 'center'
        }}
      >
        {loading && !data ? (
          <div style={{ padding: '3rem', color: 'var(--text-muted)' }}>Carregando Painel TV...</div>
        ) : isFullscreen ? (
          <div style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative'
          }}>
            <div style={{
              transform: `scale(${Math.min(
                (window.innerWidth - 32) / 1120,
                (window.innerHeight - 32) / 620
              )})`,
              transformOrigin: 'center center'
            }}>
              {renderPosterCard()}
            </div>
            <button
              onClick={handleToggleFullscreen}
              style={{
                position: 'fixed',
                bottom: '16px',
                right: '16px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(255,255,255,0.2)',
                color: '#e2e8f0',
                padding: '0.45rem 0.85rem',
                borderRadius: '999px',
                fontSize: '0.78rem',
                cursor: 'pointer'
              }}
            >
              <Minimize2 size={14} />
              Sair da TV (ESC)
            </button>
          </div>
        ) : (
          <ResponsivePosterStage baseWidth={1120}>
            {renderPosterCard()}
          </ResponsivePosterStage>
        )}
      </div>
    </div>
  );
}
