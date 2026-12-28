# Zera Edital — Controle de Estudos para Concursos

Aplicação web (responsiva e instalável como PWA) para quem estuda para concursos controlar **o que estudar, quanto estudar e se está no ritmo** para zerar o edital antes da prova. Tudo é organizado pelo **edital verticalizado**: disciplina → assunto.

> Fase de teste. O app funciona sem conta, com os dados só no navegador. Com a nuvem (Supabase) ligada, a mesma conta serve no computador e no celular.

## Funcionalidades

- **Concursos:** vários ao mesmo tempo, cada um com seu edital, ciclo, meta e estatísticas.
- **Edital verticalizado:** disciplinas → assuntos (→ subassunto), com incidência (Alta/Média/Baixa), status, horas e % de acerto. Cadastro manual, por planilha (.xlsx/.csv) com pré-visualização e erros por linha, ou com IA (modelo + prompt pronto). Busca sem diferenciar acentos e maiúsculas.
- **Pré e pós-edital:** ao criar o concurso, diga se o edital já saiu. No pré, monte tudo com o edital passado; quando sair o novo, envie a planilha dele e o app atualiza sem perder progresso, horas e questões.
- **Atualizar incidência:** preencha ou mude Alta/Média/Baixa depois, com uma planilha que já vem com os seus assuntos. Só a incidência muda.
- **Sincronia entre concursos:** concluir um assunto conclui também o mesmo assunto em todos os outros concursos, com **Desfazer**. Um concurso criado depois já recebe o que você concluiu. Os de nome parecido são confirmados uma vez, em **Assuntos em comum**.
- **Importar progresso de outro concurso:** cruza as matérias e traz o status dos assuntos que você já estudou em outro edital.
- **Ciclo de estudos:** pesos visuais por disciplina, blocos intercalados (sem repetir a mesma disciplina em sequência), rosca de progresso e acumulador de ciclos. Dá para seguir a ordem sugerida ou escolher a matéria livremente, sempre respeitando o tempo máximo de cada uma no ciclo.
- **Temporizador** em anel com pausas (horas líquidas), aviso sonoro/notificação e modo foco. Ao finalizar, você confirma os assuntos estudados, diz se terminou cada um (**Ainda não** guarda o tempo e deixa o assunto em andamento) e pode lançar questões: com mais de um assunto estudado, cada um tem a sua linha (ou só o total). Também dá para lançar com o relógio ligado, em **Lançar questões**: elas entram na hora na aba Questões e aparecem no fim para conferir. Cancelar a sessão descarta só o tempo. O que você marcar no edital com o relógio ligado aparece no fim para confirmar, com a opção de desfazer o que foi marcado sem querer.
- **Tour guiado (computador):** no primeiro uso, um passeio de 12 passos pelo app de verdade, com a sua planilha ou com um edital de exemplo que pode ser apagado no fim. Para refazer: menu da conta → **Fazer o tour**.
- **Questões e estatísticas:** % de acerto por disciplina e assunto, evolução, assuntos mais fracos, nota mínima e nota líquida (bancas com penalidade). O quadro **Constância** mostra as últimas 26 semanas, com cinco tons pelo tempo do dia (menos de 1h, 1h, 2h, 3h30 e 5h ou mais) e o dia de hoje contornado; o quadrado do dia seguinte aparece sozinho quando o dia vira, mesmo com o app aberto.
- **Estudo que passa da meia-noite:** o tempo é dividido entre os dois dias. Das 22:28 à 00:10, contam 1h 32min no primeiro dia e 10min no seguinte, inclusive na sequência de dias, na semana e na Constância. As pausas saem do dia em que aconteceram; estudo registrado à mão fica na data escolhida.
- **Meta de zerar o edital:** status começando / adiantado / no ritmo / atrasado, ritmo necessário por semana e projeção.
- **Dicas:** descanse o mouse (ou toque, no celular) nos termos com sublinhado pontilhado para ver o que significam. Os textos ficam em `js/dicas.js`.
- **Nuvem (opcional):** login com e-mail e senha e sincronização entre aparelhos.
- **Celular:** telas próprias para toque, instalação na tela inicial e uso sem internet. Ao tocar numa matéria, a tela desce até a escolha do tópico (opcional). O botão Voltar fecha a janela aberta ou minimiza o relógio, sem sair da tela. Janelas com algo preenchido perguntam antes de fechar.

### Regras do ciclo

- Horas de cada disciplina = horas do ciclo × peso ÷ soma dos pesos, divididas em blocos do tamanho escolhido.
- Toda disciplina com peso tem **pelo menos 1 bloco**. Se isso deixar o ciclo maior que o pedido, os blocos a mais saem das disciplinas que ficaram acima da sua parte. O ciclo só passa do tamanho pedido quando há mais disciplinas que blocos, e o assistente avisa e sugere aumentar as horas, diminuir o bloco ou zerar o peso de alguma disciplina.
- O tempo estudado enche os blocos da matéria; o que passar do máximo da matéria no ciclo fica só nas estatísticas. Estudo "fora do ciclo" também.
- Quando falta menos de 1 minuto para o máximo da matéria, ela é dada como completa. Um ciclo vai até 500 horas.
- Matéria com peso zero continua de fora ao reconfigurar e no ciclo seguinte, até você dar peso a ela.
- Tempo digitado à mão (sessão, duração ou estudo manual) vai até 24 horas; estudo manual não aceita data futura.
- Uma sessão registrada manualmente com data **anterior ao início do ciclo** não entra no ciclo (só nas estatísticas).
- Excluir uma disciplina tira ela (e seus blocos pendentes) do ciclo aberto; as horas já estudadas continuam no histórico. Excluir um assunto mantém as horas e questões na disciplina.

### Pré e pós-edital

O concurso leva um selo: **Pré-edital** ou **Pós-edital**. Os criados antes desta opção ficam sem selo até você editar o concurso ou atualizar o edital.

- No pré, **Saiu o edital? Atualizar** aparece no Início e na tela Edital. Em qualquer situação, a mesma janela fica em **Planilhas** (no celular, em **Mais**) e serve também para retificações.
- Envie o edital novo **inteiro**, no mesmo modelo de planilha. Com alguma linha com erro, a atualização não segue: a linha ignorada pareceria um assunto que saiu.
- A prévia mostra o que muda, e nada é salvo antes de confirmar:
  - **Continuam:** mesmo nome. Status, horas, questões e ciclo ficam como estão.
  - **Mudou de nome:** você confirma se é o mesmo assunto. Se for, o progresso passa para o nome novo. Vale também para o assunto que mudou de matéria.
  - **Novos:** entram como "Não iniciado".
  - **Saíram do edital:** vêm marcados para remover, menos os que você já estudou. Os que ficarem ganham o selo **Fora do edital novo**, não contam no progresso nem no ritmo e não são sugeridos no ciclo.
  - **Disciplinas que não estão no edital novo:** saem quando ficam sem assuntos. As que têm horas ou questões vêm marcadas para ficar, mas saem do ciclo. A que só trocou de nome é reconhecida pelo nome parecido ou por ter pelo menos metade dos assuntos iguais (e no mínimo dois); se o app errar, use **Não é a mesma**.
- Peso, nº de questões, data da prova e outros dados preenchidos na planilha são atualizados; célula vazia não apaga nada. A incidência que você já preencheu também fica; para trocá-la, use **Atualizar incidência**. O nome do concurso não muda.
- Se as matérias ou os pesos mudaram com um ciclo aberto, o app oferece rever o ciclo.

### Sincronia entre concursos

Na tela Edital, em **Outros concursos → Assuntos em comum** (no celular, em **Mais**), ficam os assuntos que se repetem entre concursos.

- **Mesmo assunto na mesma disciplina** (sem contar maiúsculas, acentos e numeração): concluir ou revisar em um conclui nos outros, sozinho. A disciplina pode estar escrita de outro jeito: "Língua Portuguesa" = "Português", "Noções de Direito Constitucional" = "Direito Constitucional". Já "Direito Penal e Processual Penal" não é o mesmo que "Direito Penal": aí o app pergunta. Dá para desligar um par.
- **Edital novo já nasce em dia:** ao importar, adicionar ou corrigir o nome de um assunto, o que já está concluído em outro concurso entra concluído, com aviso e **Desfazer**. Conta no progresso, mas não na projeção de ritmo. Só vale para o que acabou de entrar; o que você desfez não volta sozinho.
- **Nomes que mudam de conteúdo conforme o lugar** ("Lei Orgânica do Município", "Estatuto dos servidores", "Regimento interno", "Atribuições do cargo"): o app pergunta, mesmo com nome igual. Se o nome se repete no mesmo edital, ou se a numeração ou um símbolo pode mudar o sentido ("1. Disposições gerais" e "5. Disposições gerais", "Rh+" e "Rh-"), o app pergunta em vez de adivinhar.
- **Parecidos** ("Garantias fundamentais" e "Direitos e garantias fundamentais"): só sincronizam depois que você confirma. O app avisa no edital e pergunta uma vez; a resposta pode ser mudada na mesma janela. Ao ligar um par, o lado atrasado alcança o status do outro.
- Voltar atrás em um assunto desfaz nos outros só o que a sincronia fez. O que você concluiu ou estudou por conta própria em outro concurso não muda. **Desfazer**, no aviso (ou Ctrl+Z), desfaz só nos outros concursos.
- Só "Concluído" e "Revisado" passam de um para o outro. Horas, sessões e questões não são copiadas.
- Renomear um assunto ou uma disciplina mantém a ligação enquanto os nomes se parecem. Excluir um concurso não separa os que sobram nem apaga a conclusão deles.
- Vale também entre aparelhos: o concurso criado em um recebe o que foi concluído no outro, mesmo sem internet na hora.
- O concurso de exemplo do tour nunca sincroniza.

### Importar progresso de outro concurso

O que já estava **concluído** com o mesmo nome vem sozinho. Esta janela serve para o resto: assuntos em andamento, parecidos ou de concursos criados antes desta regra. Na tela Edital, **Outros concursos → Importar progresso de outro concurso** (no celular, em **Mais**) aparece quando há algo estudado em outro concurso.

- Assuntos de mesmo nome, em disciplinas de mesmo nome, vêm marcados. Os parecidos vêm desmarcados, para você conferir.
- Só o **status** é copiado, e nunca rebaixa o que já está marcado. Horas, sessões e questões ficam no concurso de origem.
- Marcar um parecido confirma que são o mesmo assunto: dali em diante eles também sincronizam.
- O que ficar concluído passa também para os demais concursos que têm o mesmo assunto.
- Os assuntos importados contam no progresso, mas não na projeção de ritmo do novo concurso.

## Rodar

```bash
python servidor.py
```

Abra http://localhost:5173. No Windows, basta dar dois cliques em `iniciar.bat` (precisa do Python instalado).

O app é estático (HTML + CSS + JavaScript em módulos, sem etapa de build), mas precisa ser aberto por `http://localhost`, não por `file://`: módulos JS, contas (criptografia da senha) e o PWA só funcionam assim. O `servidor.py` manda `Cache-Control: no-cache` para o navegador sempre pegar a versão nova.

### Instalar como aplicativo (PWA)

Abra https://anderson-gustavox.github.io/Controle-Estudos/ e:

- **Android (Chrome):** toque em **Instalar** no convite do topo, ou em **menu da conta → Instalar app**.
- **iPhone (Safari):** toque em **Compartilhar → Adicionar à Tela de Início**. O app instalado guarda os dados separado do Safari: quem usa sem conta deve exportar um backup no Safari e restaurar no app.
- **Computador (Chrome/Edge):** use o ícone de instalar na barra de endereço.

Depois de aberto uma vez, o app funciona sem internet.

### Onde ficam os dados

| Modo | Onde ficam |
|---|---|
| Sem conta, ou com `js/config.js` vazio | Só no **localStorage** deste navegador |
| Conta na nuvem | Neste navegador **e** no Supabase |

Para ligar a nuvem e o login, siga [docs/SUPABASE.md](docs/SUPABASE.md). Como a sincronização funciona:

- O app grava primeiro no aparelho e envia em seguida. Sem internet, ele guarda e envia quando a conexão voltar.
- Mudanças feitas em aparelhos diferentes são juntadas. Uma **exclusão vale para todos**. Se o status de um assunto mudou nos dois, fica o mais avançado.
- Ao sair da conta, a cópia deste aparelho é apagada. Se faltou enviar algo, ou se a sessão expirou, ela fica guardada até o próximo login.
- **Menu da conta → Sair dos outros aparelhos** desconecta todos, menos este (pode levar até 1 hora). **Trocar senha** também desconecta os outros.
- No primeiro login, o app oferece levar para a conta o que foi feito sem conta naquele navegador. A cópia local não é apagada, mas deixa de ser oferecida a outras contas.

Em qualquer modo, **menu da conta → Exportar backup / Restaurar backup** guarda uma cópia em arquivo. Restaurar substitui todos os dados da conta.

## Testes

Com o servidor rodando, abra http://localhost:5173/tests/test.html. O título da aba fica `OK` ou `FALHOU (n)` e a página lista cada teste. Cobrem:

- datas, números e textos (`utils.js`);
- montagem do ciclo: pesos, blocos, intercalação (`cycle.js`);
- importador de planilha (`importer.js`);
- sessão de estudo, créditos no ciclo, questões e ritmo (`actions.js`, `selectors.js`);
- integridade dos dados ao excluir disciplinas/assuntos;
- cruzamento e sincronia entre concursos (`cruzamento.js`) e a janela "Assuntos em comum" (`vinculosModal.js`);
- mescla e sincronização entre aparelhos, com uma nuvem simulada (`merge.js`, `nuvem.js`);
- troca do pré pelo pós-edital (`posEdital.js`) e a janela dela (`posEditalModal.js`);
- janela "Iniciar estudo": resumo, busca e tópicos de nome comprido no celular;
- quadro "Constância": hoje em destaque, virada de dia, mês e ano com a tela aberta (`charts.js`);
- sessão que passa da meia-noite: divisão entre os dias, pausas e tempo corrigido (`selectors.js`);
- tour guiado: quando convida, ordem das cenas, posição do balão e o que ele apaga (`tour.js`);
- renderização de todas as telas.

`tests/test.html?demo` grava uma conta de demonstração com histórico (útil para ver o app com dados).

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `index.html`, `css/app.css` | Página e identidade visual (tema escuro/claro) |
| `css/movimento.css`, `css/mov-paginas.css`, `css/mov-dados.css`, `js/movimento.js` | Animações. Os 19 princípios de UX e onde cada um aparece: [docs/UX-DESIGN.md](docs/UX-DESIGN.md) |
| `js/app.js` | Cabeçalho, navegação e rotas |
| `js/store.js` | Estado, persistência, contas, backup |
| `js/config.js` | Endereço e chave pública do Supabase (vazio = só neste navegador) |
| `js/dicas.js` | Dicas ao passar o mouse e glossário dos termos |
| `js/auth-nuvem.js` | Login na nuvem: entrar, criar conta, trocar senha, sair dos outros aparelhos |
| `js/nuvem.js`, `js/merge.js` | Sincronização e mescla dos dados de dois aparelhos |
| `js/cruzamento.js` | Compara assuntos entre concursos: importação de progresso e sincronia |
| `js/cruzamentoModal.js`, `js/vinculosModal.js` | Janelas "Importar progresso" e "Assuntos em comum", com seus avisos |
| `js/tour.js`, `css/tour.css` | Tour guiado: roteiro (`CENAS`), holofote, balão, convite e retomada. Encontra os elementos por `data-tour`, classes e endereço das abas: se mudar uma tela que ele mostra, confira a cena |
| `js/instalar.js` | Convite e ajuda para instalar o app |
| `js/actions.js` | Alterações nos dados: CRUD, sessões, créditos no ciclo, questões (com validação) |
| `js/selectors.js` | Cálculos: progresso, ritmo, estatísticas |
| `js/cycle.js` | Algoritmo do ciclo (pesos → horas → blocos intercalados) |
| `js/importer.js`, `js/importModal.js` | Planilha: validação, pré-visualização, modelos, prompt de IA |
| `js/incidenciaModal.js` | Atualizar só a incidência por planilha |
| `js/posEdital.js`, `js/posEditalModal.js` | Atualizar para o edital novo: comparação e janela |
| `js/situacaoEdital.js` | Pergunta "O edital já saiu?" e selo pré/pós-edital |
| `js/backup.js` | Baixar a cópia de segurança |
| `js/session.js` | Temporizador (anel), pausas, finalização |
| `js/ui.js`, `js/charts.js` | Componentes de interface e gráficos em SVG |
| `js/utils.js` | Datas, números, textos e formatação pt-BR |
| `js/pages/*` | Telas: login, concursos, início, edital, ciclo, questões, estatísticas, meta |
| `supabase/esquema.sql`, `docs/SUPABASE.md` | Tabelas e regras de segurança; guia para ligar a nuvem |
| `vendor/` | Preact + htm, SheetJS e supabase-js (incluídos localmente) |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA / offline |
| `servidor.py`, `iniciar.bat` | Servidor local |
| `tests/` | Testes no navegador |

## Modelo da planilha (edital verticalizado)

Um arquivo `.xlsx` com **3 abas** (baixe os modelos vazio e de exemplo na tela Edital → Planilhas; no celular, Edital → Mais). Também é aceito um `.csv` só com as colunas da aba **Assuntos** (separador `;`, `,` ou tab). Só as colunas marcadas como obrigatórias precisam ser preenchidas.

**Aba `Concurso`** (coluna A = campo, coluna B = valor): `nome_concurso` (obrigatório), `orgao`, `banca`, `cargo`, `escolaridade`, `data_publicacao_edital`, `data_prova`, `data_inscricao_fim`, `vagas`, `cadastro_reserva`, `remuneracao`, `total_questoes`, `duracao_prova_horas`, `tipo_questao`, `penalidade_erro`, `nota_minima_geral`, `nota_corte_anterior`, `etapas` (separadas por `;`), `prova_discursiva`, `criterios_desempate`, `link_edital`, `observacoes`.

**Aba `Disciplinas`:** `disciplina` (obrigatório), `tipo`, `bloco`, `qtd_questoes`, `peso`, `nota_minima` (nº de acertos ou %), `nota_corte_anterior`, `professor_material`, `observacoes`.

**Aba `Assuntos`:** `disciplina` e `assunto` (obrigatórios), `subassunto`, `ordem`, `incidencia` (`Alta`, `Media` ou `Baixa`), `legislacao`, `observacoes`.

Regras do importador:

- Maiúsculas/minúsculas e acentos são ignorados nos nomes das colunas e na incidência (`Média` = `media` = `MEDIA`).
- Disciplinas que aparecem só em `Assuntos` são criadas automaticamente.
- Datas em `AAAA-MM-DD` ou `DD/MM/AAAA`. Números no padrão brasileiro: `4.500,00`, `2.400` (milhar) e `1,5` ou `1.5` (decimal).
- No `.csv`, o texto entra como está escrito (`11.340` continua `11.340`). Assunto repetido na planilha entra uma vez só.
- A pré-visualização mostra erros por linha antes de confirmar. No modo "adicionar", assuntos que já existem não são duplicados.

### Planilha de incidência

Em Edital → **Planilhas → Atualizar incidência** (no celular, Edital → Mais), baixe a planilha com os assuntos do edital, preencha e envie de volta. Colunas: `disciplina`, `assunto`, `subassunto` e `incidencia`.

- **Só a incidência muda.** Status, horas, questões e o resto do edital ficam como estão, e nenhum assunto é criado.
- Célula vazia é ignorada: não apaga a incidência que já existe. Para tirar a de um assunto, edite o assunto.
- Os nomes são comparados sem diferenciar maiúsculas e acentos; se não achar, o app ignora também pontuação e numeração. Se o nome servir a mais de um assunto, a linha não é usada e a prévia avisa.
- Linha sem `subassunto` vale para o assunto sem subassunto. Se ele não existe no edital, vale para todos os subassuntos daquele assunto, mas a linha que cita o subassunto tem preferência.
- Também servem o modelo completo (aba `Assuntos`) e um `.csv` com as mesmas colunas.
- Antes de salvar, a prévia mostra o que muda, o que já está igual, os assuntos não encontrados e os erros, com o número da linha.

## Ao mudar o código

1. Rode os testes (`tests/test.html`) e adicione um teste para cada bug corrigido ou regra nova.
2. Se criar ou renomear arquivos do app, atualize a lista `ARQUIVOS` em `sw.js`. A cada mudança publicada, aumente a versão de `CACHE`. Mantenha o prefixo `zera-edital-`: o app só limpa caches com esse nome, porque outros sites do mesmo endereço `github.io` guardam os deles no mesmo lugar.
3. `js/config.js` é público: só a chave *publishable* pode ficar nele, **nunca** a `secret` ou a `service_role`.
4. A branch `main` publica direto no site. Trabalhe em outra branch e abra um pull request.
5. Se mudar `supabase/esquema.sql`, rode o arquivo de novo no SQL Editor do Supabase.
6. Atualize este README quando mudar uma regra, uma tela, a estrutura de pastas ou o jeito de rodar/testar.
