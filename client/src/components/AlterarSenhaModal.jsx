import React, { useState } from 'react';
import { KeyRound, X, Check, AlertCircle, Eye, EyeOff, LogOut, ShieldAlert } from 'lucide-react';

export default function AlterarSenhaModal({ isOpen, obrigatorio = false, currentUser, onClose, onSuccess, onLogout }) {
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  if (!isOpen && !obrigatorio) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setDoneMsg('');

    if (!senhaAtual || !novaSenha || !confirmarSenha) {
      setError('Preencha todos os campos.');
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setError('A confirmação da nova senha não confere.');
      return;
    }
    if (novaSenha === senhaAtual) {
      setError('A nova senha deve ser diferente da senha atual/provisória.');
      return;
    }
    if (novaSenha.length < 8 || !/[A-Za-z]/.test(novaSenha) || !/\d/.test(novaSenha)) {
      setError('A nova senha deve ter no mínimo 8 caracteres, contendo letras e números.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/auth/alterar-senha', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ senha_atual: senhaAtual, nova_senha: novaSenha })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Não foi possível alterar a senha.');
        return;
      }

      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
      setDoneMsg('Senha atualizada com sucesso!');

      setTimeout(() => {
        setDoneMsg('');
        if (onSuccess && data.user) onSuccess(data.user);
        if (onClose && !obrigatorio) onClose();
      }, 900);
    } catch {
      setError('Falha de comunicação com o servidor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(5, 10, 22, 0.82)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
      zIndex: 2500,
      backdropFilter: 'blur(6px)'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '440px',
        background: '#111d38',
        border: `1px solid ${obrigatorio ? 'rgba(255, 183, 3, 0.5)' : 'rgba(255, 255, 255, 0.14)'}`,
        borderRadius: '14px',
        padding: '1.5rem',
        boxShadow: '0 24px 48px rgba(0, 0, 0, 0.65)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.08rem', color: '#f8fafc', margin: 0 }}>
            {obrigatorio ? <ShieldAlert size={20} color="var(--cbm-yellow)" /> : <KeyRound size={19} color="var(--cbm-green)" />}
            {obrigatorio ? 'Troca Obrigatória de Senha' : 'Minha Conta — Alterar Senha'}
          </h3>
          {!obrigatorio && (
            <button
              type="button"
              onClick={onClose}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>
          )}
        </div>

        <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginBottom: '1rem', lineHeight: 1.45 }}>
          {obrigatorio ? (
            <>
              Olá, <strong style={{ color: '#fff' }}>{currentUser?.nome_guerra}</strong>! Por segurança, defina uma nova senha pessoal (mínimo 8 caracteres com letras e números) para liberar seu acesso ao SISVERÃO.
            </>
          ) : (
            <>
              Operador: <strong style={{ color: '#fff' }}>{currentUser?.nome_guerra}</strong> ({currentUser?.email})
            </>
          )}
        </p>

        {error && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            background: 'rgba(239, 35, 60, 0.14)', border: '1px solid rgba(239, 35, 60, 0.45)',
            color: '#fecaca', padding: '0.65rem 0.85rem', borderRadius: '8px',
            fontSize: '0.82rem', marginBottom: '0.9rem'
          }}>
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        {doneMsg && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            background: 'rgba(46, 196, 182, 0.16)', border: '1px solid rgba(46, 196, 182, 0.45)',
            color: '#99f6e4', padding: '0.65rem 0.85rem', borderRadius: '8px',
            fontSize: '0.82rem', marginBottom: '0.9rem'
          }}>
            <Check size={15} />
            <span>{doneMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
              {obrigatorio ? 'Senha Provisória / Atual *' : 'Senha Atual *'}
            </label>
            <input
              type={showPwd ? 'text' : 'password'}
              value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)}
              autoComplete="current-password"
              required
              style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
              Nova Senha * <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>(mín. 8 caracteres, letras e números)</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPwd ? 'text' : 'password'}
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                autoComplete="new-password"
                required
                style={{ width: '100%', padding: '0.6rem 2.4rem 0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
              />
              <button
                type="button"
                onClick={() => setShowPwd(s => !s)}
                style={{ position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
                title={showPwd ? 'Ocultar senhas' : 'Mostrar senhas'}
              >
                {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
              Confirmar Nova Senha *
            </label>
            <input
              type={showPwd ? 'text' : 'password'}
              value={confirmarSenha}
              onChange={(e) => setConfirmarSenha(e.target.value)}
              autoComplete="new-password"
              required
              style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', marginTop: '0.6rem' }}>
            {obrigatorio ? (
              <button
                type="button"
                onClick={onLogout}
                className="btn-secondary"
                style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', color: '#fca5a5', borderColor: 'rgba(239, 35, 60, 0.4)' }}
              >
                <LogOut size={14} /> Sair
              </button>
            ) : (
              <button type="button" onClick={onClose} className="btn-secondary" style={{ padding: '0.5rem 0.95rem', fontSize: '0.84rem' }}>
                Cancelar
              </button>
            )}

            <button type="submit" disabled={saving} className="btn-primary" style={{ padding: '0.55rem 1.2rem', fontSize: '0.86rem', marginLeft: 'auto' }}>
              {saving ? 'Salvando...' : 'Salvar Nova Senha'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
