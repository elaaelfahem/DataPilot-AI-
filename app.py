"""Run the full LangGraph dashboard locally with Python alone."""
from __future__ import annotations

import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from src.agent import analyze

ROOT = Path(__file__).resolve().parent
FILES = {
    '/': ('public/index.html', 'text/html; charset=utf-8'),
    '/style.css': ('public/style.css', 'text/css; charset=utf-8'),
    '/app.js': ('public/app.js', 'text/javascript; charset=utf-8'),
    '/sample.csv': ('data/sales_demo.csv', 'text/csv; charset=utf-8'),
}

class Handler(BaseHTTPRequestHandler):
    def send_payload(self, status, body, content_type):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def json(self, status, payload):
        self.send_payload(status, json.dumps(payload, ensure_ascii=False, allow_nan=False).encode('utf-8'), 'application/json; charset=utf-8')

    def do_GET(self):
        if self.path == '/api/health':
            return self.json(200, {'status': 'ok', 'engine': 'python'})
        if self.path in FILES:
            filename, content_type = FILES[self.path]
            return self.send_payload(200, (ROOT / filename).read_bytes(), content_type)
        return self.json(404, {'error': 'Route introuvable.'})

    def do_POST(self):
        if self.path != '/api/analyze':
            return self.json(404, {'error': 'Route introuvable.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self.json(400, {'error': 'Longueur de requête invalide.'})
        if length < 0 or length > 2_200_000:
            return self.json(413, {'error': 'Fichier trop volumineux.'})
        try:
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError('JSON invalide')
        except (ValueError, UnicodeError):
            return self.json(400, {'error': 'JSON invalide.'})
        try:
            filename = body.get('filename', 'dataset.csv')
            report = analyze(body.get('csv'), filename[:160] if isinstance(filename, str) else 'dataset.csv')
            return self.json(200, report)
        except (ValueError, TypeError, ArithmeticError) as exc:
            return self.json(422, {'error': str(exc)})
        except Exception:
            return self.json(500, {'error': 'Erreur interne du moteur LangGraph.'})

def create_server(port=3000):
    return ThreadingHTTPServer(('127.0.0.1', port), Handler)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=3000)
    args = parser.parse_args()
    try:
        server = create_server(args.port)
    except OSError:
        if not args.port:
            raise
        print(f'Port {args.port} indisponible ; sélection automatique d’un port libre.', flush=True)
        server = create_server(0)
    print(f'DataPilot AI | http://127.0.0.1:{server.server_port} | moteur Python LangGraph', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
