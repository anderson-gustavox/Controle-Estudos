# Zera Edital — como rodar

App web estático (HTML + CSS + JavaScript em módulos), sem etapa de build.

## Iniciar

- **Windows:** dê dois cliques em `iniciar.bat`. Ele abre http://localhost:5173 no navegador (precisa do Python instalado).
- **Qualquer sistema:** `python servidor.py` nesta pasta e abra http://localhost:5173.

O app precisa ser aberto por `http://localhost` (não por `file://`): módulos JS, contas (criptografia da senha) e o PWA só funcionam assim.

## Instalar como aplicativo (PWA)

No Chrome/Edge, use o ícone "Instalar" na barra de endereço. No celular, publique a pasta em um host estático com HTTPS (GitHub Pages, Netlify, Vercel…) e use "Adicionar à tela inicial".

## Onde ficam os dados

Contas e dados ficam no **localStorage do navegador**, neste dispositivo. Para levar para outro aparelho ou guardar uma cópia, use **menu da conta → Exportar backup / Restaurar backup**.

## Testes

Com o servidor rodando, abra http://localhost:5173/tests/test.html: são testes de datas, montagem do ciclo, importador de planilha, sessão de estudo, ritmo e a renderização de todas as telas.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `index.html`, `css/app.css` | Página e identidade visual (tema escuro/claro) |
| `js/app.js` | Cabeçalho, navegação e rotas |
| `js/store.js` | Estado, persistência, contas locais, backup |
| `js/actions.js` | CRUD, sessões, créditos no ciclo, questões |
| `js/selectors.js` | Progresso, ritmo, estatísticas |
| `js/cycle.js` | Algoritmo do ciclo (pesos → horas → blocos intercalados) |
| `js/importer.js`, `js/importModal.js` | Planilha: validação, pré-visualização, modelos, prompt de IA |
| `js/session.js` | Temporizador (anel), pausas, finalização |
| `js/pages/*` | Telas: login, concursos, início, edital, ciclo, questões, estatísticas, meta |
| `vendor/` | Preact + htm e SheetJS (incluídos localmente) |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA / offline |
| `servidor.py`, `iniciar.bat` | Servidor local (sem cache, para sempre carregar a versão nova) |
