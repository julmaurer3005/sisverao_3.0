import React, { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  ComposedChart,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import {
  LayoutDashboard,
  Filter,
  TrendingUp,
  TrendingDown,
  MapPin,
  Wind,
  Clock,
  Users,
  ShieldAlert,
  Anchor,
  RotateCcw,
  AlertTriangle
} from 'lucide-react';
import MapaCalorRS from './MapaCalorRS';

const BBM_LIST = [
  '1º BBM', '2º BBM', '3º BBM', '4º BBM', '5º BBM', '6º BBM',
  '7º BBM', '8º BBM', '9º BBM', '10º BBM', '11º BBM', '12º BBM', '13º BBM'
];

const EQUIP_COLORS = ['#00b4d8', '#ef233c', '#ffb703', '#334155'];
const GRAU_COLORS = ['#2ec4b6', '#38bdf8', '#fbbf24', '#fb923c', '#ef4444', '#b91c1c', '#7f1d1d'];

const tooltipStyle = {
  backgroundColor: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#f8fafc'
};

function DeltaBadge({ pct, invertColors = false }) {
  if (pct === null || pct === undefined) return null;
  const isUp = pct > 0;
  const good = invertColors ? !isUp : isUp;
  const color = pct === 0 ? '#94a3b8' : good ? '#2ec4b6' : '#f87171';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.73rem', fontWeight: 700, color }}>
      {isUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {pct > 0 ? `+${pct}%` : `${pct}%`} vs op. ant.
    </span>
  );
}

export default function AnalyticsDashboardTab({ operacaoAtiva, refreshTrigger }) {
  const [listaOperacoes, setListaOperacoes] = useState([]);
  const [operacao, setOperacao] = useState(
    operacaoAtiva?.numero_operacao ? String(operacaoAtiva.numero_operacao) : ''
  );
  const [temporada, setTemporada] = useState('Total');
  const [litoral, setLitoral] = useState('Todos');
  const [bbm, setBbm] = useState('Todos');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [compMetrica, setCompMetrica] = useState('salv'); // 'salv' | 'prev' | 'av'

  const [data, setData] = useState(null);
  const [alertasRisco, setAlertasRisco] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/alertas-risco')
      .then(r => r.json())
      .then(res => {
        if (res && res.success && Array.isArray(res.alertas)) {
          setAlertasRisco(res.alertas);
        }
      })
      .catch(() => {});
  }, [refreshTrigger]);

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
    if (operacaoAtiva?.numero_operacao && !operacao) {
      setOperacao(String(operacaoAtiva.numero_operacao));
    }
  }, [operacaoAtiva?.numero_operacao]);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ temporada, litoral, bbm });
    if (operacao) params.append('operacao', operacao);
    if (dataInicio) params.append('data_inicio', dataInicio);
    if (dataFim) params.append('data_fim', dataFim);

    fetch(`/api/analytics?${params.toString()}`)
      .then(r => r.json())
      .then(res => setData(res))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [operacao, temporada, litoral, bbm, dataInicio, dataFim, refreshTrigger]);

  const handleResetFilters = () => {
    setOperacao(operacaoAtiva?.numero_operacao ? String(operacaoAtiva.numero_operacao) : '10');
    setTemporada('Total');
    setLitoral('Todos');
    setBbm('Todos');
    setDataInicio('');
    setDataFim('');
  };

  if (loading && !data) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
        Carregando Dashboard Analítico do SISVERÃO...
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const equip = kpis.equipamentos || {};
  const delta = kpis.comparativo_anterior || {};
  const comparativoOps = data?.comparativo_operacoes || [];
  const serieTemporal = data?.serie_temporal || [];
  const rankingPraias = data?.ranking_praias || [];
  const rankingGuaritas = data?.ranking_guaritas || [];
  const rankingBbm = data?.ranking_bbm || [];
  const distHoraria = data?.distribuicao_horaria || [];
  const ventos = (data?.ventos || []).slice(0, 8);
  const perfilIdade = data?.perfil_faixa_etaria || [];
  const graus = data?.graus_afogamento || [];
  const topUfs = data?.top_ufs || [];
  const bandeiras = data?.bandeiras || [];

  const equipPieData = [
    { name: 'Motoaquática', value: equip.motoaquatica || 0 },
    { name: 'Helicóptero', value: equip.helicoptero || 0 },
    { name: 'Quadriciclo', value: equip.quadriciclo || 0 },
    { name: 'Resgate Padrão', value: equip.sem_apoio_motorizado || 0 }
  ].filter(d => d.value > 0);

  const compKeyMap = {
    salv: { op7: 'op7_salv', op8: 'op8_salv', op9: 'op9_salv', op10: 'op10_salv', label: 'Salvamentos Acumulados' },
    prev: { op7: 'op7_prev', op8: 'op8_prev', op9: 'op9_prev', op10: 'op10_prev', label: 'Prevenções Acumuladas' },
    av: { op7: 'op7_av', op8: 'op8_av', op9: 'op9_av', op10: 'op10_av', label: 'Lesões por Água-Viva Acumuladas' }
  }[compMetrica];

  const isSemRegistros = (kpis.salvamentos_total || 0) === 0 && (kpis.prevencoes || 0) === 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Cabeçalho + Filtros Globais */}
      <div className="form-card" style={{ padding: '1.15rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.3rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
              <LayoutDashboard size={20} color="var(--cbm-red)" />
              Dashboard Analítico & Inteligência Operacional (BI)
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Série histórica das últimas operações (7ª, 8ª, 9ª e 10ª Op.), criticidade por guarita, clima e equipamentos.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {operacao !== '9' && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setOperacao('9')}
                style={{ fontSize: '0.78rem', padding: '0.4rem 0.75rem', borderColor: 'rgba(56, 189, 248, 0.4)', color: '#38bdf8' }}
                title="Visualizar imediatamente os 853 salvamentos e 500 mil prevenções da 9ª Operação"
              >
                Ver 9ª Op. (Histórico)
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              onClick={handleResetFilters}
              style={{ fontSize: '0.78rem', padding: '0.4rem 0.75rem' }}
            >
              <RotateCcw size={13} /> Limpar Filtros
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
          <div>
            <label style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '3px' }}>
              <Filter size={12} /> Operação:
            </label>
            <select
              value={operacao || (operacaoAtiva?.numero_operacao ? String(operacaoAtiva.numero_operacao) : '10')}
              onChange={(e) => setOperacao(e.target.value)}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              {listaOperacoes.map((op) => (
                <option key={op.id} value={String(op.numero_operacao)}>
                  {op.nome}{op.ativa === 1 ? ' (Ativa)' : ''}
                </option>
              ))}
              <option value="todas">Todas as Operações (7ª a 10ª)</option>
            </select>
          </div>

          <div>
            <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Fase:</label>
            <select
              value={temporada}
              onChange={(e) => setTemporada(e.target.value)}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="Total">Operação Completa</option>
              <option value="Pre">Pré-Operação</option>
              <option value="Alta">Alta Temporada</option>
              <option value="Baixa">Baixa Temporada</option>
            </select>
          </div>

          <div>
            <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Litoral:</label>
            <select
              value={litoral}
              onChange={(e) => setLitoral(e.target.value)}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="Todos">Todos os Litorais</option>
              <option value="Norte">Litoral Norte</option>
              <option value="Sul">Litoral Sul</option>
              <option value="AI">Águas Internas</option>
            </select>
          </div>

          <div>
            <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Unidade (BBM):</label>
            <select
              value={bbm}
              onChange={(e) => setBbm(e.target.value)}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="Todos">Todos os BBMs</option>
              {BBM_LIST.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>

          <div>
            <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Data Início:</label>
            <input
              type="date"
              value={dataInicio}
              onChange={(e) => setDataInicio(e.target.value)}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
            />
          </div>

          <div>
            <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Data Fim:</label>
            <input
              type="date"
              value={dataFim}
              onChange={(e) => setDataFim(e.target.value)}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
            />
          </div>
        </div>
      </div>

      {/* Alertas Preditivos de Risco Climático */}
      {alertasRisco.length > 0 && (
        <div className="form-card" style={{ padding: '0.9rem 1.15rem', borderColor: 'rgba(239, 68, 68, 0.35)', background: 'rgba(15, 23, 42, 0.9)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.86rem', color: '#fbbf24', marginBottom: '0.6rem' }}>
            <AlertTriangle size={16} color="#fbbf24" />
            Radar Preditivo de Risco Climático (Tempo Real × Histórico CBMRS)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem' }}>
            {alertasRisco.map((a, idx) => {
              const borderCol = a.nivel === 'alto' ? '#ef4444' : a.nivel === 'medio' ? '#fbbf24' : '#2ec4b6';
              const bgCol = a.nivel === 'alto' ? 'rgba(239, 68, 68, 0.12)' : a.nivel === 'medio' ? 'rgba(255, 183, 3, 0.1)' : 'rgba(46, 196, 182, 0.08)';
              return (
                <div key={idx} style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: bgCol, borderLeft: `3px solid ${borderCol}`, fontSize: '0.77rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                    <strong style={{ color: 'white' }}>{a.local}</strong>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: borderCol }}>
                      Risco {a.nivel}
                    </span>
                  </div>
                  <div style={{ color: '#cbd5e1', lineHeight: 1.35 }}>{a.mensagem}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Aviso quando a operação selecionada ainda está zerada (ex: 10ª Op. antes do início) */}
      {isSemRegistros && (
        <div style={{
          background: 'rgba(255, 183, 3, 0.1)',
          border: '1px solid rgba(255, 183, 3, 0.35)',
          borderRadius: '8px',
          padding: '0.85rem 1.1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          fontSize: '0.84rem',
          color: '#fde68a'
        }}>
          <span>
            A seleção atual (<strong>{data?.filtro_aplicado?.operacao_nome}</strong>) ainda não possui volume operacional registrado. O comparativo histórico (7ª, 8ª e 9ª) abaixo já está ativo.
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button className="btn-secondary" style={{ fontSize: '0.78rem', padding: '0.35rem 0.7rem' }} onClick={() => setOperacao('9')}>
              Explorar 9ª Op. (2025/26)
            </button>
            <button className="btn-secondary" style={{ fontSize: '0.78rem', padding: '0.35rem 0.7rem' }} onClick={() => setOperacao('todas')}>
              Consolidado 7ª a 10ª
            </button>
          </div>
        </div>
      )}

      {/* Cards de KPI Executivos */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.85rem' }}>
        <div className="kpi-card kpi-salv">
          <div className="kpi-title">Salvamentos</div>
          <div className="kpi-value">{(kpis.salvamentos_total || 0).toLocaleString('pt-BR')}</div>
          <div className="kpi-sub"><DeltaBadge pct={delta.delta_salvamentos_pct} invertColors /></div>
        </div>

        <div className="kpi-card kpi-prev">
          <div className="kpi-title">Prevenções</div>
          <div className="kpi-value">{(kpis.prevencoes || 0).toLocaleString('pt-BR')}</div>
          <div className="kpi-sub"><DeltaBadge pct={delta.delta_prevencoes_pct} /></div>
        </div>

        <div className="kpi-card kpi-av">
          <div className="kpi-title">Água-Viva</div>
          <div className="kpi-value">{(kpis.agua_viva || 0).toLocaleString('pt-BR')}</div>
          <div className="kpi-sub"><DeltaBadge pct={delta.delta_agua_viva_pct} invertColors /></div>
        </div>

        <div className="kpi-card kpi-pe">
          <div className="kpi-title">Pessoas Encontradas</div>
          <div className="kpi-value">{(kpis.pessoas_encontradas || 0).toLocaleString('pt-BR')}</div>
          <div className="kpi-sub"><DeltaBadge pct={delta.delta_pessoas_pct} /></div>
        </div>

        <div className="kpi-card" style={{ borderLeft: '4px solid #38bdf8' }}>
          <div className="kpi-title">Apoio Motorizado</div>
          <div className="kpi-value" style={{ fontSize: '1.35rem' }}>
            {equip.moto_pct || 0}% <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 500 }}>Moto</span>
          </div>
          <div className="kpi-sub" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            Moto: {equip.motoaquatica || 0} &bull; Heli: {equip.helicoptero || 0} &bull; Quad: {equip.quadriciclo || 0}
          </div>
        </div>

        <div className="kpi-card" style={{ borderLeft: '4px solid #a855f7' }}>
          <div className="kpi-title">Efetivo & Perfil</div>
          <div className="kpi-value" style={{ fontSize: '1.35rem' }}>
            {kpis.media_gvs_por_salvamento || 0} <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>GVs/resgate</span>
          </div>
          <div className="kpi-sub" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            Média idade: {kpis.media_idade || 0} anos &bull; Óbitos: <strong style={{ color: '#f87171' }}>{kpis.obitos || 0}</strong>
          </div>
        </div>
      </div>

      {/* SEÇÃO 1: COMPARATIVO MULTI-OPERAÇÕES (7ª x 8ª x 9ª x 10ª) */}
      <div className="form-card" style={{ padding: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.05rem', color: 'white', margin: 0 }}>
              1. Comparativo Acumulado Multi-Operações (Dia 1 ao 80 — Alta Temporada)
            </h3>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {compKeyMap.label} comparando 7ª (23/24), 8ª (24/25), 9ª (25/26) e 10ª Op. (26/27)
            </span>
          </div>
          <div className="season-btn-group">
            {[
              { id: 'salv', label: 'Salvamentos' },
              { id: 'prev', label: 'Prevenções' },
              { id: 'av', label: 'Água-Viva' }
            ].map(m => (
              <button
                key={m.id}
                type="button"
                className={`season-btn ${compMetrica === m.id ? 'active' : ''}`}
                onClick={() => setCompMetrica(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ width: '100%', height: 290 }}>
          <ResponsiveContainer>
            <LineChart data={comparativoOps} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="dia" stroke="#94a3b8" fontSize={11} tickFormatter={(v) => `D${v}`} />
              <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${v}º Dia da Alta Temporada`} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line type="monotone" dataKey={compKeyMap.op7} name="7ª Op. (23/24)" stroke="#64748b" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey={compKeyMap.op8} name="8ª Op. (24/25)" stroke="#38bdf8" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey={compKeyMap.op9} name="9ª Op. (25/26)" stroke="#ffb703" strokeWidth={2.5} dot={false} />
              {compKeyMap.op10 && (
                <Line type="monotone" dataKey={compKeyMap.op10} name="10ª Op. (Atual)" stroke="#ef233c" strokeWidth={3} dot={{ r: 3 }} />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* SEÇÃO 2: SÉRIE TEMPORAL DIÁRIA (SALVAMENTOS vs PREVENÇÕES) */}
      <div className="form-card" style={{ padding: '1.25rem' }}>
        <div style={{ marginBottom: '0.85rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.05rem', color: 'white', margin: 0 }}>
            2. Curva Diária: Salvamentos vs. Ações Preventivas
          </h3>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Relação diária entre prevenção ativa e demanda de resgates ao longo do período filtrado
          </span>
        </div>

        {serieTemporal.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Sem série temporal diária para a operação/filtro selecionado.
          </div>
        ) : (
          <div style={{ width: '100%', height: 280 }}>
            <ResponsiveContainer>
              <ComposedChart data={serieTemporal} margin={{ top: 5, right: 15, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis yAxisId="left" stroke="#ef233c" fontSize={11} />
                <YAxis yAxisId="right" orientation="right" stroke="#2ec4b6" fontSize={11} tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(label, payload) => {
                    const item = payload?.[0]?.payload;
                    if (!item) return label;
                    const tags = [item.fim_de_semana ? 'Fim de Semana' : null, item.feriado].filter(Boolean).join(' • ');
                    return `${item.data}${tags ? ` (${tags})` : ''}`;
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar yAxisId="left" dataKey="salvamentos" name="Salvamentos" fill="#ef233c" radius={[3, 3, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="prevencoes" name="Prevenções" stroke="#2ec4b6" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* SEÇÃO 3: EQUIPAMENTOS EMPREGADOS + BANDEIRAS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem' }}>
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <Anchor size={18} />
            3. Equipamentos Empregados no Resgate
          </h3>
          {equipPieData.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Sem registros para exibir.
            </div>
          ) : (
            <div style={{ width: '100%', height: 245 }}>
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={equipPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {equipPieData.map((entry, idx) => (
                      <Cell key={entry.name} fill={EQUIP_COLORS[idx % EQUIP_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#ffb703', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <ShieldAlert size={18} />
            4. Condição do Mar (Bandeira) x Apoio Motorizado
          </h3>
          {bandeiras.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Sem registros para exibir.
            </div>
          ) : (
            <div style={{ width: '100%', height: 245 }}>
              <ResponsiveContainer>
                <BarChart data={bandeiras} margin={{ top: 5, right: 15, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="bandeira" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="total" name="Total Salv." fill="#64748b" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="motoaquatica" name="Motoaquática" fill="#00b4d8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="helicoptero" name="Helicóptero" fill="#ef233c" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="quadriciclo" name="Quadriciclo" fill="#ffb703" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* SEÇÃO 4: RANKINGS (TOP 10 PRAIAS & TOP 10 GUARITAS + BBMS) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem' }}>
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#f87171', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <MapPin size={18} />
            5. Top 10 Praias / Balneários Críticos
          </h3>
          {rankingPraias.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Sem registros para exibir.
            </div>
          ) : (
            <div style={{ width: '100%', height: 290 }}>
              <ResponsiveContainer>
                <BarChart data={rankingPraias} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                  <YAxis type="category" dataKey="praia" stroke="#e2e8f0" fontSize={10} width={115} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="salvamentos" name="Salvamentos" fill="#ef233c" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#2ec4b6', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <MapPin size={18} />
            6. Top 10 Guaritas com Mais Salvamentos
          </h3>
          {rankingGuaritas.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Sem guaritas identificadas para o filtro atual.
            </div>
          ) : (
            <div style={{ maxHeight: 290, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Guarita</th>
                    <th>Praia / Balneário</th>
                    <th style={{ textAlign: 'right' }}>Salv.</th>
                    <th style={{ textAlign: 'right' }}>Moto</th>
                  </tr>
                </thead>
                <tbody>
                  {rankingGuaritas.map((g, idx) => (
                    <tr key={`${g.guarita}_${idx}`}>
                      <td style={{ color: 'var(--text-muted)', fontWeight: 700 }}>{idx + 1}º</td>
                      <td><span className="badge badge-dark">{g.guarita}</span></td>
                      <td style={{ fontSize: '0.8rem' }}>{g.praia}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#ef233c' }}>{g.salvamentos}</td>
                      <td style={{ textAlign: 'right', color: '#38bdf8' }}>{g.motoaquatica}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* SEÇÃO 5: DISTRIBUIÇÃO HORÁRIA & DIREÇÃO DO VENTO */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem' }}>
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#2ec4b6', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <Clock size={18} />
            7. Distribuição Horária (Pico Crítico 15h–18h)
          </h3>
          <div style={{ width: '100%', height: 245 }}>
            <ResponsiveContainer>
              <BarChart data={distHoraria} margin={{ top: 5, right: 15, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="hora" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="salvamentos" name="Salvamentos" radius={[3, 3, 0, 0]}>
                  {distHoraria.map((entry) => (
                    <Cell key={entry.hora} fill={entry.pico ? '#ef233c' : '#2ec4b6'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#48cae4', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <Wind size={18} />
            8. Incidência por Direção do Vento
          </h3>
          {ventos.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Sem dados de vento registrados.
            </div>
          ) : (
            <div style={{ width: '100%', height: 245 }}>
              <ResponsiveContainer>
                <BarChart data={ventos} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                  <YAxis type="category" dataKey="direcao" stroke="#e2e8f0" fontSize={11} width={95} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="quantidade" name="Salvamentos" fill="#00b4d8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* SEÇÃO 6: PERFIL DEMOGRÁFICO, GRAUS E BBMS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#c084fc', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem' }}>
            <Users size={18} />
            9. Perfil das Vítimas (Faixa Etária x Sexo)
          </h3>
          {perfilIdade.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Sem registros para exibir.
            </div>
          ) : (
            <div style={{ width: '100%', height: 235 }}>
              <ResponsiveContainer>
                <BarChart data={perfilIdade} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="faixa" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="masculino" name="Masculino" fill="#38bdf8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="feminino" name="Feminino" fill="#f472b6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="form-card" style={{ padding: '1.25rem' }}>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1rem', color: '#fbbf24', marginBottom: '0.75rem' }}>
            10. Graus de Afogamento, Origem (UF) e BBMs
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.8rem' }}>
            <div>
              <div style={{ color: 'var(--text-muted)', fontWeight: 700, marginBottom: '0.4rem' }}>Tipologia / Grau</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {graus.map((g, idx) => (
                  <div key={g.grau} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '4px', borderLeft: `3px solid ${GRAU_COLORS[idx % GRAU_COLORS.length]}` }}>
                    <span>{g.grau}</span>
                    <strong>{g.total}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div style={{ color: 'var(--text-muted)', fontWeight: 700, marginBottom: '0.4rem' }}>Origem (UF) & BBMs</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBottom: '0.75rem' }}>
                {topUfs.map(u => (
                  <span key={u.uf} className="badge badge-dark" style={{ fontSize: '0.72rem' }}>
                    {u.uf}: <strong style={{ color: 'white', marginLeft: '3px' }}>{u.total}</strong>
                  </span>
                ))}
              </div>
              <div style={{ color: 'var(--text-muted)', fontWeight: 700, marginBottom: '0.35rem' }}>Top BBMs</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {rankingBbm.slice(0, 5).map(b => (
                  <div key={b.bbm} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                    <span>{b.bbm}</span>
                    <strong style={{ color: '#38bdf8' }}>{b.salvamentos}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* SEÇÃO 7: MAPA DE CALOR DA COSTA GAÚCHA & ÁGUAS INTERNAS (297 GUARITAS ATIVAS) */}
      <MapaCalorRS
        guaritas={data?.mapa_guaritas || []}
        resumoGuaritas={data?.resumo_guaritas || {}}
      />
    </div>
  );
}
