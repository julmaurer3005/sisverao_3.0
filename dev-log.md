# Dev Log — SISVERÃO

> Documentação viva de descobertas técnicas. Atualizada automaticamente.
> **Stack**: Node.js + Express (Backend) · SQLite local (migração direta para PostgreSQL) · React + Vite (Frontend)
> **Última atualização**: 2026-12-19

## 🔄 CORREÇÃO — Filtro de Fase nos Óbitos Mensais do Card Consolidado Geral — 2026-12-19
> **Causa raiz:** a consulta mensal de óbitos em `salvamentos` (`obitosSalvMesRows` em `server/src/services/resumoDiarioService.js`) não aplicava `phaseBounds`, vazando o óbito de `14/12` (Pré-Operação) para o total de Dezembro na **Alta Temporada** (iniciada em `19/12/2026`).
- Aplicado o mesmo recorte `phaseBounds` (`data_ocorrencia >= phaseBounds.start AND data_ocorrencia <= effectiveEnd`) nos óbitos mensais: agora **Alta Temporada** inicia zerada (`Dezembro: 0`), enquanto **Pré-Operação** e **Operação Completa** preservam o registro (`Dezembro: 1`).

---

## 🔄 CORREÇÃO — Contabilização de Óbitos de `salvamentos` no Card Consolidado Geral — 2026-12-14
> **Causa raiz:** `server/src/services/resumoDiarioService.js` contava todas as linhas de `salvamentos` na coluna **Salvamentos** (inclusive `AFOGAMENTO SEGUIDO DE MORTE ...`, como a ocorrência `#7968` em Quintão) e lia **Óbitos** exclusivamente de `indicadores_diarios` e `obitos_mes_cache`.
- Criado critério SQL `isObitoSql()` (`MORTE` / `ÓBITO` / `OBITO` em `tipo_salvamento`, compatível com PostgreSQL e SQLite) para segregar salvamentos de óbitos nas consultas de dia, acumulado, comparativo da Alta Temporada e quadro mensal de óbitos.
- Combinados os óbitos de `indicadores_diarios`/`obitos_mes_cache` com os de `salvamentos` via `Math.max(...)` por balneário e por mês, garantindo contagem imediata de lançamentos do e193 sem duplicar dados históricos (validado na 10ª Op. em `14/12/2026` e na 8ª Op.).

---

## ✅ FEATURE — Ondas, Correntes & Direção da Corrente (Open-Meteo Marine) + Radar Preditivo Marítimo — 2026-12-07
> **Validado end-to-end contra Supabase PostgreSQL + Open-Meteo Marine API:**
- **Schema + Serviço (`schema.js` + `marineService.js`):** adicionadas colunas `altura_onda_m`, `periodo_onda_s`, `corrente_kmh`, `corrente_direcao_graus` e `corrente_direcao` em `salvamentos` (já migradas no Supabase), alimentadas em chamada única `fetchMarineData()` exclusivamente para guaritas/ocorrências de mar.
- **Radar Preditivo & Estatísticas (`api.js`):** `GET /api/alertas-risco` agora cruza clima (ar/vento) + mar (altura/período de ondas, swell, temperatura da água, velocidade e direção da corrente) nos 4 polos litorâneos; `GET /api/estatisticas` retorna `mar_resumo` e `corrente_direcoes`.
- **Frontend (`LancamentoRapidoTab.jsx`, `ExploradorTab.jsx`, `InteligenciaTab.jsx`):** campos editáveis das condições oceanográficas (somente mar), exibição nos detalhes do Explorador Geral e painel **Mar: Água, Ondas & Correntes** com direções de corrente na Inteligência Climática.

---

## ✅ FEATURE — Temperatura da Água do Mar (Open-Meteo Marine API) Exclusiva para Guaritas do Mar — 2026-12-07
> **Validado nas 17 praias oceânicas do RS (Norte e Sul) + backfill da 10ª Op. no Supabase:**
- **Serviço (`server/src/services/marineService.js`):** consulta `https://marine-api.open-meteo.com/v1/marine` (100% gratuito e sem API key) usando as coordenadas GPS da guarita/balneário deslocadas ~3 km a sudeste mar adentro (`lat - 0.015, lon + 0.035`) + `cell_selection=sea` e `start_date/end_date` para capturar o `sea_surface_temperature` da **data e hora exatas** do salvamento.
- **Filtro Estrito de Mar (`isSeaOccurrence`):** ignora automaticamente Águas Internas (`litoral === 'AI'`, guaritas `AI*`, rios/lagoas/açudes), retornando `null`.
- **Banco + API + Frontend (`schema.js`, `api.js`, `LancamentoRapidoTab.jsx`, `ExploradorTab.jsx`, `InteligenciaTab.jsx`):** coluna `temperatura_agua_c` migrada no Supabase, preenchimento automático no Smart Parser e193 e no `POST /api/salvamentos`, edição no Explorador Geral e novo card **Temperatura da Água do Mar (°C)** (Média/Mín/Máx + faixas térmicas) na aba Inteligência Climática.

---

## 🔄 CORREÇÃO — Persistência do `codigo_guarita` no Smart Parser e193 — 2026-12-07
> **Causa raiz:** `POST /api/parser/e193` populava `parsed.guarita` (ex: `"LN011"`), enquanto `POST /api/salvamentos` lia apenas `data.codigo_guarita || 'S/N'`, gravando `"S/N"` no banco apesar de exibir a guarita na tela.
- Ajustados `POST /api/parser/e193`, `POST /api/salvamentos` e `PUT /api/salvamentos/:id` em `server/src/routes/api.js` para mapear e sincronizar `codigo_guarita` e `guarita`, além de tornar o código da guarita editável na revisão do `LancamentoRapidoTab.jsx`.

---

## 🔄 CORREÇÃO — Alerta Anti-Duplicidade Restrito Exclusivamente ao Nº da Ocorrência — 2026-12-07
> **Regra operacional CBMRS:** podem ocorrer salvamentos simultâneos de múltiplas vítimas na mesma praia/guarita/horário, sendo o `num_ocorrencia` do e193 o identificador único real.
- Removida a verificação por proximidade de horário/local em `POST /api/salvamentos/verificar-duplicidade` (`server/src/routes/api.js`) e em `LancamentoRapidoTab.jsx`, mantendo o alerta exclusivamente quando `num_ocorrencia` já estiver cadastrado na operação ativa.

---

## ✅ FEATURE — Ciclo Operacional & Segurança Pré-Alta Temporada (AUTH_SECRET, Plantão 24h, Troca Obrigatória no 1º Login, Anti-Duplicidade e193 e Backup GitHub Actions) — 2026-12-05
> **Validado end-to-end contra Supabase PostgreSQL + build Vite:**
- **Sessão de Plantão (`authService.js` + `api.js` + `App.jsx`):** `AUTH_SECRET` criptográfico de 64 chars gerado no `.env`, expiração do JWT reduzida de 7 dias para **24h** com renovação silenciosa automática (`refreshed_token`) quando faltam menos de 6h.
- **Troca Obrigatória no 1º Acesso + Minha Conta (`AlterarSenhaModal.jsx` + `schema.js`):** coluna `trocar_senha` adicionada em `usuarios` (marcada como `1` ao criar usuário ou redefinir senha pelo Admin e zerada em `PUT /api/auth/alterar-senha`), bloqueando a tela no 1º login até o militar definir a própria senha, além de clique rápido no `Nome de Guerra` no topo para troca voluntária.
- **Anti-Duplicidade Inteligente e193 (`LancamentoRapidoTab.jsx` + `POST /api/salvamentos/verificar-duplicidade`):** detecta conflito exato de `num_ocorrencia` (bloqueando envio) e alerta visualmente sobre salvamentos similares na mesma praia/guarita em horário próximo, exigindo confirmação explícita antes de salvar.
- **Backup Automático Diário (`scripts/exportar_backup_supabase.js` + `.github/workflows/backup-supabase.yml`):** cron diário às 03h BRT exportando as 14 tabelas do Supabase em `.json.gz` (~320 KB) como artefato privado com retenção de 30 dias.

---

## ✅ SEGURANÇA — Hardening Completo (Anti-Força Bruta Persistente, Rate Limit, SSRF, CORS, Headers HTTP e Senha Forte) — 2026-12-05
> **Validado end-to-end contra Supabase PostgreSQL + build Vite:**
- **Anti-Força Bruta Persistente (`server/src/services/securityService.js`):** consulta `audit_logs` em janela deslizante de 15 min (funciona entre instâncias serverless da Vercel), bloqueando com `HTTP 429` + `Retry-After` + evento `LOGIN_BLOQUEADO` após **5 falhas por conta** ou **15 falhas por IP** (`[401, 401, 401, 401, 401, 429]` validado).
- **Anti-DoS / Flood:** rate limiter `120 req/min` global em `/api` e `20 req/min` em `/api/auth/login`, além de redução do limite de payload JSON de `10mb` para `2mb`.
- **Anti-SSRF (`validateGoogleSheetsUrl`):** `sheets_url` no Painel TV restringido exclusivamente a `https://docs.google.com/spreadsheets/...` (bloqueando `http://169.254.169.254/...` com `400`).
- **Headers HTTP & CORS (`server/src/index.js` + `vercel.json`):** `X-Powered-By` desativado, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `Referrer-Policy`, `Permissions-Policy`, `CSP` na API e CORS restrito a same-origin / `*.vercel.app` / `localhost` / `ALLOWED_ORIGINS`.
- **Política de Senha Forte:** mínimo 8 caracteres com letras e números exigidos no backend e frontend.

---

## ✅ FEATURE — Sistema Completo de Logs de Acesso e Auditoria (Exclusivo ADMIN) — 2026-12-05
> **Validado end-to-end contra Supabase PostgreSQL + build Vite:**
- **Banco (`server/src/db/schema.js`):** tabela `audit_logs` com snapshot completo do usuário (`usuario_id`, `usuario_nome`, `usuario_nome_guerra`, `usuario_id_funcional`, `usuario_email`, `usuario_perfil`), ação (`LOGIN_SUCESSO`, `LOGIN_FALHA`, `LOGOUT`, `ALTERAR_SENHA`, `CADASTRO`, `EDICAO`, `EXCLUSAO`, `IMPORTACAO`), entidade/ID, `dados_anteriores` e `dados_novos` em JSON sanitizado (senhas/tokens ocultos), `ip`, `user_agent`, rota e status HTTP.
- **Serviço + Middleware (`server/src/services/auditService.js` + `server/src/routes/api.js`):** registro explícito com diff Antes/Depois nas operações críticas (Login, Logout, Usuários, Salvamentos, Relatório Geral, Painel TV) + `auditFallbackMiddleware` garantindo captura automática de qualquer outra mutação `POST/PUT/PATCH/DELETE`.
- **Rotas exclusivas ADMIN:** `GET /api/admin/logs` (paginado, filtros por ação, módulo, busca livre e período + KPIs) e `GET /api/admin/logs/export-csv` (exportação CSV UTF-8 BOM para Excel).
- **Frontend (`client/src/components/AdminLogsTab.jsx` + `App.jsx`):** nova aba **Logs & Auditoria** visível apenas para `ADMIN`, com KPIs, filtros combinados, tabela paginada, exportação CSV e modal de detalhes com comparação **Antes × Depois**.

---

## ✅ FEATURE — Sistema de Login + Administração de Usuários (ADMIN / USUÁRIO) — 2026-12-02
> **Validado end-to-end contra Supabase PostgreSQL + build Vite:**
- **Banco (`server/src/db/schema.js`):** tabela `usuarios` (`nome`, `id_funcional`, `nome_guerra`, `email`, `perfil` `ADMIN|USUARIO`, `senha_hash`, `ativo`) compatível com PostgreSQL e SQLite, com seed automático do primeiro ADMIN caso a tabela esteja vazia.
- **Autenticação Stateless (`server/src/services/authService.js`):** hash de senha com `crypto.scryptSync` + salt aleatório e token JWT HS256 assinado via `crypto.createHmac` (100% compatível com Vercel Serverless, sem dependências externas). Login aceita **E-mail** ou **ID Funcional**.
- **Controle de Acesso (`server/src/routes/api.js`):** todas as rotas `/api/*` (exceto `/api/status` e `/api/auth/login`) exigem `requireAuth`; `ADMIN` e `USUARIO` têm o mesmo acesso operacional, sendo `/api/admin/usuarios` exclusivo de `requireAdmin`.
- **Frontend (`LoginPage.jsx`, `AdminUsuariosTab.jsx`, `authFetch.js`, `App.jsx`):** interceptor global de `fetch` anexando `Authorization: Bearer`, tela de login institucional CBMRS, badge do usuário + botão Sair no header e aba **Admin de Usuários** visível apenas para `ADMIN`.
- **⚠️ Gotcha `connection.js`:** `queryAll`, `queryGet` e `execRun` recebem parâmetros de forma variádica (`...params`), e não em array `[...]` — passar array causa `bind message supplies 1 parameters, but prepared statement requires N` no `pg`.

---

## ✅ FUNCIONA + ⚠️ GOTCHA — Produção Vercel + Supabase PostgreSQL Online — 2026-12-01
> **Confirmado em produção:** `https://client-alpha-coral-71.vercel.app/api/status` retornando `{"status":"online","engine":"postgresql",...}` com a `10ª Operação Verão 2026/2027` ativa e dados migrados no Supabase.
- **Gotcha do `vercel.json` (SPA rewrite interceptando `/api/*`):**
  - ❌ Ter `"framework": "vite"` e rewrite `"source": "/(.*)"` -> `"/index.html"` fazia a Vercel devolver `index.html` (HTML) para `/api/status` e `/api/operacoes` em vez de acionar `/api/index.js`.
  - ✅ **Correção (`bfa9c78`):** remover `"framework": "vite"`, configurar `"buildCommand": "npm --prefix client install && npm --prefix client run build"` e usar negative lookahead `"/((?!api/).*)"` no rewrite de fallback da SPA.

---

## 📋 DECISÃO DE ARQUITETURA — Suporte Nativo a Supabase (PostgreSQL) + Vercel Serverless — 2026-12-01
> **Contexto:** Como a Vercel utiliza sistema de arquivos efêmero em funções serverless, o SQLite em arquivo não persiste dados em produção nem suporta escritas concorrentes de múltiplos operadores. Preparamos o backend completo para rodar com **Supabase (PostgreSQL)** em produção na Vercel mantendo **SQLite** como fallback local automático.
- **Adaptador Híbrido (`server/src/db/connection.js` + `schema.js`):**
  - Instala `pg` (`Pool` com SSL) ativado automaticamente quando `DATABASE_URL` (ou `SUPABASE_DB_URL` / `POSTGRES_URL`) está definida; sem a variável, usa `node:sqlite` via lazy-require local.
  - Conversor automático de placeholders `?` -> `$1, $2...` e interface `async/await` unificada (`queryAll`, `queryGet`, `execRun`, `execSql`, `withTransaction`).
  - `POSTGRES_SCHEMA_SQL` criado em `schema.js` com `SERIAL`, `DOUBLE PRECISION` e todos os índices.
- **Serviços e Rotas Async (`api.js`, `analyticsService.js`, `resumoDiarioService.js`, `planilhaDivulgacaoService.js`):**
  - Todas as consultas convertidas para `async/await` com casting numérico seguro (`Number(...)`) para `bigint` do PostgreSQL, `substr(...)` no lugar de `strftime`, `LOWER(...) LIKE LOWER(...)` e alias em subqueries (`AS sub`).
  - `/api/backup/sqlite` exporta snapshot JSON completo das tabelas quando conectado ao Supabase.
- **Vercel Serverless (`api/index.js` + `vercel.json` + `server/src/index.js`):**
  - Entrypoint `api/index.js` inicializa o schema sob demanda e roteia `/api/(.*)` no `vercel.json`.
- **Migração de Dados (`scripts/migrar_sqlite_para_supabase.js` + `.env.example`):**
  - Script em lote para migrar 100% do `data/sisverao.sqlite` (operações, balneários, guaritas GPS, salvamentos, GVs 1:N e indicadores diários) para o Supabase com reset automático das `SEQUENCE`s (`setval`).

---

## ✅ FEATURE — Entregas 2 e 3: PWA/Mobile, Modo Sala de Situação (TV), Coordenadas das 297 Guaritas Ativas, Mapa de Calor (Leaflet), Alertas Climáticos e Backup SQLite — 2026-12-01
> **Contexto:** Conclusão das Entregas 2 e 3 do plano do Dashboard Analítico após envio do CSV oficial de guaritas com coordenadas geográficas.
- **Ingestão Geoespacial (`scripts/importar_guaritas_coords.js` + `data/guaritas_coordenadas.csv` + `schema.js`):**
  - Adicionadas colunas `latitude` e `longitude` na tabela `guaritas` com migração automática.
  - Processadas **332 guaritas**: **297 ativas com GPS** (`220` Litoral Norte, `32` Litoral Sul, `45` Águas Internas) e **35 inativas** (sem coordenadas, conforme regra operacional).
  - Centroides GPS calculados automaticamente em **57 balneários**.
- **Mapa de Calor Interativo (`client/src/components/MapaCalorRS.jsx` + `leaflet`):**
  - Integrado na aba `Dashboard Analítico (BI)` com 297 pontos GPS, escala de cor/raio proporcional ao volume de salvamentos (185 guaritas com ocorrências na 9ª Op.), popup detalhado (guarita, balneário, BBM, salvamentos, equipamentos e GPS), botões de zoom rápido (`Todo RS`, `Litoral Norte`, `Litoral Sul`, `Águas Internas`) e alternância entre mapa escuro (CartoDB DarkMatter) e claro (OpenStreetMap).
- **Alertas Preditivos & Backup 1-Clique (`server/src/routes/api.js`):**
  - `GET /api/alertas-risco`: cruza clima em tempo real (OpenWeatherMap em Torres, Capão da Canoa, Tramandaí e Cassino) com o histórico de salvamentos por direção de vento, com fallback inteligente offline.
  - `GET /api/backup/sqlite`: download em 1 clique do `sisverao_backup_YYYY-MM-DD.sqlite` diretamente pelo header.
- **PWA / Otimização Mobile & Modo Sala de Situação (`manifest.json`, `sw.js`, `icon-cbmrs.svg`, `index.css`, `App.jsx`):**
  - Aplicativo instalável como PWA no celular/desktop (botão `Instalar App`), navegação com scroll horizontal suave no mobile e KPIs/tabelas responsivos para consulta rápida na praia.
  - Modo **Sala de Situação (TV / Tela Cheia)** com rotação automática a cada 25s entre Dashboard Analítico, Resumo Diário e Preliminar (14h), com controles flutuantes de Pausar, Próxima Tela e Sair.

---

## ✅ FEATURE — Nova Aba Dashboard Analítico (BI & Analytics com Recharts) — Entrega 1 — 2026-12-01
> **Contexto:** Implementação da Entrega 1 do Dashboard Analítico em nova aba dedicada (`Dashboard Analítico (BI)`), alimentada pelo histórico completo das últimas temporadas (7ª, 8ª, 9ª e 10ª Op.).
- **Dependência:** `recharts` instalado em `client/package.json`.
- **Backend (`server/src/services/analyticsService.js` + `GET /api/analytics`):**
  - Filtros combináveis por `operacao` (`10`, `9`, `8`, `7`, `todas`), `temporada` (`Total`, `Pre`, `Alta`, `Baixa`), `litoral`, `bbm` (`1º BBM`..`13º BBM`) e período (`data_inicio`, `data_fim`).
  - Cálculo de KPIs executivos com delta percentual vs operação anterior, média de GVs por resgate (`salvamento_guarda_vidas`), média de idade e contagem de equipamentos (Motoaquática, Helicóptero, Quadriciclo).
  - Séries e rankings: comparativo acumulado dia-a-dia (Dia 1–80 da Alta Temporada), curva diária Salvamentos vs Prevenções com marcação de fim de semana/feriados, Top 10 Praias, Top 10 Guaritas, BBMs, distribuição horária (pico 15h–18h), ventos, faixa etária × sexo, graus de afogamento e origem (UF).
- **Frontend (`client/src/components/AnalyticsDashboardTab.jsx` e `App.jsx`):**
  - Adicionada nova aba `Dashboard Analítico (BI)` preservando intacta a aba `Inteligência Climática & Gráficos`.
- **⚠️ Acesso à Planilha de Guaritas/Coordenadas:** O link `1YC2qfs-HGI2ykmGgcM6HcMB6ZFvnrUyN6Aqs9s3DSlM` retornou tela de login do Google (planilha privada/restrita), pendente de liberação para leitura pública ou envio em CSV para a Entrega 3 (Mapa).

---

## ✅ FEATURE — Inclusão e Contagem de Helicóptero e Quadriciclo nos Equipamentos Empregados — 2026-11-30
> **Contexto:** Solicitação do usuário para expandir o rastreamento e contagem de equipamentos empregados no resgate além da Motoaquática, passando a identificar e contabilizar **Helicóptero** e **Quadriciclo** no parser do e193, banco, relatórios e gráficos.
- **Banco de Dados (`server/src/db/schema.js`):**
  - Adicionadas colunas `usou_helicoptero` e `usou_quadriciclo` (`INTEGER NOT NULL DEFAULT 0`) na tabela `salvamentos` com migração automática segura (`ALTER TABLE`).
- **Smart Text Parser (`server/src/parsers/e193Parser.js`):**
  - Identificação automática de `HELICÓPTERO` (`HELICÓPTERO|AERONAVE|ARCANJO`) e `QUADRICICLO` a partir do campo `EQUIPAMENTO EMPREGADO NO RESGATE:` e também do `HISTÓRICO DA OCORRÊNCIA`.
- **API (`server/src/routes/api.js`):**
  - `GET /api/salvamentos`: novos filtros `usou_helicoptero` e `usou_quadriciclo` e retorno do bloco `contagem_equipamentos` (`total`, `motoaquatica`, `helicoptero`, `quadriciclo`) sobre o filtro ativo.
  - `POST /api/salvamentos` e `PUT /api/salvamentos/:id`: persistência completa de `equipamentos_empregados`, `usou_motoaquatica`, `usou_helicoptero` e `usou_quadriciclo`.
  - `GET /api/dashboard` e `GET /api/estatisticas`: inclusão das contagens de Helicóptero e Quadriciclo nos KPIs e cruzamento por bandeira.
- **Frontend (`ExploradorTab.jsx`, `LancamentoRapidoTab.jsx`, `InteligenciaTab.jsx`):**
  - **Explorador Geral:** filtros dedicados para Helicóptero e Quadriciclo, barra de contagem de equipamentos no filtro atual, coluna `Equipamentos` com badges, exportação CSV ampliada e campos no modal de Detalhes e Edição.
  - **Lançamento Rápido:** revisão/edição de `equipamentos_empregados` e marcação de Motoaquática, Helicóptero e Quadriciclo antes de gravar.
  - **Inteligência Climática & Gráficos:** badges totais e colunas de Helicóptero e Quadriciclo na tabela por bandeira.

---

## ✅ FEATURE — Edição e Exclusão de Registros de Salvamento no Explorador Geral — 2026-11-30
> **Contexto:** Após confirmação do usuário ("perfeito") sobre o comparativo exclusivo da Alta Temporada e a seleção padrão da Operação Ativa, adicionamos gerenciamento completo de edição e exclusão de ocorrências no Explorador Geral.
- **Backend (`server/src/routes/api.js`):**
  - `GET /api/salvamentos/:id`: retorna os dados completos da ocorrência junto ao array relacional `guarda_vidas` (`salvamento_guarda_vidas` 1:N).
  - `PUT /api/salvamentos/:id`: atualiza em transação atômica todos os dados operacionais, vítima, clima/vento, balneário/guarita, reclassifica automaticamente a `temporada` caso a `data_ocorrencia` mude (respeitando seleção explícita), valida duplicidade de `num_ocorrencia` na mesma operação e sincroniza a equipe de guarda-vidas (`salvamento_guarda_vidas`).
  - `DELETE /api/salvamentos/:id`: remove em transação atômica os vínculos em `salvamento_guarda_vidas` e o registro em `salvamentos`.
- **Frontend (`ExploradorTab.jsx` e `App.jsx`):**
  - Botões **Detalhes**, **Editar** e **Excluir** na coluna `Ações` (e atalhos diretos também dentro do modal de Detalhes, que agora lista os guarda-vidas atuantes).
  - Modal completo de **Edição de Ocorrência** com edição de lista 1:N de guarda-vidas, atualização de clima OpenWeatherMap e propagação de refresh global (`onDataChanged`) para sincronizar Preliminar, Resumo Diário e Gráficos.
  - Modal de **Confirmação de Exclusão** com resumo da ocorrência para evitar exclusões acidentais.

---

## 📋 DECISÃO DE ARQUITETURA — Comparativo Exclusivo de Alta Temporada (Em Branco Fora Dela) e Operação Ativa como Padrão no Explorador e Gráficos — 2026-11-29
> **Contexto:** Como as séries históricas da 7ª, 8ª e 9ª Operações registram exclusivamente a Alta Temporada, o bloco "Comparativo Acumulado entre Operações" do Consolidado Geral não deve exibir números antes ou fora da Alta Temporada. Além disso, o Explorador Geral e o Painel de Inteligência Climática devem iniciar filtrados pela Operação Ativa definida no modal "Configuração da Operação Verão".
- **Consolidado Geral (`resumoDiarioService.js`):**
  - O cálculo do dia comparativo agora parte estritamente de `op.data_inicio_alta` até `op.data_fim_alta` (e não de `op.data_inicio`).
  - Antes do 1º dia da Alta Temporada (incluindo hoje e toda a Pré-Operação) e na Baixa Temporada, todas as células do comparativo retornam em branco (`''`).
  - Na Alta Temporada, a 4ª coluna (operação atual) soma estritamente o período `[data_inicio_alta, data_referencia]` para não misturar ocorrências da Pré-Operação.
- **Explorador Geral (`ExploradorTab.jsx`) e Inteligência Climática (`InteligenciaTab.jsx` + `api.js`):**
  - Ambos iniciam selecionados automaticamente na **Operação Ativa** (`operacaoAtiva.numero_operacao`, ex: 10ª Op.) e sincronizam em tempo real caso o usuário salve outra operação ativa no modal "Configuração da Operação Verão".
  - Catálogo de operações no seletor carregado dinamicamente via `/api/operacoes` (10ª, 9ª, 8ª, 7ª + opção "Todas as Operações").
  - Removido fallback silencioso em `/api/estatisticas` que buscava dados de outra operação quando a operação ativa estava zerada.

---

## ✅ FEATURE — Ingestão de Prevenções, Água-Viva, Pessoas Encontradas e Óbitos da 7ª Operação (Fechamento do Histórico das 3 Últimas Temporadas) — 2026-11-29
> **Contexto:** Ingestão dos indicadores diários da 7ª Operação Verão (2023/2024) a partir dos arquivos `7op_pagina86.csv` (Litoral) e `7op_pagina87.csv` (Águas Internas), fechando 100% do histórico das 3 últimas operações (7ª, 8ª e 9ª) no banco relacional e no comparativo diário acumulado.
- **Litoral (17 balneários - 12 Norte e 5 Sul):** Inseridos 79 dias (16/12/2023 a 03/03/2024).
- **Águas Internas (59 balneários):** Inseridos 79 dias (16/12/2023 a 03/03/2024).
- **Totais Gerais da 7ª Operação Ingeridos:**
  - 375.497 prevenções (278.349 Norte, 43.144 Sul, 54.004 AI)
  - 90.062 lesões por águas-vivas (79.356 Norte, 10.706 Sul, 0 AI)
  - 964 pessoas encontradas (902 Norte, 31 Sul, 31 AI)
  - 0 óbitos registrados na planilha
  - 6.004 registros gravados em `indicadores_diarios`.
- **Comparativo Acumulado Diário (`historico_operacoes_diario`):** Atualizado para todos os 90 dias da 7ª Operação com os 872 salvamentos preservados e os novos indicadores somados por litoral.
- **Fechamento Histórico (7ª + 8ª + 9ª Operações):** 2.628 salvamentos, 6.513 atuações de GVs (1:N) e 16.872 registros diários de indicadores consolidados, mantendo a 10ª Operação Verão (2026/2027) ativa e zerada.

---

## 🔄 CORREÇÃO — Reversão de Customização e Garantia de Dados Zerados no Card Redes Sociais — 2026-11-29
> **Contexto:** Os números de óbitos (42 em água doce e 6 em água salgada) exibidos anteriormente eram apenas um exemplo de outra operação utilizado em testes. O usuário esclareceu que para a operação atual os dados devem estar zerados, refletindo com fidelidade a planilha oficial Google Sheets.
- **Card Redes Sociais (`CardResumoDivulgacao.jsx`):**
  - Revertidas adições não solicitadas (`customSalvamentos`, `customPrevencoes`, etc.), mantendo a integração estrita com a planilha Google Sheets e o banco de dados.
  - Inicialização de estados de óbitos (`obitosDoceMonitorada`, `obitosDoceNaoMonitorada`, `obitosSalgadaMonitorada`, `obitosSalgadaNaoMonitorada`) corrigida para `0`.
- **Serviço de Divulgação (`planilhaDivulgacaoService.js`):**
  - Fallback padrão corrigido para todos os óbitos zerados (`0`), garantindo que tanto online quanto em fallback os óbitos permaneçam zerados.
  - Sincronização direta com a planilha oficial Google Sheets (`MORTE DOCE`, `MORTE MAR`, `GUARITAS ATIVADAS`) preservada integralmente.

---

## ✅ FEATURE — Ingestão de Prevenções, Água-Viva, Pessoas Encontradas e Óbitos da 8ª Operação — 2026-11-29
> **Contexto:** Ingestão dos indicadores diários da 8ª Operação Verão (2024/2025) a partir dos arquivos enviados pelo usuário (`8op_pagina96.csv` e `8op_pagina97.csv`), integrando 79 dias de histórico (21/12/2024 a 09/03/2025) no banco e adicionando flexibilidade total de customização no Card de Redes Sociais.
- **Litoral (17 balneários - 12 Norte e 5 Sul):** Inseridos 79 dias com mapeamento da coluna `data` na coluna 0 e índices deslocados (Prevenções: 1..17, Água-Viva: 19..35, Pessoas Encontradas: 37..53, Óbitos Mar: 55..71).
- **Águas Internas (59 balneários):** Inseridos 79 dias (Prevenções: 1..59, Pessoas Encontradas: 61..119, Óbitos AI: 121..179).
- **Totais Gerais da 8ª Operação Ingeridos:**
  - 541.558 prevenções (388.461 Norte, 76.678 Sul, 76.419 AI)
  - 104.987 lesões por águas-vivas (93.641 Norte, 11.346 Sul, 0 AI)
  - 1.459 pessoas encontradas (1.303 Norte, 87 Sul, 69 AI)
  - 2 óbitos (1 Mar em Torres, 1 AI em Rebello)
  - 6.004 registros gravados em `indicadores_diarios`.
- **Comparativo Acumulado Diário (`historico_operacoes_diario`):** Atualizado para todos os 90 dias com os 903 salvamentos preservados e todos os novos indicadores somados por litoral.
- **Card Redes Sociais (`CardResumoDivulgacao.jsx`):**
  - Adicionado bloco "🛟 Atendimentos" no painel "Ajustar Campos" para permitir personalização manual dos números de Salvamentos, Ações Preventivas, Pessoas Encontradas e Águas-Vivas (com placeholder exibindo o valor real do banco).
  - Adicionado botão "Restaurar Auto" para resetar qualquer sobrescrita e voltar ao cálculo automático do sistema.
  - Atualizados os valores iniciais de guaritas para 180 (Norte), 29 (Sul) e 35 (Águas Internas).
  - Build do Vite validado com 100% de sucesso.

---

## ✅ FEATURE — Ingestão de Prevenções, Água-Viva, Pessoas Encontradas e Óbitos da 9ª Operação — 2026-11-29
> **Contexto:** Importação dos indicadores diários da 9ª Operação Verão (2025/2026) separados por Litoral (Página 98) e Águas Internas (Página 99), alimentando a tabela `indicadores_diarios` e o comparativo acumulado diário em `historico_operacoes_diario`.
- **Litoral (17 balneários - 12 Norte e 5 Sul):** 449.529 prevenções, 124.722 lesões por águas-vivas, 1.163 pessoas encontradas e 1 óbito no mar ao longo de 64 dias (20/12/2025 a 21/02/2026).
- **Águas Internas (59 balneários):** 51.242 prevenções, 0 águas-vivas (não há registros em AI), 27 pessoas encontradas e 0 óbitos ao longo de 64 dias.
- **Totais Gerais da 9ª Operação Ingeridos:** 500.771 prevenções, 124.722 águas-vivas, 1.190 pessoas encontradas e 1 óbito (4.864 registros criados em `indicadores_diarios`).
- **Mapeamento de Balneários:** 100% dos 17 balneários litorâneos e 59 de águas internas associados aos seus respectivos IDs no banco, incluindo inserção de `PRAINHA DA LAGOA` (Capão da Canoa - 9º BBM) e ajuste de litoral para `AI` em `LAGOA BARROS` e `LAGOA CERQUINHA`.
- **Comparativo Atualizado:** `historico_operacoes_diario` atualizado para todos os 90 dias da 9ª Operação (Norte, Sul e AI), permitindo comparação acumulada precisa no Card Consolidado Oficial.

---

## ✅ FEATURE — Ingestão do Histórico de Salvamentos das 7ª, 8ª e 9ª Operações — 2026-11-29
> **Contexto:** Importação completa dos salvamentos das 3 últimas temporadas para alimentar o comparativo histórico diário e acumulado de salvamentos da 10ª Operação Verão.
- **7ª Operação Verão (2023/2024):** 872 salvamentos e 2.119 atuações de guarda-vidas vinculadas (1:N). Mapeamento específico da estrutura antiga (`USO DO JET`, `\\\`, 6 colunas funcionais, ausência de colunas meteorológicas).
- **8ª Operação Verão (2024/2025):** 903 salvamentos e 2.214 atuações de guarda-vidas vinculadas. Mapeamento da nova estrutura (`USOU MOTO`, `nº oco`, colunas de clima e 15 funcionais). Deduplicada a ocorrência nº 6560 existente duas vezes no CSV original.
- **9ª Operação Verão (2025/2026):** 853 salvamentos e 2.185 atuações de guarda-vidas vinculadas. Deduplicada a ocorrência nº 7293 existente duas vezes no CSV original.
- **10ª Operação Verão (2026/2027):** Mantida ativa (`ativa = 1`) e 100% zerada (0 salvamentos), pronta para os novos dados da temporada 2026/2027.
- **Mapeamento de Balneários:** 100% dos 2.628 salvamentos (872 + 903 + 853) associados com sucesso aos 84 balneários cadastrados na base (0 registros não-mapeados).
- **Comparativo Diário Acumulado:** Tabela `historico_operacoes_diario` populada com 810 registros (90 dias x 3 litorais x 3 operações), alimentando as colunas da 7ª, 8ª e 9ª no Card Consolidado do Resumo Diário.
- **Correção técnica:** Corrigida chamada `node:sqlite` para evitar binding de `undefined` como parâmetro no serviço de resumo diário.

---

## ✅ FEATURE — Quadro de Óbitos por Mês alimentado pela Planilha Google Sheets — 2026-11-29
> **Contexto:** O Card Consolidado Diário exibia os óbitos por mês (dez, jan, fev) hardcoded ou via query interna de salvamentos. O usuário solicitou que esses números viessem da planilha oficial Google Sheets (MORTE MAR + MORTE DOCE somados), segregados pelo mês da data de snapshot da planilha.
- **Tabela `obitos_mes_cache`** criada em `schema.js` com chave única `(operacao_id, mes, ano)`. Permite upsert a cada sincronização da planilha.
- **`planilhaDivulgacaoService.js`** agora faz upsert na `obitos_mes_cache` após cada fetch bem-sucedido, usando o mês/ano da coluna `data` da planilha (formato `DD/MM/YYYY`).
- **`resumoDiarioService.js`** lê `obitos_mes_cache` em vez de fazer query em `salvamentos`. Retorna `mes_novembro`, `mes_dezembro`, `mes_janeiro`, `mes_fevereiro`, `mes_marco`, `mes_abril` (todos zeráveis).
- **`api.js`** enriquece o response de `/planilha-divulgacao` com `obitos_por_mes` para debug.
- **Timeout** do fetch da planilha aumentado de 6s para 15s (Google Sheets pode demorar em redes lentas).
- **Build**: ✓ 0 erros · Tabela validada via `PRAGMA table_info` · Sincronização testada (online) com upsert confirmado no SQLite.

💡 **Padrão:** A cada sincronização da planilha (botão "Sincronizar Planilha" no frontend), o mês atual recebe o snapshot. No fim de cada mês, o valor fica "congelado" automaticamente (o mês muda, novo registro é criado). Histórico por mês preservado.

## 🎯 FEATURE — Comparativo do Resumo Diário Atualizado para as 4 Operações (7ª, 8ª, 9ª e Atual 10ª) com Dados Zerados — 2026-11-29
> **Contexto:** No bloco comparativo do Cartaz Consolidado Oficial (Imagem 1), o cabeçalho exibia as operações 6ª a 9ª com valores estáticos antigos. A chefia estabeleceu que o comparativo deve acompanhar a operação atual (10ª Op.) e as últimas 3 operações (7ª, 8ª, 9ª e 10ª), comparando os dados acumulados até o mesmo dia da operação (ex: 10º dia), e que enquanto esses dados diários históricos não forem inseridos, todos os campos devem permanecer zerados.
- **Ponto chave:**
  1. **Tabela de Histórico Diário ([schema.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/db/schema.js)):** Criada a tabela `historico_operacoes_diario` com chave única `(dia_operacao, numero_operacao, litoral)`.
  2. **Cálculo Dinâmico do Dia da Operação & Consulta ([resumoDiarioService.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/services/resumoDiarioService.js)):**
     - O backend calcula automaticamente quantos dias de operação se passaram desde `data_inicio` até `data_referencia`.
     - Consulta a nova tabela por `dia_operacao` para as operações 7, 8 e 9, usando `0` caso ainda não tenham sido inseridos.
     - A 4ª coluna recebe os totais reais acumulados da **10ª Operação Verão**.
     - Óbitos por mês (dezembro, janeiro e fevereiro) também foram zerados, aguardando os novos registros.
  3. **Visual do Card ([CardResumoGeral.jsx](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/client/src/components/CardResumoGeral.jsx)):** Cabeçalho atualizado dinamicamente para `7ª Op. Verão`, `8ª Op. Verão`, `9ª Op. Verão` e `10ª Op. Verão` (destaque amarelo).
- **Verde:** Validado localmente com as 4 colunas exibindo `0` com precisão cirúrgica e build do Vite concluído com 0 erros.

---

## 🎯 FEATURE — Sincronização Automática dos Dados do Card Redes Sociais com a Planilha Oficial — 2026-11-29
> **Contexto:** O card institucional de redes sociais (Story / PNG) necessitava receber os números oficiais da planilha Google Sheets do CBMRS (`1FPeSDlMxwN8A4pKmy0y3-L6P15ixW4C8LfvYUmH_cYc`), especificamente os campos pretos, vermelhos e verdes:
  - **Campos Pretos (Água Doce):** 42 óbitos (0 monitorada / 42 não monitorada)
  - **Campos Vermelhos (Água Salgada):** 6 óbitos (1 monitorada / 5 não monitorada)
  - **Campos Verdes (Guaritas Ativadas):** Litoral Norte (199), Litoral Sul (29), Águas Internas (43) - Total: 271
- **Ponto chave:**
  1. **Serviço de Ingestão e Cache ([planilhaDivulgacaoService.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/services/planilhaDivulgacaoService.js)):** Extração automática do CSV da planilha Google Sheets, com parsing dos campos `MORTE DOCE`, `AREA COBER DOCE`, `DESCOBERTA DOCE`, `MORTE MAR`, `COBERTA SALGA`, `DESCOBERTA SALG`, `at lit nort`, `at lit sul` e `at abrigadas`. Inclui cache local na tabela SQLite `dados_divulgacao_planilha` para resiliência offline.
  2. **Endpoint REST ([api.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/routes/api.js)):** Rota `/api/planilha-divulgacao` para consumo sob demanda do frontend.
  3. **Integração no Frontend ([CardResumoDivulgacao.jsx](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/client/src/components/CardResumoDivulgacao.jsx)):** Atualização dos valores padrão e botão "Sincronizar Planilha" para atualização com 1 clique.
- **Verde:** Dados consumidos e validados diretamente da planilha ao vivo; build do Vite concluído com 100% de sucesso.

---

## 🔄 CORREÇÃO & FEATURE — Reset do Banco de Dados e Divisão da Operação em 3 Fases (Pré, Alta e Baixa) — 2026-11-29
> **Contexto:** Reset completo das ocorrências e indicadores cadastrados no banco SQLite para iniciar a **10ª Operação Verão 2026/2027** zerada, com suporte nativo à divisão anual em 3 partes (**Pré-Operação**, **Alta Temporada** e **Baixa Temporada**), zerando os somatórios acumulados em cada troca de fase.
- **Ponto chave:**
  1. **Reset de Dados Operacionais:** Limpeza das tabelas `salvamento_guarda_vidas`, `salvamentos` e `indicadores_diarios` (preservando o catálogo de 84 balneários e 186 guaritas), configurando a **10ª Operação Verão 2026/2027** como ativa: Pré (`2026-12-01` a `2026-12-17`), Alta (`2026-12-18` a `2027-02-28`) e Baixa (`2027-03-01` a `2027-04-15`).
  2. **Schema & Helper de Fases ([schema.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/db/schema.js), [phaseHelper.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/services/phaseHelper.js)):** Adicionadas colunas `data_inicio_pre` e `data_fim_pre` em `operacoes` com migração segura, além de `classifyTemporada()` e `getPhaseDateBounds()`.
  3. **Somatórios Zerados por Fase ([api.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/routes/api.js), [resumoDiarioService.js](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/server/src/services/resumoDiarioService.js)):** Removidos fallbacks hardcoded antigos e aplicado recorte por intervalo de datas da fase ativa tanto em `salvamentos` quanto em `indicadores_diarios`.
  4. **Frontend ([App.jsx](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/client/src/App.jsx), [ConfigOperacaoModal.jsx](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/client/src/components/ConfigOperacaoModal.jsx), [ExploradorTab.jsx](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/client/src/components/ExploradorTab.jsx), [InteligenciaTab.jsx](file:///c:/Users/JU%20RA/Desktop/sisverao/sisverao_3.0/client/src/components/InteligenciaTab.jsx)):** Adicionada seleção de **Pré-Operação** nos filtros globais e configuração anual das 3 fases no modal de operação.
- **Verde:** Build do Vite concluído em 769ms com 0 erros e somatórios validados em `0` nas 3 fases.

---

## 🎯 FEATURE — Ativação e Desativação Dinâmica de Postos de Águas Internas (Ocultar Praias sem Serviço) — 2026-10-22
> **Contexto:** Em determinadas operações e temporadas, algumas praias de Águas Internas não contam com serviço de guarda-vidas ativado. Na planilha oficial de controle, os operadores simplesmente ocultavam a linha da praia para evitar poluição visual. Foi solicitada uma forma ágil e intuitiva de desativar postos no sistema para que eles sumam automaticamente dos relatórios e imagens oficiais sem perder o histórico do catálogo.
- **Ponto chave:**
  1. **Coluna `ativo` no Banco de Dados:** Adicionado campo `ativo INTEGER NOT NULL DEFAULT 1` na tabela `balnearios` e no esquema inicial ([schema.js](file:///c:/Users/USER/Desktop/sisverao/server/src/db/schema.js)).
  2. **Filtragem Dinâmica na Geração dos Cartazes:** Em [resumoDiarioService.js](file:///c:/Users/USER/Desktop/sisverao/server/src/services/resumoDiarioService.js), a query de Águas Internas passou a filtrar estritamente `b.litoral === 'AI' && b.ativo !== 0`. Postos desativados deixam de constar nas linhas e totalizadores dos relatórios diários e acumulados.
  3. **Endpoints de Gerenciamento REST:** Criadas rotas dedicadas em [api.js](file:///c:/Users/USER/Desktop/sisverao/server/src/routes/api.js):
     - `GET /api/balnearios?litoral=AI`: Lista completa com status `ativo`.
     - `PATCH /api/balnearios/:id/toggle-ativo`: Alternância instantânea de status de um posto.
     - `PUT /api/balnearios/:id/status`: Definição pontual de status.
     - `POST /api/balnearios/batch-status`: Ativação ou desativação em lote (ex: por batalhão ou geral).
  4. **Componente de Gestão Visual ([GerenciarPostosModal.jsx](file:///c:/Users/USER/Desktop/sisverao/client/src/components/GerenciarPostosModal.jsx)):** 
     - Modal acessível pelo botão **"Postos Ativos / Ocultar Praias"** no cabeçalho do Resumo Diário.
     - Agrupamento por Batalhão (1º ao 13º BBM) com contadores de postos ativos.
     - Busca em tempo real por cidade ou nome da praia e filtros ("Todos", "Ativos", "Ocultos", filtro por BBM).
     - Switches interativos com atualização otimista instantânea e ações rápidas em lote ("Ativar BBM", "Ocultar BBM", "Ativar Todas", "Desativar Todas").
     - Recarregamento automático e em tempo real dos cartazes oficiais ao concluir.
- **Verde:** Validação com teste pontual de desativação (ID 121 - CEBS): a contagem de linhas do cartaz foi de 60 para 59 e o posto foi excluído da visualização imediatamente; ao reativar, retornou para os 60 postos com 100% de integridade nos totais.
  - **Correção Rules of Hooks:** Eliminado early return condicional (`if (!isOpen) return null`) antes de `useMemo` em [GerenciarPostosModal.jsx](file:///c:/Users/USER/Desktop/sisverao/client/src/components/GerenciarPostosModal.jsx) e renderização condicional aplicada em [ResumoDiarioTab.jsx](file:///c:/Users/USER/Desktop/sisverao/client/src/components/ResumoDiarioTab.jsx), garantindo ordem invariante de hooks e resolvendo o erro de tela branca. Build do Vite concluído em 629ms com 0 erros.


---

## 🎯 FEATURE — Agrupamento e Ordenação Estrita dos 13 BBMs de Águas Internas (1º ao 13º BBM) — 2026-10-22

> **Contexto:** Nos cartazes oficiais de Águas Internas (Atendimentos do Dia e Acumulado), as cidades e praias de um mesmo batalhão estavam fragmentadas em blocos separados ao longo da tabela (ex: 6º, 4º e 1º BBM apareciam em múltiplos blocos dispersos) e a ordem dos batalhões não seguia a sequência numérica natural 1º ao 13º BBM.
- **Causa raiz:** 
  1. **Agrupamento Adjacente Frágil:** No frontend ([CardResumoAIDia.jsx](file:///c:/Users/USER/Desktop/sisverao/client/src/components/CardResumoAIDia.jsx) e [CardResumoAIAcumulado.jsx](file:///c:/Users/USER/Desktop/sisverao/client/src/components/CardResumoAIAcumulado.jsx)), a lógica de agrupamento verificava apenas se `item.bbm !== currentBbm`. Qualquer item fora de ordem consecutiva criava um novo bloco visual separado para o mesmo batalhão.
  2. **Registros Duplicados de Importação Inicial:** 6 balneários (Laranjal, São Lourenço do Sul, Capilha, Passo das Tunas, Praia do Encontro e Bacupari) possuíam IDs antigos com `ordem_exibicao = 0` e sufixos (`/AI`), gerando duplicatas no topo da listagem.
  3. **Ordenação não-numérica no Backend:** Na camada de agregação ([resumoDiarioService.js](file:///c:/Users/USER/Desktop/sisverao/server/src/services/resumoDiarioService.js)), a lista não extraía o valor inteiro do batalhão (`parseInt(bbm.match(/\d+/)[0])`), misturando postos de diferentes batalhões.
- **Ponto chave:**
  1. **Mesclagem Definitiva das Duplicatas no SQLite:** Os 6 balneários duplicados (IDs 11, 16, 26, 29, 30 e 31) tiveram todas as ocorrências de salvamentos, guaritas e indicadores unificados nos seus respectivos IDs canônicos (IDs 83, 111, 82, 84, 103 e 86), excluindo os registros redundantes.
  2. **Agrupamento Determinístico por Map:** Implementado agrupamento por Map indexado pelo número do BBM no frontend, garantindo que todas as cidades e praias pertençam a um único bloco visual inquebrável por batalhão.
  3. **Ordenação Rigorosa de 1º a 13º BBM:** Ordenação numérica estrita de 1º a 13º BBM tanto no serviço do backend quanto nos componentes React, seguido por ordenação alfabética de municípios e praias dentro de cada batalhão.
  4. **Padronização da Sequência de Exibição:** Atribuído `ordem_exibicao` contínuo de 101 a 160 na tabela `balnearios` para todos os 60 postos ativos de Águas Internas.
- **Verde:** 
  - Todos os 13 Batalhões de Bombeiros Militares (1º ao 13º BBM) perfeitamente agrupados em blocos únicos contínuos.
  - Ordenação rigorosa: 1º BBM, 2º BBM, 3º BBM, 4º BBM, 5º BBM, 6º BBM, 7º BBM, 8º BBM, 9º BBM, 10º BBM, 11º BBM, 12º BBM e 13º BBM.
  - Totais mantidos com precisão cirúrgica: 0 salvamentos, 2.637 prevenções, 7 pessoas encontradas e 0 óbitos.
  - Build do Vite concluído com 100% de sucesso.

---

## 🐛 FIX — Resolução Determinística de Balneários e Correção de Indicadores em Branco (Tramandaí, Nova Tramandaí e São José do Norte) — 2026-10-22

> **Contexto:** Na geração do Consolidado Oficial (Imagem 1), as praias de Tramandaí, Nova Tramandaí e São José do Norte apareciam zeradas/em branco nos atendimentos diários e acumulados, diminuindo os totais gerais da operação.
- **Causa raiz:** 
  1. **Colisão de Substring (`LIKE '%TRAMANDAÍ%'`):** Na rotina de importação do boletim (`/api/relatorio-geral/colar`), a query usava `SELECT id FROM balnearios WHERE nome LIKE '%TRAMANDAÍ%' LIMIT 1`. Como a substring `%TRAMANDAÍ%` também coincide com `NOVA TRAMANDAÍ`, a linha de Tramandaí capturava e sobrescrevia os dados de Nova Tramandaí (no ID duplicado 71), deixando o ID canônico 13 sem registros.
  2. **Divergência de Nome vs Município em São José do Norte:** No banco original, o balneário do 3º BBM era cadastrado com `nome: 'MAR GROSSO'` e `cidade: 'SÃO JOSÉ DO NORTE'` (ID 25). Já o gerador do relatório procurava por `nome === 'SÃO JOSÉ DO NORTE'`, que apontava para um registro vazio (ID 76).
  3. **Multiplicidade de Balneários:** Existiam registros duplicados no catálogo SQLite gerados por discrepâncias de cidade.
- **Ponto chave:**
  1. Criação de `resolveBalnearioId(item)` em [api.js](file:///c:/Users/USER/Desktop/sisverao/server/src/routes/api.js) com catálogo canônico dos 12 balneários do Norte, 5 do Sul e 37 de Águas Internas, eliminando qualquer colisão de nomes/substrings.
  2. Atualização de `CANONICAL_PRAIAS` em [resumoDiarioService.js](file:///c:/Users/USER/Desktop/sisverao/server/src/services/resumoDiarioService.js), mapeando explicitamente cada balneário exibido aos seus IDs no banco de dados.
  3. Migração e consolidação dos registros históricos de 22/10 no SQLite: Tramandaí (ID 13: 1047 prev, 228 av, 20 pess), Nova Tramandaí (ID 7: 1022 prev, 395 av, 5 pess) e São José do Norte (ID 25: 97 prev, 41 av, 0 pess).
  4. Filtragem dos balneários oficiais de Águas Internas para o intervalo exato dos 37 postos (`ordem_exibicao >= 100`).
- **Verde:** Totais do dia agora batem 100% com a planilha oficial: 29.980 prevenções, 214 pessoas encontradas e 8.661 lesões por água-viva. Build do frontend e endpoints validados com êxito.

---

## 🐛 FIX — Alinhamento Pixel-Perfect das Colunas de Valores nos Cartazes de Águas Internas — 2026-10-21
> **Contexto:** Nos dois modelos de imagem oficial de Águas Internas (Atendimentos do Dia e Acumulado), as 4 colunas de valores (Salvamentos, Prevenções, Pessoas Encontradas, Óbitos) estavam desalinhadas horizontalmente em relação aos títulos do cabeçalho.
- **Causa raiz:** O grid de colunas no cabeçalho era de 293px posicionado à direita em um container de 640px, enquanto as linhas do corpo da tabela tinham largura acumulada (barra lateral + paddings + coluna BBM + municípios + grid) superior a 690px. Isso fazia as linhas transbordarem à direita em cerca de 50px, deslocando a 1ª coluna de valores para debaixo de "Prevenções" e a 4ª coluna para fora do cartaz.
- **Ponto chave:** Refatoração de [CardResumoAIDia.jsx](file:///c:/Users/USER/Desktop/sisverao/client/src/components/CardResumoAIDia.jsx) e [CardResumoAIAcumulado.jsx](file:///c:/Users/USER/Desktop/sisverao/client/src/components/CardResumoAIAcumulado.jsx) com fixação matemática:
  1. `width: '288px'`, `flexShrink: 0` e `gridTemplateColumns: '72px 72px 76px 50px'` idênticos para cabeçalho, linhas de ocorrência e totalizador.
  2. Trava de largura no container geral com `overflow: hidden` e `box-sizing: border-box`.
  3. Área de Município e Balneário com `minWidth: 0`, `flex: 1` e `text-overflow: ellipsis`, impedindo qualquer estiramento horizontal do corpo da tabela.
- **Verde:** Alinhamento 100% vertical e preciso entre o topo ("Salvamentos", "Prevenções", "Pessoas encontradas", "Óbitos"), cada linha dos 13 BBMs e a linha de total final. Build do frontend validado com sucesso via Vite (`npm run build`).

---

## ✅ FUNCIONA — MVP Fullstack do SISVERÃO Inicializado e Operando — 2026-10-20
> **Contexto:** Construção e inicialização completa do MVP do SISVERÃO conforme todas as especificações do PRD e alinhamentos operacionais do CBMRS.
- **Ponto chave:** Backend em Node.js/Express com `node:sqlite` nativo (transição direta para PostgreSQL) e frontend em React + Vite. Implementadas e integradas todas as 4 áreas principais:
  1. **Dashboard & Resumo Diário Oficial:** KPIs acumulados da operação, **Card Preliminar das 14h** (com exportação em imagem PNG idêntica ao modelo divulgado e cópia formatada para WhatsApp) e comparativo de operações (6ª à 9ª).
  2. **Lançamento Rápido:** Smart Text Parser do e193 (testado e aprovado com 100% de assertividade) + Importação de Boletim Geral dos 13 BBMs com comportamento Upsert idempotente.
  3. **Explorador Geral:** Lista paginada das 854 ocorrências reais da 9ª Operação Verão com filtros por temporada, guarita, praia, bandeira, motoaquática e exportação CSV.
  4. **Inteligência Climática:** Gráficos de ventos, bandeiras, picos de horário e tipologias.
- **Verde:** Seeder rodou em menos de 1s via transação atômica populando 854 salvamentos. Build do Vite concluiu em 619ms com 0 erros. Endpoints testados e validados em `http://localhost:3000` (frontend) e `http://localhost:3001` (backend).
- **Deploy:** Servidor backend e frontend iniciados localmente (`npm run dev`).
- **PEGADINHA:** O driver do Playwright no ambiente do subagente retornou 404 da CDN externa, impossibilitando a gravação de vídeo automatizada, mas os testes HTTP locais confirmam resposta perfeita da aplicação em `http://localhost:3000`.
- **Falta:** Validação direta pelo usuário e refinamentos futuros conforme uso.

---

## 📋 DECISÃO DE ARQUITETURA — SQLite para Testes Locais com Compatibilidade PostgreSQL — 2026-10-20
> **Contexto:** Necessidade de iniciar e testar o projeto de forma rápida e autônoma, sem exigir instalação prévia de servidor PostgreSQL local pelo usuário, mas garantindo transição transparente para Postgres em produção.
- **Ponto chave:** Utilização do SQLite localmente via arquivo persistente em disco (`database.sqlite`), modelado com tipos de dados ANSI/SQL compatíveis com PostgreSQL (tabelas, chaves estrangeiras, índices e constraints). A camada de persistência é desacoplada para permitir troca de conexão para PostgreSQL apenas alterando variáveis de ambiente (`DATABASE_URL`).
- **Verde:** SQLite suporta perfeitamente o volume operacional do SISVERÃO (~1.000 salvamentos por operação e milhares de contadores diários) com latência de microssegundos e zero dependência de infraestrutura externa.
- **Deploy:** Criação das tabelas relacionais com script de migração/inicialização idempotente.
- **PEGADINHA:** Evitar tipos ou sintaxes exclusivas do SQLite (ex: campos AUTOINCREMENT específicos) para garantir 100% de compatibilidade na migração para `SERIAL` / `BIGSERIAL` do PostgreSQL.
- **Falta:** Criar a estrutura de diretórios e rodar o seeder inicial.

---

## 📋 DECISÃO DE ARQUITETURA — Card Preliminar da Manhã (14h) para Disparo no WhatsApp — 2026-10-20
> **Contexto:** Todos os dias às 14h é emitido o "PRELIMINAR DA MANHÃ", enviado exatamente como a imagem compacta da aba PRELIMINAR.
- **Ponto chave:** Desenvolvimento de um componente/widget visual dedicado na Tela 1 que renderiza fielmente o layout vertical (Balneários do Norte, Sul, Águas Internas, Totais do Dia e Acumulado por Litoral), acompanhado de botão **"📸 Baixar Imagem (PNG)"** e **"📋 Copiar Texto"** para disparo instantâneo no WhatsApp.
- **Verde:** Layout da imagem fornecida pelo operador 100% incorporado ao PRD.
- **Deploy:** Widget integrado ao painel principal do SISVERÃO.
- **PEGADINHA:** A imagem deve ter dimensões e contraste adequados (estilo verde militar / tons escuros) para perfeita legibilidade na tela de smartphones.
- **Falta:** Iniciar a montagem da estrutura do projeto.

---

## 📋 DECISÃO DE ARQUITETURA — Upsert Contínuo de Indicadores Diários e Boletim para Chefia — 2026-10-20
> **Contexto:** O Relatório Geral de Prevenções/Atendimentos é colado várias vezes ao dia para acompanhamento em tempo real. A aba "RESUMO DIÁRIO" é o boletim oficial compartilhado com o Comando e divulgado à imprensa.
- **Ponto chave:** A importação opera em modo **Upsert** (Insert or Update por `operacao_id, balneario_id, data_referencia`), permitindo colar atualizações parciais durante o dia sem duplicar contadores. O cálculo do "Acumulado da Operação" é computado dinamicamente via soma SQL, eliminando fórmulas frágeis.
- **Verde:** Estrutura da aba "RESUMO DIÁRIO" (Litoral Norte, Litoral Sul, Águas Abrigadas dos 13 BBMs, comparativo 6ª à 9ª Op e óbitos por Mar vs Águas Internas) mapeada com sucesso.
- **Deploy:** Dashboard e Tela de Boletim do SISVERÃO espelharão com precisão as tabelas exigidas pelo Comando, com botão de "Copiar Boletim Formatado para WhatsApp".
- **PEGADINHA:** O relatório diário não precisa ser acumulado na entrada; o sistema calcula o acumulado somando os dias anteriores automaticamente.
- **Falta:** Iniciar a criação da modelagem e interface visual.

---

## 💡 PADRÃO REUTILIZÁVEL — Divisão de Temporadas 100% Orientada à Data de Corte — 2026-10-20
> **Contexto:** Na rotina analógica atual, ao final da Alta Temporada, a equipe iniciava uma nova planilha em branco para lançar a Baixa Temporada.
- **Ponto chave:** No SISVERÃO, elimina-se a necessidade de duplicar planilhas/tabelas. A divisão entre Alta e Baixa Temporada é puramente computada através de uma **data de corte** configurada na Operação (ex: `data_fim_alta`). Qualquer ocorrência com `data <= data_fim_alta` é classificada como Alta Temporada; após essa data, é automaticamente Baixa Temporada.
- **Verde:** Regra simplificada e confirmada pelo operador; unifica o banco relacional sem fragmentar dados.
- **Deploy:** Critério refletido na lógica de categorização do PRD.
- **PEGADINHA:** Garantir que consultas de "Operação Completa" combinem ambas as temporadas perfeitamente, mantendo o histórico contínuo de numeração de ocorrência.
- **Falta:** Configurar tela de ajuste de marcos da operação nas configurações.

---

## 📋 DECISÃO DE ARQUITETURA — Alta/Baixa Temporada e Smart Parser do e193 — 2026-10-20
> **Contexto:** O sistema oficial do CBMRS (e193) não oferece exportação em lote; dados eram copiados manualmente. Além disso, a operação exige separação estatística entre Alta e Baixa Temporada.
- **Ponto chave:** Criação do **Smart Text Parser** na Tela 5 (Lançamento Rápido), permitindo ao operador colar o texto completo da ocorrência copiado do e193 (ex: Registro 7014) para extração instantânea via regex de dados da vítima, guarda-vidas (1:N), perigos, equipamentos (identificação automática de motoaquática) e histórico. Atualização do PRD com suporte a marcos de Alta/Baixa Temporada em `operacoes` e flag `temporada` em `salvamentos`.
- **Verde:** Relatório copiado do e193 validado e 100% mapeado para os campos do banco e categorizações do PRD.
- **Deploy:** Schema SQL no PRD atualizado com suporte a `temporada`, enriquecimento de perfil e histórico.
- **PEGADINHA:** Quando o relatório do e193 não contiver temperatura em graus Celsius ou azimute exato do vento, o sistema usará fallback automático via OpenWeatherMap baseado no balneário da guarita.
- **Falta:** Início da implementação do módulo de parser e estrutura da aplicação web.

---

## 💡 EXEMPLO — Setup inicial e extração de dados da planilha — 2026-10-20
> **Contexto:** Validação do acesso aos dados da planilha da 9ª Operação Verão para modelagem do banco e carga inicial do MVP.
- **Ponto chave:** Exportação e visualização direta dos 854 registros de salvamento via endpoint CSV do Google Sheets (`gid=0`), permitindo validar as 44 colunas contra o schema relacional (`salvamentos`, `balnearios`, `salvamento_guarda_vidas`).
- **Verde:** Leitura do CSV e batimento de integridade contra o arquivo [prd_e_especifica_o_t_cnica_mvp_sisver_o.md](file:///c:/Users/USER/Desktop/sisverao/prd_e_especifica_o_t_cnica_mvp_sisver_o.md) validados com sucesso.
- **Deploy:** Banco de dados ainda não provisionado; script de migração/seeder a ser executado.
- **PEGADINHA:** A planilha distribui guardas-vidas em 15 colunas (`Id Func1` a `Id Func15`), o que exige normalização na tabela 1:N `salvamento_guarda_vidas` durante a importação.
- **Falta:** Definição da stack de aplicação (ex: Node.js/Express/Next.js ou Python/FastAPI) e criação do banco de dados local.

---

## ✨ FEATURE — Data Automática na Preliminar (14h) e Gestão da 10ª Operação Verão / Alta Temporada — 2026-10-20
> **Contexto:** Solicitação operacional para que a Preliminar das 14h exiba automaticamente a data atual (ex: 20 de outubro) e permita configurar os marcos temporais de início e fim da Alta Temporada, além de suportar a transição entre a 9ª Operação (histórico) e a 10ª Operação Verão (atual).
- **Ponto chave:** Implementação de cálculo automático da data do sistema (`new Date()`) no backend e frontend para o card preliminar das 14h. Criação do modal `ConfigOperacaoModal.jsx` e endpoints `GET /api/operacoes` e `PUT /api/operacao` para cadastrar/editar datas de abertura, encerramento e marcos de Alta e Baixa Temporada, com recálculo automático da classificação dos salvamentos. Cadastrada a **10ª Operação Verão 2026/2027** como ativa, mantendo a 9ª Operação disponível com seus 854 salvamentos.
- **Verde:** Card Preliminar das 14h agora exibe `10ª Operação Verão: 20 de outubro (PRELIMINAR DA MANHÃ)` e o texto de cópia do WhatsApp acompanha o número da operação ativa e a data por extenso. Filtro por operação adicionado ao Explorador Geral de Salvamentos.
- **Deploy:** Backend Express na porta 3001 e Frontend Vite na porta 3000 atualizados e validados com `npm run build` (sucesso em 614ms).
- **PEGADINHA:** Manter fallback inteligente: se uma operação recém-criada (como a 10ª) ainda não possuir salvamentos inseridos, as consultas analíticas de tipologia climática utilizam fallback limpo ou permitem selecionar a 9ª para inspeção dos dados consolidados sem travar o painel.
- **Decisões e contexto:** A virada de alta para baixa temporada foi automatizada: ao alterar a data final da alta temporada, o sistema atualiza o início da baixa temporada para o dia seguinte e reclassifica instantaneamente as ocorrências no banco de dados.
- **Próximos passos recomendados:**
  1. Validar com a equipe a importação de novas ocorrências na 10ª Operação através do Smart Parser e193.
  2. Testar o botão "Baixar Imagem PNG" do Card Preliminar em diferentes resoluções de tela.

---

## ✨ FEATURE — Integração Automática com API OpenWeatherMap e Higienização de Guarita — 2026-10-20
> **Contexto:** Necessidade operacional de preencher automaticamente a temperatura (°C), condição de tempo e direção do vento no local da ocorrência a partir da cidade/balneário, espelhando a funcionalidade da rotina do Google Apps Script (`incluirTemperatura2`).
- **Ponto chave:** Implementação de `weatherService.js` com a API Key oficial do CBMRS (`3fdd4dbaabc95616a399ed323326f0ce`), normalização de topônimos do litoral gaúcho (ex: Tramandaí, Capão da Canoa, Torres, Cassino, Hermenegildo) e conversão trigonométrica de graus do vento para os 8 quadrantes em Português ('Nordeste', 'Leste', 'Sudeste', etc.).
- **Verde:** Endpoint `GET /api/clima` ativo; enriquecimento automático durante o parsing de relatórios do e193 e seção visual dedicada no formulário de Lançamento Rápido com botão de atualização em tempo real. Higienizada a extração de `guarita`, `praia` e `cidade` para eliminar repetições de rótulos adjacentes.
- **Deploy:** Backend reiniciado com sucesso na porta 3001 e Frontend compilado via Vite em 595ms.
- **PEGADINHA:** Algumas cidades litorâneas com acentos ou nomes compostos (ex: Xangri-Lá, Capão da Canoa) requerem normalização de caracteres para match direto no endpoint do OpenWeatherMap Brasil.
- **Decisões e contexto:** O preenchimento do clima é 100% automático no momento da extração do texto colado, mas permanece editável no formulário para ajustes operacionais manuais caso o guarda-vidas queira reportar condição sensorial local.
- **Próximos passos recomendados:**
  1. Acompanhar os lançamentos reais durante a escala para verificar se há alguma praia específica não mapeada no normalizador de cidades.
  2. Implementar visualização do histórico climático nos gráficos analíticos.

---

## ✨ FEATURE — Separação da Aba Preliminar (14h) e Implementação das 3 Imagens Oficiais do Resumo Diário — 2026-10-20
> **Contexto:** Solicitação para separar a Preliminar em uma aba dedicada e implementar os 3 cartazes visuais oficiais gerados na aba RESUMO DIÁRIO com exportação em alta resolução (PNG) e texto formatado para WhatsApp idênticos aos modelos divulgados no verão passado.
- **Ponto chave:** Criação de `PreliminarTab.jsx` como aba independente para a rotina das 14h. Implementação de `ResumoDiarioTab.jsx` com os 3 modelos oficiais fiéis às imagens enviadas:
  1. `CardResumoGeral.jsx`: Consolidado Geral Oficial (Atendimentos do Dia em Verde, Acumulado em Ocre, Comparativo Histórico 6ª à 9ª em Azul Petróleo e Bloco de Óbitos).
  2. `CardResumoAIDia.jsx`: Atendimentos do Dia em Águas Internas detalhados por BBM (1º ao 13º BBM).
  3. `CardResumoAIAcumulado.jsx`: Acumulado da Operação em Águas Internas detalhado por BBM (1º ao 13º BBM).
  Cadastro de todos os 37 balneários dos 13 BBMs de Águas Internas em `seedResumoDiario.js` e serviço agregador `resumoDiarioService.js` com endpoint `GET /api/resumo-diario-completo`.
- **Verde:** Geração de PNG com proporção idêntica via `html-to-image` (pixelRatio 2) e botões de cópia para WhatsApp em todos os 3 cartazes. Abas reorganizadas na barra superior.
- **Deploy:** Backend atualizado na porta 3001 e Frontend Vite na porta 3000 validado com `npm run build` (sucesso em 635ms).
- **PEGADINHA:** O agrupamento visual por BBM exige manter a célula do BBM expandida verticalmente à esquerda dos municípios/balneários correspondentes para reproduzir a diagramação original das planilhas e cartazes da Chefia.
- **Decisões e contexto:** A separação em duas abas distintas melhora o fluxo de trabalho dos operadores: às 14h utilizam exclusivamente a aba Preliminar e, no fechamento do dia, utilizam a aba Resumo Diário para disparar os boletins consolidados.
- **Próximos passos recomendados:**
  1. Testar o disparo das imagens nos grupos operacionais de teste do WhatsApp.
  2. Avaliar necessidade de inclusão de filtros por BBM específico se demandado pelo Comando.

---
