import React, { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { Camera, Copy, Check, RefreshCw, Sun, Sunset, AlertCircle } from 'lucide-react';
import ResponsivePosterStage from './ResponsivePosterStage';
import logoVeraoTotal from '../assets/logo_verao_total.png';
import brasaoCbmrs from '../assets/brasao_cbmrs.png';

export default function CardBoletimTurno() {
  const cardRef = useRef(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [turnoOverride, setTurnoOverride] = useState('AUTO'); // 'AUTO' | 'MANHA' | 'TARDE'

  const loadBoletim = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/boletim-turno');
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        throw new Error(json?.error || 'Não foi possível carregar o Boletim de Turno.');
      }
      setData(json);
    } catch (err) {
      setError(err.message || 'Erro ao buscar dados da planilha.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadBoletim(false);
  }, []);

  if (loading && !data) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Carregando Boletim de Turno direto da planilha oficial...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div style={{
        width: '100%', maxWidth: '640px',
        background: 'rgba(239, 35, 60, 0.14)', border: '1px solid rgba(239, 35, 60, 0.45)',
        color: '#fecaca', padding: '1rem 1.25rem', borderRadius: '12px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
        <button onClick={() => loadBoletim(true)} className="btn-secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}>
          Tentar novamente
        </button>
      </div>
    );
  }

  const rawTurno = data?.turno || 'Turno Manhã';
  const isTarde =
    turnoOverride === 'TARDE'
      ? true
      : turnoOverride === 'MANHA'
      ? false
      : rawTurno.toLowerCase().includes('tarde');

  const turnoLabel = isTarde ? 'TURNO TARDE' : 'TURNO MANHÃ';
  const turnoAccent = isTarde ? '#F97316' : '#F59E0B';
  const turnoBgSoft = isTarde ? 'rgba(249, 115, 22, 0.18)' : 'rgba(245, 158, 11, 0.2)';
  const dataStr = data?.data_referencia || '';
  const opNum = data?.operacao_numero || 10;

  const geral = data?.geral || { permanente: 0, nao_permanente: 0, total_ativadas: 0, gvm_total: 0, gvct_total: 0, efetivo_total: 0 };
  const norte = data?.regioes?.norte || {};
  const sul = data?.regioes?.sul || {};
  const ai = data?.regioes?.aguas_internas || {};

  const totalAtivadas = Math.max(1, Number(geral.total_ativadas || 0));
  const pctNorte = Math.round(((norte.total_ativadas || 0) / totalAtivadas) * 100);
  const pctSul = Math.round(((sul.total_ativadas || 0) / totalAtivadas) * 100);
  const pctAi = Math.max(0, 100 - pctNorte - pctSul);

  const regioesList = [
    { key: 'norte', titulo: 'LITORAL NORTE', cor: '#0284C7', corClara: '#E0F2FE', dados: norte },
    { key: 'sul', titulo: 'LITORAL SUL', cor: '#059669', corClara: '#D1FAE5', dados: sul },
    { key: 'ai', titulo: 'ÁGUAS INTERNAS', cor: '#7C3AED', corClara: '#EDE9FE', dados: ai }
  ];

  const handleDownload = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const dataUrl = await toPng(cardRef.current, { cacheBust: true, pixelRatio: 2 });
      const link = document.createElement('a');
      const slugTurno = isTarde ? 'tarde' : 'manha';
      const slugData = (dataStr || 'cbmrs').replace(/\//g, '-');
      link.download = `boletim-turno-${slugTurno}-${slugData}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error('Erro ao gerar PNG do Boletim de Turno:', err);
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyText = () => {
    const emojiTurno = isTarde ? '🌅' : '☀️';
    let t = `${emojiTurno} *${isTarde ? 'Turno Tarde' : 'Turno Manhã'} — ${dataStr}*\n`;
    t += `🚨 *${opNum}ª Operação Verão — CBMRS*\n\n`;
    t += `🏖️ *RESUMO GERAL*\n`;
    t += `• GTA Permanente: *${geral.permanente}*\n`;
    t += `• GTA Não permanente: *${geral.nao_permanente}*\n`;
    t += `👉 *TOTAL GERAL ATIVADAS: ${geral.total_ativadas}*\n`;
    t += `👷 *EFETIVO TOTAL: ${geral.efetivo_total}* (GVM: ${geral.gvm_total} | GVCT: ${geral.gvct_total})\n\n`;

    regioesList.forEach(({ titulo, dados }) => {
      t += `📍 *${titulo}*\n`;
      t += `• Ativadas: *${dados.total_ativadas}* (Perm: ${dados.permanente} | Não Perm: ${dados.nao_permanente})\n`;
      t += `• Desativadas: ${dados.desativadas} | Inexistentes: ${dados.inexistentes}\n`;
      t += `• Efetivo: *${dados.total_efetivo}* (GVM: ${dados.gvm} | GVCT: ${dados.gvct})\n\n`;
    });

    t += `_CBMRS — Corpo de Bombeiros Militar do RS_`;

    navigator.clipboard.writeText(t);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
      {/* Barra de Ações */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.55rem',
        width: '100%',
        maxWidth: '640px',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', flex: '1 1 260px' }}>
          <button onClick={handleDownload} disabled={downloading} className="btn-primary" style={{ flex: '1 1 150px', padding: '0.5rem 0.75rem', fontSize: '0.84rem' }}>
            <Camera size={15} />
            {downloading ? 'Gerando PNG...' : '📸 Baixar Imagem (PNG)'}
          </button>
          <button onClick={handleCopyText} className="btn-secondary" style={{ flex: '1 1 150px', padding: '0.5rem 0.75rem', fontSize: '0.84rem' }}>
            {copied ? <Check size={15} color="#2ec4b6" /> : <Copy size={15} />}
            {copied ? 'Copiado!' : '📋 Copiar Texto'}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <div className="season-btn-group" style={{ padding: '2px' }}>
            {[
              { id: 'AUTO', label: 'Auto' },
              { id: 'MANHA', label: 'Manhã' },
              { id: 'TARDE', label: 'Tarde' }
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`season-btn ${turnoOverride === opt.id ? 'active' : ''}`}
                style={{ padding: '0.28rem 0.55rem', fontSize: '0.75rem' }}
                onClick={() => setTurnoOverride(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => loadBoletim(true)}
            disabled={refreshing}
            className="btn-secondary"
            style={{ padding: '0.42rem 0.65rem', fontSize: '0.78rem' }}
            title="Atualizar dados da aba enviar chefe"
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* CARTAZ EXECUTIVO — BOLETIM DE TURNO (640px nativo) */}
      <ResponsivePosterStage baseWidth={640}>
        <div
          ref={cardRef}
          style={{
            width: '640px',
            background: '#EEF2F7',
            fontFamily: "'Inter', Arial, Helvetica, sans-serif",
            color: '#0F172A',
            borderRadius: '10px',
            overflow: 'hidden',
            boxShadow: '0 18px 42px rgba(0, 0, 0, 0.55)'
          }}
        >
          {/* CABEÇALHO INSTITUCIONAL */}
          <div style={{
            background: 'linear-gradient(135deg, #07215A 0%, #0D2F7A 100%)',
            padding: '16px 20px 14px',
            borderBottom: `4px solid ${turnoAccent}`
          }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: '126px 1fr 72px',
              alignItems: 'center',
              gap: '10px'
            }}>
              <img
                src={logoVeraoTotal}
                alt="Operação Verão Total"
                style={{ height: '50px', width: 'auto', objectFit: 'contain', display: 'block', borderRadius: '6px' }}
              />

              <div style={{ textAlign: 'center', color: '#ffffff' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.12em', color: '#93C5FD', textTransform: 'uppercase' }}>
                  {opNum}ª Operação Verão &bull; CBMRS
                </div>
                <div style={{ fontSize: '21px', fontWeight: 900, letterSpacing: '0.02em', lineHeight: 1.15, marginTop: '2px' }}>
                  BOLETIM DE TURNO
                </div>
                <div style={{ fontSize: '11px', color: '#CBD5E1', marginTop: '2px' }}>
                  Guaritas Ativadas &amp; Efetivo Empregado
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <img
                  src={brasaoCbmrs}
                  alt="Brasão CBMRS"
                  style={{ height: '62px', width: '62px', objectFit: 'contain', display: 'block' }}
                />
              </div>
            </div>

            {/* Faixa de Turno e Data */}
            <div style={{
              marginTop: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px'
            }}>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: turnoBgSoft,
                border: `1.5px solid ${turnoAccent}`,
                color: '#FEF3C7',
                padding: '4px 14px',
                borderRadius: '999px',
                fontSize: '12px',
                fontWeight: 800,
                letterSpacing: '0.06em'
              }}>
                {isTarde ? <Sunset size={14} color={turnoAccent} /> : <Sun size={14} color={turnoAccent} />}
                {turnoLabel}
              </span>

              {dataStr && (
                <span style={{
                  background: 'rgba(255, 255, 255, 0.12)',
                  border: '1px solid rgba(255, 255, 255, 0.22)',
                  color: '#FFFFFF',
                  padding: '4px 14px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums'
                }}>
                  📅 {dataStr}
                </span>
              )}
            </div>
          </div>

          {/* CORPO DO BOLETIM */}
          <div style={{ padding: '16px 18px 18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* HERO KPIs GERAIS */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              {/* Card Total Guaritas */}
              <div style={{
                background: '#07215A',
                color: '#ffffff',
                borderRadius: '10px',
                padding: '12px 14px',
                boxShadow: '0 4px 12px rgba(7, 33, 90, 0.18)'
              }}>
                <div style={{ fontSize: '10px', fontWeight: 800, letterSpacing: '0.08em', color: '#93C5FD', textTransform: 'uppercase' }}>
                  Total Geral de Guaritas Ativadas
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: '4px' }}>
                  <span style={{ fontSize: '36px', fontWeight: 900, color: '#4ADE80', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                    {geral.total_ativadas}
                  </span>
                  <div style={{ textAlign: 'right', fontSize: '11px', lineHeight: 1.45, color: '#E2E8F0' }}>
                    <div>Permanentes: <strong style={{ color: '#fff' }}>{geral.permanente}</strong></div>
                    <div>Não Perm.: <strong style={{ color: '#FCD34D' }}>{geral.nao_permanente}</strong></div>
                  </div>
                </div>
              </div>

              {/* Card Total Efetivo */}
              <div style={{
                background: '#07215A',
                color: '#ffffff',
                borderRadius: '10px',
                padding: '12px 14px',
                boxShadow: '0 4px 12px rgba(7, 33, 90, 0.18)'
              }}>
                <div style={{ fontSize: '10px', fontWeight: 800, letterSpacing: '0.08em', color: '#93C5FD', textTransform: 'uppercase' }}>
                  Efetivo Total Empregado no Turno
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: '4px' }}>
                  <span style={{ fontSize: '36px', fontWeight: 900, color: '#38BDF8', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                    {geral.efetivo_total}
                  </span>
                  <div style={{ textAlign: 'right', fontSize: '11px', lineHeight: 1.45, color: '#E2E8F0' }}>
                    <div>GVM: <strong style={{ color: '#fff' }}>{geral.gvm_total}</strong></div>
                    <div>GVCT: <strong style={{ color: '#FCD34D' }}>{geral.gvct_total}</strong></div>
                  </div>
                </div>
              </div>
            </div>

            {/* BARRA DE DISTRIBUIÇÃO REGIONAL */}
            <div style={{
              background: '#FFFFFF',
              borderRadius: '8px',
              padding: '8px 12px',
              border: '1px solid #CBD5E1'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', fontWeight: 700, color: '#475569', marginBottom: '5px' }}>
                <span>DISTRIBUIÇÃO DAS GUARITAS ATIVADAS</span>
                <span>
                  <span style={{ color: '#0284C7' }}>● Norte {pctNorte}%</span>
                  {' · '}
                  <span style={{ color: '#059669' }}>● Sul {pctSul}%</span>
                  {' · '}
                  <span style={{ color: '#7C3AED' }}>● AI {pctAi}%</span>
                </span>
              </div>
              <div style={{ display: 'flex', height: '8px', borderRadius: '999px', overflow: 'hidden', background: '#E2E8F0' }}>
                <div style={{ width: `${pctNorte}%`, background: '#0284C7' }} />
                <div style={{ width: `${pctSul}%`, background: '#059669' }} />
                <div style={{ width: `${pctAi}%`, background: '#7C3AED' }} />
              </div>
            </div>

            {/* 3 CARDS REGIONAIS */}
            {regioesList.map(({ key, titulo, cor, corClara, dados }) => {
              const ativ = Number(dados.total_ativadas || 0);
              const desat = Number(dados.desativadas || 0);
              const baseOperacional = ativ + desat;
              const pctAtiv = baseOperacional > 0 ? Math.round((ativ / baseOperacional) * 100) : 0;

              return (
                <div
                  key={key}
                  style={{
                    background: '#FFFFFF',
                    borderRadius: '10px',
                    border: '1px solid #CBD5E1',
                    borderLeft: `6px solid ${cor}`,
                    padding: '11px 14px',
                    boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)'
                  }}
                >
                  {/* Cabeçalho da Região */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 900, color: '#0F172A', letterSpacing: '0.03em' }}>
                      {titulo}
                    </span>
                    <span style={{
                      background: corClara,
                      color: cor,
                      fontSize: '10px',
                      fontWeight: 800,
                      padding: '2px 9px',
                      borderRadius: '999px'
                    }}>
                      {pctAtiv}% das guaritas operacionais ativas
                    </span>
                  </div>

                  {/* Grade Interna: Guaritas (esq) + Efetivo (dir) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1.55fr 1fr', gap: '12px', alignItems: 'stretch' }}>
                    {/* Bloco Guaritas */}
                    <div style={{
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      padding: '8px 10px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                        <span style={{ fontSize: '10px', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>
                          Guaritas (GTA)
                        </span>
                        <span style={{ fontSize: '18px', fontWeight: 900, color: cor, fontVariantNumeric: 'tabular-nums' }}>
                          {ativ} <span style={{ fontSize: '10px', fontWeight: 700, color: '#475569' }}>ATIVADAS</span>
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', textAlign: 'center' }}>
                        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '6px', padding: '4px 2px' }}>
                          <div style={{ fontSize: '9px', color: '#64748B', fontWeight: 700 }}>Perm.</div>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>{dados.permanente ?? 0}</div>
                        </div>
                        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '6px', padding: '4px 2px' }}>
                          <div style={{ fontSize: '9px', color: '#64748B', fontWeight: 700 }}>Não Perm.</div>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>{dados.nao_permanente ?? 0}</div>
                        </div>
                        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '6px', padding: '4px 2px' }}>
                          <div style={{ fontSize: '9px', color: '#64748B', fontWeight: 700 }}>Desativ.</div>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#B45309' }}>{dados.desativadas ?? 0}</div>
                        </div>
                        <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '6px', padding: '4px 2px' }}>
                          <div style={{ fontSize: '9px', color: '#64748B', fontWeight: 700 }}>Inexist.</div>
                          <div style={{ fontSize: '13px', fontWeight: 800, color: '#64748B' }}>{dados.inexistentes ?? 0}</div>
                        </div>
                      </div>
                    </div>

                    {/* Bloco Efetivo */}
                    <div style={{
                      background: '#0F172A',
                      color: '#FFFFFF',
                      borderRadius: '8px',
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '10px', fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>
                          Efetivo
                        </span>
                        <span style={{ fontSize: '20px', fontWeight: 900, color: '#38BDF8', fontVariantNumeric: 'tabular-nums' }}>
                          {dados.total_efetivo ?? 0}
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '6px' }}>
                        <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '6px', padding: '4px 6px', textAlign: 'center' }}>
                          <div style={{ fontSize: '9px', color: '#CBD5E1', fontWeight: 700 }}>GVM</div>
                          <div style={{ fontSize: '14px', fontWeight: 800, color: '#FFFFFF' }}>{dados.gvm ?? 0}</div>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: '6px', padding: '4px 6px', textAlign: 'center' }}>
                          <div style={{ fontSize: '9px', color: '#CBD5E1', fontWeight: 700 }}>GVCT</div>
                          <div style={{ fontSize: '14px', fontWeight: 800, color: '#FCD34D' }}>{dados.gvct ?? 0}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* RODAPÉ */}
          <div style={{
            background: '#07215A',
            color: '#CBD5E1',
            padding: '8px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '10px',
            fontWeight: 700
          }}>
            <span>CORPO DE BOMBEIROS MILITAR DO RIO GRANDE DO SUL (CBMRS)</span>
            <span style={{ color: turnoAccent }}>{turnoLabel} {dataStr ? `• ${dataStr}` : ''}</span>
          </div>
        </div>
      </ResponsivePosterStage>
    </div>
  );
}
