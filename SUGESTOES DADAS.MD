Ran list workspace files
Ran list client components and server routes
Analyzed DashboardTab.jsx:L1-100
Analyzed DashboardTab.jsx:L101-235
Analyzed App.jsx:L1-120
Analyzed App.jsx:L121-258
Analyzed InteligenciaTab.jsx:L1-100
Analyzed package.json:L1-22
Analyzed package.json:L1-25
Analyzed api.js:L1-100
Ran find all API routes
Analyzed schema.js:L1-100
Analyzed dev-log.md:L1-100
Analyzed connection.js:L1-17
Analyzed index.js:L1-33
Analyzed e193Parser.js:L1-50
Analyzed dailyReportParser.js:L1-50
Analyzed resumoDiarioService.js:L1-50
Analyzed ExploradorTab.jsx:L1-70

Fiz uma análise detalhada de toda a arquitetura do **SISVERÃO 3.0** (backend, banco SQLite, parsers, serviços, componentes React e CSS). O sistema já possui uma fundação sólida e bem estruturada, especialmente no processamento de linguagem natural do e193 e na renderização dos cartazes oficiais de divulgação.

Abaixo apresento o diagnóstico completo do código atual, a proposta para o **novo Dashboard de Visualização de Dados** e sugestões de melhorias e novas funcionalidades.

---

### 1. Diagnóstico do Código Atual

#### Pontos Fortes do Projeto
- **Backend Leve e Moderno**: Uso nativo do `node:sqlite` (`DatabaseSync`) no Node.js 22+, garantindo latência de microssegundos em consultas analíticas e portabilidade direta para PostgreSQL em produção.
- **Parsers Resilientes**: O `e193Parser` e o `dailyReportParser` tratam com precisão colagens imperfeitas de relatórios de texto, extraindo metadados operacionais, vítimas, condições de vento e balneários.
- **Exportação Pixel-Perfect**: Geração dos 3 modelos de cartazes institucionais (Consolidado Geral, Águas Internas Dia e Acumulado) via `html-to-image`, alinhados para redes sociais e WhatsApp.
- **Segregação de Temporadas**: Modelagem pronta no banco e nos componentes para diferenciar Alta e Baixa Temporada, além de suporte a múltiplas operações (9ª, 10ª, etc.).

#### Oportunidades Identificadas no Código Atual
1. **O componente `DashboardTab.jsx` está legado/inativo**: O arquivo original foi desativado quando o Preliminar e o Resumo Diário foram divididos em abas próprias. Atualmente, a aba `InteligenciaTab` possui apenas barras simples em CSS puro, sem interatividade real.
2. **Ausência de Biblioteca de Gráficos Dedicada**: Não há atualmente uma biblioteca como **Recharts** ou **Chart.js** instalada no `client/package.json`. A inclusão de uma biblioteca analítica permitirá gráficos de séries temporais, áreas empilhadas, donuts e dispersão com tooltips dinâmicos e zoom.
3. **Coordenadas Geográficas Subutilizadas**: A tabela `balnearios` já possui colunas `latitude` e `longitude`, mas ainda não há visualização geoespacial (mapa de calor ou mapa da costa gaúcha).
4. **Agrupamento de Consultas Analíticas**: Os endpoints atuais retornam agregados pré-definidos (`/api/estatisticas`); criar rotas dedicadas para o Dashboard de BI (ex: `/api/analytics/temporal`, `/api/analytics/guaritas-criticas`) deixará as telas muito mais rápidas.

---

### 2. Proposta: Novo Dashboard de Visualização de Dados (BI & Analytics)

Transformar o módulo analítico em um **Centro de Comando de Dados Operacionais**, com gráficos interativos que respondem a filtros globais em tempo real (Fase da Temporada, Litoral, Município/BBM e Intervalo de Datas):

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ 🎛️ FILTROS: [Operação 10ª ▼] [Temporada: Alta/Baixa] [Litoral: Norte/Sul/AI] [Período] │
├─────────────────────────────────────────────────────────────────────────────┤
│ 📌 CARDS DE KPI EXECUTIVOS COM TENDÊNCIA (% vs mesma semana ano anterior)     │
│ [Salvamentos: 854] [Apoio Moto: 34.2%] [Prevenções: 32.5k] [Média Idade: 23a]│
├──────────────────────────────────────┬──────────────────────────────────────┤
│ 📈 1. SÉRIE TEMPORAL & SAZONALIDADE   │ 🎯 2. RANKING DE CRITICIDADE         │
│ Linha do tempo diária de salvamentos │ Top 10 Guaritas e Praias com mais    │
│ com marcação de fins de semana,      │ resgates (identificação de repuxos e │
│ Natal, Réveillon e Carnaval.         │ pontos cegos).                       │
├──────────────────────────────────────┼──────────────────────────────────────┤
│ 👥 3. PERFIL DEMOGRÁFICO DAS VÍTIMAS │ 💨 4. MATRIZ DE INTELIGÊNCIA DO VENTO │
│ Gráfico de distribuição: Faixa Etária│ Cruzamento: Direção do Vento         │
│ (crianças/jovens/adultos), Gênero e  │ (Nordestão vs Sul) × Horário do Dia  │
│ Grau de Afogamento (1 ao 6).         │ × Volume de Afogamentos.             │
├──────────────────────────────────────┴──────────────────────────────────────┤
│ 🗺️ 5. MAPA / HEATMAP DA COSTA GAÚCHA & ÁGUAS INTERNAS                       │
│ Visão geográfica com círculos de calor sobre Torres, Capão, Tramandaí,      │
│ Cassino e praias de rios do 1º ao 13º BBM.                                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

#### Dimensões e Gráficos Planejados:
1. **Curva de Salvamentos vs Prevenções**: Gráfico de linha dupla demonstrando a eficácia do trabalho preventivo (quando a prevenção sobe, os resgates caem).
2. **Impacto da Motoaquática**: Gráfico de rosca/donut mostrando a fatia de resgates auxiliados por motoaquática em mar revolto (bandeira vermelha).
3. **Distribuição Horária (Pico de Banhistas)**: Gráfico de barras verticais das 08h às 20h destacando o pico crítico (tradicionalmente entre 15h e 18h).
4. **Comparativo Multi-Operações**: Barras agrupadas comparando a 6ª, 7ª, 8ª, 9ª e 10ª Operação Verão.

---

### 3. Outras Sugestões de Melhorias e Novas Funcionalidades

Além do Dashboard, podemos evoluir o sistema nos seguintes eixos:

#### A. Inteligência e Operação
- **Alertas Preditivos de Risco**: Alerta inteligente baseado na previsão do tempo ("*Alerta: Vento Nordeste forte previsto para sábado à tarde — historicamente responsável por 62% dos salvamentos em Tramandaí e Imbé*").
- **Dossiê / Relatório Executivo em PDF**: Geração de relatório consolidado em PDF com 1 clique para despacho com a Chefia e Comando-Geral (com tabelas e gráficos em alta resolução).

#### B. Gestão de Dados e Confiabilidade
- **Backup & Restauração Integrada**: Botão no frontend para exportar backup completo do banco SQLite (`sisverao.sqlite`) ou restaurar snapshots.
- **Exportação Multiformato no Explorador**: Além de CSV, permitir exportar planilhas Excel formatadas (`.xlsx`) com abas separadas por Litoral e BBM.

#### C. Usabilidade e Interface
- **Modo Tela Cheia para Sala de Situação / TV**: Modo apresentação em tela cheia com alternância automática entre o Dashboard de BI e os Cartazes Oficiais para monitores da Sala de Operações.
- **PWA / Otimização Mobile**: Ajuste de layout responsivo para consulta ágil por comandantes de pelotão diretamente na praia via smartphone.

---

### Como deseja prosseguir?

Podemos estruturar a implementação do **Dashboard de Visualização de Dados** como primeiro passo:
1. **Instalar uma biblioteca de gráficos** moderna e leve no frontend (como `recharts`).
2. **Criar os endpoints analíticos no backend** para agregar as métricas (séries temporais, top guaritas, perfil das vítimas e matriz de vento).
3. **Desenvolver o componente visual do Dashboard** e integrá-lo na navegação principal do SISVERÃO.

Qual visualização ou métrica você considera mais prioritária para este início?