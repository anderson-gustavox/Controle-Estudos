# [Nome do Projeto] — Controle de Estudos para Concursos

> Sugestões de nome: **Zera Edital**, **Ciclo**, **Foco Vermelho**, **Meta Diária**.

Aplicação web (responsiva, instalável como PWA) para quem estuda para concursos (ou qualquer prova) controlar **o que estudar, quanto estudar e se está no ritmo certo** para zerar o edital antes da prova.

O centro do app é o **edital verticalizado**: tudo (ciclo, cronograma, progresso, questões, estatísticas) é organizado por **disciplina → assunto** do edital.

---

## 1. Fluxo principal do usuário

1. **Criar conta / entrar.**
2. **Adicionar um concurso** (ou "objetivo de estudo": vestibular, certificação, OAB etc.).
3. **Entrar no painel do concurso.**
4. **Cadastrar o edital**, de uma destas formas:
   - **Manual:** adicionar disciplinas e assuntos um a um.
   - **Upload de planilha** (`.xlsx` / `.csv`) no modelo oficial do app.
   - **Com IA:** baixar o modelo vazio, enviar para uma IA (ChatGPT, Claude, Gemini…) junto com o PDF do edital, pedir para preencher e subir o resultado. O app mostra o **prompt pronto** para copiar (ver seção 6).
5. **Escolher o método de estudo:** **Ciclo de estudos** (padrão recomendado) ou **Cronograma**. Pode trocar depois, sem perder o histórico.
6. **Configurar a meta:** data prevista da prova e data em que quer zerar o edital.
7. **Estudar:** iniciar sessão → temporizador → registrar o que foi estudado → registrar questões.
8. **Acompanhar:** progresso no edital, no ciclo, se está atrasado/adiantado e estatísticas de acertos.

---

## 2. Funcionalidades

### 2.1 Concursos
- CRUD de concursos (o usuário pode estudar para mais de um ao mesmo tempo).
- Dados gerais: nome, órgão, banca, cargo, data da prova, etc. (preenchidos manualmente ou pela planilha).
- Cada concurso tem seu próprio edital, ciclo, metas e estatísticas.

### 2.2 Edital (disciplinas e assuntos)
- Lista hierárquica **Disciplina → Assunto (→ Subassunto opcional)**.
- Cada assunto tem:
  - **Incidência:** Alta / Média / Baixa (opcional).
  - **Status:** Não iniciado / Em andamento / Concluído (teoria vista) / Revisado.
  - Horas estudadas acumuladas, questões feitas e % de acerto.
- Importação por Excel/CSV com **validação e pré-visualização** antes de salvar (mostrar erros por linha).
- Botão **"Baixar modelo vazio"** e **"Baixar modelo de exemplo preenchido"**.
- Filtro: "mostrar só incidência Alta e Média".

### 2.3 Ciclo de estudos (método principal)
Ciclo = sequência de blocos de estudo baseada em **horas**, não em dias da semana. O aluno estuda o próximo bloco do ciclo independentemente do dia. Ao terminar todos os blocos, o ciclo fecha e começa outro.

**Configuração (wizard):**
1. Quantas **horas líquidas por dia** quer estudar.
2. Quantos **dias por semana** vai estudar.
3. O app mostra o **total de horas líquidas por semana** (= horas/dia × dias) e sugere esse valor como **tamanho do ciclo** (editável).
4. **Duração de cada bloco/sessão** (ex.: 30, 50, 60, 90 min).
5. **Peso de cada disciplina — de forma visual, NÃO numérica:**
   - Cada disciplina aparece como uma linha com "bloquinhos"/barra; o aluno clica em **+** / **−** (ou arrasta a barra) para dar mais ou menos peso.
   - Ao lado, em tempo real, o app mostra quantas horas aquela disciplina vai ter no ciclo e uma prévia do gráfico de pizza/rosca.
   - Peso inicial sugerido automaticamente a partir dos dados do edital (peso da disciplina e nº de questões na prova), mas quem decide é o aluno, porque ele sabe onde tem dificuldade.
6. **Priorizar incidência:** opção "estudar primeiro assuntos de incidência Alta, depois Média, depois Baixa".

**Algoritmo de montagem (sugestão):**
- `horas_disciplina = horas_ciclo × peso_disciplina / soma_dos_pesos`
- Dividir as horas de cada disciplina em blocos do tamanho escolhido (arredondar para o bloco mais próximo, mínimo de 1 bloco).
- **Intercalar** os blocos para não repetir a mesma disciplina em sequência (distribuição tipo round-robin ponderado).
- Dentro de cada disciplina, o próximo assunto sugerido segue a ordem do edital, respeitando a prioridade de incidência se ativada.

**Visual do ciclo:**
- **Gráfico de rosca** com uma fatia por disciplina, preenchendo conforme as horas cumpridas.
- Barra de progresso do ciclo: **horas estudadas / horas totais**, **% concluído** e **horas restantes**.
- Lista dos blocos com check (feito / próximo / pendente); destaque do **"Próximo bloco"**.
- Pesos podem ser alterados a cada novo ciclo (ex.: no ciclo 2 dar mais peso a Português e História).

**Acumulador de ciclos:**
- Histórico de todos os ciclos: número, data de início/fim, horas, distribuição de pesos usada.
- Totais gerais: **ciclos completos** e **horas totais estudadas** no concurso.

### 2.4 Cronograma (método alternativo)
- Distribuição dos assuntos em dias da semana / calendário, com base nas horas por dia e na data-alvo para zerar o edital.
- Respeita pesos e prioridade de incidência.
- Reorganização automática quando o aluno atrasa (empurrar pendências).
- Mesmo painel de progresso (% do cronograma cumprido).

### 2.5 Meta de zerar o edital (ritmo)
- O aluno informa:
  - **Data prevista da prova.**
  - **Data em que quer zerar o edital** (ex.: 10 dias antes da prova; ele escolhe a data diretamente no calendário).
- O app calcula:
  - **% do edital concluído** (assuntos concluídos / total; opção de ponderar por incidência ou peso).
  - **% esperado para hoje** (linear entre a data de início e a data-alvo).
  - **Status:** 🟢 adiantado / 🟡 no ritmo / 🔴 atrasado, com a diferença ("você está 6 assuntos atrás").
  - **Ritmo necessário:** "para zerar até DD/MM, você precisa concluir X assuntos por semana" e **projeção** da data em que vai zerar no ritmo atual.
  - Contagem regressiva para a prova.

### 2.6 Sessão de estudo (temporizador)
- Botão **"Iniciar estudo"** sempre visível, que abre o próximo bloco do ciclo (ou permite escolher disciplina/assunto).
- **Temporizador em forma de relógio** (anel circular que vai se preenchendo/esvaziando) com a duração do bloco.
- Controles: iniciar, **pausar** (pausa não conta como hora líquida), retomar, finalizar antes, adicionar tempo.
- Funciona com a aba em segundo plano (calcular pelo horário de início, não por contador em memória) e avisa com som/notificação ao final.
- Ao terminar: registrar **assunto(s) estudado(s)**, marcar assunto como concluído, e opcionalmente já lançar questões.
- Modo foco (tela cheia, só o relógio).

### 2.7 Questões
- Lançamento rápido: disciplina, assunto, **questões feitas**, **acertos** (erros calculados), data, fonte/banca (opcional).
- Estatísticas acumuladas:
  - % de acerto geral, por disciplina e por assunto.
  - Evolução ao longo do tempo (gráfico de linha).
  - Ranking dos **assuntos mais fracos** (menor % de acerto com volume mínimo de questões).
  - Comparação com a **nota de corte / nota mínima** da disciplina, se informada no edital.
- Em bancas com penalidade (ex.: certo/errado em que uma errada anula uma certa), mostrar também a **nota líquida**.

### 2.8 Painel do concurso (dashboard)
- Próximo bloco do ciclo + botão de iniciar.
- Progresso do ciclo atual (rosca + horas feitas/restantes).
- Progresso no edital e status de ritmo (adiantado/atrasado).
- Horas estudadas hoje / semana; sequência de dias estudados.
- % de acerto geral e disciplinas mais fracas.
- Informações relevantes do edital (data da prova, notas de corte, etapas).

### 2.9 Ideias para versões futuras
- **Revisões espaçadas** (24h, 7 dias, 30 dias) geradas automaticamente após estudar um assunto.
- **Heatmap de constância** (estilo calendário de contribuições).
- Anotações por assunto.
- Simulados (nota total, por disciplina, comparação com nota de corte).
- Exportar/importar backup dos dados.
- Notificações/lembretes diários.

---

## 3. Modelo da planilha (edital verticalizado)

Um único arquivo `.xlsx` com **3 abas**. Colunas marcadas como *opcional* podem ficar vazias, pois nem todo concurso tem essa informação. O importador deve aceitar também um `.csv` só com a aba **Assuntos**.

### Aba 1 — `Concurso` (formato chave/valor: coluna A = campo, coluna B = valor)

| Campo | Obrigatório | Exemplo |
|---|---|---|
| nome_concurso | sim | PMPE 2026 — Soldado |
| orgao | opcional | Polícia Militar de Pernambuco |
| banca | opcional | IAUPE |
| cargo | opcional | Soldado |
| escolaridade | opcional | Médio |
| data_publicacao_edital | opcional | 2026-10-01 |
| data_prova | opcional | 2027-03-14 |
| data_inscricao_fim | opcional | 2026-11-30 |
| vagas | opcional | 2400 |
| cadastro_reserva | opcional | Sim |
| remuneracao | opcional | 4.500,00 |
| total_questoes | opcional | 60 |
| duracao_prova_horas | opcional | 4 |
| tipo_questao | opcional | Múltipla escolha (5 alternativas) / Certo-Errado |
| penalidade_erro | opcional | Nenhuma / 1 errada anula 1 certa |
| nota_minima_geral | opcional | 50% |
| nota_corte_anterior | opcional | 72 pontos (2022) |
| etapas | opcional | Objetiva; Discursiva; TAF; Psicotécnico; Investigação social |
| prova_discursiva | opcional | Redação, 30 linhas, peso 2 |
| criterios_desempate | opcional | Maior nota em Português; maior idade |
| link_edital | opcional | https://... |
| observacoes | opcional | Texto livre com informações relevantes |

### Aba 2 — `Disciplinas`

| Coluna | Obrigatório | Descrição |
|---|---|---|
| disciplina | sim | Nome da disciplina (igual ao usado na aba Assuntos) |
| tipo | opcional | Básica / Específica |
| bloco | opcional | Bloco/módulo da prova (ex.: Bloco I) |
| qtd_questoes | opcional | Nº de questões na prova |
| peso | opcional | Peso de cada questão / da disciplina |
| nota_minima | opcional | Mínimo para não ser eliminado (nº ou %) |
| nota_corte_anterior | opcional | Nota de corte em concursos anteriores |
| professor_material | opcional | Professor ou material de referência |
| observacoes | opcional | Texto livre |

### Aba 3 — `Assuntos` (o edital verticalizado propriamente dito)

| Coluna | Obrigatório | Descrição |
|---|---|---|
| disciplina | sim | Nome da disciplina |
| assunto | sim | Tópico do edital |
| subassunto | opcional | Subtópico |
| ordem | opcional | Ordem de estudo (se vazio, ordem das linhas) |
| incidencia | opcional | `Alta`, `Media` ou `Baixa` |
| legislacao | opcional | Lei/artigos relacionados (ex.: CF/88 arts. 1º a 4º) |
| observacoes | opcional | Texto livre |

**Regras do importador:**
- Ignorar maiúsculas/minúsculas e acentos nos nomes das colunas e nos valores de incidência (`Média` = `media` = `MEDIA`).
- Criar automaticamente disciplinas que existam em `Assuntos` mas não em `Disciplinas`.
- Datas aceitas em `AAAA-MM-DD` e `DD/MM/AAAA`.
- Mostrar pré-visualização e lista de erros antes de confirmar.

---

## 4. Modelo de dados (sugestão)

```
User
Concurso        (user_id, nome, orgao, banca, cargo, data_prova, data_meta_zerar, metodo: ciclo|cronograma, infos_extras JSON, ...)
Disciplina      (concurso_id, nome, tipo, bloco, qtd_questoes, peso, nota_minima, nota_corte_anterior, ordem)
Assunto         (disciplina_id, nome, subassunto, ordem, incidencia, status, legislacao, observacoes)
Ciclo           (concurso_id, numero, horas_dia, dias_semana, horas_total, duracao_bloco_min, prioriza_incidencia, iniciado_em, concluido_em)
CicloDisciplina (ciclo_id, disciplina_id, peso, horas_planejadas)
CicloBloco      (ciclo_id, disciplina_id, posicao, duracao_min, status)
SessaoEstudo    (concurso_id, ciclo_bloco_id?, disciplina_id, assunto_id?, inicio, fim, segundos_liquidos, pausas JSON)
RegistroQuestoes(concurso_id, disciplina_id, assunto_id?, data, feitas, acertos, fonte)
```

---

## 5. Identidade visual

- **Tema escuro como padrão** (com opção de tema claro): fundo grafite/quase preto (`#0F0F12`, cards em `#17171C` / `#1E1E24`, bordas sutis `#2A2A32`).
- **Vermelho como cor de destaque, não como cor dominante:** `#E11D2E` (primária) e variações (`#B91C1C` hover, `#F87171` texto em fundo escuro). Usado em botões principais, item ativo do menu (sublinhado), indicadores "ao vivo/atrasado", progresso e no anel do temporizador.
- Cores de apoio para status: verde (adiantado/acerto), âmbar (atenção/revisão), vermelho (atrasado/erro).
- Visual **focado e limpo**: pouca distração, muito espaço negativo, cards com cantos levemente arredondados, hierarquia clara de títulos.
- Tipografia moderna e legível (ex.: **Inter** ou **Manrope** para texto; uma fonte condensada/bold para títulos e números grandes, como **Barlow Condensed** ou **Oswald**).
- Navegação superior com abas em caixa alta (Início, Edital, Ciclo, Questões, Estatísticas) e botão **"Iniciar estudo"** sempre visível.
- Micro-animações discretas (preenchimento do anel do relógio, progresso do ciclo).
- Referência de estilo: plataformas de estudo escuras com detalhes em vermelho, mas com **identidade própria** (logo, nome e componentes originais, sem copiar marca de terceiros).

---

## 6. Prompt para preencher a planilha com IA

Exibir no app, com botão "Copiar":

```
Vou te enviar o edital de um concurso (PDF/texto) e um modelo de planilha com 3 abas:
"Concurso", "Disciplinas" e "Assuntos".

Preencha a planilha seguindo EXATAMENTE os nomes das abas e colunas do modelo.
Regras:
- Na aba "Assuntos", liste cada tópico do conteúdo programático em uma linha
  (edital verticalizado), separando subtópicos na coluna "subassunto" quando fizer sentido.
- Mantenha os nomes das disciplinas idênticos entre as abas.
- Em "incidencia", use apenas Alta, Media ou Baixa, com base no histórico de cobrança
  da banca, se você tiver essa informação. Se não tiver certeza, deixe vazio.
- Preencha nota mínima, peso, número de questões, etapas e datas somente se estiverem no edital.
  Não invente dados: deixe vazio o que não souber.
- Datas no formato AAAA-MM-DD.
Devolva o arquivo .xlsx preenchido.
```

---

## 7. Stack sugerida (Claude Code pode ajustar)

- **Front-end:** Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui.
- **Gráficos:** Recharts (rosca do ciclo, evolução de acertos).
- **Planilhas:** SheetJS (`xlsx`) para ler e gerar os modelos.
- **Back-end / auth / banco:** Supabase (Postgres + Auth) ou Prisma + Postgres.
- **PWA** para instalar no celular como aplicativo.
- Datas: `date-fns` com locale `pt-BR`.

---

## 8. Roadmap (MVP primeiro)

1. **MVP:** auth, CRUD de concurso, edital manual + import de planilha (com modelos para baixar), ciclo de estudos com pesos visuais, temporizador, registro de questões, dashboard com progresso do ciclo e do edital.
2. **v1:** meta de zerar edital com status de ritmo e projeção, acumulador de ciclos, estatísticas detalhadas, tema claro.
3. **v2:** cronograma, revisões espaçadas, simulados, heatmap, notificações.

---

## 9. Critérios de aceite do MVP

- Usuário cria um concurso, importa a planilha de exemplo sem erros e vê disciplinas e assuntos.
- Usuário monta um ciclo informando horas/dia, dias/semana e pesos visuais; o ciclo é gerado intercalado e com a rosca visível.
- Usuário inicia uma sessão, pausa, retoma e finaliza; as horas líquidas entram no ciclo e no assunto.
- Usuário lança questões e vê % de acerto por disciplina e assunto.
- Dashboard mostra % do ciclo, horas feitas/restantes e % do edital concluído.
- Interface em português do Brasil, responsiva (celular e desktop).
