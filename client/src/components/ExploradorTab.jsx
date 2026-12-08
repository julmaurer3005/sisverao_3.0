import React, { useState, useEffect } from 'react';
import { Search, Filter, Download, ChevronLeft, ChevronRight, Eye, Pencil, Trash2, Save, Plus, X, RefreshCw, AlertTriangle } from 'lucide-react';

const TIPOS_SALVAMENTO_PADRAO = [
  'RESGATE',
  'AFOGAMENTO COM RECUPERAÇÃO EM ÁGUA SALGADA',
  'AFOGAMENTO COM RECUPERAÇÃO EM ÁGUA DOCE',
  'AFOGAMENTO SEGUIDO DE MORTE EM ÁGUA SALGADA',
  'AFOGAMENTO SEGUIDO DE MORTE EM ÁGUA DOCE'
];

const inputStyle = {
  width: '100%',
  background: '#080d1a',
  border: '1px solid var(--border-color)',
  color: 'white',
  padding: '0.45rem',
  borderRadius: '4px',
  fontSize: '0.83rem'
};

export default function ExploradorTab({ temporadaAtiva, operacaoAtiva, refreshTrigger, onDataChanged }) {
  const [salvamentos, setSalvamentos] = useState([]);
  const [listaOperacoes, setListaOperacoes] = useState([]);
  const [listaBalnearios, setListaBalnearios] = useState([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [loading, setLoading] = useState(false);

  // Filtros (Operação padrão = Operação Ativa configurada no sistema)
  const [operacao, setOperacao] = useState(
    operacaoAtiva?.numero_operacao ? String(operacaoAtiva.numero_operacao) : ''
  );
  const [temporada, setTemporada] = useState(
    !temporadaAtiva || temporadaAtiva === 'Total' ? 'Todas' : temporadaAtiva
  );
  const [litoral, setLitoral] = useState('Todos');
  const [bandeira, setBandeira] = useState('Todas');
  const [moto, setMoto] = useState('');
  const [helicoptero, setHelicoptero] = useState('');
  const [quadriciclo, setQuadriciclo] = useState('');
  const [contagemEquip, setContagemEquip] = useState({ total: 0, motoaquatica: 0, helicoptero: 0, quadriciclo: 0 });
  const [busca, setBusca] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');

  // Modais: Detalhes, Edição e Exclusão
  const [selectedOco, setSelectedOco] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState(null);
  const [fetchingClimaEdit, setFetchingClimaEdit] = useState(false);

  const [deletingOco, setDeletingOco] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Carrega catálogo de operações e sincroniza quando a operação ativa mudar no modal de configuração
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
      setPagina(1);
    }
  }, [operacaoAtiva?.numero_operacao]);

  const ensureBalneariosLoaded = () => {
    if (listaBalnearios.length > 0) return;
    fetch('/api/balnearios')
      .then(r => r.json())
      .then(b => {
        if (Array.isArray(b)) setListaBalnearios(b);
      })
      .catch(console.error);
  };

  const handleOpenDetails = (s) => {
    setSelectedOco(s);
    fetch(`/api/salvamentos/${s.id}`)
      .then(r => (r.ok ? r.json() : null))
      .then(full => {
        if (full && full.id === s.id) setSelectedOco(full);
      })
      .catch(console.error);
  };

  const handleOpenEdit = (s) => {
    setSelectedOco(null);
    setEditError(null);
    ensureBalneariosLoaded();
    setEditLoading(true);
    setEditForm({
      ...s,
      bandeira: (s.bandeira || 'AMARELA').toUpperCase(),
      usou_motoaquatica: Boolean(s.usou_motoaquatica),
      usou_helicoptero: Boolean(s.usou_helicoptero),
      usou_quadriciclo: Boolean(s.usou_quadriciclo),
      equipamentos_empregados: s.equipamentos_empregados || '',
      grau_afogamento: s.grau_afogamento ?? '',
      vitima_idade: s.vitima_idade ?? '',
      temperatura_c: s.temperatura_c ?? '',
      temperatura_agua_c: s.temperatura_agua_c ?? '',
      altura_onda_m: s.altura_onda_m ?? '',
      periodo_onda_s: s.periodo_onda_s ?? '',
      corrente_kmh: s.corrente_kmh ?? '',
      corrente_direcao: s.corrente_direcao ?? '',
      guarda_vidas: s.guarda_vidas || [],
      recalcular_temporada: false
    });

    fetch(`/api/salvamentos/${s.id}`)
      .then(r => (r.ok ? r.json() : null))
      .then(full => {
        if (full) {
          setEditForm({
            ...full,
            bandeira: (full.bandeira || 'AMARELA').toUpperCase(),
            usou_motoaquatica: Boolean(full.usou_motoaquatica),
            usou_helicoptero: Boolean(full.usou_helicoptero),
            usou_quadriciclo: Boolean(full.usou_quadriciclo),
            equipamentos_empregados: full.equipamentos_empregados || '',
            grau_afogamento: full.grau_afogamento ?? '',
            vitima_idade: full.vitima_idade ?? '',
            temperatura_c: full.temperatura_c ?? '',
            temperatura_agua_c: full.temperatura_agua_c ?? '',
            altura_onda_m: full.altura_onda_m ?? '',
            periodo_onda_s: full.periodo_onda_s ?? '',
            corrente_kmh: full.corrente_kmh ?? '',
            corrente_direcao: full.corrente_direcao ?? '',
            guarda_vidas: Array.isArray(full.guarda_vidas) ? full.guarda_vidas : [],
            recalcular_temporada: false
          });
        }
      })
      .catch(console.error)
      .finally(() => setEditLoading(false));
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editForm) return;
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/salvamentos/${editForm.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm)
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        setEditError(payload.error || 'Erro ao salvar alterações.');
        return;
      }
      setEditForm(null);
      fetchSalvamentos();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      setEditError('Erro de conexão ao salvar: ' + err.message);
    } finally {
      setEditSaving(false);
    }
  };

  const handleAtualizarClimaEdit = async () => {
    if (!editForm) return;
    const balnSel = listaBalnearios.find(b => String(b.id) === String(editForm.balneario_id));
    const cid = balnSel?.cidade || editForm.cidade || editForm.praia || 'Tramandaí';
    const params = new URLSearchParams({
      cidade: cid,
      guarita: editForm.codigo_guarita || '',
      praia: balnSel?.nome || editForm.praia || '',
      litoral: balnSel?.litoral || editForm.litoral || '',
      data: editForm.data_ocorrencia || '',
      hora: editForm.hora_ocorrencia || ''
    });
    setFetchingClimaEdit(true);
    try {
      const res = await fetch(`/api/clima?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.clima) {
        setEditForm(prev => ({
          ...prev,
          temperatura_c: data.clima.temperatura_c,
          temperatura_agua_c: data.clima.eh_mar ? (data.clima.temperatura_agua_c ?? prev.temperatura_agua_c) : '',
          altura_onda_m: data.clima.eh_mar ? (data.clima.altura_onda_m ?? prev.altura_onda_m) : '',
          periodo_onda_s: data.clima.eh_mar ? (data.clima.periodo_onda_s ?? prev.periodo_onda_s) : '',
          corrente_kmh: data.clima.eh_mar ? (data.clima.corrente_kmh ?? prev.corrente_kmh) : '',
          corrente_direcao: data.clima.eh_mar ? (data.clima.corrente_direcao ?? prev.corrente_direcao) : '',
          condicao_clima: data.clima.condicao_clima,
          vento_direcao: data.clima.vento_direcao
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setFetchingClimaEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingOco) return;
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/salvamentos/${deletingOco.id}`, { method: 'DELETE' });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        alert(payload.error || 'Erro ao excluir registro.');
        return;
      }
      const eraUltimoDaPagina = salvamentos.length === 1 && pagina > 1;
      setDeletingOco(null);
      setSelectedOco(null);
      if (eraUltimoDaPagina) {
        setPagina(p => Math.max(1, p - 1));
      } else {
        fetchSalvamentos();
      }
      if (onDataChanged) onDataChanged();
    } catch (err) {
      alert('Erro ao excluir registro: ' + err.message);
    } finally {
      setDeleteLoading(false);
    }
  };

  const fetchSalvamentos = () => {
    setLoading(true);
    const params = new URLSearchParams({
      pagina,
      limite: 20
    });
    if (operacao) params.append('operacao', operacao);
    if (temporada && temporada !== 'Todas') params.append('temporada', temporada);
    if (litoral && litoral !== 'Todos') params.append('litoral', litoral);
    if (bandeira && bandeira !== 'Todas') params.append('bandeira', bandeira);
    if (moto !== '') params.append('usou_moto', moto);
    if (helicoptero !== '') params.append('usou_helicoptero', helicoptero);
    if (quadriciclo !== '') params.append('usou_quadriciclo', quadriciclo);
    if (busca) params.append('busca', busca);
    if (dataInicio) params.append('data_inicio', dataInicio);
    if (dataFim) params.append('data_fim', dataFim);

    fetch(`/api/salvamentos?${params.toString()}`)
      .then(r => r.json())
      .then(res => {
        setSalvamentos(res.itens || []);
        setTotal(res.total || 0);
        setPaginas(res.paginas || 1);
        setContagemEquip(res.contagem_equipamentos || {
          total: res.total || 0,
          motoaquatica: 0,
          helicoptero: 0,
          quadriciclo: 0
        });
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchSalvamentos();
  }, [pagina, operacao, temporada, litoral, bandeira, moto, helicoptero, quadriciclo]);

  const handleExportCSV = () => {
    if (!salvamentos.length) return;
    const headers = ['Nº Registro', 'Data', 'Hora', 'Litoral', 'BBM', 'Cidade', 'Praia', 'Guarita', 'Vítima', 'Sexo', 'Idade', 'Bandeira', 'Tipo', 'Equipamentos Empregados', 'Motoaquática', 'Helicóptero', 'Quadriciclo', 'Temp (°C)', 'Clima', 'Vento'];
    const rows = salvamentos.map(s => [
      s.num_ocorrencia,
      s.data_ocorrencia,
      s.hora_ocorrencia,
      s.litoral,
      s.bbm,
      s.cidade,
      s.praia,
      s.codigo_guarita,
      `"${s.vitima_nome || ''}"`,
      s.vitima_sexo,
      s.vitima_idade,
      s.bandeira,
      s.tipo_salvamento,
      `"${s.equipamentos_empregados || ''}"`,
      s.usou_motoaquatica ? 'SIM' : 'NÃO',
      s.usou_helicoptero ? 'SIM' : 'NÃO',
      s.usou_quadriciclo ? 'SIM' : 'NÃO',
      s.temperatura_c || '',
      `"${s.condicao_clima || ''}"`,
      s.vento_direcao || ''
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `salvamentos_cbmrs_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div>
      {/* Barra de Filtros Integrada */}
      <div className="form-card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: 'white' }}>
            <Filter size={18} color="var(--cbm-red)" />
            Filtro Geral Multi-Critério
          </div>
          <button onClick={handleExportCSV} className="btn-secondary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}>
            <Download size={14} /> Exportar CSV ({total} registros)
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', fontSize: '0.82rem' }}>
          {/* Operação */}
          <div>
            <label style={{ color: 'var(--text-muted)' }}>Operação:</label>
            <select
              value={operacao || (operacaoAtiva?.numero_operacao ? String(operacaoAtiva.numero_operacao) : '10')}
              onChange={(e) => { setOperacao(e.target.value); setPagina(1); }}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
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

          {/* Temporada */}
          <div>
            <label style={{ color: 'var(--text-muted)' }}>Temporada:</label>
            <select
              value={temporada}
              onChange={(e) => { setTemporada(e.target.value); setPagina(1); }}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="Todas">Todas as Fases</option>
              <option value="Pre">Pré-Operação</option>
              <option value="Alta">Alta Temporada</option>
              <option value="Baixa">Baixa Temporada</option>
            </select>
          </div>

          {/* Litoral */}
          <div>
            <label style={{ color: 'var(--text-muted)' }}>Litoral:</label>
            <select
              value={litoral}
              onChange={(e) => { setLitoral(e.target.value); setPagina(1); }}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="Todos">Todos os Litorais</option>
              <option value="Norte">Litoral Norte (9º BBM)</option>
              <option value="Sul">Litoral Sul (3º BBM)</option>
              <option value="AI">Águas Internas</option>
            </select>
          </div>

          {/* Bandeira */}
          <div>
            <label style={{ color: 'var(--text-muted)' }}>Bandeira:</label>
            <select
              value={bandeira}
              onChange={(e) => { setBandeira(e.target.value); setPagina(1); }}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="Todas">Todas as Bandeiras</option>
              <option value="VERDE">Verde</option>
              <option value="AMARELA">Amarela</option>
              <option value="VERMELHA">Vermelha</option>
              <option value="PRETA">Preta</option>
              <option value="NÃO HAVIA">Não Havia</option>
            </select>
          </div>

          {/* Motoaquática */}
          <div>
            <label style={{ color: 'var(--text-muted)' }}>Motoaquática:</label>
            <select
              value={moto}
              onChange={(e) => { setMoto(e.target.value); setPagina(1); }}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="">Todos</option>
              <option value="1">Com Motoaquática</option>
              <option value="0">Sem Motoaquática</option>
            </select>
          </div>

          {/* Helicóptero */}
          <div>
            <label style={{ color: 'var(--text-muted)' }}>Helicóptero:</label>
            <select
              value={helicoptero}
              onChange={(e) => { setHelicoptero(e.target.value); setPagina(1); }}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="">Todos</option>
              <option value="1">Com Helicóptero</option>
              <option value="0">Sem Helicóptero</option>
            </select>
          </div>

          {/* Quadriciclo */}
          <div>
            <label style={{ color: 'var(--text-muted)' }}>Quadriciclo:</label>
            <select
              value={quadriciclo}
              onChange={(e) => { setQuadriciclo(e.target.value); setPagina(1); }}
              style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
            >
              <option value="">Todos</option>
              <option value="1">Com Quadriciclo</option>
              <option value="0">Sem Quadriciclo</option>
            </select>
          </div>

          {/* Busca por Texto */}
          <div style={{ gridColumn: 'span 2' }}>
            <label style={{ color: 'var(--text-muted)' }}>Pesquisar por Vítima, Nº Registro ou Histórico:</label>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                type="text"
                placeholder="Ex: Geovana, 7014, repuxo..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchSalvamentos()}
                style={{ flex: 1, background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.45rem', borderRadius: '4px' }}
              />
              <button onClick={fetchSalvamentos} className="btn-secondary" style={{ padding: '0.45rem 0.75rem' }}>
                <Search size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Barra de Contagem de Equipamentos Empregados no Filtro Atual */}
        <div style={{
          marginTop: '1rem',
          paddingTop: '0.85rem',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.65rem',
          fontSize: '0.8rem'
        }}>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Equipamentos empregados no resgate (filtro atual):</span>
          <span className="badge badge-dark" style={{ padding: '0.3rem 0.65rem' }}>
            Ocorrências: <strong style={{ color: 'white', marginLeft: '4px' }}>{contagemEquip.total}</strong>
          </span>
          <span className="badge badge-moto" style={{ padding: '0.3rem 0.65rem' }}>
            🚤 Motoaquática: <strong style={{ marginLeft: '4px' }}>{contagemEquip.motoaquatica}</strong>
          </span>
          <span
            className="badge"
            style={{
              padding: '0.3rem 0.65rem',
              background: 'rgba(239, 68, 68, 0.16)',
              color: '#fca5a5',
              border: '1px solid rgba(239, 68, 68, 0.4)'
            }}
          >
            🚁 Helicóptero: <strong style={{ marginLeft: '4px' }}>{contagemEquip.helicoptero}</strong>
          </span>
          <span
            className="badge"
            style={{
              padding: '0.3rem 0.65rem',
              background: 'rgba(255, 183, 3, 0.16)',
              color: '#fde68a',
              border: '1px solid rgba(255, 183, 3, 0.4)'
            }}
          >
            Quadriciclo: <strong style={{ marginLeft: '4px' }}>{contagemEquip.quadriciclo}</strong>
          </span>
        </div>
      </div>

      {/* Tabela de Ocorrências */}
      <div className="data-table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nº</th>
              <th>Data/Hora</th>
              <th>Guarita</th>
              <th>Praia / Cidade</th>
              <th>Vítima</th>
              <th>Sexo/Idade</th>
              <th>Bandeira</th>
              <th>Tipo</th>
              <th>Equipamentos</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '2rem' }}>Carregando dados...</td>
              </tr>
            ) : salvamentos.length === 0 ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  Nenhum salvamento encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              salvamentos.map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'white' }}>#{s.num_ocorrencia}</td>
                  <td style={{ fontSize: '0.8rem' }}>{s.data_ocorrencia}<br/><span style={{ color: 'var(--text-dim)' }}>{s.hora_ocorrencia}</span></td>
                  <td><span className="badge badge-dark">{s.codigo_guarita}</span></td>
                  <td><strong>{s.praia}</strong><br/><span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{s.cidade} ({s.bbm})</span></td>
                  <td>{s.vitima_nome}</td>
                  <td>{s.vitima_sexo} / {s.vitima_idade || '-'} anos</td>
                  <td>
                    <span className={`badge ${
                      s.bandeira === 'VERDE' ? 'badge-green' :
                      s.bandeira === 'AMARELA' ? 'badge-yellow' :
                      s.bandeira === 'VERMELHA' ? 'badge-red' : 'badge-dark'
                    }`}>
                      {s.bandeira}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.8rem', fontWeight: 600 }}>{s.tipo_salvamento}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      {s.usou_motoaquatica ? <span className="badge badge-moto">Motoaquática</span> : null}
                      {s.usou_helicoptero ? (
                        <span className="badge" style={{ background: 'rgba(239, 68, 68, 0.16)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.4)' }}>
                          Helicóptero
                        </span>
                      ) : null}
                      {s.usou_quadriciclo ? (
                        <span className="badge" style={{ background: 'rgba(255, 183, 3, 0.16)', color: '#fde68a', border: '1px solid rgba(255, 183, 3, 0.4)' }}>
                          Quadriciclo
                        </span>
                      ) : null}
                      {!s.usou_motoaquatica && !s.usou_helicoptero && !s.usou_quadriciclo && (
                        <span style={{ color: 'var(--text-dim)', fontSize: '0.75rem' }} title={s.equipamentos_empregados || 'Sem apoio motorizado'}>
                          {s.equipamentos_empregados ? s.equipamentos_empregados : 'Padrão'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'nowrap' }}>
                      <button
                        className="btn-secondary"
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                        onClick={() => handleOpenDetails(s)}
                        title="Visualizar detalhes completos da ocorrência"
                      >
                        <Eye size={12} /> Detalhes
                      </button>
                      <button
                        className="btn-secondary"
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', borderColor: 'rgba(255, 183, 3, 0.45)', color: '#fbbf24' }}
                        onClick={() => handleOpenEdit(s)}
                        title="Editar registro da ocorrência"
                      >
                        <Pencil size={12} /> Editar
                      </button>
                      <button
                        className="btn-secondary"
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', borderColor: 'rgba(239, 68, 68, 0.45)', color: '#f87171' }}
                        onClick={() => setDeletingOco(s)}
                        title="Excluir registro da ocorrência"
                      >
                        <Trash2 size={12} /> Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Paginação */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        <div>
          Mostrando página <strong>{pagina}</strong> de <strong>{paginas}</strong> (Total: {total} salvamentos)
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            className="btn-secondary"
            disabled={pagina <= 1}
            onClick={() => setPagina(p => Math.max(1, p - 1))}
            style={{ padding: '0.35rem 0.75rem' }}
          >
            <ChevronLeft size={16} /> Anterior
          </button>
          <button
            className="btn-secondary"
            disabled={pagina >= paginas}
            onClick={() => setPagina(p => Math.min(paginas, p + 1))}
            style={{ padding: '0.35rem 0.75rem' }}
          >
            Próxima <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* 1. Modal de Detalhes da Ocorrência */}
      {selectedOco && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div className="form-card" style={{ maxWidth: '620px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontFamily: 'var(--font-heading)', color: 'white' }}>
                Ocorrência #{selectedOco.num_ocorrencia} — {selectedOco.tipo_salvamento}
              </h3>
              <button onClick={() => setSelectedOco(null)} style={{ background: 'none', border: 'none', color: 'white', fontSize: '1.25rem', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ fontSize: '0.85rem', lineHeight: '1.6', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div><strong>Data / Horário:</strong> {selectedOco.data_ocorrencia} às {selectedOco.hora_ocorrencia} (Fase: {selectedOco.temporada === 'Pre' ? 'Pré-Operação' : `${selectedOco.temporada} Temporada`})</div>
              <div><strong>Guarita:</strong> {selectedOco.codigo_guarita} — {selectedOco.praia}, {selectedOco.cidade} ({selectedOco.bbm} / {selectedOco.ciagv})</div>
              <div><strong>Vítima:</strong> {selectedOco.vitima_nome} ({selectedOco.vitima_sexo}, {selectedOco.vitima_idade || 'Idade não informada'})</div>
              <div><strong>Bandeira:</strong> {selectedOco.bandeira}{selectedOco.grau_afogamento ? ` | Grau: ${selectedOco.grau_afogamento}` : ''}</div>
              <div>
                <strong>Equipamentos no Resgate:</strong>{' '}
                {selectedOco.equipamentos_empregados || 'Não informado'}
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.3rem' }}>
                  <span className={`badge ${selectedOco.usou_motoaquatica ? 'badge-moto' : 'badge-dark'}`}>
                    Motoaquática: {selectedOco.usou_motoaquatica ? 'Sim' : 'Não'}
                  </span>
                  <span
                    className="badge"
                    style={selectedOco.usou_helicoptero
                      ? { background: 'rgba(239, 68, 68, 0.18)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.45)' }
                      : { background: 'rgba(255,255,255,0.06)', color: 'var(--text-muted)' }}
                  >
                    Helicóptero: {selectedOco.usou_helicoptero ? 'Sim' : 'Não'}
                  </span>
                  <span
                    className="badge"
                    style={selectedOco.usou_quadriciclo
                      ? { background: 'rgba(255, 183, 3, 0.18)', color: '#fde68a', border: '1px solid rgba(255, 183, 3, 0.45)' }
                      : { background: 'rgba(255,255,255,0.06)', color: 'var(--text-muted)' }}
                  >
                    Quadriciclo: {selectedOco.usou_quadriciclo ? 'Sim' : 'Não'}
                  </span>
                </div>
              </div>
              <div>
                <strong>Condições Climáticas:</strong> Ar: {selectedOco.temperatura_c ? `${selectedOco.temperatura_c}°C` : 'N/I'}
                {' — '}{selectedOco.condicao_clima || 'N/I'} (Vento: {selectedOco.vento_direcao || 'N/I'})
                {(selectedOco.temperatura_agua_c !== null && selectedOco.temperatura_agua_c !== undefined) || selectedOco.altura_onda_m ? (
                  <div style={{ color: '#7dd3fc', marginTop: '0.2rem', fontSize: '0.82rem' }}>
                    🌊 <strong>Mar:</strong> Água {selectedOco.temperatura_agua_c ?? '--'}°C
                    {selectedOco.altura_onda_m ? ` · Ondas ${selectedOco.altura_onda_m}m (${selectedOco.periodo_onda_s || '--'}s)` : ''}
                    {selectedOco.corrente_kmh !== null && selectedOco.corrente_kmh !== undefined
                      ? ` · Corrente ${selectedOco.corrente_kmh} km/h (${selectedOco.corrente_direcao || '--'}${selectedOco.corrente_direcao_graus ? ` ${selectedOco.corrente_direcao_graus}°` : ''})`
                      : ''}
                  </div>
                ) : null}
              </div>

              {Array.isArray(selectedOco.guarda_vidas) && selectedOco.guarda_vidas.length > 0 && (
                <div style={{ marginTop: '0.25rem' }}>
                  <div style={{ fontWeight: 700, color: '#48cae4', marginBottom: '0.35rem' }}>
                    Guarda-Vidas que Atuaram ({selectedOco.guarda_vidas.length}):
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    {selectedOco.guarda_vidas.map((gv, i) => (
                      <div key={gv.id || i} style={{ background: 'rgba(0, 150, 199, 0.1)', padding: '0.35rem 0.6rem', borderRadius: '4px', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between' }}>
                        <span><strong>{gv.posto || 'G.V.'}:</strong> {gv.nome || 'Não informado'}</span>
                        <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>ID: {gv.id_funcional}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedOco.historico_ocorrencia && (
                <div style={{ marginTop: '0.5rem', background: 'rgba(0,0,0,0.3)', padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}>
                  <div style={{ fontWeight: 700, color: 'var(--cbm-yellow)', marginBottom: '0.25rem' }}>Histórico Relatado:</div>
                  <p style={{ color: '#cbd5e1', fontStyle: 'italic' }}>{selectedOco.historico_ocorrencia}</p>
                </div>
              )}
            </div>

            <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ borderColor: 'rgba(255, 183, 3, 0.45)', color: '#fbbf24' }}
                  onClick={() => handleOpenEdit(selectedOco)}
                >
                  <Pencil size={14} /> Editar Registro
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ borderColor: 'rgba(239, 68, 68, 0.45)', color: '#f87171' }}
                  onClick={() => setDeletingOco(selectedOco)}
                >
                  <Trash2 size={14} /> Excluir Registro
                </button>
              </div>
              <button className="btn-secondary" onClick={() => setSelectedOco(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Modal de Edição de Registro */}
      {editForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '1rem' }}>
          <div className="form-card" style={{ maxWidth: '720px', width: '100%', maxHeight: '92vh', overflowY: 'auto', border: '1px solid rgba(255, 183, 3, 0.35)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <h3 style={{ fontFamily: 'var(--font-heading)', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                <Pencil size={18} color="var(--cbm-yellow)" />
                Editar Ocorrência #{editForm.num_ocorrencia}
              </h3>
              <button type="button" onClick={() => setEditForm(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {editError && (
              <div style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444', color: '#fca5a5', padding: '0.65rem 0.9rem', borderRadius: '6px', marginBottom: '1rem', fontSize: '0.83rem' }}>
                {editError}
              </div>
            )}

            {editLoading ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>Carregando dados completos do registro...</div>
            ) : (
              <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: '0.82rem' }}>
                {/* Bloco 1: Identificação e Local */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.75rem' }}>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Nº Registro:</label>
                    <input
                      type="number"
                      required
                      value={editForm.num_ocorrencia ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, num_ocorrencia: e.target.value })}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Data:</label>
                    <input
                      type="date"
                      required
                      value={editForm.data_ocorrencia || ''}
                      onChange={(e) => setEditForm({ ...editForm, data_ocorrencia: e.target.value, recalcular_temporada: true })}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Horário:</label>
                    <input
                      type="time"
                      required
                      value={editForm.hora_ocorrencia || ''}
                      onChange={(e) => setEditForm({ ...editForm, hora_ocorrencia: e.target.value })}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Fase / Temporada:</label>
                    <select
                      value={editForm.temporada || 'Alta'}
                      onChange={(e) => setEditForm({ ...editForm, temporada: e.target.value, recalcular_temporada: false })}
                      style={inputStyle}
                    >
                      <option value="Pre">Pré-Operação</option>
                      <option value="Alta">Alta Temporada</option>
                      <option value="Baixa">Baixa Temporada</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Balneário / Praia:</label>
                    <select
                      value={editForm.balneario_id || ''}
                      onChange={(e) => setEditForm({ ...editForm, balneario_id: parseInt(e.target.value, 10) })}
                      style={inputStyle}
                    >
                      {listaBalnearios.length > 0 ? (
                        listaBalnearios.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.nome} — {b.cidade} ({b.bbm})
                          </option>
                        ))
                      ) : (
                        <option value={editForm.balneario_id || ''}>
                          {editForm.praia} — {editForm.cidade}
                        </option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Guarita:</label>
                    <input
                      type="text"
                      value={editForm.codigo_guarita || ''}
                      onChange={(e) => setEditForm({ ...editForm, codigo_guarita: e.target.value })}
                      placeholder="Ex: LN150 ou S/N"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Bandeira:</label>
                    <select
                      value={(editForm.bandeira || 'AMARELA').toUpperCase()}
                      onChange={(e) => setEditForm({ ...editForm, bandeira: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="VERDE">VERDE</option>
                      <option value="AMARELA">AMARELA</option>
                      <option value="VERMELHA">VERMELHA</option>
                      <option value="PRETA">PRETA</option>
                      <option value="NÃO HAVIA">NÃO HAVIA</option>
                    </select>
                  </div>
                </div>

                {/* Bloco 2: Tipologia, Grau e Equipamentos */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Tipo de Salvamento:</label>
                    <select
                      value={editForm.tipo_salvamento || 'RESGATE'}
                      onChange={(e) => setEditForm({ ...editForm, tipo_salvamento: e.target.value })}
                      style={inputStyle}
                    >
                      {!TIPOS_SALVAMENTO_PADRAO.includes(editForm.tipo_salvamento) && editForm.tipo_salvamento && (
                        <option value={editForm.tipo_salvamento}>{editForm.tipo_salvamento}</option>
                      )}
                      {TIPOS_SALVAMENTO_PADRAO.map((tipo) => (
                        <option key={tipo} value={tipo}>{tipo}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Grau de Afogamento:</label>
                    <select
                      value={editForm.grau_afogamento ?? ''}
                      onChange={(e) => setEditForm({ ...editForm, grau_afogamento: e.target.value })}
                      style={inputStyle}
                    >
                      <option value="">Sem Grau</option>
                      <option value="1">Grau 1</option>
                      <option value="2">Grau 2</option>
                      <option value="3">Grau 3</option>
                      <option value="4">Grau 4</option>
                      <option value="5">Grau 5</option>
                      <option value="6">Grau 6</option>
                    </select>
                  </div>
                </div>

                {/* Equipamentos Empregados no Resgate */}
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
                  <div style={{ fontWeight: 700, color: '#38bdf8', marginBottom: '0.5rem' }}>
                    Equipamento Empregado no Resgate
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.6rem' }}>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
                        Descrição do Equipamento (e193):
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: FLUTUADOR (LIFE BELT), NADADEIRAS, MOTO AQUÁTICA, HELICÓPTERO, QUADRICICLO"
                        value={editForm.equipamentos_empregados || ''}
                        onChange={(e) => setEditForm({ ...editForm, equipamentos_empregados: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', paddingTop: '0.25rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', color: 'white' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(editForm.usou_motoaquatica)}
                          onChange={(e) => setEditForm({ ...editForm, usou_motoaquatica: e.target.checked })}
                        />
                        <span>Motoaquática</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', color: 'white' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(editForm.usou_helicoptero)}
                          onChange={(e) => setEditForm({ ...editForm, usou_helicoptero: e.target.checked })}
                        />
                        <span>Helicóptero</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', color: 'white' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(editForm.usou_quadriciclo)}
                          onChange={(e) => setEditForm({ ...editForm, usou_quadriciclo: e.target.checked })}
                        />
                        <span>Quadriciclo</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Bloco 3: Dados da Vítima */}
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
                  <div style={{ fontWeight: 700, color: '#ffb703', marginBottom: '0.5rem' }}>Dados da Vítima</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1.5fr 0.8fr', gap: '0.65rem' }}>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Nome da Vítima:</label>
                      <input
                        type="text"
                        value={editForm.vitima_nome || ''}
                        onChange={(e) => setEditForm({ ...editForm, vitima_nome: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Sexo:</label>
                      <select
                        value={editForm.vitima_sexo || 'Não Informado'}
                        onChange={(e) => setEditForm({ ...editForm, vitima_sexo: e.target.value })}
                        style={inputStyle}
                      >
                        <option value="M">M</option>
                        <option value="F">F</option>
                        <option value="Não Informado">Não Informado</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Idade:</label>
                      <input
                        type="number"
                        value={editForm.vitima_idade ?? ''}
                        onChange={(e) => setEditForm({ ...editForm, vitima_idade: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Naturalidade:</label>
                      <input
                        type="text"
                        value={editForm.vitima_naturalidade || ''}
                        onChange={(e) => setEditForm({ ...editForm, vitima_naturalidade: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>UF:</label>
                      <input
                        type="text"
                        maxLength={2}
                        value={editForm.vitima_uf || ''}
                        onChange={(e) => setEditForm({ ...editForm, vitima_uf: e.target.value.toUpperCase() })}
                        style={inputStyle}
                      />
                    </div>
                  </div>
                </div>

                {/* Bloco 4: Clima */}
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontWeight: 700, color: '#48cae4' }}>Condições Climáticas</span>
                    <button
                      type="button"
                      onClick={handleAtualizarClimaEdit}
                      disabled={fetchingClimaEdit}
                      className="btn-secondary"
                      style={{ padding: '0.2rem 0.55rem', fontSize: '0.73rem' }}
                    >
                      <RefreshCw size={12} className={fetchingClimaEdit ? 'spin' : ''} />
                      {fetchingClimaEdit ? 'Consultando...' : 'Atualizar Clima'}
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr 1.1fr', gap: '0.65rem' }}>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Temp. Ar (°C):</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editForm.temperatura_c ?? ''}
                        onChange={(e) => setEditForm({ ...editForm, temperatura_c: e.target.value })}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Temp. Água Mar (°C):</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editForm.temperatura_agua_c ?? ''}
                        onChange={(e) => setEditForm({ ...editForm, temperatura_agua_c: e.target.value })}
                        placeholder="Somente mar"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Condição do Clima:</label>
                      <input
                        type="text"
                        value={editForm.condicao_clima || ''}
                        onChange={(e) => setEditForm({ ...editForm, condicao_clima: e.target.value })}
                        placeholder="Ex: céu limpo, nublado"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Direção do Vento:</label>
                      <select
                        value={editForm.vento_direcao || ''}
                        onChange={(e) => setEditForm({ ...editForm, vento_direcao: e.target.value })}
                        style={inputStyle}
                      >
                        <option value="">Não Informado</option>
                        <option value="Nordeste">Nordeste (NE)</option>
                        <option value="Leste">Leste (L)</option>
                        <option value="Sudeste">Sudeste (SE)</option>
                        <option value="Sul">Sul (S)</option>
                        <option value="Sudoeste">Sudoeste (SO)</option>
                        <option value="Oeste">Oeste (O)</option>
                        <option value="Noroeste">Noroeste (NO)</option>
                        <option value="Norte">Norte (N)</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0.65rem', marginTop: '0.65rem' }}>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', marginBottom: '0.2rem' }}>Altura Onda (m):</label>
                      <input
                        type="number"
                        step="0.01"
                        value={editForm.altura_onda_m ?? ''}
                        onChange={(e) => setEditForm({ ...editForm, altura_onda_m: e.target.value })}
                        placeholder="Somente mar"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', marginBottom: '0.2rem' }}>Período Onda (s):</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editForm.periodo_onda_s ?? ''}
                        onChange={(e) => setEditForm({ ...editForm, periodo_onda_s: e.target.value })}
                        placeholder="Somente mar"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', marginBottom: '0.2rem' }}>Corrente (km/h):</label>
                      <input
                        type="number"
                        step="0.1"
                        value={editForm.corrente_kmh ?? ''}
                        onChange={(e) => setEditForm({ ...editForm, corrente_kmh: e.target.value })}
                        placeholder="Somente mar"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', marginBottom: '0.2rem' }}>Dir. Corrente:</label>
                      <select
                        value={editForm.corrente_direcao || ''}
                        onChange={(e) => setEditForm({ ...editForm, corrente_direcao: e.target.value })}
                        style={inputStyle}
                      >
                        <option value="">N/I</option>
                        <option value="Norte">Norte</option>
                        <option value="Nordeste">Nordeste</option>
                        <option value="Leste">Leste</option>
                        <option value="Sudeste">Sudeste</option>
                        <option value="Sul">Sul</option>
                        <option value="Sudoeste">Sudoeste</option>
                        <option value="Oeste">Oeste</option>
                        <option value="Noroeste">Noroeste</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Bloco 5: Guarda-Vidas Atuantes (1:N) */}
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontWeight: 700, color: '#2ec4b6' }}>
                      Guarda-Vidas Atuantes ({editForm.guarda_vidas?.length || 0})
                    </span>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '0.2rem 0.55rem', fontSize: '0.73rem' }}
                      onClick={() =>
                        setEditForm({
                          ...editForm,
                          guarda_vidas: [...(editForm.guarda_vidas || []), { posto: 'G.V.', nome: '', id_funcional: '' }]
                        })
                      }
                    >
                      <Plus size={12} /> Adicionar GV
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {(editForm.guarda_vidas || []).map((gv, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1.2fr auto', gap: '0.5rem', alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="Posto/Grad (ex: SD, GVC)"
                          value={gv.posto || ''}
                          onChange={(e) => {
                            const next = [...editForm.guarda_vidas];
                            next[idx] = { ...next[idx], posto: e.target.value };
                            setEditForm({ ...editForm, guarda_vidas: next });
                          }}
                          style={inputStyle}
                        />
                        <input
                          type="text"
                          placeholder="Nome do Guarda-Vidas"
                          value={gv.nome || ''}
                          onChange={(e) => {
                            const next = [...editForm.guarda_vidas];
                            next[idx] = { ...next[idx], nome: e.target.value };
                            setEditForm({ ...editForm, guarda_vidas: next });
                          }}
                          style={inputStyle}
                        />
                        <input
                          type="text"
                          placeholder="ID Funcional"
                          value={gv.id_funcional || ''}
                          onChange={(e) => {
                            const next = [...editForm.guarda_vidas];
                            next[idx] = { ...next[idx], id_funcional: e.target.value };
                            setEditForm({ ...editForm, guarda_vidas: next });
                          }}
                          style={inputStyle}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = editForm.guarda_vidas.filter((_, i) => i !== idx);
                            setEditForm({ ...editForm, guarda_vidas: next });
                          }}
                          style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#f87171', borderRadius: '4px', padding: '0.4rem', cursor: 'pointer' }}
                          title="Remover Guarda-Vidas"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bloco 6: Histórico */}
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
                  <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Histórico da Ocorrência:</label>
                  <textarea
                    rows={3}
                    value={editForm.historico_ocorrencia || ''}
                    onChange={(e) => setEditForm({ ...editForm, historico_ocorrencia: e.target.value })}
                    style={{ ...inputStyle, resize: 'vertical' }}
                  />
                </div>

                {/* Rodapé de Ações */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
                  <button type="button" className="btn-secondary" onClick={() => setEditForm(null)}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn-primary" disabled={editSaving}>
                    <Save size={15} />
                    {editSaving ? 'Salvando...' : 'Salvar Alterações'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 3. Modal de Confirmação de Exclusão */}
      {deletingOco && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200, padding: '1rem' }}>
          <div className="form-card" style={{ maxWidth: '460px', width: '100%', border: '1px solid rgba(239, 68, 68, 0.5)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#f87171', marginBottom: '0.75rem' }}>
              <AlertTriangle size={22} />
              <h3 style={{ fontFamily: 'var(--font-heading)', margin: 0, color: 'white' }}>
                Confirmar Exclusão de Registro
              </h3>
            </div>

            <p style={{ fontSize: '0.88rem', color: '#cbd5e1', lineHeight: 1.5, marginBottom: '1rem' }}>
              Deseja realmente excluir a ocorrência <strong>#{deletingOco.num_ocorrencia}</strong>? Esta ação removerá o registro e o vínculo dos guarda-vidas atuantes de forma permanente.
            </p>

            <div style={{ background: 'rgba(0,0,0,0.35)', padding: '0.7rem 0.85rem', borderRadius: '6px', fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1.25rem', lineHeight: 1.5 }}>
              <div><strong style={{ color: 'white' }}>Vítima:</strong> {deletingOco.vitima_nome}</div>
              <div><strong style={{ color: 'white' }}>Data/Hora:</strong> {deletingOco.data_ocorrencia} às {deletingOco.hora_ocorrencia}</div>
              <div><strong style={{ color: 'white' }}>Local:</strong> {deletingOco.praia} — {deletingOco.cidade} (Guarita {deletingOco.codigo_guarita})</div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={deleteLoading}
                onClick={() => setDeletingOco(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={deleteLoading}
                onClick={handleConfirmDelete}
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
              >
                <Trash2 size={15} />
                {deleteLoading ? 'Excluindo...' : 'Sim, Excluir Registro'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
