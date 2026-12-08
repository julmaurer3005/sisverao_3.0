# Memória do Projeto — SISVERÃO

## Stack Técnica
- **Linguagem / Framework**: Node.js + Express (Backend) · React + Vite (Frontend)
- **Banco de Dados**: SQLite (testes/desenvolvimento local) com compatibilidade direta para migração PostgreSQL (produção)
- **Integrações Externas**: OpenWeatherMap API (clima, temperatura e direção do vento)
- **Fonte de Dados Operacional**: e193 (relatórios copiados), Google Sheets da 9ª Operação Verão (854+ salvamentos) e histórico acumulado (4ª à 8ª Op)

## Padrões do Projeto
- Estrutura de dados relacional estrita, normalizando efetivo de salvamento em tabela 1:N (`salvamento_guarda_vidas`).
- Automação de regras de negócio e categorizações (`faixa_temp`, `faixa_etaria`, `faixa_horaria`, `vento_direcao`) concentradas no backend para compatibilidade com boletins históricos.
- Single Source of Truth: especificações e regras detalhadas no [prd_e_especifica_o_t_cnica_mvp_sisver_o.md](file:///c:/Users/USER/Desktop/sisverao/prd_e_especifica_o_t_cnica_mvp_sisver_o.md).
- Git: commit descritivo a cada entrega importante, logo após atualizar este arquivo.

---

## Instruções da IA

## Skill: Dev Log automático
Mantenha o arquivo `dev-log.md` na raiz atualizado AUTOMATICAMENTE, sem esperar pedido explícito. Atualize sempre que:
- eu confirmar que algo funcionou / não funcionou;
- você perceber que afirmou algo incorreto;
- houver descoberta técnica importante (bug de lib, workaround, limite de API).
Seções por emoji: ✅ funciona · ❌ não funciona · 🔄 correção · 💡 padrão reutilizável · 📋 decisão de arquitetura · ⚠️ gotcha/pegadinha.
Regras: anuncie após atualizar ("📝 Dev log atualizado — [resumo]"); faça edições cirúrgicas (nunca reformate o arquivo todo); entradas novas vão NO TOPO; não registre trivialidades.

---

## Status Atual
_Última atualização: 2026-12-05 por Antigravity_

## Em Andamento
- Sistema em produção na Vercel conectado ao Supabase (PostgreSQL), com autenticação, auditoria, hardening de segurança, Painel TV, Boletim de Turno e backup diário automatizado via GitHub Actions; Dossiê em PDF planejado para etapa futura.

## Concluído
- [Antigravity] 2026-12-05 — **Segurança, Auditoria & Ciclo Pré-Alta Temporada**: tabela `audit_logs` + aba exclusiva `Logs & Auditoria` (com diff Antes×Depois e exportação CSV), bloqueio persistente anti-força bruta (`429` após 5 falhas/conta ou 15/IP), rate limit, anti-SSRF, CORS restrito e headers HTTP, sessão de plantão 24h com renovação silenciosa, troca obrigatória de senha no 1º login (`AlterarSenhaModal`), alerta anti-duplicidade no Smart Parser e193 e backup diário automático do Supabase via GitHub Actions (`.github/workflows/backup-supabase.yml`).
- [Antigravity] 2026-12-02 — **Login, Admin de Usuários, Painel TV & Boletim de Turno**: autenticação JWT stateless (`ADMIN` / `USUARIO`), aba exclusiva `Admin de Usuários`, responsividade mobile dos cartazes (`ResponsivePosterStage`), nova aba `Painel TV (Estatísticas)` sincronizada ao vivo com a aba `DADOS` do Google Sheets + modo tela cheia, e card executivo `Boletim de Turno (Manhã/Tarde)` conectado à aba `enviar chefe`.
- [Antigravity] 2026-12-01 — Migração completa da base histórica para o **Supabase (PostgreSQL)** em produção na Vercel (`bfa9c78`), pré-seleção automática da fase vigente (`Pré-Operação` / `Alta` / `Baixa`) e ajuste tipográfico no Card Preliminar.
- [Antigravity] 2026-12-01 — Preparação completa para **Supabase (PostgreSQL) + Vercel Serverless**: instalação do `pg`, adaptador híbrido `SQLite / PostgreSQL` em `connection.js` + `schema.js`, conversão `async/await` de todos os serviços e rotas (`/api/*`), entrypoint `api/index.js` + `vercel.json`, `.env.example` e script de migração completa `scripts/migrar_sqlite_para_supabase.js`.
- [Antigravity] 2026-12-01 — Entregas 2 e 3 concluídas: ingestão das 332 guaritas (297 ativas com GPS + 35 inativas) e centroides de 57 balneários, Mapa de Calor interativo (Leaflet) da Costa Gaúcha & Águas Internas no Dashboard Analítico, Radar Preditivo de Risco Climático (`/api/alertas-risco`), Backup SQLite 1-clique (`/api/backup/sqlite`), PWA instalável + otimização mobile-first e Modo Sala de Situação (Tela Cheia / TV com rotação automática).
- [Antigravity] 2026-12-01 — Entrega 1 do Dashboard Analítico (BI): instalação do `recharts`, criação de `analyticsService.js` + `GET /api/analytics` e nova aba `Dashboard Analítico (BI)` com filtros globais, KPIs com delta %, comparativo multi-operações (7ª a 10ª), curva diária Salvamentos vs Prevenções, donut de equipamentos (Motoaquática, Helicóptero e Quadriciclo), rankings Top 10 Praias/Guaritas, distribuição horária (pico 15h–18h), ventos e perfil demográfico.
- [Antigravity] 2026-11-30 — Inclusão de `HELICÓPTERO` e `QUADRICICLO` (além de Motoaquática) em `equipamentos_empregados`, com migração de schema (`usou_helicoptero`, `usou_quadriciclo`), detecção automática no parser e193, filtros e barra de contagem em tempo real no Explorador Geral, revisão no Lançamento Rápido e estatísticas no Painel de Inteligência Climática.
- [Antigravity] 2026-11-30 — Implementação completa de Edição (`PUT /api/salvamentos/:id`) e Exclusão (`DELETE /api/salvamentos/:id`) de ocorrências no Explorador Geral, incluindo edição relacional 1:N da equipe de guarda-vidas (`salvamento_guarda_vidas`), modal de confirmação de exclusão e sincronização automática com os demais painéis.
- [Antigravity] 2026-11-29 — Ajuste de regra de negócio no Consolidado Geral para manter o "Comparativo Acumulado entre Operações" em branco fora da Alta Temporada (ativando no 1º dia de `data_inicio_alta` para comparar Alta x Alta da 7ª, 8ª, 9ª e 10ª Op) e padronização da seleção automática da Operação Ativa no Explorador Geral e no Painel de Inteligência Climática & Gráficos (sincronizados com o modal de Configuração da Operação).
- [Antigravity] 2026-11-29 — Ingestão histórica de Prevenções, Água-Viva, Pessoas Encontradas e Óbitos da 7ª Operação Verão (6.004 registros diários em `indicadores_diarios` e 90 dias atualizados no comparativo `historico_operacoes_diario`) com segregação precisa entre 17 balneários do Litoral (Página 86) e 59 de Águas Internas (Página 87), concluindo 100% do histórico das 3 últimas temporadas (7ª, 8ª e 9ª Operações).
- [Antigravity] 2026-11-29 — Ingestão histórica de Prevenções, Água-Viva, Pessoas Encontradas e Óbitos da 8ª Operação Verão (6.004 registros diários em `indicadores_diarios` e 90 dias atualizados no comparativo `historico_operacoes_diario`) com segregação precisa entre 17 balneários do Litoral (Página 96) e 59 de Águas Internas (Página 97); card de redes sociais mantido em sincronização estrita com a planilha Google Sheets com valores zerados por padrão.
- [Antigravity] 2026-11-29 — Ingestão histórica de Prevenções, Água-Viva, Pessoas Encontradas e Óbitos da 9ª Operação Verão (4.864 registros diários em `indicadores_diarios` e 90 dias atualizados no comparativo `historico_operacoes_diario`) com segregação precisa entre 17 balneários do Litoral (Página 98) e 59 de Águas Internas (Página 99).
- [Antigravity] 2026-11-29 — Ingestão histórica completa de salvamentos das últimas 3 operações (7ª com 872 salvamentos, 8ª com 903 salvamentos e 9ª com 853 salvamentos) com 6.513 atuações de guarda-vidas (1:N), mapeamento 100% compatível com os 84 balneários e cálculo do comparativo diário acumulado (`historico_operacoes_diario`) preservando a 10ª Operação Verão 2026/2027 zerada e ativa.
- [Antigravity] 2026-10-20 — Validação e leitura da planilha Google Sheets com os 854 salvamentos da 9ª Operação Verão.
- [Antigravity] 2026-10-20 — Configuração das instruções da IA, memória de projeto (`AGENTS.md`) e Dev Log automático (`dev-log.md`).
- [Antigravity] 2026-10-20 — Atualização completa do PRD ([prd_e_especifica_o_t_cnica_mvp_sisver_o.md](file:///c:/Users/USER/Desktop/sisverao/prd_e_especifica_o_t_cnica_mvp_sisver_o.md)) com suporte à segregação de Alta/Baixa Temporada, integração conceitual com e193 e especificação do algoritmo Smart Text Parser (colagem inteligente).
- [Antigravity] 2026-10-20 — Mapeamento da rotina de Prevenções/Atendimentos (aba "COLAR AQUI"), especificação do comportamento Upsert (atualizações múltiplas ao dia) e espelhamento oficial do boletim "RESUMO DIÁRIO" para o Comando do CBMRS.
- [Antigravity] 2026-10-20 — Inclusão do widget vertical do "PRELIMINAR DA MANHÃ (14h)" para exportação em imagem PNG idêntica ao modelo divulgado no WhatsApp.
- [Antigravity] 2026-10-20 — Construção e inicialização do MVP Fullstack: Backend Express com `node:sqlite` nativo (preparado para PostgreSQL), carga automática dos 854 salvamentos da planilha oficial, Smart Text Parser do e193, Upsert contínuo de boletins dos 13 BBMs, Card das 14h com download de imagem PNG, Resumo Diário com cópia para WhatsApp, Explorador Geral com filtros paginados e Painel de Inteligência Climática com alternância de temporadas.
- [Antigravity] 2026-10-20 — Data Automática na Preliminar das 14h (ex: "20 de outubro") e Gestão da 10ª Operação Verão (2026/2027) com interface de configuração de início/fim da Alta e Baixa Temporada, com cálculo automático e preservação histórica dos 854 salvamentos da 9ª Operação.
- [Antigravity] 2026-10-20 — Integração com a API OpenWeatherMap (script oficial `incluirTemperatura2` do CBMRS) para consulta automática de temperatura (°C), condição de tempo e direção/graus do vento durante a inserção de ocorrências, com higienização de nomes de guarita e localidade.
- [Antigravity] 2026-10-20 — Separação da aba Preliminar (14h) e desenvolvimento da aba Resumo Diário Oficial com os 3 modelos de cartazes institucionais (Consolidado Geral, Águas Internas Dia e Águas Internas Acumulado para todos os 13 BBMs), com exportação em PNG de alta resolução e texto para WhatsApp.


