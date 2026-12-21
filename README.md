# Zera Edital — Controle de Estudos para Concursos

Aplicação web (responsiva e instalável como PWA) para quem estuda para concursos controlar **o que estudar, quanto estudar e se está no ritmo** para zerar o edital antes da prova. Tudo é organizado pelo **edital verticalizado**: disciplina → assunto.

> Fase de teste: os dados ficam no navegador (localStorage). Dá para usar sem conta e fazer backup em arquivo.

## Funcionalidades

- **Concursos:** vários ao mesmo tempo, cada um com seu edital, ciclo, meta e estatísticas.
- **Edital verticalizado:** disciplinas → assuntos (→ subassunto), com incidência (Alta/Média/Baixa), status, horas e % de acerto. Cadastro manual, por planilha (.xlsx/.csv) com pré-visualização e erros por linha, ou com IA (modelo + prompt pronto). Busca sem diferenciar acentos e maiúsculas.
- **Ciclo de estudos:** pesos visuais por disciplina, blocos intercalados (sem repetir a mesma disciplina em sequência), rosca de progresso e acumulador de ciclos. Dá para seguir a ordem sugerida ou escolher a matéria livremente, sempre respeitando o tempo máximo de cada uma no ciclo.
- **Temporizador** em anel com pausas (horas líquidas), aviso sonoro/notificação e modo foco. Ao finalizar, você confirma os assuntos estudados e pode lançar questões.
- **Questões e estatísticas:** % de acerto por disciplina e assunto, evolução, assuntos mais fracos, nota mínima e nota líquida (bancas com penalidade).
- **Meta de zerar o edital:** status começando / adiantado / no ritmo / atrasado, ritmo necessário por semana e projeção.

### Regras do ciclo

- Horas de cada disciplina = horas do ciclo × peso ÷ soma dos pesos, divididas em blocos do tamanho escolhido.
- Toda disciplina com peso tem **pelo menos 1 bloco**. Se isso deixar o ciclo maior que o pedido, os blocos a mais saem das disciplinas que ficaram acima da sua parte. O ciclo só passa do tamanho pedido quando há mais disciplinas que blocos, e o assistente avisa e sugere aumentar as horas, diminuir o bloco ou zerar o peso de alguma disciplina.
- O tempo estudado enche os blocos da matéria; o que passar do máximo da matéria no ciclo fica só nas estatísticas. Estudo "fora do ciclo" também.
- Uma sessão registrada manualmente com data **anterior ao início do ciclo** não entra no ciclo (só nas estatísticas).
- Excluir uma disciplina tira ela (e seus blocos pendentes) do ciclo aberto; as horas já estudadas continuam no histórico. Excluir um assunto mantém as horas e questões na disciplina.

## Rodar

```bash
python servidor.py
```

Abra http://localhost:5173. No Windows, basta dar dois cliques em `iniciar.bat` (precisa do Python instalado).

O app é estático (HTML + CSS + JavaScript em módulos, sem etapa de build), mas precisa ser aberto por `http://localhost`, não por `file://`: módulos JS, contas (criptografia da senha) e o PWA só funcionam assim. O `servidor.py` manda `Cache-Control: no-cache` para o navegador sempre pegar a versão nova.

### Instalar como aplicativo (PWA)

No Chrome/Edge, use o ícone "Instalar" na barra de endereço. No celular, publique a pasta em um host estático com HTTPS (GitHub Pages, Netlify, Vercel…) e use "Adicionar à tela inicial".

### Onde ficam os dados

Contas e dados ficam no **localStorage do navegador**, neste dispositivo. Para levar para outro aparelho ou guardar uma cópia, use **menu da conta → Exportar backup / Restaurar backup**.

## Testes

Com o servidor rodando, abra http://localhost:5173/tests/test.html. O título da aba fica `OK` ou `FALHOU (n)` e a página lista cada teste. Cobrem:

- datas, números e textos (`utils.js`);
- montagem do ciclo: pesos, blocos, intercalação (`cycle.js`);
- importador de planilha (`importer.js`);
- sessão de estudo, créditos no ciclo, questões e ritmo (`actions.js`, `selectors.js`);
- integridade dos dados ao excluir disciplinas/assuntos;
- renderização de todas as telas.

`tests/test.html?demo` grava uma conta de demonstração com histórico (útil para ver o app com dados).

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `index.html`, `css/app.css` | Página e identidade visual (tema escuro/claro) |
| `js/app.js` | Cabeçalho, navegação e rotas |
| `js/store.js` | Estado, persistência, contas locais, backup |
| `js/actions.js` | Alterações nos dados: CRUD, sessões, créditos no ciclo, questões (com validação) |
| `js/selectors.js` | Cálculos: progresso, ritmo, estatísticas |
| `js/cycle.js` | Algoritmo do ciclo (pesos → horas → blocos intercalados) |
| `js/importer.js`, `js/importModal.js` | Planilha: validação, pré-visualização, modelos, prompt de IA |
| `js/session.js` | Temporizador (anel), pausas, finalização |
| `js/ui.js`, `js/charts.js` | Componentes de interface e gráficos em SVG |
| `js/utils.js` | Datas, números, textos e formatação pt-BR |
| `js/pages/*` | Telas: login, concursos, início, edital, ciclo, questões, estatísticas, meta |
| `vendor/` | Preact + htm e SheetJS (incluídos localmente) |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA / offline |
| `servidor.py`, `iniciar.bat` | Servidor local |
| `tests/` | Testes no navegador |

## Modelo da planilha (edital verticalizado)

Um arquivo `.xlsx` com **3 abas** (baixe os modelos vazio e de exemplo na tela Edital → Modelos). Também é aceito um `.csv` só com as colunas da aba **Assuntos** (separador `;`, `,` ou tab). Só as colunas marcadas como obrigatórias precisam ser preenchidas.

**Aba `Concurso`** (coluna A = campo, coluna B = valor): `nome_concurso` (obrigatório), `orgao`, `banca`, `cargo`, `escolaridade`, `data_publicacao_edital`, `data_prova`, `data_inscricao_fim`, `vagas`, `cadastro_reserva`, `remuneracao`, `total_questoes`, `duracao_prova_horas`, `tipo_questao`, `penalidade_erro`, `nota_minima_geral`, `nota_corte_anterior`, `etapas` (separadas por `;`), `prova_discursiva`, `criterios_desempate`, `link_edital`, `observacoes`.

**Aba `Disciplinas`:** `disciplina` (obrigatório), `tipo`, `bloco`, `qtd_questoes`, `peso`, `nota_minima` (nº de acertos ou %), `nota_corte_anterior`, `professor_material`, `observacoes`.

**Aba `Assuntos`:** `disciplina` e `assunto` (obrigatórios), `subassunto`, `ordem`, `incidencia` (`Alta`, `Media` ou `Baixa`), `legislacao`, `observacoes`.

Regras do importador:

- Maiúsculas/minúsculas e acentos são ignorados nos nomes das colunas e na incidência (`Média` = `media` = `MEDIA`).
- Disciplinas que aparecem só em `Assuntos` são criadas automaticamente.
- Datas em `AAAA-MM-DD` ou `DD/MM/AAAA`. Números no padrão brasileiro: `4.500,00`, `2.400` (milhar) e `1,5` ou `1.5` (decimal).
- A pré-visualização mostra erros por linha antes de confirmar. No modo "adicionar", assuntos que já existem não são duplicados.

## Ao mudar o código

1. Rode os testes (`tests/test.html`) e adicione um teste para cada bug corrigido ou regra nova.
2. Se criar ou renomear arquivos do app, atualize a lista `ARQUIVOS` em `sw.js`. A cada mudança publicada, aumente a versão de `CACHE` (`zera-edital-vN`).
3. Atualize este README quando mudar uma regra, uma tela, a estrutura de pastas ou o jeito de rodar/testar.
