import React, { useEffect, useState } from 'react';
import {
  History, Search, RefreshCw, Download, Eye, X, ShieldAlert,
  ChevronLeft, ChevronRight, AlertCircle, Globe, Terminal
} from 'lucide-react';
import { getAuthToken } from '../utils/authFetch';

const ACAO_META = {
  LOGIN_SUCESSO: { label: 'Login', bg: 'rgba(46, 196, 182, 0.16)', color: '#2ec4b6', border: 'rgba(46, 196, 182, 0.4)' },
  LOGIN_FALHA: { label: 'Falha Login', bg: 'rgba(249, 115, 22, 0.18)', color: '#fb923c', border: 'rgba(249, 115, 22, 0.45)' },
  LOGIN_BLOQUEADO: { label: 'Bloqueio Força Bruta', bg: 'rgba(220, 38, 38, 0.25)', color: '#fca5a5', border: 'rgba(239, 68, 68, 0.65)' },
  LOGOUT: { label: 'Logout', bg: 'rgba(148, 163, 184, 0.16)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.35)' },
  ALTERAR_SENHA: { label: 'Alterar Senha', bg: 'rgba(168, 85, 247, 0.16)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.4)' },
  CADASTRO: { label: 'Cadastro', bg: 'rgba(34, 197, 94, 0.16)', color: '#4ade80', border: 'rgba(34, 197, 94, 0.4)' },
  IMPORTACAO: { label: 'Importação', bg: 'rgba(14, 165, 233, 0.16)', color: '#38bdf8', border: 'rgba(14, 165, 233, 0.4)' },
  EDICAO: { label: 'Edição', bg: 'rgba(255, 183, 3, 0.16)', color: '#fbbf24', border: 'rgba(255, 183, 3, 0.4)' },
  EXCLUSAO: { label: 'Exclusão', bg: 'rgba(239, 35, 60, 0.18)', color: '#f87171', border: 'rgba(239, 35, 60, 0.45)' }
};

const ENTIDADE_LABELS = {
  AUTENTICACAO: 'Autenticação',
  USUARIO: 'Usuário',
  SALVAMENTO: 'Salvamento',
  OPERACAO: 'Operação',
  RELATORIO_DIARIO: 'Relatório Diário',
  BALNEARIO: 'Balneário / Posto',
  PAINEL_TV: 'Painel TV',
  SISTEMA: 'Sistema'
};

function formatDateTimeBr(raw) {
  if (!raw) return '-';
  try {
    const iso = String(raw).includes('T') ? String(raw) : String(raw).replace(' ', 'T') + (String(raw).includes('+') || String(raw).endsWith('Z') ? '' : 'Z');
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return String(raw);
  }
}

export default function AdminLogsTab() {
  const [logs, setLogs] = useState([]);
  const [resumo, setResumo] = useState({ total: 0, logins_sucesso: 0, logins_falha: 0, cadastros: 0, edicoes: 0, exclusoes: 0 });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filtros
  const [q, setQ] = useState('');
  const [acao, setAcao] = useState('TODAS');
  const [entidade, setEntidade] = useState('TODAS');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');

  // Modal de detalhes
  const [selectedLog, setSelectedLog] = useState(null);

  const buildParams = (targetPage = page) => {
    const params = new URLSearchParams();
    params.set('page', String(targetPage));
    params.set('limit', '50');
    if (q.trim()) params.set('q', q.trim());
    if (acao !== 'TODAS') params.set('acao', acao);
    if (entidade !== 'TODAS') params.set('entidade', entidade);
    if (dataInicio) params.set('data_inicio', dataInicio);
    if (dataFim) params.set('data_fim', dataFim);
    return params;
  };

  const loadLogs = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const params = buildParams(targetPage);
      const res = await fetch(`/api/admin/logs?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        throw new Error(json?.error || 'Erro ao carregar logs de auditoria.');
      }
      setLogs(Array.isArray(json.logs) ? json.logs : []);
      setResumo(json.resumo || { total: 0, logins_sucesso: 0, logins_falha: 0, cadastros: 0, edicoes: 0, exclusoes: 0 });
      setTotal(Number(json.total || 0));
      setTotalPages(Number(json.totalPages || 1));
      setPage(Number(json.page || targetPage));
    } catch (err) {
      setError(err.message || 'Falha ao consultar auditoria.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs(1);
  }, [acao, entidade, dataInicio, dataFim]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadLogs(1);
  };

  const handleClearFilters = () => {
    setQ('');
    setAcao('TODAS');
    setEntidade('TODAS');
    setDataInicio('');
    setDataFim('');
    setTimeout(() => loadLogs(1), 0);
  };

  const exportCsvUrl = () => {
    const params = buildParams(1);
    params.set('token', getAuthToken());
    return `/api/admin/logs/export-csv?${params.toString()}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
      {/* Cabeçalho */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        background: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        padding: '1.15rem 1.4rem'
      }}>
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '1.25rem', color: '#f8fafc', marginBottom: '0.25rem' }}>
            <History size={22} color="var(--cbm-yellow)" />
            Logs de Acesso e Auditoria do Sistema
          </h2>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Rastreamento completo de logins, falhas de acesso, cadastros, edições e exclusões com histórico de alterações (exclusivo <strong style={{ color: 'var(--cbm-yellow)' }}>ADMIN</strong>).
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => loadLogs(page)}
            disabled={loading}
            className="btn-secondary"
            style={{ padding: '0.55rem 0.9rem', fontSize: '0.84rem' }}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Atualizar
          </button>

          <a
            href={exportCsvUrl()}
            download
            className="btn-primary"
            style={{ padding: '0.55rem 1rem', fontSize: '0.84rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <Download size={15} />
            Exportar CSV (Excel)
          </a>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.8rem' }}>
        <div className="kpi-card">
          <div className="kpi-label">Total de Eventos</div>
          <div className="kpi-value">{resumo.total.toLocaleString('pt-BR')}</div>
          <div className="kpi-sub">No filtro atual</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Logins (Acessos)</div>
          <div className="kpi-value" style={{ color: '#2ec4b6' }}>{resumo.logins_sucesso.toLocaleString('pt-BR')}</div>
          <div className="kpi-sub">Sessões autenticadas</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Falhas de Login</div>
          <div className="kpi-value" style={{ color: '#fb923c' }}>{resumo.logins_falha.toLocaleString('pt-BR')}</div>
          <div className="kpi-sub">Tentativas bloqueadas</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Cadastros / Imp.</div>
          <div className="kpi-value" style={{ color: '#4ade80' }}>{resumo.cadastros.toLocaleString('pt-BR')}</div>
          <div className="kpi-sub">Novos registros</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Edições</div>
          <div className="kpi-value" style={{ color: '#fbbf24' }}>{resumo.edicoes.toLocaleString('pt-BR')}</div>
          <div className="kpi-sub">Alterações salvas</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Exclusões</div>
          <div className="kpi-value" style={{ color: '#f87171' }}>{resumo.exclusoes.toLocaleString('pt-BR')}</div>
          <div className="kpi-sub">Registros removidos</div>
        </div>
      </div>

      {/* Barra de Filtros */}
      <form
        onSubmit={handleSearchSubmit}
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '0.9rem 1.1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '0.65rem',
          alignItems: 'end'
        }}
      >
        <div style={{ gridColumn: 'span 2', minWidth: '220px' }}>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
            Busca livre (usuário, ID funcional, e-mail, IP ou descrição)
          </label>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ex: SD SILVA, 3214567, exclusão, 187.x.x.x..."
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem 0.5rem 2.15rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: '#080d1a',
                color: '#f8fafc',
                fontSize: '0.84rem'
              }}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
            Tipo de Ação
          </label>
          <select
            value={acao}
            onChange={(e) => setAcao(e.target.value)}
            style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: '#080d1a', color: '#f8fafc', fontSize: '0.84rem' }}
          >
            <option value="TODAS">Todas as Ações</option>
            <option value="LOGIN_SUCESSO">Login (Sucesso)</option>
            <option value="LOGIN_FALHA">Falha de Login</option>
            <option value="LOGIN_BLOQUEADO">Bloqueio Força Bruta</option>
            <option value="LOGOUT">Logout</option>
            <option value="CADASTRO">Cadastro</option>
            <option value="EDICAO">Edição</option>
            <option value="EXCLUSAO">Exclusão</option>
            <option value="IMPORTACAO">Importação (Colar Aqui)</option>
            <option value="ALTERAR_SENHA">Alteração de Senha</option>
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
            Módulo / Entidade
          </label>
          <select
            value={entidade}
            onChange={(e) => setEntidade(e.target.value)}
            style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: '#080d1a', color: '#f8fafc', fontSize: '0.84rem' }}
          >
            <option value="TODAS">Todos os Módulos</option>
            <option value="AUTENTICACAO">Autenticação</option>
            <option value="USUARIO">Usuários</option>
            <option value="SALVAMENTO">Salvamentos</option>
            <option value="RELATORIO_DIARIO">Relatório Diário</option>
            <option value="OPERACAO">Operação</option>
            <option value="BALNEARIO">Balneários / Postos</option>
            <option value="PAINEL_TV">Painel TV</option>
          </select>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
            Data Início
          </label>
          <input
            type="date"
            value={dataInicio}
            onChange={(e) => setDataInicio(e.target.value)}
            style={{ width: '100%', padding: '0.48rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: '#080d1a', color: '#f8fafc', fontSize: '0.82rem' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
            Data Fim
          </label>
          <input
            type="date"
            value={dataFim}
            onChange={(e) => setDataFim(e.target.value)}
            style={{ width: '100%', padding: '0.48rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: '#080d1a', color: '#f8fafc', fontSize: '0.82rem' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.45rem' }}>
          <button type="submit" className="btn-primary" style={{ flex: 1, padding: '0.5rem 0.75rem', fontSize: '0.82rem' }}>
            Filtrar
          </button>
          <button type="button" onClick={handleClearFilters} className="btn-secondary" style={{ padding: '0.5rem 0.65rem', fontSize: '0.82rem' }}>
            Limpar
          </button>
        </div>
      </form>

      {error && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: '0.5rem',
          background: 'rgba(239, 35, 60, 0.14)', border: '1px solid rgba(239, 35, 60, 0.45)',
          color: '#fecaca', padding: '0.75rem 1rem', borderRadius: '10px', fontSize: '0.86rem'
        }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Tabela de Logs */}
      <div style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        overflowX: 'auto'
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
          <thead>
            <tr style={{ background: 'rgba(8, 13, 26, 0.75)', borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
              <th style={{ padding: '0.7rem 0.85rem', whiteSpace: 'nowrap' }}>Data / Hora</th>
              <th style={{ padding: '0.7rem 0.85rem' }}>Usuário</th>
              <th style={{ padding: '0.7rem 0.85rem' }}>Ação</th>
              <th style={{ padding: '0.7rem 0.85rem' }}>Módulo</th>
              <th style={{ padding: '0.7rem 0.85rem' }}>Descrição</th>
              <th style={{ padding: '0.7rem 0.85rem' }}>IP</th>
              <th style={{ padding: '0.7rem 0.85rem', textAlign: 'right' }}>Detalhes</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Carregando registros de auditoria...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Nenhum evento encontrado com os filtros aplicados.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const meta = ACAO_META[log.acao] || {
                  label: log.acao,
                  bg: 'rgba(148, 163, 184, 0.15)',
                  color: '#cbd5e1',
                  border: 'rgba(148, 163, 184, 0.35)'
                };
                const hasDiff = Boolean(log.dados_anteriores || log.dados_novos);

                return (
                  <tr key={log.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <td style={{ padding: '0.65rem 0.85rem', whiteSpace: 'nowrap', color: '#cbd5e1', fontVariantNumeric: 'tabular-nums', fontSize: '0.8rem' }}>
                      {formatDateTimeBr(log.created_at)}
                    </td>
                    <td style={{ padding: '0.65rem 0.85rem' }}>
                      <div style={{ fontWeight: 700, color: '#f8fafc' }}>
                        {log.usuario_nome_guerra || log.usuario_email || 'Não autenticado'}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                        {log.usuario_id_funcional ? `ID ${log.usuario_id_funcional}` : ''}
                        {log.usuario_id_funcional && log.usuario_perfil ? ' · ' : ''}
                        {log.usuario_perfil || ''}
                      </div>
                    </td>
                    <td style={{ padding: '0.65rem 0.85rem', whiteSpace: 'nowrap' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '0.18rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.73rem',
                        fontWeight: 700,
                        background: meta.bg,
                        color: meta.color,
                        border: `1px solid ${meta.border}`
                      }}>
                        {meta.label}
                      </span>
                    </td>
                    <td style={{ padding: '0.65rem 0.85rem', color: '#cbd5e1', whiteSpace: 'nowrap' }}>
                      {ENTIDADE_LABELS[log.entidade] || log.entidade}
                      {log.entidade_id && (
                        <span style={{ marginLeft: '0.3rem', fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                          #{log.entidade_id}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '0.65rem 0.85rem', color: '#e2e8f0', maxWidth: '380px' }}>
                      {log.descricao}
                    </td>
                    <td style={{ padding: '0.65rem 0.85rem', color: 'var(--text-muted)', fontSize: '0.78rem', fontVariantNumeric: 'tabular-nums' }}>
                      {log.ip || '-'}
                    </td>
                    <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="btn-secondary"
                        style={{
                          padding: '0.3rem 0.58rem',
                          fontSize: '0.75rem',
                          borderColor: hasDiff ? 'rgba(56, 189, 248, 0.45)' : undefined,
                          color: hasDiff ? '#7dd3fc' : undefined
                        }}
                      >
                        <Eye size={13} />
                        Detalhes
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginação */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
        <span>
          Exibindo página <strong style={{ color: '#fff' }}>{page}</strong> de <strong style={{ color: '#fff' }}>{totalPages}</strong> ({total.toLocaleString('pt-BR')} registros)
        </span>
        <div style={{ display: 'flex', gap: '0.45rem' }}>
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => loadLogs(page - 1)}
            className="btn-secondary"
            style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
          >
            <ChevronLeft size={14} /> Anterior
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => loadLogs(page + 1)}
            className="btn-secondary"
            style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
          >
            Próxima <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Modal de Detalhes / Diff Antes x Depois */}
      {selectedLog && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.75)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '1rem', zIndex: 1200, backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            width: '100%', maxWidth: '820px', maxHeight: '90vh', overflowY: 'auto',
            background: '#111d38', border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: '14px', padding: '1.4rem',
            boxShadow: '0 24px 48px rgba(0, 0, 0, 0.65)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f8fafc', fontSize: '1.08rem' }}>
                <ShieldAlert size={18} color="var(--cbm-yellow)" />
                Detalhes do Evento #{selectedLog.id}
              </h3>
              <button
                onClick={() => setSelectedLog(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: '0.65rem',
              background: '#080d1a',
              border: '1px solid var(--border-color)',
              borderRadius: '10px',
              padding: '0.85rem 1rem',
              fontSize: '0.82rem',
              marginBottom: '1rem'
            }}>
              <div><span style={{ color: 'var(--text-dim)' }}>Data/Hora:</span> <strong style={{ color: '#fff' }}>{formatDateTimeBr(selectedLog.created_at)}</strong></div>
              <div><span style={{ color: 'var(--text-dim)' }}>Ação:</span> <strong style={{ color: '#fbbf24' }}>{selectedLog.acao}</strong></div>
              <div><span style={{ color: 'var(--text-dim)' }}>Módulo:</span> <strong style={{ color: '#fff' }}>{selectedLog.entidade} {selectedLog.entidade_id ? `#${selectedLog.entidade_id}` : ''}</strong></div>
              <div><span style={{ color: 'var(--text-dim)' }}>Usuário:</span> <strong style={{ color: '#fff' }}>{selectedLog.usuario_nome_guerra || '-'} ({selectedLog.usuario_nome || '-'})</strong></div>
              <div><span style={{ color: 'var(--text-dim)' }}>ID Funcional / E-mail:</span> <strong style={{ color: '#cbd5e1' }}>{selectedLog.usuario_id_funcional || '-'} / {selectedLog.usuario_email || '-'}</strong></div>
              <div><span style={{ color: 'var(--text-dim)' }}>Perfil:</span> <strong style={{ color: '#38bdf8' }}>{selectedLog.usuario_perfil || '-'}</strong></div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Terminal size={13} color="var(--text-dim)" />
                <span style={{ color: '#cbd5e1' }}>{selectedLog.metodo_http} {selectedLog.rota} (HTTP {selectedLog.status_http})</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Globe size={13} color="var(--text-dim)" />
                <span style={{ color: '#cbd5e1' }}>IP: {selectedLog.ip || '-'}</span>
              </div>
            </div>

            <div style={{ marginBottom: '1rem', fontSize: '0.86rem', color: '#e2e8f0' }}>
              <strong style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.75rem', marginBottom: '0.2rem' }}>DESCRIÇÃO:</strong>
              {selectedLog.descricao}
            </div>

            {selectedLog.user_agent && (
              <div style={{ marginBottom: '1rem', fontSize: '0.75rem', color: 'var(--text-dim)', wordBreak: 'break-all' }}>
                <strong>Navegador / Dispositivo:</strong> {selectedLog.user_agent}
              </div>
            )}

            {(selectedLog.dados_anteriores || selectedLog.dados_novos) && (
              <div style={{ display: 'grid', gridTemplateColumns: selectedLog.dados_anteriores && selectedLog.dados_novos ? '1fr 1fr' : '1fr', gap: '0.85rem' }}>
                {selectedLog.dados_anteriores && (
                  <div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#fca5a5', marginBottom: '0.35rem' }}>
                      ANTES (Estado Anterior)
                    </div>
                    <pre style={{
                      background: '#080d1a',
                      border: '1px solid rgba(239, 35, 60, 0.3)',
                      borderRadius: '8px',
                      padding: '0.75rem',
                      fontSize: '0.74rem',
                      color: '#e2e8f0',
                      maxHeight: '300px',
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap'
                    }}>
                      {JSON.stringify(selectedLog.dados_anteriores, null, 2)}
                    </pre>
                  </div>
                )}

                {selectedLog.dados_novos && (
                  <div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#86efac', marginBottom: '0.35rem' }}>
                      DEPOIS (Novo Estado)
                    </div>
                    <pre style={{
                      background: '#080d1a',
                      border: '1px solid rgba(34, 197, 94, 0.3)',
                      borderRadius: '8px',
                      padding: '0.75rem',
                      fontSize: '0.74rem',
                      color: '#e2e8f0',
                      maxHeight: '300px',
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap'
                    }}>
                      {JSON.stringify(selectedLog.dados_novos, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.1rem' }}>
              <button onClick={() => setSelectedLog(null)} className="btn-secondary" style={{ padding: '0.45rem 1rem' }}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
