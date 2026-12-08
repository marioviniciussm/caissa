# Abre a Caíssa no próprio PC, em "modo local" (sem login, dados só no navegador).
# Serve só pra testar antes de publicar. Quem usa a Caíssa não precisa disso.
import functools, http.server, mimetypes, os, webbrowser

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/manifest+json", ".webmanifest")
PASTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")


class Servidor(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        caminho = self.path.split("?")[0]
        # Os mesmos cabeçalhos do firebase.json: deixam o Stockfish usar vários núcleos
        if caminho in ("/", "/index.html") or caminho.startswith("/lib/stockfish"):
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print("Caíssa em modo local: http://127.0.0.1:5055  (feche esta janela pra parar)")
    webbrowser.open("http://127.0.0.1:5055")
    http.server.ThreadingHTTPServer(("127.0.0.1", 5055), functools.partial(Servidor, directory=PASTA)).serve_forever()
