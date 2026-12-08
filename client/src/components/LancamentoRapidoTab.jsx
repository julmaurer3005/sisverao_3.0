import React, { useState, useEffect } from 'react';
import { Clipboard, CheckCircle, Plus, Save, RefreshCw, FileText, Sparkles, UserPlus, Thermometer, Wind, CloudSun, AlertTriangle, Waves } from 'lucide-react';

export default function LancamentoRapidoTab({ onSalvamentoSaved }) {
  const [modo, setModo] = useState('e193'); // 'e193' | 'relatorio_geral'

  // Estado do Smart Parser e193
  const [rawE193, setRawE193] = useState('');
  const [formData, setFormData] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [fetchingClima, setFetchingClima] = useState(false);
  const [conflitoNumero, setConflitoNumero] = useState(null);

  // Verificação automática anti-duplicidade exclusivamente pelo Nº da Ocorrência
  useEffect(() => {
    if (!formData?.num_ocorrencia) {
      setConflitoNumero(null);
      return;
    }
    const timer = setTimeout(() => {
      fetch('/api/salvamentos/verificar-duplicidade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ num_ocorrencia: formData.num_ocorrencia })
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setConflitoNumero(d.conflito_numero || null);
        })
        .catch(() => {});
    }, 300);

    return () => clearTimeout(timer);
  }, [formData?.num_ocorrencia]);

  // Estado do Relatório Geral (Upsert)
  const [rawGeral, setRawGeral] = useState('');
  const [upserting, setUpserting] = useState(false);
  const [upsertResult, setUpsertResult] = useState(null);

  // Consulta manual / atualização do clima OpenWeatherMap + Open-Meteo Marine (para guaritas de mar)
  const handleAtualizarClima = async () => {
    const cid = formData?.cidade || formData?.praia || 'Tramandaí';
    const params = new URLSearchParams({
      cidade: cid,
      guarita: formData?.codigo_guarita || formData?.guarita || '',
      praia: formData?.praia || '',
      litoral: formData?.litoral || '',
      local_ocorrencia: formData?.local_ocorrencia || '',
      data: formData?.data_ocorrencia || '',
      hora: formData?.hora_ocorrencia || ''
    });
    setFetchingClima(true);
    try {
      const res = await fetch(`/api/clima?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.clima) {
        setFormData(prev => ({
          ...prev,
          temperatura_c: data.clima.temperatura_c,
          temperatura_agua_c: data.clima.temperatura_agua_c,
          altura_onda_m: data.clima.altura_onda_m,
          periodo_onda_s: data.clima.periodo_onda_s,
          corrente_kmh: data.clima.corrente_kmh,
          corrente_direcao_graus: data.clima.corrente_direcao_graus,
          corrente_direcao: data.clima.corrente_direcao,
          eh_mar: data.clima.eh_mar,
          condicao_clima: data.clima.condicao_clima,
          vento_graus: data.clima.vento_graus,
          vento_velocidade_ms: data.clima.vento_velocidade_ms,
          vento_direcao: data.clima.vento_direcao,
          clima_online: true
        }));
      } else {
        alert('Não foi possível obter os dados meteorológicos para esta localidade.');
      }
    } catch (err) {
      alert('Erro ao consultar clima: ' + err.message);
    } finally {
      setFetchingClima(false);
    }
  };

  // 1. Processar texto do e193 com Smart Parser
  const handleParseE193 = async () => {
    if (!rawE193.trim()) return alert('Cole o relatório da ocorrência antes de processar.');
    setParsing(true);
    setSaveSuccess(false);
    try {
      const res = await fetch('/api/parser/e193', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: rawE193 })
      });
      const data = await res.json();
      if (data.success) {
        setFormData(data.data);
      } else {
        alert('Erro ao processar relatório: ' + (data.error || 'Formato não reconhecido'));
      }
    } catch (err) {
      alert('Erro de conexão com o servidor: ' + err.message);
    } finally {
      setParsing(false);
    }
  };

  // 2. Salvar Ocorrência no Banco
  const handleSaveOccurrence = async () => {
    if (!formData) return;
    setSaving(true);
    try {
      const res = await fetch('/api/salvamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      const data = await res.json();
      if (data.success) {
        setSaveSuccess(true);
        if (onSalvamentoSaved) onSalvamentoSaved();
      } else {
        alert('Erro ao salvar: ' + (data.error || 'Erro desconhecido'));
      }
    } catch (err) {
      alert('Erro ao salvar ocorrência: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  // 3. Adicionar Próxima Vítima (Mesmo Salvamento)
  const handleAddNextVictim = () => {
    if (!formData) return;
    setFormData(prev => ({
      ...prev,
      vitima_nome: '',
      vitima_idade: '',
      vitima_sexo: 'Não Informado',
      vitima_naturalidade: '',
      vitima_uf: 'RS',
      vitima_perfil: {}
    }));
    setSaveSuccess(false);
  };

  // 4. Processar Relatório Geral de Atendimentos (Aba COLAR AQUI)
  const handleUpsertDailyReport = async () => {
    if (!rawGeral.trim()) return alert('Cole o relatório geral antes de processar.');
    setUpserting(true);
    setUpsertResult(null);
    try {
      const res = await fetch('/api/relatorio-geral/colar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: rawGeral })
      });
      const data = await res.json();
      if (data.success) {
        setUpsertResult(data);
        if (onSalvamentoSaved) onSalvamentoSaved();
      } else {
        alert('Erro ao processar relatório geral: ' + (data.error || 'Erro'));
      }
    } catch (err) {
      alert('Erro de conexão: ' + err.message);
    } finally {
      setUpserting(false);
    }
  };

  return (
    <div>
      {/* Seletor de Modo de Lançamento */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '2rem' }}>
        <button
          type="button"
          className={modo === 'e193' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setModo('e193')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            boxShadow: modo === 'e193' ? '0 0 14px rgba(239, 35, 60, 0.45)' : 'none',
            opacity: modo === 'e193' ? 1 : 0.78
          }}
        >
          <Sparkles size={16} />
          Inclusão de Salvamento Individual (e193)
        </button>
        <button
          type="button"
          className={modo === 'relatorio_geral' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setModo('relatorio_geral')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            boxShadow: modo === 'relatorio_geral' ? '0 0 14px rgba(239, 35, 60, 0.45)' : 'none',
            opacity: modo === 'relatorio_geral' ? 1 : 0.78
          }}
        >
          <FileText size={16} />
          Colar Relatório Geral de Prevenções (Aba COLAR AQUI)
        </button>
      </div>

      {/* MODO A: SMART PARSER DO E193 */}
      {modo === 'e193' && (
        <div style={{ display: 'grid', gridTemplateColumns: formData ? '1fr 1fr' : '1fr', gap: '2rem' }}>
          {/* Caixa de Colagem */}
          <div className="form-card">
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clipboard size={18} color="var(--cbm-red)" />
              1. Colar Relatório do e193
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              No modal da ocorrência no e193, pressione <strong>Ctrl+A</strong> e <strong>Ctrl+C</strong>, e cole abaixo. O sistema extrairá os 44 campos e normalizará os guarda-vidas automaticamente.
            </p>

            <textarea
              className="textarea-paste"
              placeholder="Cole o relatório completo da ocorrência copiado do e193 aqui...
Exemplo:
DADOS INICIAIS DO SALVAMENTO DE PRAIA
Nº DE REGISTRO: 7014
HORARIO: 09:55
GUARITA: LN150
DADOS VÍTIMA
NOME DA VÍTIMA: GEOVANA MASUIM..."
              value={rawE193}
              onChange={(e) => setRawE193(e.target.value)}
            />

            <div style={{ marginTop: '1rem', display: 'flex', gap: '0.75rem' }}>
              <button
                className="btn-primary"
                onClick={handleParseE193}
                disabled={parsing}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {parsing ? <RefreshCw size={16} className="spin" /> : <Sparkles size={16} />}
                {parsing ? 'Processando Texto...' : '⚡ Processar e Preencher Ocorrência'}
              </button>
            </div>
          </div>

          {/* Formulário Visual Estruturado Após Parse */}
          {formData && (
            <div className="form-card" style={{ borderColor: 'rgba(46, 196, 182, 0.4)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.15rem', color: '#2ec4b6', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle size={18} />
                  2. Ocorrência Extraída com Sucesso
                </h3>
                <span className="badge badge-green">Registro #{formData.num_ocorrencia}</span>
              </div>

              {saveSuccess && (
                <div style={{ background: 'rgba(46, 196, 182, 0.2)', border: '1px solid #2ec4b6', color: '#2ec4b6', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle size={18} />
                  Ocorrência gravada com sucesso no banco de dados do SISVERÃO!
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.85rem' }}>
                <div>
                  <label style={{ color: 'var(--text-muted)' }}>Data e Horário:</label>
                  <div style={{ fontWeight: 700, color: 'white' }}>{formData.data_ocorrencia} às {formData.hora_ocorrencia}</div>
                </div>
                <div>
                  <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Guarita / Local:</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={formData.codigo_guarita ?? formData.guarita ?? ''}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setFormData({ ...formData, codigo_guarita: val, guarita: val });
                      }}
                      placeholder="Ex: LN011"
                      style={{ width: '84px', background: '#080d1a', border: '1px solid rgba(255, 183, 3, 0.45)', color: '#ffb703', fontWeight: 700, padding: '0.25rem 0.45rem', borderRadius: '4px', fontSize: '0.84rem' }}
                      title="Código da Guarita (editável)"
                    />
                    <span style={{ fontWeight: 700, color: '#ffb703' }}>
                      — {formData.praia}
                      {formData.cidade && formData.cidade.toUpperCase() !== formData.praia?.toUpperCase() ? ` (${formData.cidade})` : ''}
                    </span>
                  </div>
                </div>
                <div>
                  <label style={{ color: 'var(--text-muted)' }}>Tipo de Ocorrência:</label>
                  <div style={{ fontWeight: 700, color: '#ef233c' }}>{formData.tipo_salvamento}</div>
                </div>
                <div style={{ gridColumn: '1 / -1', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
                  <label style={{ color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    Equipamento Empregado no Resgate:
                  </label>
                  <input
                    type="text"
                    value={formData.equipamentos_empregados || ''}
                    onChange={(e) => setFormData({ ...formData, equipamentos_empregados: e.target.value })}
                    placeholder="Ex: FLUTUADOR, NADADEIRAS, MOTO AQUÁTICA, HELICÓPTERO, QUADRICICLO"
                    style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px', marginBottom: '0.5rem' }}
                  />
                  <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', color: 'white' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(formData.usou_motoaquatica)}
                        onChange={(e) => setFormData({ ...formData, usou_motoaquatica: e.target.checked })}
                      />
                      <span>Motoaquática</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', color: 'white' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(formData.usou_helicoptero)}
                        onChange={(e) => setFormData({ ...formData, usou_helicoptero: e.target.checked })}
                      />
                      <span>Helicóptero</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', color: 'white' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(formData.usou_quadriciclo)}
                        onChange={(e) => setFormData({ ...formData, usou_quadriciclo: e.target.checked })}
                      />
                      <span>Quadriciclo</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Dados da Vítima */}
              <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
                <div style={{ fontWeight: 700, color: '#ffb703', marginBottom: '0.5rem', fontSize: '0.9rem' }}>
                  Dados da Vítima
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <label style={{ color: 'var(--text-muted)' }}>Nome:</label>
                    <input
                      type="text"
                      value={formData.vitima_nome || ''}
                      onChange={(e) => setFormData({ ...formData, vitima_nome: e.target.value })}
                      style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)' }}>Idade:</label>
                    <input
                      type="number"
                      value={formData.vitima_idade || ''}
                      onChange={(e) => setFormData({ ...formData, vitima_idade: parseInt(e.target.value, 10) })}
                      style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
                    />
                  </div>
                  <div>
                    <label style={{ color: 'var(--text-muted)' }}>Sexo:</label>
                    <select
                      value={formData.vitima_sexo || 'Não Informado'}
                      onChange={(e) => setFormData({ ...formData, vitima_sexo: e.target.value })}
                      style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
                    >
                      <option value="M">M</option>
                      <option value="F">F</option>
                      <option value="Não Informado">Não Informado</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Guarda-Vidas Atuantes */}
              <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
                <div style={{ fontWeight: 700, color: '#48cae4', marginBottom: '0.5rem', fontSize: '0.9rem' }}>
                  Guarda-Vidas que Atuaram ({formData.guarda_vidas?.length || 0})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  {formData.guarda_vidas?.map((gv, i) => (
                    <div key={i} style={{ background: 'rgba(0, 150, 199, 0.1)', padding: '0.4rem 0.6rem', borderRadius: '4px', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between' }}>
                      <span><strong>{gv.posto || 'G.V.'}:</strong> {gv.nome}</span>
                      <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>ID: {gv.id_funcional}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dados Climáticos no Local (OpenWeatherMap) */}
              <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                  <div style={{ fontWeight: 700, color: 'var(--cbm-yellow)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <CloudSun size={17} />
                    Dados Climáticos no Local ({formData.cidade || formData.praia || 'Litoral'})
                  </div>
                  <button
                    type="button"
                    onClick={handleAtualizarClima}
                    disabled={fetchingClima}
                    className="btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '0.25rem 0.6rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                    title="Consultar API do OpenWeatherMap em tempo real"
                  >
                    <RefreshCw size={12} className={fetchingClima ? 'spin' : ''} />
                    {fetchingClima ? 'Consultando...' : 'Atualizar Clima'}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '0.75rem', fontSize: '0.85rem' }}>
                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Thermometer size={14} color="#ffb703" /> Temp. do Ar:
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <input
                        type="number"
                        step="0.1"
                        value={formData.temperatura_c ?? ''}
                        onChange={(e) => setFormData({ ...formData, temperatura_c: e.target.value === '' ? null : parseFloat(e.target.value) })}
                        style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}
                      />
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>°C</span>
                    </div>
                  </div>

                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Waves size={14} color="#38bdf8" /> Temp. Água (Mar):
                    </label>
                    {formData.eh_mar === false || formData.litoral === 'AI' ? (
                      <div
                        style={{ background: 'rgba(255,255,255,0.03)', border: '1px dashed var(--border-color)', color: 'var(--text-dim)', padding: '0.4rem 0.5rem', borderRadius: '4px', fontSize: '0.76rem' }}
                        title="Disponível apenas para guaritas de mar (Litoral Norte e Sul)"
                      >
                        N/A (Águas Int.)
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <input
                          type="number"
                          step="0.1"
                          value={formData.temperatura_agua_c ?? ''}
                          onChange={(e) => setFormData({ ...formData, temperatura_agua_c: e.target.value === '' ? null : parseFloat(e.target.value) })}
                          placeholder="--"
                          style={{ width: '100%', background: '#080d1a', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#7dd3fc', padding: '0.4rem', borderRadius: '4px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}
                        />
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>°C</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ color: 'var(--text-muted)' }}>Condição do Tempo:</label>
                    <input
                      type="text"
                      value={formData.condicao_clima || ''}
                      onChange={(e) => setFormData({ ...formData, condicao_clima: e.target.value })}
                      placeholder="ex: nublado, céu limpo"
                      style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
                    />
                  </div>

                  <div>
                    <label style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Wind size={14} color="#48cae4" /> Vento (Direção):
                    </label>
                    <select
                      value={formData.vento_direcao || 'Nordeste'}
                      onChange={(e) => setFormData({ ...formData, vento_direcao: e.target.value })}
                      style={{ width: '100%', background: '#080d1a', border: '1px solid var(--border-color)', color: 'white', padding: '0.4rem', borderRadius: '4px' }}
                    >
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

                {/* Condições Oceanográficas (exclusivo para guaritas de mar) */}
                {formData.eh_mar !== false && formData.litoral !== 'AI' && (
                  <div style={{
                    marginTop: '0.75rem',
                    padding: '0.65rem 0.75rem',
                    background: 'rgba(56, 189, 248, 0.06)',
                    border: '1px solid rgba(56, 189, 248, 0.22)',
                    borderRadius: '6px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                    gap: '0.65rem',
                    fontSize: '0.82rem'
                  }}>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', fontSize: '0.76rem' }}>Altura da Onda (m):</label>
                      <input
                        type="number"
                        step="0.01"
                        value={formData.altura_onda_m ?? ''}
                        onChange={(e) => setFormData({ ...formData, altura_onda_m: e.target.value === '' ? null : parseFloat(e.target.value) })}
                        placeholder="--"
                        style={{ width: '100%', background: '#080d1a', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#e0f2fe', padding: '0.35rem 0.45rem', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}
                      />
                    </div>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', fontSize: '0.76rem' }}>Período da Onda (s):</label>
                      <input
                        type="number"
                        step="0.1"
                        value={formData.periodo_onda_s ?? ''}
                        onChange={(e) => setFormData({ ...formData, periodo_onda_s: e.target.value === '' ? null : parseFloat(e.target.value) })}
                        placeholder="--"
                        style={{ width: '100%', background: '#080d1a', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#e0f2fe', padding: '0.35rem 0.45rem', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}
                      />
                    </div>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', fontSize: '0.76rem' }}>Corrente (km/h):</label>
                      <input
                        type="number"
                        step="0.1"
                        value={formData.corrente_kmh ?? ''}
                        onChange={(e) => setFormData({ ...formData, corrente_kmh: e.target.value === '' ? null : parseFloat(e.target.value) })}
                        placeholder="--"
                        style={{ width: '100%', background: '#080d1a', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#e0f2fe', padding: '0.35rem 0.45rem', borderRadius: '4px', fontFamily: 'var(--font-mono)' }}
                      />
                    </div>
                    <div>
                      <label style={{ color: '#7dd3fc', display: 'block', fontSize: '0.76rem' }}>Dir. da Corrente:</label>
                      <select
                        value={formData.corrente_direcao || ''}
                        onChange={(e) => setFormData({ ...formData, corrente_direcao: e.target.value || null })}
                        style={{ width: '100%', background: '#080d1a', border: '1px solid rgba(56, 189, 248, 0.3)', color: '#e0f2fe', padding: '0.35rem 0.45rem', borderRadius: '4px' }}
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
                )}

                {formData.clima_online && (
                  <div style={{ marginTop: '0.5rem', fontSize: '0.74rem', color: '#2ec4b6', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <CheckCircle size={13} /> Clima obtido via OpenWeatherMap ({formData.cidade})
                    {formData.temperatura_agua_c !== null && formData.temperatura_agua_c !== undefined && (
                      <span style={{ color: '#7dd3fc' }}>
                        &bull; Mar (Open-Meteo): <strong>{formData.temperatura_agua_c}°C</strong>
                        {formData.altura_onda_m ? ` · Ondas ${formData.altura_onda_m}m (${formData.periodo_onda_s || '-'}s)` : ''}
                        {formData.corrente_kmh !== null && formData.corrente_kmh !== undefined ? ` · Corrente ${formData.corrente_kmh} km/h (${formData.corrente_direcao || '-'})` : ''}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Alerta Anti-Duplicidade (Exclusivamente quando o Nº da Ocorrência já existe) */}
              {conflitoNumero && (
                <div style={{
                  marginTop: '1.15rem',
                  background: 'rgba(239, 35, 60, 0.16)',
                  border: '1px solid rgba(239, 35, 60, 0.55)',
                  borderRadius: '10px',
                  padding: '0.85rem 1rem',
                  color: '#fecaca',
                  fontSize: '0.83rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, marginBottom: '0.3rem', color: '#f87171' }}>
                    <AlertTriangle size={16} />
                    Nº de Ocorrência já cadastrado nesta Operação!
                  </div>
                  <div>
                    Já existe o registro <strong>#{conflitoNumero.num_ocorrencia}</strong> em{' '}
                    <strong>{conflitoNumero.praia}</strong> (Guarita {conflitoNumero.codigo_guarita} às {conflitoNumero.hora_ocorrencia} — Vítima: {conflitoNumero.vitima_nome || 'Não informada'}). Ajuste o número caso seja outro registro.
                  </div>
                </div>
              )}

              {/* Ações de Salvar e Próxima Vítima */}
              <div style={{ marginTop: '1.5rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button
                  className="btn-primary"
                  onClick={handleSaveOccurrence}
                  disabled={saving || Boolean(conflitoNumero)}
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    opacity: (saving || Boolean(conflitoNumero)) ? 0.55 : 1,
                    cursor: (saving || Boolean(conflitoNumero)) ? 'not-allowed' : 'pointer'
                  }}
                >
                  <Save size={16} />
                  {saving ? 'Gravando no Banco...' : 'Confirmar e Salvar no SISVERÃO'}
                </button>

                <button
                  className="btn-secondary"
                  onClick={handleAddNextVictim}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                  title="Mantém guarita, data, hora, guarda-vidas e limpa apenas os dados da vítima"
                >
                  <UserPlus size={16} />
                  + Próxima Vítima (Mesmo Salvamento)
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODO B: RELATÓRIO GERAL (COLAR AQUI) COM UPSERT */}
      {modo === 'relatorio_geral' && (
        <div className="form-card">
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '1.25rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={20} color="var(--cbm-yellow)" />
            Importação Contínua de Boletim Geral (Aba "COLAR AQUI")
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
            Cole abaixo o <strong>RELATÓRIO GERAL DA OPERAÇÃO VERÃO</strong> com os 13 BBMs copiado do sistema. Como vocês colam várias vezes ao dia, o sistema executará um <strong>Upsert automático</strong> (sobrescreverá os contadores parciais do dia sem duplicar dados).
          </p>

          <textarea
            className="textarea-paste"
            placeholder="Cole o relatório geral aqui...
COMANDO DO CORPO DE BOMBEIROS MILITAR
RELATÓRIO GERAL DA OPERAÇÃO VERÃO
PERÍODO DE 20/10/2026 A 20/10/2026
1º BBM...
9º BBM..."
            style={{ minHeight: '260px' }}
            value={rawGeral}
            onChange={(e) => setRawGeral(e.target.value)}
          />

          <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button
              className="btn-primary"
              onClick={handleUpsertDailyReport}
              disabled={upserting}
              style={{ background: 'var(--cbm-yellow)', color: '#0d1f0d' }}
            >
              {upserting ? <RefreshCw size={16} className="spin" /> : <Save size={16} />}
              {upserting ? 'Sincronizando 13 BBMs...' : '⚡ Processar e Atualizar Indicadores Diários (Upsert)'}
            </button>

            {upsertResult && (
              <div style={{ color: '#2ec4b6', fontWeight: 700, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle size={18} />
                {upsertResult.registros_atualizados} postos/balneários atualizados para a data {upsertResult.data_referencia}!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
