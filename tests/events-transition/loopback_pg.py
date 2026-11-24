"""Bound libpq connection for the synthetic transition suite; no DSN or remote host option."""
import ctypes as ct
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess


class DatabaseError(Exception):
    def __init__(self, state, message):
        super().__init__(message)
        self.state = state


class Cluster:
    def __init__(self, directory, binaries, owner):
        self.directory = Path(directory).resolve()
        self.bin = Path(binaries).resolve()
        self.owner = owner
        self.marker = "events_transition_046bb7c519"
        self.directory.mkdir(exist_ok=False)
        self.data = self.directory / "data"
        self.password = secrets.token_urlsafe(36)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.started = False
        if os.name == "nt":
            self.dll_directory = os.add_dll_directory(str(self.bin))
            self.lib = ct.CDLL(str(self.bin / "libpq.dll"))
        else:
            import ctypes.util
            self.lib = ct.CDLL(ctypes.util.find_library("pq") or "libpq.so.5")
        for name, result, args in [
            ("PQconnectdb", ct.c_void_p, [ct.c_char_p]), ("PQstatus", ct.c_int, [ct.c_void_p]),
            ("PQexec", ct.c_void_p, [ct.c_void_p, ct.c_char_p]), ("PQresultStatus", ct.c_int, [ct.c_void_p]),
            ("PQresultErrorField", ct.c_char_p, [ct.c_void_p, ct.c_int]), ("PQclear", None, [ct.c_void_p]),
            ("PQntuples", ct.c_int, [ct.c_void_p]), ("PQnfields", ct.c_int, [ct.c_void_p]),
            ("PQgetisnull", ct.c_int, [ct.c_void_p, ct.c_int, ct.c_int]),
            ("PQgetvalue", ct.c_char_p, [ct.c_void_p, ct.c_int, ct.c_int]), ("PQfinish", None, [ct.c_void_p]),
        ]:
            fn = getattr(self.lib, name)
            fn.restype, fn.argtypes = result, args

    def cli(self, binary, *args):
        return subprocess.run([str(self.bin / (binary + (".exe" if os.name == "nt" else ""))), *map(str, args)],
                              cwd=self.directory, capture_output=True, check=True)

    def __enter__(self):
        version = self.cli("postgres", "--version").stdout.decode().strip()
        if not re.search(r"\b17\.6$", version):
            raise ValueError("This rehearsal requires the 17.6 server binary")
        password_file = self.directory / "initpw"
        fd = os.open(password_file, os.O_WRONLY | os.O_EXCL | os.O_CREAT, 0o600)
        with os.fdopen(fd, "wb") as file:
            file.write((self.password + "\n").encode("ascii"))
        try:
            self.cli("initdb", "-D", self.data, "-U", self.owner, "--pwfile", password_file, "--auth=scram-sha-256", "--locale=C", "-E", "UTF8")
        finally:
            password_file.unlink(missing_ok=True)
        options = (f"-p {self.port} -h 127.0.0.1 -c cluster_name={self.marker} "
                   "-c shared_buffers=24MB -c max_connections=20 -c TimeZone=UTC -c log_min_messages=warning")
        # A Windows postmaster may inherit pg_ctl's pipe handles for its entire lifetime.
        # The server has a private log, so never wait on an inherited capture pipe.
        ctl = self.bin / ("pg_ctl.exe" if os.name == "nt" else "pg_ctl")
        subprocess.run([str(ctl), "-D", str(self.data), "-o", options, "-l", str(self.directory / "postgres.log"),
                        "-w", "-t", "40", "start"], cwd=self.directory, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, check=True)
        self.started = True
        return self

    def __exit__(self, *_):
        if self.started:
            lines = (self.data / "postmaster.pid").read_text().splitlines()
            if Path(lines[1]).resolve() != self.data.resolve() or int(lines[3]) != self.port:
                raise RuntimeError("Refusing to stop an unrecognized cluster")
            self.cli("pg_ctl", "-D", self.data, "-m", "fast", "-w", "stop")
            if (self.data / "postmaster.pid").exists():
                raise RuntimeError("Cluster stop was not verified")
            self.started = False

    def connect(self, db, role=None):
        return Connection(self, db, role or self.owner)


class Connection:
    def __init__(self, cluster, database, role):
        if database != "postgres" and not re.fullmatch(r"ev15_[a-z0-9_]+", database):
            raise ValueError("Unrecognized synthetic database")
        if role not in {"postgres", "supabase_admin"}:
            raise ValueError("Unrecognized synthetic administrative identity")
        self.lib = cluster.lib
        connection = (f"hostaddr=127.0.0.1 port={cluster.port} dbname={database} user={role} "
                      f"password={cluster.password} sslmode=disable connect_timeout=4 client_encoding=UTF8")
        self.conn = self.lib.PQconnectdb(connection.encode())
        if not self.conn or self.lib.PQstatus(self.conn) != 0:
            self.close()
            raise RuntimeError("Loopback rehearsal connection failed")
        actual = self.query("SELECT current_setting('cluster_name'),current_setting('server_version_num'),host(inet_server_addr())")
        if actual != [[cluster.marker, "170006", "127.0.0.1"]]:
            self.close()
            raise RuntimeError("Unexpected rehearsal server")
        self.query("SET client_min_messages=warning")

    def query(self, sql):
        data = sql.encode("utf8") if isinstance(sql, str) else sql
        if b"\0" in data:
            raise ValueError("Unexpected NUL in SQL")
        result = self.lib.PQexec(self.conn, data)
        if not result:
            raise RuntimeError("Missing PQresult")
        try:
            if self.lib.PQresultStatus(result) not in {1, 2}:
                # Never capture SQL detail, row data or callback bodies.
                def field(key):
                    return (self.lib.PQresultErrorField(result, ord(key)) or b"").decode("utf8", "replace")
                raise DatabaseError(field("C"), field("M"))
            return [[None if self.lib.PQgetisnull(result, i, j) else self.lib.PQgetvalue(result, i, j).decode("utf8")
                     for j in range(self.lib.PQnfields(result))] for i in range(self.lib.PQntuples(result))]
        finally:
            self.lib.PQclear(result)

    def close(self):
        if self.conn:
            self.lib.PQfinish(self.conn)
            self.conn = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


def digest(data):
    return sha256(data).hexdigest()


def row_json(db, query):
    return json.loads(db.query("SELECT row_to_json(x) FROM (" + query.strip().removesuffix(";") + ") x")[0][0])
