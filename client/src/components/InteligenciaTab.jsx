import React, { useState, useEffect } from 'react';
import { Wind, Flag, Users, Clock, AlertTriangle, Thermometer, CloudSun, Waves, LifeBuoy } from 'lucide-react';

export default function InteligenciaTab({ temporadaAtiva, operacaoAtiva, refreshTrigger }) {
  const [listaOperacoes, setListaOperacoes] = useState([]);
  const [operacao, setOperacao] = useState(
    operacaoAtiva?.numero_operacao ? String(operacaoAtiva.numero_operacao) : ''
  );
  const [temporada, setTemporada] = useState(temporadaAtiva || 'Total');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/operacoes')
      .then(r => r.json())
      .then(ops => {
        if (Array.isArray(ops)) {
          setListaOperacoes(ops);
          if (!operacao) {
            const ativa = ops.find(o => o.ativa === 1) || ops[0];
            if (ativa) setOperacao(String(ativa.numero_operacao));
          }
        }
      })
      .catch(console.error);
  }, [refreshTrigger]);

  useEffect(() => {
    if (operacaoAtiva?.numero_operacao) {
      setOperacao(String(operacaoAtiva.numero_operacao));
    }
  }, [operacaoAtiva?.numero_operacao]);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ temporada });
    if (operacao) params.append('operacao', operacao);
    fetch(`/api/estatisticas?${params.toString()}`)
      .then(r => r.json())
      .then(res => setData(res))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [operacao, temporada, refreshTrigger]);

  if (loading && !data) {
    return <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Calculando estatísticas de inteligência climática...</div>;
  }

  const {
    ventos = [],
    bandeiras = [],
    faixa_etaria = [],
    faixa_horaria = [],
    tipos = [],
    equipamentos = {},
    temperatura_resumo = {},
    faixa_temperatura = [],
    temperatura_agua_resumo = {},
    faixa_temperatura_agua = [],
    mar_resumo = {},
    corrente_direcoes = [],
    condicoes_clima = []
  } = data || {};

  // Calcula totais para barras percentuais
  const totalVentos = ventos.reduce((acc, v) => acc + v.quantidade, 0) || 1;
  const totalBandeiras = bandeiras.reduce((acc, b) => acc + b.quantidade, 0) || 1;
  const totalHoras = faixa_horaria.reduce((acc, h) => acc + h.total, 0) || 1;
  const totalTemp = faixa_temperatura.reduce((acc, t) => acc + t.quantidade, 0) || 1;
  const totalTempAgua = faixa_temperatura_agua.reduce((acc, t) => acc + t.quantidade, 0) || 1;
  const totalCorrentes = corrente_direcoes.reduce((acc, c) => acc + c.quantidade, 0) || 1;
  const totalClima = condicoes_clima.reduce((acc, c) => acc + c.quantidade, 0) || 1;

  const getTempBarColor = (faixa) => {
    if (faixa.includes('Até 20')) return '#38bdf8';
    if (faixa.includes('20,1')) return '#2ec4b6';
    if (faixa.includes('24,1')) return '#ffb703';
    if (faixa.includes('28,1')) return '#f97316';
    if (faixa.includes('Acima')) return '#ef233c';
    return '#64748b';
  };

  const getClimaEmoji = (cond) => {
    const s = String(cond || '').toLowerCase();
    if (s.includes('trovoada') || s.includes('tempestade')) return '⛈️';
    if (s.includes('chuva') || s.includes('garoa') || s.includes('chuvisco')) return '🌧️';
    if (s.includes('limpo') || s.includes('ensolarado') || s.includes('sol')) return '☀️';
    if (s.includes('dispersas') || s.includes('poucas') || s.includes('parcial')) return '⛅';
    if (s.includes('nublado') || s.includes('algumas nuvens') || s.includes('nuvens')) return '☁️';
    if (s.includes('nevoa') || s.includes('névoa') || s.includes('neblina')) return '🌫️';
    return '🌤️';
  };

  return (
    <div>
      {/* Seletor de Operação e Temporada para os Gráficos */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.35rem', color: 'white' }}>
            Painel de Inteligência Climática, Perfil e Tipologia
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Cruzamento estatístico dos salvamentos para embasamento de escalas, prevenção e divulgação.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem' }}>
            <label style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Operação:</label>
            <select
              value={operacao || (operacaoAtiva?.numero_operacao ? String(operacaoAtiva.numero_operacao) : '10')}
              onChange={(e) => setOperacao(e.target.value)}
              style={{ background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem 0.65rem', borderRadius: '4px', fontSize: '0.82rem' }}
            >
              {listaOperacoes.length > 0 ? (
                listaOperacoes.map((op) => (
                  <option key={op.id} value={String(op.numero_operacao)}>
                    {op.nome}{op.ativa === 1 ? ' (Ativa)' : ''}
                  </option>
                ))
              ) : (
                <option value={String(operacaoAtiva?.numero_operacao || 10)}>
                  {operacaoAtiva?.nome || '10ª Operação Verão 2026/2027'} (Ativa)
                </option>
              )}
              <option value="todas">Todas as Operações</option>
            </select>
          </div>

          <div className="season-btn-group">
            {[
              { id: 'Total', label: 'Operação Completa' },
              { id: 'Pre', label: 'Pré-Operação' },
              { id: 'Alta', label: 'Alta Temporada' },
              { id: 'Baixa', label: 'Baixa Temporada' }
            ].map((t) => (
              <button
                key={t.id}
                className={`season-btn ${temporada === t.id ? 'active' : ''}`}
                onClick={() => setTemporada(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Grid de Gráficos e Tabelas */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>
        
        {/* Gráfico 1: Ventos */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#48cae4', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <Wind size={18} />
            Salvamentos por Direção do Vento
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {ventos.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem 0', textAlign: 'center' }}>
                Nenhum salvamento registrado para a operação/fase selecionada.
              </div>
            ) : ventos.map((v) => {
              const pct = ((v.quantidade / totalVentos) * 100).toFixed(1);
              return (
                <div key={v.direcao} style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                    <span style={{ fontWeight: 600 }}>{v.direcao}</span>
                    <span style={{ color: 'var(--text-muted)' }}><strong>{v.quantidade}</strong> ({pct}%)</span>
                  </div>
                  <div style={{ height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: v.direcao.includes('Nordeste') ? 'var(--cbm-red)' : 'var(--cbm-blue)' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gráfico 2: Salvamentos por Bandeira */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#ffb703', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <Flag size={18} />
            Salvamentos por Bandeira
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            {bandeiras.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem 0', textAlign: 'center' }}>
                Nenhum salvamento registrado para a operação/fase selecionada.
              </div>
            ) : bandeiras.map((b) => {
              const pct = ((b.quantidade / totalBandeiras) * 100).toFixed(1);
              const badgeClass =
                b.bandeira === 'VERDE' ? 'badge-green' :
                b.bandeira === 'AMARELA' ? 'badge-yellow' :
                b.bandeira === 'VERMELHA' ? 'badge-red' : 'badge-dark';
              const barColor =
                b.bandeira === 'VERDE' ? '#2ec4b6' :
                b.bandeira === 'AMARELA' ? '#ffb703' :
                b.bandeira === 'VERMELHA' ? '#ef233c' : '#64748b';
              return (
                <div key={b.bandeira} style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                    <span className={`badge ${badgeClass}`}>{b.bandeira}</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      <strong style={{ color: 'white', fontSize: '0.92rem' }}>{b.quantidade}</strong> ({pct}%)
                    </span>
                  </div>
                  <div style={{ height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: barColor }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gráfico 2B: Equipamentos Utilizados */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
            <LifeBuoy size={18} />
            Equipamentos Utilizados
          </h3>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.9rem', fontSize: '0.78rem' }}>
            <span className="badge badge-moto">🚤 Motoaquática: {equipamentos.motoaquatica || 0}</span>
            <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.16)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.4)' }}>
              🚁 Helicóptero: {equipamentos.helicoptero || 0}
            </span>
            <span className="badge" style={{ background: 'rgba(255, 183, 3, 0.16)', color: '#fde68a', border: '1px solid rgba(255, 183, 3, 0.4)' }}>
              Quadriciclo: {equipamentos.quadriciclo || 0}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {(!equipamentos.lista || equipamentos.lista.length === 0) ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem', padding: '0.75rem 0', textAlign: 'center' }}>
                {equipamentos.total_salvamentos > 0
                  ? 'Sem equipamentos específicos discriminados nos registros selecionados.'
                  : 'Nenhum salvamento registrado para a operação/fase selecionada.'}
              </div>
            ) : equipamentos.lista.map((eq) => {
              const baseTotal = equipamentos.total_salvamentos || 1;
              const pct = ((eq.quantidade / baseTotal) * 100).toFixed(1);
              const barColor =
                eq.equipamento === 'MOTOAQUÁTICA' ? '#38bdf8' :
                eq.equipamento === 'HELICÓPTERO' ? '#ef233c' :
                eq.equipamento === 'QUADRICICLO' ? '#ffb703' : '#2ec4b6';
              return (
                <div key={eq.equipamento} style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                    <span style={{ fontWeight: 600 }}>{eq.equipamento}</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      <strong style={{ color: 'white' }}>{eq.quantidade}</strong> ({pct}%)
                    </span>
                  </div>
                  <div style={{ height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: barColor }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gráfico 3: Faixa Horária de Risco */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#2ec4b6', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <Clock size={18} />
            Distribuição por Faixa Horária (Picos de Afogamento)
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {faixa_horaria.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem 0', textAlign: 'center' }}>
                Nenhum salvamento registrado para a operação/fase selecionada.
              </div>
            ) : faixa_horaria.map((h) => {
              const pct = ((h.total / totalHoras) * 100).toFixed(1);
              const isPeak = h.faixa.includes('14:31') || h.faixa.includes('16:31');
              return (
                <div key={h.faixa} style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                    <span style={{ fontWeight: isPeak ? 700 : 500, color: isPeak ? '#ef233c' : 'white' }}>
                      {h.faixa} {isPeak && '🔥'}
                    </span>
                    <span><strong>{h.total}</strong> ocorrências ({pct}%)</span>
                  </div>
                  <div style={{ height: '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: isPeak ? '#ef233c' : '#2ec4b6' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gráfico 4: Salvamentos por Faixa de Temperatura (°C) */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#fb923c', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
            <Thermometer size={18} />
            Salvamentos por Temperatura (°C)
          </h3>

          {temperatura_resumo?.com_registro > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginBottom: '1rem', textAlign: 'center', fontSize: '0.78rem' }}>
              <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '0.4rem' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Média</div>
                <strong style={{ color: '#fb923c', fontSize: '0.95rem' }}>{String(temperatura_resumo.media).replace('.', ',')}°C</strong>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '0.4rem' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Mínima</div>
                <strong style={{ color: '#38bdf8', fontSize: '0.95rem' }}>{String(temperatura_resumo.minima).replace('.', ',')}°C</strong>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: '0.4rem' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Máxima</div>
                <strong style={{ color: '#ef233c', fontSize: '0.95rem' }}>{String(temperatura_resumo.maxima).replace('.', ',')}°C</strong>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {faixa_temperatura.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem 0', textAlign: 'center' }}>
                Nenhum salvamento registrado para a operação/fase selecionada.
              </div>
            ) : faixa_temperatura.map((t) => {
              const pct = ((t.quantidade / totalTemp) * 100).toFixed(1);
              const barColor = getTempBarColor(t.faixa);
              const isHot = t.faixa.includes('28,1') || t.faixa.includes('Acima');
              return (
                <div key={t.faixa} style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                    <span style={{ fontWeight: isHot ? 700 : 600, color: isHot ? barColor : 'white' }}>
                      {t.faixa} {t.faixa.includes('Acima') ? '🔥' : ''}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}><strong>{t.quantidade}</strong> ({pct}%)</span>
                  </div>
                  <div style={{ height: '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: barColor }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gráfico 4B: Condições do Mar — Temperatura da Água, Ondas & Correntes (Somente Mar) */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
            <Waves size={18} />
            Mar: Água, Ondas &amp; Correntes
          </h3>

          {(temperatura_agua_resumo?.com_registro > 0 || mar_resumo?.com_registro > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginBottom: '1rem', textAlign: 'center', fontSize: '0.76rem' }}>
              <div style={{ background: 'rgba(56, 189, 248, 0.06)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '6px', padding: '0.4rem' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>Água Média</div>
                <strong style={{ color: '#38bdf8', fontSize: '0.92rem' }}>
                  {temperatura_agua_resumo?.media !== null && temperatura_agua_resumo?.media !== undefined
                    ? `${String(temperatura_agua_resumo.media).replace('.', ',')}°C`
                    : '--'}
                </strong>
              </div>
              <div style={{ background: 'rgba(56, 189, 248, 0.06)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '6px', padding: '0.4rem' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>Onda Média / Máx</div>
                <strong style={{ color: '#2ec4b6', fontSize: '0.92rem' }}>
                  {mar_resumo?.onda_media_m !== null && mar_resumo?.onda_media_m !== undefined
                    ? `${String(mar_resumo.onda_media_m).replace('.', ',')}m (${String(mar_resumo.onda_max_m).replace('.', ',')}m)`
                    : '--'}
                </strong>
                {mar_resumo?.periodo_medio_s && (
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Período {String(mar_resumo.periodo_medio_s).replace('.', ',')}s</div>
                )}
              </div>
              <div style={{ background: 'rgba(56, 189, 248, 0.06)', border: '1px solid rgba(56, 189, 248, 0.25)', borderRadius: '6px', padding: '0.4rem' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>Corrente Média</div>
                <strong style={{ color: '#fde047', fontSize: '0.92rem' }}>
                  {mar_resumo?.corrente_media_kmh !== null && mar_resumo?.corrente_media_kmh !== undefined
                    ? `${String(mar_resumo.corrente_media_kmh).replace('.', ',')} km/h`
                    : '--'}
                </strong>
                {mar_resumo?.corrente_max_kmh && (
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Máx {String(mar_resumo.corrente_max_kmh).replace('.', ',')} km/h</div>
                )}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {faixa_temperatura_agua.length === 0 && corrente_direcoes.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.84rem', padding: '1rem 0', textAlign: 'center' }}>
                Sem registros oceanográficos para o filtro atual (aplicável somente às guaritas de mar).
              </div>
            ) : (
              <>
                {faixa_temperatura_agua.map((t) => {
                  const pct = ((t.quantidade / totalTempAgua) * 100).toFixed(1);
                  return (
                    <div key={t.faixa} style={{ fontSize: '0.82rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                        <span style={{ fontWeight: 600 }}>🌡️ Água {t.faixa}</span>
                        <span style={{ color: 'var(--text-muted)' }}><strong>{t.quantidade}</strong> ({pct}%)</span>
                      </div>
                      <div style={{ height: '7px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #0284c7, #2ec4b6)' }} />
                      </div>
                    </div>
                  );
                })}

                {corrente_direcoes.length > 0 && (
                  <div style={{ marginTop: '0.45rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#7dd3fc', marginBottom: '0.45rem' }}>
                      Direção da Corrente Marítima
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      {corrente_direcoes.map((c) => {
                        const pct = ((c.quantidade / totalCorrentes) * 100).toFixed(1);
                        return (
                          <div key={c.direcao} style={{ fontSize: '0.8rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.18rem' }}>
                              <span style={{ fontWeight: 600 }}>🧭 Corrente {c.direcao}</span>
                              <span style={{ color: 'var(--text-muted)' }}><strong>{c.quantidade}</strong> ({pct}%)</span>
                            </div>
                            <div style={{ height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', background: '#38bdf8' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Gráfico 5: Salvamentos por Condição do Clima */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#fde047', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <CloudSun size={18} />
            Salvamentos por Condição do Clima
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {condicoes_clima.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem 0', textAlign: 'center' }}>
                Nenhum salvamento registrado para a operação/fase selecionada.
              </div>
            ) : condicoes_clima.map((c) => {
              const pct = ((c.quantidade / totalClima) * 100).toFixed(1);
              return (
                <div key={c.condicao} style={{ fontSize: '0.82rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                    <span style={{ fontWeight: 600 }}>
                      {getClimaEmoji(c.condicao)} {c.condicao}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}><strong>{c.quantidade}</strong> ({pct}%)</span>
                  </div>
                  <div style={{ height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: c.condicao === 'Não Informado' ? '#64748b' : '#eab308' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gráfico 6: Tipologia e Graus de Afogamento */}
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#ef233c', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <AlertTriangle size={18} />
            Tipologia de Ocorrência & Graus Médicos
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
            {tipos.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem 0', textAlign: 'center' }}>
                Nenhum salvamento registrado para a operação/fase selecionada.
              </div>
            ) : tipos.map((t, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '4px' }}>
                <span>
                  <strong>{t.tipo_salvamento}</strong>
                  {t.grau > 0 && <span style={{ color: 'var(--cbm-yellow)', marginLeft: '0.5rem' }}>(Grau {t.grau})</span>}
                </span>
                <strong style={{ color: t.tipo_salvamento.includes('MORTE') ? '#ef233c' : 'white' }}>{t.total}</strong>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
