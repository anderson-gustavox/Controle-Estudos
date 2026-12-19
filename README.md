# Controle-Estudos — Zera Edital

Aplicação web (responsiva e instalável como PWA) para quem estuda para concursos controlar **o que estudar, quanto estudar e se está no ritmo** para zerar o edital antes da prova.

- **Edital verticalizado:** disciplinas → assuntos, com incidência, status, horas e % de acerto. Importação por planilha (.xlsx/.csv) com pré-visualização e erros por linha, modelos para baixar e prompt pronto para preencher com IA.
- **Ciclo de estudos:** pesos visuais por disciplina, blocos intercalados, rosca de progresso e acumulador de ciclos. Dá para seguir a ordem sugerida ou escolher livremente a matéria, sempre respeitando o tempo máximo de cada uma no ciclo.
- **Temporizador** em anel com pausas (horas líquidas), aviso sonoro/notificação e modo foco.
- **Questões e estatísticas:** % de acerto por disciplina e assunto, evolução, assuntos mais fracos, nota mínima e nota líquida.
- **Meta de zerar o edital:** status adiantado / no ritmo / atrasado, ritmo necessário por semana e projeção.

## Rodar

```bash
python -m http.server 5173
```

Abra http://localhost:5173 (no Windows, basta `iniciar.bat`). Detalhes em [COMO_RODAR.md](COMO_RODAR.md). A especificação completa está em [README.txt](README.txt).

> Fase de teste: os dados ficam no navegador (localStorage). Há opção de usar sem conta e backup em arquivo.
