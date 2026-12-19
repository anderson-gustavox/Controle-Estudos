@echo off
REM Inicia o Zera Edital em http://localhost:5173 (precisa do Python instalado).
cd /d "%~dp0"
echo.
echo  Zera Edital rodando em http://localhost:5173
echo  Feche esta janela para encerrar.
echo.
start "" http://localhost:5173
python -m http.server 5173 --bind 127.0.0.1
