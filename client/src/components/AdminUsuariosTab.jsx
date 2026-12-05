import React, { useState, useEffect } from 'react';
import {
  Users, UserPlus, Edit3, Trash2, Search, Shield, UserCheck,
  X, Check, AlertCircle, KeyRound
} from 'lucide-react';

const EMPTY_FORM = {
  id: null,
  nome: '',
  id_funcional: '',
  nome_guerra: '',
  email: '',
  perfil: 'USUARIO',
  senha: '',
  ativo: true
};

export default function AdminUsuariosTab({ currentUser }) {
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [search, setSearch] = useState('');
  const [perfilFilter, setPerfilFilter] = useState('TODOS');

  // Modal Criar/Editar
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Modal Exclusão
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsuarios = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/usuarios');
      const data = await res.json().catch(() => ([]));
      if (!res.ok) {
        setError(data.error || 'Erro ao carregar lista de usuários.');
        return;
      }
      setUsuarios(Array.isArray(data) ? data : []);
    } catch {
      setError('Falha de comunicação ao buscar usuários.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsuarios();
  }, []);

  const showToast = (msg) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 3500);
  };

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (u) => {
    setForm({
      id: u.id,
      nome: u.nome || '',
      id_funcional: u.id_funcional || '',
      nome_guerra: u.nome_guerra || '',
      email: u.email || '',
      perfil: u.perfil || 'USUARIO',
      senha: '',
      ativo: Number(u.ativo) === 1
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.nome.trim() || !form.id_funcional.trim() || !form.nome_guerra.trim() || !form.email.trim()) {
      setFormError('Preencha Nome, ID Funcional, Nome de Guerra e E-mail.');
      return;
    }
    if (!form.id && (form.senha.length < 8 || !/[A-Za-z]/.test(form.senha) || !/\d/.test(form.senha))) {
      setFormError('A senha inicial deve ter no mínimo 8 caracteres, contendo letras e números.');
      return;
    }
    if (form.id && form.senha && (form.senha.length < 8 || !/[A-Za-z]/.test(form.senha) || !/\d/.test(form.senha))) {
      setFormError('A nova senha deve ter no mínimo 8 caracteres, contendo letras e números.');
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(form.id);
      const url = isEdit ? `/api/admin/usuarios/${form.id}` : '/api/admin/usuarios';
      const method = isEdit ? 'PUT' : 'POST';

      const payload = {
        nome: form.nome.trim(),
        id_funcional: form.id_funcional.trim(),
        nome_guerra: form.nome_guerra.trim(),
        email: form.email.trim().toLowerCase(),
        perfil: form.perfil,
        ativo: form.ativo
      };
      if (form.senha) payload.senha = form.senha;

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || 'Não foi possível salvar o usuário.');
        return;
      }

      setModalOpen(false);
      await loadUsuarios();
      showToast(isEdit ? 'Usuário atualizado com sucesso!' : 'Novo usuário cadastrado com sucesso!');
    } catch {
      setFormError('Erro de conexão ao salvar usuário.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/usuarios/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Não foi possível excluir o usuário.');
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      await loadUsuarios();
      showToast(`Usuário "${deleteTarget.nome_guerra}" excluído com sucesso.`);
    } catch {
      setError('Erro de conexão ao excluir usuário.');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = usuarios.filter((u) => {
    if (perfilFilter !== 'TODOS' && u.perfil !== perfilFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      String(u.nome || '').toLowerCase().includes(q) ||
      String(u.nome_guerra || '').toLowerCase().includes(q) ||
      String(u.id_funcional || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q)
    );
  });

  const totalAdmins = usuarios.filter(u => u.perfil === 'ADMIN').length;
  const totalComuns = usuarios.filter(u => u.perfil === 'USUARIO').length;
  const totalAtivos = usuarios.filter(u => Number(u.ativo) === 1).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Cabeçalho da Página */}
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
            <Users size={22} color="var(--cbm-yellow)" />
            Administração de Usuários
          </h2>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Gerencie os acessos ao SISVERÃO. Apenas perfis <strong style={{ color: 'var(--cbm-yellow)' }}>ADMIN</strong> têm acesso a esta página.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', padding: '0.6rem 1.1rem', fontSize: '0.88rem' }}
        >
          <UserPlus size={16} />
          Novo Usuário
        </button>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.9rem' }}>
        <div className="kpi-card">
          <div className="kpi-label">Total de Usuários</div>
          <div className="kpi-value">{usuarios.length}</div>
          <div className="kpi-sub">{totalAtivos} ativo(s) no sistema</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Administradores</div>
          <div className="kpi-value" style={{ color: 'var(--cbm-yellow)' }}>{totalAdmins}</div>
          <div className="kpi-sub">Acesso total + gestão de usuários</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Usuários Operacionais</div>
          <div className="kpi-value" style={{ color: '#38bdf8' }}>{totalComuns}</div>
          <div className="kpi-sub">Acesso a todas as abas operacionais</div>
        </div>
      </div>

      {/* Alertas */}
      {successMsg && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: '0.5rem',
          background: 'rgba(46, 196, 182, 0.14)', border: '1px solid rgba(46, 196, 182, 0.4)',
          color: '#99f6e4', padding: '0.75rem 1rem', borderRadius: '10px', fontSize: '0.88rem'
        }}>
          <Check size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: '0.5rem',
          background: 'rgba(239, 35, 60, 0.14)', border: '1px solid rgba(239, 35, 60, 0.45)',
          color: '#fecaca', padding: '0.75rem 1rem', borderRadius: '10px', fontSize: '0.88rem'
        }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Barra de Busca e Filtro */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.75rem',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '460px' }}>
          <Search size={16} style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-dim)' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, nome de guerra, ID funcional ou e-mail..."
            style={{
              width: '100%',
              padding: '0.58rem 0.85rem 0.58rem 2.35rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: '#080d1a',
              color: '#f8fafc',
              fontSize: '0.86rem'
            }}
          />
        </div>

        <div className="season-btn-group">
          {['TODOS', 'ADMIN', 'USUARIO'].map((p) => (
            <button
              key={p}
              className={`season-btn ${perfilFilter === p ? 'active' : ''}`}
              onClick={() => setPerfilFilter(p)}
            >
              {p === 'TODOS' ? 'Todos' : p === 'ADMIN' ? 'Admin' : 'Usuário'}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela de Usuários */}
      <div style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        overflowX: 'auto'
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
          <thead>
            <tr style={{ background: 'rgba(8, 13, 26, 0.7)', borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
              <th style={{ padding: '0.75rem 1rem' }}>Nome de Guerra</th>
              <th style={{ padding: '0.75rem 1rem' }}>Nome Completo</th>
              <th style={{ padding: '0.75rem 1rem' }}>ID Funcional</th>
              <th style={{ padding: '0.75rem 1rem' }}>E-mail</th>
              <th style={{ padding: '0.75rem 1rem' }}>Perfil</th>
              <th style={{ padding: '0.75rem 1rem' }}>Status</th>
              <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Carregando usuários...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  Nenhum usuário encontrado com os filtros atuais.
                </td>
              </tr>
            ) : (
              filtered.map((u) => {
                const isSelf = Number(u.id) === Number(currentUser?.id);
                const isAdmin = u.perfil === 'ADMIN';
                const isAtivo = Number(u.ativo) === 1;

                return (
                  <tr key={u.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#f8fafc' }}>
                      {u.nome_guerra}
                      {isSelf && (
                        <span style={{
                          marginLeft: '0.45rem',
                          fontSize: '0.68rem',
                          background: 'rgba(56, 189, 248, 0.18)',
                          color: '#7dd3fc',
                          padding: '0.12rem 0.42rem',
                          borderRadius: '999px',
                          fontWeight: 600
                        }}>
                          você
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#e2e8f0' }}>{u.nome}</td>
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>{u.id_funcional}</td>
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1' }}>{u.email}</td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        padding: '0.2rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        background: isAdmin ? 'rgba(255, 183, 3, 0.16)' : 'rgba(56, 189, 248, 0.14)',
                        color: isAdmin ? '#fbbf24' : '#38bdf8',
                        border: `1px solid ${isAdmin ? 'rgba(255, 183, 3, 0.35)' : 'rgba(56, 189, 248, 0.3)'}`
                      }}>
                        {isAdmin ? <Shield size={12} /> : <UserCheck size={12} />}
                        {isAdmin ? 'ADMIN' : 'USUÁRIO'}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span style={{
                        padding: '0.2rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        background: isAtivo ? 'rgba(46, 196, 182, 0.15)' : 'rgba(239, 35, 60, 0.15)',
                        color: isAtivo ? '#2ec4b6' : '#f87171'
                      }}>
                        {isAtivo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        onClick={() => openEditModal(u)}
                        className="btn-secondary"
                        style={{ padding: '0.32rem 0.6rem', fontSize: '0.76rem', marginRight: '0.4rem' }}
                        title="Editar usuário ou redefinir senha"
                      >
                        <Edit3 size={13} />
                        Editar
                      </button>
                      <button
                        onClick={() => setDeleteTarget(u)}
                        disabled={isSelf}
                        className="btn-secondary"
                        style={{
                          padding: '0.32rem 0.6rem',
                          fontSize: '0.76rem',
                          borderColor: isSelf ? 'rgba(255,255,255,0.1)' : 'rgba(239, 35, 60, 0.45)',
                          color: isSelf ? 'var(--text-dim)' : '#fca5a5',
                          opacity: isSelf ? 0.5 : 1,
                          cursor: isSelf ? 'not-allowed' : 'pointer'
                        }}
                        title={isSelf ? 'Você não pode excluir seu próprio usuário' : 'Excluir usuário'}
                      >
                        <Trash2 size={13} />
                        Excluir
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Criar / Editar Usuário */}
      {modalOpen && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.72)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '1rem', zIndex: 1000, backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            width: '100%', maxWidth: '520px',
            background: '#111d38', border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: '14px', padding: '1.5rem',
            boxShadow: '0 24px 48px rgba(0, 0, 0, 0.6)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.1rem' }}>
              <h3 style={{ fontSize: '1.1rem', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                {form.id ? <Edit3 size={18} color="var(--cbm-yellow)" /> : <UserPlus size={18} color="var(--cbm-green)" />}
                {form.id ? 'Editar Usuário' : 'Cadastrar Novo Usuário'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: '0.5rem',
                background: 'rgba(239, 35, 60, 0.14)', border: '1px solid rgba(239, 35, 60, 0.45)',
                color: '#fecaca', padding: '0.65rem 0.85rem', borderRadius: '8px',
                fontSize: '0.82rem', marginBottom: '1rem'
              }}>
                <AlertCircle size={15} />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
                  Nome Completo *
                </label>
                <input
                  type="text"
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                  placeholder="Ex: João Carlos da Silva"
                  required
                  style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
                    ID Funcional *
                  </label>
                  <input
                    type="text"
                    value={form.id_funcional}
                    onChange={(e) => setForm({ ...form, id_funcional: e.target.value })}
                    placeholder="Ex: 3214567"
                    required
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
                    Nome de Guerra *
                  </label>
                  <input
                    type="text"
                    value={form.nome_guerra}
                    onChange={(e) => setForm({ ...form, nome_guerra: e.target.value })}
                    placeholder="Ex: SD SILVA"
                    required
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
                  E-mail *
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Ex: joao-silva@cbm.rs.gov.br"
                  required
                  style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
                    Perfil de Acesso *
                  </label>
                  <select
                    value={form.perfil}
                    onChange={(e) => setForm({ ...form, perfil: e.target.value })}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
                  >
                    <option value="USUARIO">USUÁRIO (Padrão)</option>
                    <option value="ADMIN">ADMIN (Gerencia Usuários)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.3rem' }}>
                    <KeyRound size={12} />
                    {form.id ? 'Nova Senha (opcional)' : 'Senha Inicial *'}
                  </label>
                  <input
                    type="password"
                    value={form.senha}
                    onChange={(e) => setForm({ ...form, senha: e.target.value })}
                    placeholder={form.id ? 'Deixe em branco para manter' : 'Mín. 8 chars (letras + números)'}
                    required={!form.id}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', background: '#080d1a', color: '#f8fafc', fontSize: '0.88rem' }}
                  />
                </div>
              </div>

              {form.id && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#e2e8f0', cursor: 'pointer', marginTop: '0.2rem' }}>
                  <input
                    type="checkbox"
                    checked={form.ativo}
                    onChange={(e) => setForm({ ...form, ativo: e.target.checked })}
                  />
                  Usuário ativo (pode fazer login no sistema)
                </label>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.55rem 1rem' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary"
                  style={{ padding: '0.55rem 1.2rem' }}
                >
                  {saving ? 'Salvando...' : (form.id ? 'Salvar Alterações' : 'Cadastrar Usuário')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Confirmação de Exclusão */}
      {deleteTarget && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.72)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '1rem', zIndex: 1000, backdropFilter: 'blur(4px)'
        }}>
          <div style={{
            width: '100%', maxWidth: '420px',
            background: '#111d38', border: '1px solid rgba(239, 35, 60, 0.4)',
            borderRadius: '14px', padding: '1.5rem'
          }}>
            <h3 style={{ color: '#fca5a5', fontSize: '1.05rem', marginBottom: '0.6rem' }}>
              Confirmar Exclusão
            </h3>
            <p style={{ color: '#cbd5e1', fontSize: '0.88rem', marginBottom: '1.25rem' }}>
              Tem certeza que deseja excluir o usuário <strong>{deleteTarget.nome_guerra}</strong> ({deleteTarget.email})? Esta ação não pode ser desfeita.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                onClick={() => setDeleteTarget(null)}
                className="btn-secondary"
                style={{ padding: '0.5rem 0.9rem' }}
              >
                Cancelar
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#ef233c',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: deleting ? 'not-allowed' : 'pointer'
                }}
              >
                {deleting ? 'Excluindo...' : 'Excluir Usuário'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
