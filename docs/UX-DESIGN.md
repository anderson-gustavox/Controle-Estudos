# Princípios de UX e animação

Os 19 princípios aplicados ao Zera Edital em 27/12/2026 ([PR #16](https://github.com/anderson-gustavox/Controle-Estudos/pull/16)), sem mudar a identidade visual: cores, fontes e formas continuam as de `css/app.css`.

## Os 19 princípios

| # | Princípio | O que diz | Onde está no app |
|---|---|---|---|
| 1 | **Exagero** | Aumentar o movimento para dar ênfase | Só em momentos raros: troféu e blocos coloridos ao fechar o ciclo, cartão de fim de sessão, disciplina completa no edital |
| 2 | **Origem do toque** | O que abre nasce de onde a pessoa tocou | Janelas crescem a partir do toque, no computador; menus crescem do botão. No celular, os dois sobem da borda de baixo |
| 3 | **Stagger** | Itens entram em sequência, não todos juntos | Partes da página na primeira visita, cartões de concurso, primeiros 8 assuntos de uma disciplina aberta, "Mostrar mais" das sessões |
| 4 | **Comprimir e esticar** | O objeto se deforma ao se mexer e parece ter matéria | Marcador dos seletores, caixa de concluir assunto, bloquinhos de peso, anel do fim de sessão |
| 5 | **Efeito elástico** | Passar um pouco do ponto e voltar | Botões ao soltar, seta que abre a disciplina, avisos, pílula da sessão. Nunca nos gráficos: passar do ponto mostraria um valor falso |
| 6 | **Limiar de Doherty** | Responder em menos de 400 ms mantém a pessoa no ritmo | Respostas a toque ficam entre 110 e 380 ms; "Lendo a planilha…" só aparece se demorar mais de 200 ms |
| 7 | **Antecipação** | Um pequeno recuo prepara para a ação | O marcador encolhe ao apertar a outra opção; a caixa encolhe antes de marcar; o troféu agacha antes de pular |
| 8 | **Lei de Fitts** | Alvo maior e mais perto é mais fácil de acertar | Área de clique maior que o desenho nos botões de ícone, caixas do edital e blocos do ciclo; "Recolher" no fim de cada disciplina, sem voltar ao topo |
| 9 | **Entrada e saída suave** | Chegar freando, partir acelerando | Janelas, menus, avisos e o relógio da sessão, tanto ao abrir quanto ao fechar; a disciplina fechada encolhe, sem sumir de uma vez |
| 10 | **Lei de Hick** | Mais opções, mais demora para decidir | "Próximo bloco" é a ação principal do Início. No Edital, as disciplinas entram recolhidas: primeiro se escolhe a matéria, depois o assunto |
| 11 | **Continuidade** | Mostrar para onde as coisas foram | O marcador das abas desliza até a aba aberta; a página entra pelo lado da aba; o assistente do ciclo avança e volta em lados opostos; a disciplina aberta embaixo na tela sobe suavemente até caber |
| 12 | **Arcos** | Movimento natural é em curva | O relógio minimizado voa até a pílula; a bolinha do assunto concluído vai até a contagem; o bloco feito vai até a rosca |
| 13 | **Efeito von Restorff** | O que é diferente é lembrado | O cartão "Próximo bloco" tem borda e sombra próprias; "Ainda não" é âmbar e "Sim, terminei" é verde |
| 14 | **Tempo** | A duração combina com a importância | Escala única: 110, 180, 260, 380 e 700 ms (tabela abaixo) |
| 15 | **Movimento interrompível** | Dá para mudar de ideia no meio | Seletores, setas e roscas mudam de destino no caminho; janela fechada enquanto abria sai de onde estava |
| 16 | **Ação secundária** | Um detalhe reforça a ação principal | Ao concluir um assunto: onda em volta da caixa, contagem que pulsa e barra que engrossa |
| 17 | **Volume** | O objeto deforma sem mudar de tamanho | Bloquinhos de peso e troféu: quando esticam na altura, afinam na largura |
| 18 | **Frequência de uso** | O que se repete muito anima pouco | A página só entra em sequência na primeira visita; cada gráfico se desenha uma vez; pelo teclado, tudo abre na hora |
| 19 | **Regra de pico e fim** | Fica na memória o melhor momento e o final | Festa ao fechar o ciclo (pico) e cartão com o tempo do dia ao salvar a sessão (fim) |

## Tempos

| Variável | Duração | Uso |
|---|---|---|
| `--t-toque` | 110 ms | Apertar, passar o mouse |
| `--t-rapido` | 180 ms | Menus, avisos, troca de página |
| `--t-medio` | 260 ms | Janelas, seletores |
| `--t-longo` | 380 ms | O que tem mola |
| `--t-festa` | 700 ms | Só momentos raros |
| `--passo` | 35 ms | Intervalo entre itens em sequência |

## Regras para manter

- Em animação, prefira `transform` e `opacity`. Largura, posição, sombra e desfoque pesam no celular. Exceção: no Edital, fechar uma disciplina e "Expandir tudo" animam a altura, só da parte à vista, para a tela acompanhar.
- Tudo que abre com movimento também fecha com movimento: teste os dois lados.
- Nada espera a animação terminar para funcionar.
- O relógio da sessão redesenha só a si mesmo (`useSegundos` em `js/session.js`), nunca o app inteiro.
- Lista longa só redesenha a linha que mudou (`LinhaAssunto` em `js/pages/edital.js`).
- Quem pede menos movimento no aparelho (`prefers-reduced-motion`) não vê nenhuma animação.
- Animação longa ou exagerada só no que acontece raramente.

## Onde fica o código

| Arquivo | Conteúdo |
|---|---|
| `css/movimento.css` | Tempos, curvas, seletores, navegação, janelas, sessão |
| `css/mov-paginas.css` | Edital, concursos, questões e importação |
| `css/mov-dados.css` | Gráficos, início, ciclo, estatísticas e entrada |
| `js/movimento.js` | Origem do toque, marcador que desliza, saídas e arcos |
