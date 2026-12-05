import React, { useState, useEffect, useRef } from 'react';
import { LayoutDashboard, Sparkles, Database, BarChart3, Shield, Flame, Settings, Clock, FileText, Tv, Pause, Play, SkipForward, X, HardDriveDownload, Smartphone, Users, LogOut, Monitor, History, KeyRound } from 'lucide-react';
import PreliminarTab from './components/PreliminarTab';
import ResumoDiarioTab from './components/ResumoDiarioTab';
import PainelTvTab from './components/PainelTvTab';
import LancamentoRapidoTab from './components/LancamentoRapidoTab';
import ExploradorTab from './components/ExploradorTab';
import InteligenciaTab from './components/InteligenciaTab';
import AnalyticsDashboardTab from './components/AnalyticsDashboardTab';
import ConfigOperacaoModal from './components/ConfigOperacaoModal';
import LoginPage from './components/LoginPage';
import AdminUsuariosTab from './components/AdminUsuariosTab';
import AdminLogsTab from './components/AdminLogsTab';
import AlterarSenhaModal from './components/AlterarSenhaModal';
import { getAuthToken, setAuthToken, clearAuthToken } from './utils/authFetch';

const getTodayIso = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getFaseAtualOperacao = (op, refDate = getTodayIso()) => {
  if (!op) return 'Total';
  if (op.data_inicio_pre && op.data_fim_pre && refDate >= op.data_inicio_pre && refDate <= op.data_fim_pre) {
    return 'Pre';
  }
  if (op.data_inicio_alta && op.data_fim_alta && refDate >= op.data_inicio_alta && refDate <= op.data_fim_alta) {
    return 'Alta';
  }
  if (op.data_inicio_baixa && op.data_fim_baixa && refDate >= op.data_inicio_baixa && refDate <= op.data_fim_baixa) {
    return 'Baixa';
  }
  return 'Total';
};

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState('resumo_diario');
  const [temporada, setTemporada] = useState('Total'); // 'Total' | 'Pre' | 'Alta' | 'Baixa'
  const autoTemporadaOpIdRef = useRef(null);
  const [dataRef, setDataRef] = useState(getTodayIso());
  const [fraseBuenas, setFraseBuenas] = useState('');
  const [operacaoAtiva, setOperacaoAtiva] = useState(null);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isSenhaModalOpen, setIsSenhaModalOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Validação de sessão salva no carregamento + listener de 401
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
    } else {
      fetch('/api/auth/me')
        .then(async (r) => {
          if (!r.ok) return null;
          return r.json();
        })
        .then((d) => {
          if (d && d.user) {
            if (d.refreshed_token) setAuthToken(d.refreshed_token);
            setCurrentUser(d.user);
          } else {
            clearAuthToken();
          }
        })
        .catch(() => {
          clearAuthToken();
        })
        .finally(() => setAuthChecking(false));
    }

    const onUnauthorized = () => {
      setCurrentUser(null);
      setActiveTab('resumo_diario');
    };
    window.addEventListener('sisverao:unauthorized', onUnauthorized);
    return () => window.removeEventListener('sisverao:unauthorized', onUnauthorized);
  }, []);

  const handleLogout = () => {
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuthToken();
    setCurrentUser(null);
    setActiveTab('resumo_diario');
  };

  // Modo Sala de Situação (Tela Cheia / TV)
  const [tvMode, setTvMode] = useState(false);
  const [tvPaused, setTvPaused] = useState(false);
  const tvSlides = ['painel_tv', 'analytics', 'resumo_diario', 'preliminar'];

  // Prompt de instalação PWA (Mobile / Desktop)
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Rotação automática das telas no Modo Sala de Situação (a cada 25 segundos)
  useEffect(() => {
    if (!tvMode || tvPaused) return;
    const timer = setInterval(() => {
      setActiveTab((prev) => {
        const idx = tvSlides.indexOf(prev);
        return tvSlides[(idx + 1) % tvSlides.length];
      });
    }, 25000);
    return () => clearInterval(timer);
  }, [tvMode, tvPaused]);

  const handleToggleTvMode = async () => {
    if (!tvMode) {
      setTvMode(true);
      setTvPaused(false);
      if (!tvSlides.includes(activeTab)) setActiveTab('analytics');
      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Ignora caso o navegador bloqueie fullscreen automático
      }
    } else {
      setTvMode(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  // Busca dados de status / operação ativa
  const loadOperacao = () => {
    fetch('/api/status')
      .then(async (r) => {
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) return null;
        return r.json();
      })
      .then(d => {
        if (d && d.operacao) {
          setOperacaoAtiva(d.operacao);
          const opKey = d.operacao.id ?? d.operacao.numero_operacao ?? 'default';
          if (autoTemporadaOpIdRef.current !== opKey) {
            autoTemporadaOpIdRef.current = opKey;
            setTemporada(getFaseAtualOperacao(d.operacao));
          }
        } else {
          setOperacaoAtiva({ numero_operacao: 10, nome: '10ª Operação Verão', ano_inicio: 2026, ano_fim: 2027 });
        }
      })
      .catch(() => {
        setOperacaoAtiva({ numero_operacao: 10, nome: '10ª Operação Verão', ano_inicio: 2026, ano_fim: 2027 });
      });
  };

  useEffect(() => {
    if (!currentUser) return;
    loadOperacao();
  }, [refreshTrigger, currentUser]);

  // Busca frase Buenas
  useEffect(() => {
    if (!currentUser) return;
    fetch('/api/buenas')
      .then(async (r) => {
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) return null;
        return r.json();
      })
      .then(d => {
        if (d && d.frase) setFraseBuenas(d.frase);
        else setFraseBuenas('Buenas e me espalho! Nos braços dos gaúchos!');
      })
      .catch(() => setFraseBuenas('Buenas e me espalho! Nos braços dos gaúchos!'));
  }, [currentUser]);

  const handleDataSaved = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  const handleOperacaoSaved = (updatedOp) => {
    setOperacaoAtiva(updatedOp);
    setRefreshTrigger(prev => prev + 1);
  };

  if (authChecking) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-primary)',
        color: 'var(--text-muted)',
        fontSize: '0.95rem'
      }}>
        Verificando sessão...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLoginSuccess={(user) => setCurrentUser(user)} />;
  }

  const isAdmin = currentUser.perfil === 'ADMIN';

  return (
    <div className={`app-container ${tvMode ? 'tv-mode' : ''}`}>
      {/* Header Institucional CBMRS */}
      <header className="header-top">
        <div className="brand-wrapper">
          <div className="brand-badge">
            <Flame size={20} style={{ display: 'inline', marginRight: '6px' }} />
            CBMRS
          </div>
          <div className="brand-title">
            <h1>SISVERÃO</h1>
            <p>
              Gestão e Inteligência de Salvamentos — <strong>{operacaoAtiva ? operacaoAtiva.nome : '10ª Operação Verão 2026/2027'}</strong>
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginLeft: 'auto', flexWrap: 'wrap' }}>
          {/* Banner Buenas Gaúcho */}
          {fraseBuenas && !tvMode && (
            <div className="buenas-banner">
              <span>🧉</span> {fraseBuenas}
            </div>
          )}

          {/* Botão Instalar App (PWA) */}
          {installPrompt && (
            <button
              onClick={handleInstallPwa}
              className="btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.8rem',
                padding: '0.45rem 0.75rem',
                borderColor: '#2ec4b6',
                color: '#2ec4b6'
              }}
              title="Instalar o SISVERÃO como aplicativo no celular ou desktop"
            >
              <Smartphone size={15} />
              <span>Instalar App</span>
            </button>
          )}

          {/* Botão Sala de Situação (Tela Cheia / TV) */}
          <button
            onClick={handleToggleTvMode}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.8rem',
              padding: '0.45rem 0.75rem',
              borderColor: tvMode ? '#ef233c' : 'rgba(56, 189, 248, 0.45)',
              color: tvMode ? '#fca5a5' : '#38bdf8',
              background: tvMode ? 'rgba(239, 35, 60, 0.16)' : 'rgba(56, 189, 248, 0.08)'
            }}
            title="Alterna tela cheia com rotação automática para monitores da Sala de Operações"
          >
            <Tv size={15} />
            <span>{tvMode ? 'Sair Sala TV' : 'Sala de Situação'}</span>
          </button>

          {/* Botão Backup SQLite 1-Clique */}
          {!tvMode && (
            <a
              href={`/api/backup/sqlite?token=${encodeURIComponent(getAuthToken())}`}
              download
              className="btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.8rem',
                padding: '0.45rem 0.75rem',
                textDecoration: 'none'
              }}
              title="Baixar cópia de segurança completa do banco de dados"
            >
              <HardDriveDownload size={15} />
              <span>Backup DB</span>
            </a>
          )}

          {/* Botão de Configuração de Operação & Marcos de Alta Temporada */}
          {!tvMode && (
            <button
              onClick={() => setIsConfigOpen(true)}
              className="btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontSize: '0.82rem',
                padding: '0.45rem 0.85rem',
                borderColor: 'var(--cbm-yellow)',
                color: 'var(--cbm-yellow)',
                background: 'rgba(255, 183, 3, 0.08)'
              }}
              title="Definir início e fim da Alta Temporada e gerenciar operações"
            >
              <Settings size={15} />
              <span>Configurar Operação</span>
            </button>
          )}

          {/* Identificação do Usuário Logado + Sair */}
          {!tvMode && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.32rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              fontSize: '0.78rem'
            }}>
              <button
                type="button"
                onClick={() => setIsSenhaModalOpen(true)}
                title="Minha Conta — Alterar senha"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  background: 'transparent',
                  border: 'none',
                  color: '#f8fafc',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: '0.1rem 0.2rem',
                  fontSize: '0.78rem'
                }}
              >
                <KeyRound size={13} color="var(--cbm-yellow)" />
                <span>{currentUser.nome_guerra}</span>
              </button>
              <span style={{
                fontSize: '0.68rem',
                fontWeight: 700,
                padding: '0.1rem 0.4rem',
                borderRadius: '999px',
                background: isAdmin ? 'rgba(255, 183, 3, 0.18)' : 'rgba(56, 189, 248, 0.16)',
                color: isAdmin ? '#fbbf24' : '#38bdf8'
              }}>
                {isAdmin ? 'ADMIN' : 'USUÁRIO'}
              </span>
              <button
                onClick={handleLogout}
                title="Sair do sistema"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  background: 'transparent',
                  border: 'none',
                  color: '#fca5a5',
                  cursor: 'pointer',
                  fontSize: '0.76rem',
                  padding: '0.1rem 0.25rem'
                }}
              >
                <LogOut size={14} />
                <span>Sair</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Navegação por Abas (Preliminar e Resumo Diário separados) */}
      <nav className="nav-tabs">
        <button
          className={`nav-tab-btn ${activeTab === 'preliminar' ? 'active' : ''}`}
          onClick={() => setActiveTab('preliminar')}
        >
          <Clock size={18} />
          Preliminar (14h)
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'resumo_diario' ? 'active' : ''}`}
          onClick={() => setActiveTab('resumo_diario')}
        >
          <FileText size={18} />
          Resumo Diário Oficial (Chefia)
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'painel_tv' ? 'active' : ''}`}
          onClick={() => setActiveTab('painel_tv')}
        >
          <Monitor size={18} />
          Painel TV (Estatísticas)
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'lancamento' ? 'active' : ''}`}
          onClick={() => setActiveTab('lancamento')}
        >
          <Sparkles size={18} />
          Lançamento Rápido
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'explorador' ? 'active' : ''}`}
          onClick={() => setActiveTab('explorador')}
        >
          <Database size={18} />
          Explorador Geral ({operacaoAtiva?.numero_operacao || 10}ª Op.)
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          <LayoutDashboard size={18} />
          Dashboard Analítico (BI)
        </button>

        <button
          className={`nav-tab-btn ${activeTab === 'inteligencia' ? 'active' : ''}`}
          onClick={() => setActiveTab('inteligencia')}
        >
          <BarChart3 size={18} />
          Inteligência Climática & Gráficos
        </button>

        {isAdmin && (
          <button
            className={`nav-tab-btn ${activeTab === 'admin_usuarios' ? 'active' : ''}`}
            onClick={() => setActiveTab('admin_usuarios')}
          >
            <Users size={18} />
            Admin de Usuários
          </button>
        )}

        {isAdmin && (
          <button
            className={`nav-tab-btn ${activeTab === 'admin_logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('admin_logs')}
          >
            <History size={18} />
            Logs &amp; Auditoria
          </button>
        )}
      </nav>

      {/* Conteúdo Principal */}
      <main className="main-content">
        {/* Barra Global de Seleção de Temporada (Alta vs Baixa) */}
        {(activeTab === 'preliminar' || activeTab === 'resumo_diario' || activeTab === 'painel_tv') && (
          <div className="season-selector-bar" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              <Shield size={16} color="var(--cbm-red)" />
              Fase Estatística:
            </div>
            <div className="season-btn-group">
              <button
                className={`season-btn ${temporada === 'Total' ? 'active' : ''}`}
                onClick={() => setTemporada('Total')}
              >
                Operação Completa (Total)
              </button>
              <button
                className={`season-btn ${temporada === 'Pre' ? 'active' : ''}`}
                onClick={() => setTemporada('Pre')}
              >
                Pré-Operação {operacaoAtiva?.data_inicio_pre && operacaoAtiva?.data_fim_pre && `(${operacaoAtiva.data_inicio_pre.split('-').reverse().slice(0, 2).join('/')} a ${operacaoAtiva.data_fim_pre.split('-').reverse().slice(0, 2).join('/')})`}
              </button>
              <button
                className={`season-btn ${temporada === 'Alta' ? 'active' : ''}`}
                onClick={() => setTemporada('Alta')}
              >
                Alta Temporada {operacaoAtiva?.data_inicio_alta && operacaoAtiva?.data_fim_alta && `(${operacaoAtiva.data_inicio_alta.split('-').reverse().slice(0, 2).join('/')} a ${operacaoAtiva.data_fim_alta.split('-').reverse().slice(0, 2).join('/')})`}
              </button>
              <button
                className={`season-btn ${temporada === 'Baixa' ? 'active' : ''}`}
                onClick={() => setTemporada('Baixa')}
              >
                Baixa Temporada {operacaoAtiva?.data_inicio_baixa && operacaoAtiva?.data_fim_baixa && `(${operacaoAtiva.data_inicio_baixa.split('-').reverse().slice(0, 2).join('/')} a ${operacaoAtiva.data_fim_baixa.split('-').reverse().slice(0, 2).join('/')})`}
              </button>
            </div>

            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              <span>
                Operação Ativa: <strong style={{ color: 'white' }}>{operacaoAtiva?.numero_operacao || 10}ª Op.</strong>
                {operacaoAtiva?.data_fim_alta && (
                  <span style={{ marginLeft: '6px', color: 'var(--cbm-yellow)' }}>
                    (Alta até {operacaoAtiva.data_fim_alta.split('-').reverse().join('/')})
                  </span>
                )}
              </span>
              <button
                onClick={() => setIsConfigOpen(true)}
                className="btn-secondary"
                style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
              >
                Editar Datas
              </button>
            </div>
          </div>
        )}

        {/* Renderização das Telas Separadas */}
        {activeTab === 'preliminar' && (
          <PreliminarTab
            key={`prelim-${refreshTrigger}-${temporada}-${operacaoAtiva?.id}`}
            temporada={temporada}
            dataRef={dataRef}
            onDataChange={setDataRef}
          />
        )}

        {activeTab === 'resumo_diario' && (
          <ResumoDiarioTab
            key={`resumo-${refreshTrigger}-${temporada}-${operacaoAtiva?.id}`}
            temporada={temporada}
            dataRef={dataRef}
            onDataChange={setDataRef}
            operacaoAtiva={operacaoAtiva}
          />
        )}

        {activeTab === 'painel_tv' && (
          <PainelTvTab
            key={`painel-tv-${refreshTrigger}-${temporada}-${operacaoAtiva?.id}`}
            temporada={temporada}
            dataRef={dataRef}
            onDataChange={setDataRef}
            operacaoAtiva={operacaoAtiva}
          />
        )}

        {activeTab === 'lancamento' && (
          <LancamentoRapidoTab onSalvamentoSaved={handleDataSaved} />
        )}

        {activeTab === 'explorador' && (
          <ExploradorTab
            temporadaAtiva={temporada}
            operacaoAtiva={operacaoAtiva}
            refreshTrigger={refreshTrigger}
            onDataChanged={handleDataSaved}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsDashboardTab
            operacaoAtiva={operacaoAtiva}
            refreshTrigger={refreshTrigger}
          />
        )}

        {activeTab === 'inteligencia' && (
          <InteligenciaTab
            temporadaAtiva={temporada}
            operacaoAtiva={operacaoAtiva}
            refreshTrigger={refreshTrigger}
          />
        )}

        {activeTab === 'admin_usuarios' && isAdmin && (
          <AdminUsuariosTab currentUser={currentUser} />
        )}

        {activeTab === 'admin_logs' && isAdmin && (
          <AdminLogsTab />
        )}
      </main>

      {/* Modal de Configuração de Operação & Marcos de Temporada */}
      <ConfigOperacaoModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        onSaved={handleOperacaoSaved}
      />

      {/* Modal Minha Conta / Troca Obrigatória de Senha no 1º Login */}
      <AlterarSenhaModal
        isOpen={isSenhaModalOpen}
        obrigatorio={Number(currentUser?.trocar_senha) === 1}
        currentUser={currentUser}
        onClose={() => setIsSenhaModalOpen(false)}
        onSuccess={(updatedUser) => {
          setCurrentUser(updatedUser);
          setIsSenhaModalOpen(false);
        }}
        onLogout={handleLogout}
      />

      {/* Barra Flutuante do Modo Sala de Situação (TV) */}
      {tvMode && (
        <div className="tv-control-bar">
          <span style={{ color: '#38bdf8', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <Tv size={14} /> Sala de Situação
          </span>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '0.25rem 0.55rem', fontSize: '0.74rem' }}
            onClick={() => setTvPaused(p => !p)}
          >
            {tvPaused ? <Play size={13} /> : <Pause size={13} />}
            {tvPaused ? 'Retomar' : 'Pausar'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '0.25rem 0.55rem', fontSize: '0.74rem' }}
            onClick={() => setActiveTab(prev => tvSlides[(tvSlides.indexOf(prev) + 1) % tvSlides.length])}
          >
            <SkipForward size={13} /> Próxima
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '0.25rem 0.55rem', fontSize: '0.74rem', borderColor: '#ef233c', color: '#fca5a5' }}
            onClick={handleToggleTvMode}
          >
            <X size={13} /> Sair
          </button>
        </div>
      )}

      {/* Rodapé Institucional */}
      <footer style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-dim)', borderTop: '1px solid var(--border-color)', marginTop: 'auto' }}>
        SISVERÃO — Corpo de Bombeiros Militar do Estado do Rio Grande do Sul (CBMRS) &bull; {operacaoAtiva?.nome || '10ª Operação Verão'}
      </footer>
    </div>
  );
}
