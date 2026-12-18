import hashlib
import json
import os
import sqlite3
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "duck.db")
HOST = "127.0.0.1"
PORT = 20241


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT UNIQUE NOT NULL,
              display_name TEXT NOT NULL,
              email TEXT UNIQUE,
              avatar TEXT NOT NULL DEFAULT '🕹️',
              role TEXT NOT NULL DEFAULT 'Membro',
              bio TEXT DEFAULT '',
              password_hash TEXT NOT NULL,
              created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS posts (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER NOT NULL,
              category TEXT NOT NULL,
              era TEXT NOT NULL,
              content TEXT NOT NULL,
              likes INTEGER NOT NULL DEFAULT 0,
              created_at TEXT DEFAULT CURRENT_TIMESTAMP,
              FOREIGN KEY (user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS post_likes (
              user_id INTEGER NOT NULL,
              post_id INTEGER NOT NULL,
              PRIMARY KEY (user_id, post_id),
              FOREIGN KEY (user_id) REFERENCES users(id),
              FOREIGN KEY (post_id) REFERENCES posts(id)
            );
            """
        )

        # Garante a coluna email se o duck.db for antigo
        cols = [row["name"] for row in conn.execute("PRAGMA table_info(users);").fetchall()]
        if "email" not in cols:
            conn.execute("ALTER TABLE users ADD COLUMN email TEXT;")
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);")

        # Cria uma conta demo se ainda não existir
        demo = conn.execute("SELECT id FROM users WHERE email = 'demo@duck.local' OR username = 'demo_user';").fetchone()
        if not demo:
            conn.execute(
                """
                INSERT INTO users (username, display_name, email, avatar, role, bio, password_hash)
                VALUES ('demo_user', 'Visitante Demo', 'demo@duck.local', '🦆', 'Demo', 'Conta de teste do Duck.', ?);
                """,
                (hash_password("demo123"),),
            )

        conn.commit()
    finally:
        conn.close()


class DuckHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {}

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/posts":
            self.handle_get_posts(parse_qs(parsed.query))
            return

        if path == "/":
            self.path = "/index.html"

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/register":
            self.handle_register()
            return
        if path == "/api/login":
            self.handle_login()
            return
        if path == "/api/posts":
            self.handle_create_post()
            return
        if path.startswith("/api/posts/") and path.endswith("/like"):
            parts = path.split("/")
            if len(parts) == 5 and parts[3].isdigit():
                self.handle_toggle_like(int(parts[3]))
                return

        self.send_json({"error": "Rota não encontrada."}, 404)

    def handle_get_posts(self, query_params):
        category = (query_params.get("category", ["all"])[0] or "all").strip()
        q = (query_params.get("q", [""])[0] or "").strip().lower()

        sql = """
            SELECT
                p.id, p.category, p.era, p.content, p.likes, p.created_at,
                u.username, u.display_name, u.avatar
            FROM posts p
            JOIN users u ON u.id = p.user_id
        """
        conditions = []
        params = []

        if category and category != "all":
            conditions.append("p.category = ?")
            params.append(category)

        if q:
            conditions.append("(LOWER(p.content) LIKE ? OR LOWER(u.display_name) LIKE ? OR LOWER(u.username) LIKE ? OR LOWER(p.era) LIKE ?)")
            like_q = f"%{q}%"
            params.extend([like_q, like_q, like_q, like_q])

        if conditions:
            sql += " WHERE " + " AND ".join(conditions)

        sql += " ORDER BY p.id DESC;"

        conn = get_db()
        try:
            rows = conn.execute(sql, params).fetchall()
            posts = [dict(row) for row in rows]
            self.send_json({"posts": posts}, 200)
        finally:
            conn.close()

    def handle_register(self):
        data = self.read_json_body()
        display_name = str(data.get("display_name", "")).strip()
        username = str(data.get("username", "")).strip().lower()
        email = str(data.get("email", "")).strip().lower()
        password = str(data.get("password", ""))

        if not display_name or not username or not email or len(password) < 4:
            self.send_json({"error": "Preencha nome, usuário, e-mail e senha (mín. 4 caracteres)."}, 400)
            return

        conn = get_db()
        try:
            exists = conn.execute(
                "SELECT id FROM users WHERE email = ? OR username = ?;",
                (email, username),
            ).fetchone()
            if exists:
                self.send_json({"error": "E-mail ou usuário já cadastrado."}, 409)
                return

            cur = conn.execute(
                """
                INSERT INTO users (username, display_name, email, avatar, role, bio, password_hash)
                VALUES (?, ?, ?, '🕹️', 'Membro', 'Novo membro no Duck.', ?);
                """,
                (username, display_name, email, hash_password(password)),
            )
            conn.commit()
            user = conn.execute(
                "SELECT id, username, display_name, email, avatar, role, bio FROM users WHERE id = ?;",
                (cur.lastrowid,),
            ).fetchone()
            self.send_json({"user": dict(user)}, 201)
        finally:
            conn.close()

    def handle_login(self):
        data = self.read_json_body()
        email = str(data.get("email", "")).strip().lower()
        password = str(data.get("password", ""))

        if not email or not password:
            self.send_json({"error": "Informe e-mail e senha."}, 400)
            return

        conn = get_db()
        try:
            user = conn.execute(
                """
                SELECT id, username, display_name, email, avatar, role, bio, password_hash
                FROM users
                WHERE email = ?;
                """,
                (email,),
            ).fetchone()
            if not user or user["password_hash"] != hash_password(password):
                self.send_json({"error": "E-mail ou senha inválidos."}, 401)
                return

            user_dict = dict(user)
            user_dict.pop("password_hash", None)
            self.send_json({"user": user_dict}, 200)
        finally:
            conn.close()

    def handle_create_post(self):
        data = self.read_json_body()
        username = str(data.get("username", "")).strip().lower()
        category = str(data.get("category", "games")).strip()
        era = str(data.get("era", "Rumo a 2030 • Gen Z")).strip()
        content = str(data.get("content", "")).strip()

        if not username or not content:
            self.send_json({"error": "Usuário e conteúdo são obrigatórios."}, 400)
            return

        conn = get_db()
        try:
            user = conn.execute("SELECT id FROM users WHERE username = ?;", (username,)).fetchone()
            if not user:
                self.send_json({"error": "Usuário não encontrado."}, 404)
                return

            cur = conn.execute(
                "INSERT INTO posts (user_id, category, era, content, likes) VALUES (?, ?, ?, ?, 0);",
                (user["id"], category, era, content),
            )
            conn.commit()
            self.send_json({"id": cur.lastrowid, "ok": True}, 201)
        finally:
            conn.close()

    def handle_toggle_like(self, post_id: int):
        data = self.read_json_body()
        username = str(data.get("username", "demo_user")).strip().lower()

        conn = get_db()
        try:
            user = conn.execute("SELECT id FROM users WHERE username = ?;", (username,)).fetchone()
            if not user:
                self.send_json({"error": "Usuário não encontrado."}, 404)
                return

            existing = conn.execute(
                "SELECT 1 FROM post_likes WHERE user_id = ? AND post_id = ?;",
                (user["id"], post_id),
            ).fetchone()
            if existing:
                conn.execute("DELETE FROM post_likes WHERE user_id = ? AND post_id = ?;", (user["id"], post_id))
                conn.execute("UPDATE posts SET likes = MAX(0, likes - 1) WHERE id = ?;", (post_id,))
                liked = False
            else:
                conn.execute("INSERT INTO post_likes (user_id, post_id) VALUES (?, ?);", (user["id"], post_id))
                conn.execute("UPDATE posts SET likes = likes + 1 WHERE id = ?;", (post_id,))
                liked = True

            conn.commit()
            self.send_json({"liked": liked}, 200)
        finally:
            conn.close()


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), DuckHandler)
    print(f"Duck rodando em http://127.0.0.1:{PORT}")
    server.serve_forever()