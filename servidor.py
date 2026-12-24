"""Servidor local do Zera Edital: igual ao `python -m http.server`, mas manda
`Cache-Control: no-cache` para o navegador sempre pegar a versão mais nova dos arquivos."""
import http.server
import sys
from functools import partial
from pathlib import Path


class SemCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


class Servidor(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # o padrão (5) recusa conexões quando várias abas carregam juntas


if __name__ == '__main__':
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
    pasta = Path(__file__).resolve().parent
    servidor = Servidor(('127.0.0.1', porta), partial(SemCache, directory=str(pasta)))
    print(f'Zera Edital em http://localhost:{porta}  (Ctrl+C para encerrar)')
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
