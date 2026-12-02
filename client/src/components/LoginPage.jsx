import React, { useState } from 'react';
import { Flame, Lock, Mail, Eye, EyeOff, LogIn, ShieldCheck, AlertCircle } from 'lucide-react';
import { setAuthToken } from '../utils/authFetch';

export default function LoginPage({ onLoginSuccess }) {
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!login.trim() || !senha) {
      setError('Informe seu e-mail (ou ID funcional) e sua senha.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: login.trim(), senha })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Falha ao autenticar. Verifique suas credenciais.');
        return;
      }
      if (data.token && data.user) {
        setAuthToken(data.token);
        onLoginSuccess(data.user);
      } else {
        setError('Resposta inesperada do servidor de autenticação.');
      }
    } catch {
      setError('Não foi possível conectar ao servidor. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1.5rem',
      background: 'radial-gradient(circle at top, #152547 0%, #0b1329 65%, #070c1a 100%)'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '420px',
        background: 'rgba(17, 29, 56, 0.92)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '16px',
        padding: '2rem',
        boxShadow: '0 24px 48px rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(12px)'
      }}>
        {/* Cabeçalho CBMRS */}
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            background: 'linear-gradient(135deg, #ef233c, #b91c1c)',
            color: '#fff',
            fontWeight: 800,
            fontSize: '0.85rem',
            letterSpacing: '0.06em',
            padding: '0.4rem 0.9rem',
            borderRadius: '999px',
            marginBottom: '0.9rem',
            boxShadow: '0 6px 18px rgba(239, 35, 60, 0.35)'
          }}>
            <Flame size={16} />
            CBMRS &bull; OPERAÇÃO VERÃO
          </div>

          <h1 style={{
            fontFamily: 'var(--font-heading)',
            fontSize: '1.85rem',
            fontWeight: 800,
            color: '#f8fafc',
            letterSpacing: '0.02em',
            marginBottom: '0.35rem'
          }}>
            SISVERÃO
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Acesso restrito ao efetivo autorizado
          </p>
        </div>

        {/* Mensagem de erro */}
        {error && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            background: 'rgba(239, 35, 60, 0.14)',
            border: '1px solid rgba(239, 35, 60, 0.45)',
            color: '#fecaca',
            padding: '0.75rem 0.9rem',
            borderRadius: '10px',
            fontSize: '0.84rem',
            marginBottom: '1.15rem'
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{
              display: 'block',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: '#cbd5e1',
              marginBottom: '0.4rem'
            }}>
              E-mail ou ID Funcional
            </label>
            <div style={{ position: 'relative' }}>
              <Mail
                size={16}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-dim)'
                }}
              />
              <input
                type="text"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                placeholder="ex: nome@cbm.rs.gov.br ou 3214567"
                autoComplete="username"
                autoFocus
                style={{
                  width: '100%',
                  padding: '0.72rem 0.85rem 0.72rem 2.5rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  background: '#080d1a',
                  color: '#f8fafc',
                  fontSize: '0.92rem',
                  outline: 'none'
                }}
              />
            </div>
          </div>

          <div>
            <label style={{
              display: 'block',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: '#cbd5e1',
              marginBottom: '0.4rem'
            }}>
              Senha
            </label>
            <div style={{ position: 'relative' }}>
              <Lock
                size={16}
                style={{
                  position: 'absolute',
                  left: '0.85rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-dim)'
                }}
              />
              <input
                type={showPassword ? 'text' : 'password'}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                placeholder="Digite sua senha"
                autoComplete="current-password"
                style={{
                  width: '100%',
                  padding: '0.72rem 2.6rem 0.72rem 2.5rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  background: '#080d1a',
                  color: '#f8fafc',
                  fontSize: '0.92rem',
                  outline: 'none'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                style={{
                  position: 'absolute',
                  right: '0.65rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '0.2rem',
                  display: 'flex',
                  alignItems: 'center'
                }}
                title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary"
            style={{
              marginTop: '0.5rem',
              width: '100%',
              padding: '0.82rem',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              fontSize: '0.95rem',
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.75 : 1
            }}
          >
            <LogIn size={18} />
            {loading ? 'Entrando...' : 'Entrar no Sistema'}
          </button>
        </form>

        <div style={{
          marginTop: '1.5rem',
          paddingTop: '1rem',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.45rem',
          fontSize: '0.76rem',
          color: 'var(--text-dim)'
        }}>
          <ShieldCheck size={14} color="var(--cbm-green)" />
          <span>Corpo de Bombeiros Militar do RS</span>
        </div>
      </div>
    </div>
  );
}
