"""More MonARCH engine add-ons (loaded by monarch_addons.py).

  arcade        Godot games built for the browser and played in the dashboard;
                a bug list per game (sent to the AI only when you say so) and
                a high-score board for the games that send scores
  gallery       every sprite, sheet and 3D model of your games
  share         a zip of a game for a friend (Linux and Windows)
  ideas         the local AI suggests small games to make
  notes         shared notes and to-dos
  files         browse, download and upload a few folders of the home folder
  sites         checks websites every few minutes
  AI report     tokens and speed per day, and how long each AI job took
  briefing      what happened overnight and what needs you

Heavy work (builds, previews, the AI) runs one at a time on background
threads at low priority; web requests only read what is already there.
"""
import base64, hashlib, hmac, io, json, os, re, select, shutil, socket, subprocess, threading, time, uuid, zipfile, gzip
import urllib.error, urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote
import monarch_addons as A

L = threading.RLock()
HERE = Path(__file__).resolve().parent
ARC = A.DATA / "arcade"
SHARE = A.DATA / "share"
THUMBS = A.DATA / "gallery"
NICE = ["nice", "-n", "15", "ionice", "-c3"]


def init():
    for d in (ARC / "src", ARC / "web", ARC / "engine", SHARE, THUMBS):
        d.mkdir(parents=True, exist_ok=True)
    META.update(A._jload(METAF, {})); SCORES.update(A._jload(SCOREF, {})); BUGS.update(A._jload(BUGF, {}))
    NOTES[:] = A._jload(NOTEF, []); SITES.update(A._jload(SITEF, {})); AIDAYS.update(A._jload(AIF, {}))


def start():
    for f in (build_loop, thumb_loop, site_loop, ai_sample_loop, briefing_loop):
        threading.Thread(target=_forever, args=(f,), daemon=True).start()


def _forever(f):
    """Keep a background loop alive: an error is reported, then it starts again."""
    while True:
        try:
            f()
        except Exception as e:
            A.ev("dashboard", f"{f.__name__}: {e}", "error")
        time.sleep(30)


# ── Godot templates: only the files needed, straight out of the big archive ─
class _HttpFile(io.RawIOBase):
    def __init__(self, url):
        r = self._get(url, 0, 0); self.url = r.url
        self.size = int(r.headers["Content-Range"].split("/")[1]); self.pos = 0

    @staticmethod
    def _get(url, a, b):
        for i in range(4):
            try:
                return urllib.request.urlopen(urllib.request.Request(url, headers={"Range": f"bytes={a}-{b}", "User-Agent": "monarch"}), timeout=60)
            except Exception:
                if i == 3:
                    raise
                time.sleep(2 + 3 * i)

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos

    def seek(self, o, w=0):
        self.pos = o if w == 0 else self.pos + o if w == 1 else self.size + o
        return self.pos

    def readinto(self, b):
        if self.pos >= self.size:
            return 0
        d = self._get(self.url, self.pos, min(self.size, self.pos + len(b)) - 1).read()
        b[:len(d)] = d; self.pos += len(d)
        return len(d)


def template(name):
    """One export template of the installed Godot, fetched once if missing."""
    d, ver, kind = A.templates_dir()
    if not ver:
        raise RuntimeError("Godot is not installed")
    p = d / name
    if p.exists():
        return p
    A.ev("arcade", f"downloading Godot's {name} once")
    url = f"https://github.com/godotengine/godot/releases/download/{ver}-{kind}/Godot_v{ver}-{kind}_export_templates.tpz"
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / (name + ".part")
    with zipfile.ZipFile(io.BufferedReader(_HttpFile(url), 1 << 20)) as z, z.open("templates/" + name) as src, tmp.open("wb") as dst:
        shutil.copyfileobj(src, dst, 1 << 20)      # zipfile checks the CRC at the end
    if not name.endswith(".zip"):
        tmp.chmod(0o755)
    tmp.replace(p)
    return p


# ── the games: ~/Games, and any other Godot project of yours ─────────────
META, METAF = {}, A.STATE / "arcade.json"       # gid -> last build
_SRC = {"t": 0, "v": {}}
_SIG = {}


def sources():
    with L:
        if time.time() - _SRC["t"] < 20:
            return _SRC["v"]
        out = {}

        def add(d, kind):
            gid = A.slug(d.name, 24) + "-" + hashlib.sha1(str(d).encode()).hexdigest()[:6]
            out[gid] = {"id": gid, "name": d.name, "dir": d, "kind": kind,
                        "path": "~/" + str(d.relative_to(A.HOME)) if str(d).startswith(str(A.HOME) + "/") else str(d)}
        if A.GAMES_DIR.is_dir():
            for d in sorted(A.GAMES_DIR.iterdir()):
                if (d / "project.godot").exists():
                    add(d, A._game_kind(d))
        for p in A.G["projects"]():
            d = Path(os.path.expanduser(p))
            if (d / "project.godot").exists() and d.parent != A.GAMES_DIR:
                add(d, "")
        _SRC.update(t=time.time(), v=out)
        return out


def _src(gid):
    s = sources().get(gid)
    if not s:
        _SRC["t"] = 0; s = sources().get(gid)
    if not s:
        raise ValueError("no such game")
    return s


SKIPDIR = {".git", ".godot", "node_modules", "android", "build", "builds"}


def _sig(d, fresh=False):
    """Changes when any file of the game does (names, sizes, times)."""
    k = str(d); c = _SIG.get(k)
    if c and not fresh and time.time() - c[0] < 30:
        return c[1]
    h = hashlib.sha1(); n = 0
    for root, dirs, files in os.walk(d):
        dirs[:] = sorted(x for x in dirs if x not in SKIPDIR)
        for f in sorted(files):
            if f == "export_presets.cfg" or f.endswith(".import"):
                continue
            try:
                st = os.stat(os.path.join(root, f))
            except OSError:
                continue
            h.update(f"{os.path.relpath(os.path.join(root, f), d)}|{st.st_size}|{st.st_mtime_ns}\n".encode()); n += 1
            if n > 40000:
                break
    _SIG[k] = (time.time(), h.hexdigest()[:12])
    return _SIG[k][1]


def _save(p, obj):
    with L:
        A._jsave(p, obj)


# ── builds: one queue, one at a time ─────────────────────────────────────
Q = []                     # (what, gid, tell)
NOW = {"what": "", "gid": "", "since": 0}
WAKE = threading.Event()


def enqueue(what, gid, tell=False):
    with L:
        if (NOW["what"], NOW["gid"]) != (what, gid) and not any(q[:2] == (what, gid) for q in Q):
            Q.append((what, gid, tell))
    WAKE.set()
    return {"ok": True, "queued": True}


def build_loop():
    while True:
        with L:
            job = Q.pop(0) if Q else None
            NOW.update(what=job[0] if job else "", gid=job[1] if job else "", since=time.time())
        if not job:
            WAKE.wait(60); WAKE.clear(); continue
        what, gid, tell = job
        try:
            for _ in range(720):          # never two Godot exports at once
                if not A.GBUILD["running"]:
                    break
                time.sleep(5)
            (arcade_build if what == "web" else share_build)(gid, tell)
        except Exception as e:
            A.ev("arcade", f"{gid}: {e}", "error")
        finally:
            with L:
                NOW.update(what="", gid="")


def _copy(s):
    src = ARC / "src" / s["id"]; src.mkdir(parents=True, exist_ok=True)
    c, o = A._run(["rsync", "-a", "--delete", "--exclude", ".git", "--exclude", "/.godot", "--exclude", "/export_presets.cfg",
                   str(s["dir"]) + "/", str(src) + "/"], timeout=900)
    if c:
        raise RuntimeError("could not copy the game: " + o[-300:])
    return src


def _export(src, preset, out):
    A._run([*NICE, "godot", "--headless", "--path", str(src), "--import"], timeout=1800)
    c, o = A._run([*NICE, "godot", "--headless", "--path", str(src), "--export-release", preset, str(out)], timeout=1800)
    errs = [x.strip() for x in o.splitlines() if re.search(r"SCRIPT ERROR|Parse Error|^ERROR", x)]
    if c or not out.exists():
        raise RuntimeError((errs[0] if errs else (o.strip().splitlines() or ["the export failed"])[-1])[:400])
    return o


WEB_OPTS = '''custom_template/release="{tpl}"
variant/extensions_support=false
variant/thread_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/export_icon=false
html/custom_html_shell=""
html/head_include="<script src=\\"../../../engine/arcade.js\\"></script>"
html/canvas_resize_policy=2
html/focus_canvas_on_start=true
html/experimental_virtual_keyboard=true
progressive_web_app/enabled=false'''


GKEYS = {4194305: "ESCAPE", 4194306: "TAB", 4194308: "BACKSPACE", 4194309: "ENTER", 4194311: "INSERT", 4194312: "DELETE", 4194317: "HOME",
         4194318: "END", 4194319: "LEFT", 4194320: "UP", 4194321: "RIGHT", 4194322: "DOWN", 4194323: "PAGEUP", 4194324: "PAGEDOWN",
         4194325: "SHIFT", 4194326: "CTRL", 4194328: "ALT", **{4194332 + i: f"F{i + 1}" for i in range(12)},
         39: "APOSTROPHE", 44: "COMMA", 45: "MINUS", 46: "PERIOD", 47: "SLASH", 59: "SEMICOLON", 61: "EQUAL", 91: "BRACKETLEFT",
         92: "BACKSLASH", 93: "BRACKETRIGHT", 96: "QUOTELEFT", 32: "SPACE"}
GBUTTONS = {1: "left", 2: "right", 4: "WHEEL_UP", 5: "WHEEL_DOWN"}


def game_controls(src):
    """The keys and mouse buttons a game listens to (its input map and its scripts),
    so the phone's touch controls can offer exactly those."""
    keys, mouse = {}, set()

    def button(n):
        b = GBUTTONS.get(n)
        if b in ("left", "right"):
            mouse.add(b)
        elif b:
            keys.setdefault(b, "")
    cfg = (src / "project.godot").read_text(errors="replace")
    m = re.search(r"^\[input\]\n(.*?)(?=^\[|\Z)", cfg, re.S | re.M)
    for name, body in re.findall(r"^([^\s=]+)=\{(.*?)^\}", m.group(1) if m else "", re.S | re.M):
        name = name.strip('"')
        for ev in re.findall(r"Object\(InputEventKey,(.*?)\)", body, re.S):
            n = 0
            for f in ("physical_keycode", "keycode"):
                x = re.search(rf'"{f}":(\d+)', ev); n = n or int(x.group(1) if x else 0)
            k = GKEYS.get(n) or (chr(n) if 48 <= n <= 57 or 65 <= n <= 90 else "")
            if k and (not keys.get(k)):
                keys[k] = "" if name.startswith("ui_") else name.replace("_", " ")[:16]
        for n in re.findall(r'Object\(InputEventMouseButton,.*?"button_index":(\d+)', body, re.S):
            button(int(n))
    for f in sorted(src.rglob("*.gd")):
        rel = f.relative_to(src).parts
        if rel[0] in (".godot", "addons", "tests", "test") or any(p.startswith(".") for p in rel):
            continue
        for line in f.read_text(errors="replace").splitlines():
            line = line.split("#")[0]
            if "MOUSE_MODE_CAPTURED" in line or "MOUSE_MODE_CONFINED_HIDDEN" in line:
                mouse.add("look")
            for b, n in (("LEFT", 1), ("RIGHT", 2), ("WHEEL_UP", 4), ("WHEEL_DOWN", 5)):
                if "MOUSE_BUTTON_" + b in line:
                    button(n)
            ks = [k for k in re.findall(r"\bKEY_([A-Z0-9]+)\b", line) if k in GKEYS.values() or re.fullmatch(r"[A-Z0-9]", k)]
            if len(ks) == 2 and all(k.isdigit() for k in ks) and ">" in line and "<" in line:    # KEY_1 to KEY_7
                ks = [str(i) for i in range(int(min(ks)), int(max(ks)) + 1)]
            c = re.match(r"\s*const\s+(\w+?)(?:_TOGGLE)?(?:_KEY)?\s*(?::\s*\w+\s*)?:?=\s*KEY_", line)
            for k in ks:
                if not keys.get(k):
                    keys[k] = c.group(1).lower().replace("_", " ")[:16] if c else ""
    if re.search(r"InputEventMouseButton\b", "".join(f.read_text(errors="replace") for f in src.rglob("*.gd") if ".godot" not in f.parts)):
        mouse.add("left")
    order = sorted(keys, key=lambda k: (not keys[k], not k.isdigit(), k))
    return {"keys": [[k, keys[k]] for k in order], "mouse": sorted(mouse)}


def arcade_build(gid, tell=False):
    s = _src(gid); t0 = time.time()
    m = META.setdefault(gid, {})
    sig = _sig(s["dir"], True)
    try:
        src = _copy(s)
        tpl = template("web_nothreads_release.zip")
        (src / "export_presets.cfg").write_text(A.PRESET.format(n=0, name="MonARCH Web", platform="Web", path="", opts=WEB_OPTS.format(tpl=tpl)))
        tmp = ARC / "web" / gid / ("." + uuid.uuid4().hex[:8]); tmp.mkdir(parents=True)
        try:
            _export(src, "MonARCH Web", tmp / "index.html")
            if not (tmp / "index.pck").exists():
                raise RuntimeError("the export made no game data")
            _split_engine(tmp)
            try:
                uses = json.dumps(game_controls(src)).replace("<", "\\u003c")
                p = tmp / "index.html"; h = p.read_text()
                p.write_text(h.replace("<script src=\"../../../engine/arcade.js\">", f"<script>window.monarchKeys={uses}</script><script src=\"../../../engine/arcade.js\">", 1))
            except Exception as e:                # then the pad offers its usual keys
                A.ev("arcade", f"{s['name']}: could not read its controls: {e}", "warning")
            build = f"{int(t0)}-{sig}"
            final = ARC / "web" / gid / build
            shutil.rmtree(final, ignore_errors=True); tmp.replace(final)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        old = m.get("build")
        host = next((f"res://{f.relative_to(src)}" for f in sorted(src.rglob("arcade_host.gd")) if ".godot" not in f.parts), "")
        scores = any(b"monarchScore" in f.read_bytes() for f in src.rglob("*.gd") if ".godot" not in f.parts)
        with L:
            m.update(build=build, sig=sig, t=time.time(), secs=round(time.time() - t0), size=(final / "index.pck").stat().st_size,
                     scores=scores, error="", hosts={k: v for k, v in {**(m.get("hosts") or {}), build: host}.items() if v and k in (build, old)})
        for d in (ARC / "web" / gid).iterdir():      # keep the one before for people still playing it
            if d.is_dir() and d.name not in (build, old):
                shutil.rmtree(d, ignore_errors=True)
        if tell:
            A.notify("arcade", f"{s['name']} is ready to play", "▶ in the games card")
        else:
            A.ev("arcade", f"{s['name']} built for the arcade in {m['secs']} s")
    except Exception as e:
        with L:
            m.update(error=str(e)[:600], error_sig=sig, error_t=time.time())
        A.notify("arcade", f"{s['name']}: arcade build failed", str(e)[:200], "error")
    _save(METAF, META)


def _split_engine(out):
    """Godot's own files are the same for every game: keep one compressed copy,
    so a phone downloads the engine once, not once per game and build."""
    wasm = (out / "index.wasm").read_bytes()
    ver = hashlib.sha256(wasm).hexdigest()[:12]
    eng = ARC / "engine" / ver
    if not (eng / "ok").exists():
        eng.mkdir(parents=True, exist_ok=True)
        for f in out.iterdir():
            if f.suffix in (".wasm", ".js"):
                data = f.read_bytes(); name = "godot" + f.name[len("index"):]
                (eng / name).write_bytes(data); (eng / (name + ".gz")).write_bytes(gzip.compress(data, 9))
        (eng / "ok").write_text("")
    for f in list(out.iterdir()):
        if f.suffix in (".wasm", ".js"):
            f.unlink()
    p = out / "index.html"; h = p.read_text()
    base = f"../../../engine/{ver}/godot"
    m = re.search(r"const GODOT_CONFIG = (\{.*?\});", h)
    if not m:
        raise RuntimeError("this Godot version's web page is not understood")
    cfg = json.loads(m.group(1))
    cfg["executable"] = base; cfg["mainPack"] = "index.pck"; cfg["ensureCrossOriginIsolationHeaders"] = False
    cfg["fileSizes"] = {"index.pck": (out / "index.pck").stat().st_size, base + ".wasm": len(wasm)}
    h = h[:m.start(1)] + json.dumps(cfg) + h[m.end(1):]
    h = h.replace('src="index.js"', f'src="{base}.js"')
    p.write_text(h)


def _play_sig(gid, build):
    return hmac.new(A.G["TOKEN"].encode(), f"play/{gid}/{build}".encode(), hashlib.sha256).hexdigest()[:32]


def arcade_list():
    out = []
    for gid, s in sources().items():
        m = META.get(gid, {}); b = m.get("build")
        if b and not (ARC / "web" / gid / b / "index.html").exists():
            b = None
        with L:
            queued = any(q[:2] == ("web", gid) for q in Q); shq = any(q[:2] == ("share", gid) for q in Q)
        sig = _sig(s["dir"]); bugs = bugs_list(gid)
        z = SHARE / f"{gid}.zip"
        out.append({"id": gid, "name": s["name"], "kind": s["kind"], "path": s["path"],
                    "url": f"/play/{gid}/{b}/{_play_sig(gid, b)}/index.html" if b else "",
                    "built": m.get("t"), "size": m.get("size"), "stale": bool(b) and m.get("sig") != sig,
                    "error": m.get("error", "") if m.get("error_sig") == sig else "",
                    "building": "now" if (NOW["what"], NOW["gid"]) == ("web", gid) else "queued" if queued else "",
                    "since": NOW["since"] if NOW["gid"] == gid else None,
                    "bugs": {k: sum(1 for x in bugs if x["state"] == k) for k in ("open", "sent", "done")},
                    "scores": SCORES.get(gid, [])[:10] if (m.get("scores") or SCORES.get(gid)) else None,
                    "share": {"building": "now" if (NOW["what"], NOW["gid"]) == ("share", gid) else "queued" if shq else "",
                              "t": z.stat().st_mtime if z.exists() else None, "size": z.stat().st_size if z.exists() else 0,
                              "stale": z.exists() and m.get("share_sig") != sig, "error": m.get("share_error", "")}})
    return {"games": out}


# ── multiplayer: a game that brings arcade_host.gd gets a match server ───
# A browser game can only join a match. So when a page of a build connects, that
# build's own res://…/arcade_host.gd is started (headless, on 127.0.0.1) and the
# page's WebSocket is passed on to it. The script gets "-- --port N" and quits by
# itself when everyone has left. Everyone playing the same build meets there.
HOSTS, HOSTL = {}, threading.Lock()        # (gid, build) -> (process, port)
MAX_HOSTS = 3


def _match_host(gid, build):
    with HOSTL:
        for k in [k for k, (p, _) in HOSTS.items() if p.poll() is not None]:
            del HOSTS[k]
        if (gid, build) in HOSTS:
            return HOSTS[gid, build]
        d = ARC / "web" / gid / build
        script = (META.get(gid, {}).get("hosts") or {}).get(build)
        if not script or not (d / "index.pck").is_file():
            raise ValueError("this game has no match server")
        if len(HOSTS) >= MAX_HOSTS:
            raise ValueError("too many matches are running")
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
        with (ARC / "web" / gid / "host.log").open("w") as log:
            p = subprocess.Popen(["godot", "--headless", "--main-pack", str(d / "index.pck"), "--script", script, "--", "--port", str(port)],
                                 cwd=d, env=A.ENV, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        threading.Thread(target=p.wait, daemon=True).start()
        HOSTS[gid, build] = (p, port)
        A.ev("arcade", f"{gid}: match server started")
        return p, port


def _match_tunnel(h, gid, build):
    h.close_connection = True
    try:
        proc, port = _match_host(gid, build)
    except (ValueError, OSError) as e:
        return h.send(404, {"error": str(e)})
    up = None
    for _ in range(100):                       # it needs a second or two to start
        try:
            up = socket.create_connection(("127.0.0.1", port), timeout=5); break
        except OSError:
            if proc.poll() is not None:
                break
            time.sleep(0.2)
    if not up:
        A.ev("arcade", f"{gid}: the match server did not start (see arcade/web/{gid}/host.log)", "error")
        return h.send(502, {"error": "the match server did not start"})
    down = h.connection
    with up:
        for s in (up, down):
            s.settimeout(30); s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        keep = ("host", "upgrade", "connection", "origin")
        head = ["GET / HTTP/1.1"] + [f"{k}: {v}" for k, v in h.headers.items() if k.lower() in keep or k.lower().startswith("sec-websocket-")]
        try:
            up.sendall(("\r\n".join(head) + "\r\n\r\n").encode("latin-1"))
            while True:
                ready = select.select([up, down], [], [], 120)[0]
                if not ready:                  # a live match talks many times a second
                    return
                for s in ready:
                    data = s.recv(1 << 16)
                    if not data:
                        return
                    (down if s is up else up).sendall(data)
        except OSError:
            return


PLAY_MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".wasm": "application/wasm", ".pck": "application/octet-stream",
             ".png": "image/png", ".gz": "application/gzip"}


def play(h, path):
    """/play/… : a game's files for the player frame. No token here (a game must
    never see it): the address itself is signed, for one build of one game.
    The page is sandboxed, so a game cannot reach the dashboard or its storage."""
    m = re.fullmatch(r"/play/([a-z0-9-]+)/(\d+-[0-9a-f]{12})/([0-9a-f]{32})/net", path)
    if m:
        if not hmac.compare_digest(m.group(3), _play_sig(m.group(1), m.group(2))) or h.headers.get("Upgrade", "").lower() != "websocket":
            return h.send(404, {"error": "not a match address"})
        return _match_tunnel(h, m.group(1), m.group(2))
    p = None; cache = "private, max-age=31536000, immutable"
    m = re.fullmatch(r"/play/engine/([0-9a-f]{12})/(godot[a-z.]*\.(?:js|wasm))", path)
    if path == "/play/engine/arcade.js":
        p = HERE / "arcade.js"; cache = "no-cache"
    elif m:
        p = ARC / "engine" / m.group(1) / m.group(2)
    else:
        m = re.fullmatch(r"/play/([a-z0-9-]+)/(\d+-[0-9a-f]{12})/([0-9a-f]{32})/([A-Za-z0-9_.-]+)", path)
        if m and hmac.compare_digest(m.group(3), _play_sig(m.group(1), m.group(2))) and not m.group(4).startswith("."):
            p = ARC / "web" / m.group(1) / m.group(2) / m.group(4)
    if not p or not p.is_file():
        return h.send(404, {"error": "this build is gone: reload the dashboard"})
    gz = p.with_name(p.name + ".gz")
    packed = gz.is_file() and "gzip" in h.headers.get("Accept-Encoding", "")
    f = gz if packed else p
    h.send_response(200)
    h.send_header("Content-Type", PLAY_MIME.get(p.suffix, "application/octet-stream"))
    h.send_header("Content-Length", str(f.stat().st_size))
    if gz.is_file():
        h.send_header("Vary", "Accept-Encoding")
    if packed:
        h.send_header("Content-Encoding", "gzip")
    h.send_header("Cache-Control", cache); h.send_header("Access-Control-Allow-Origin", "*")
    h.send_header("X-Content-Type-Options", "nosniff"); h.send_header("Referrer-Policy", "no-referrer")
    if p.suffix == ".html":
        h.send_header("Content-Security-Policy", "sandbox allow-scripts allow-pointer-lock")
    h.end_headers()
    with f.open("rb") as fh:
        shutil.copyfileobj(fh, h.wfile, 1 << 18)


# ── high scores: only for games that send them ───────────────────────────
SCORES, SCOREF = {}, A.STATE / "scores.json"
SCORE_RULES = """High scores: the arcade in the dashboard keeps the board. When a run ends, call
this once with the final points (it does nothing outside the browser):

    func submit_score(points: int) -> void:
        if OS.has_feature("web"):
            JavaScriptBridge.eval("window.monarchScore && window.monarchScore(%d)" % points)

Show the player's points while playing and on the game-over screen."""


def score_add(gid, b):
    _src(gid)
    try:
        v = float(b.get("score"))
    except (TypeError, ValueError):
        raise ValueError("score: a number")
    if not abs(v) < 1e12:
        raise ValueError("score: a sensible number")
    e = {"score": int(v) if v == int(v) else round(v, 3), "name": re.sub(r"\s+", " ", str(b.get("name") or "player")).strip()[:24] or "player",
         "on": str(b.get("on") or "")[:12], "t": time.time()}
    with L:
        l = SCORES.setdefault(gid, []); l.append(e); l.sort(key=lambda x: (-x["score"], x["t"])); del l[50:]
        rank = next((i + 1 for i, x in enumerate(l) if x is e), None)
    _save(SCOREF, SCORES)
    return {"ok": True, "rank": rank, "top": SCORES[gid][:10]}


def _run_at(b):
    w = b.get("when") or "now"
    return time.time() if w == "now" else float(w)


def _ai_task(gid, title, prompt, b):
    s = _src(gid)
    kind = s["kind"]
    rules = A.GAME_PROMPT[kind].split("\n\n", 1)[1] if kind in A.GAME_PROMPT else \
        "Follow the project's own style and its AGENTS.md or README if it has one. The project must still load without errors."
    return A.task_save({"kind": "code", "project": str(s["dir"]), "agent": "game-dev", "title": f"{s['name']}: {title}"[:80],
                        "prompt": prompt + "\n\n" + rules, "model": b.get("model") or "fast", "run_at": _run_at(b), "limit_h": 6,
                        "test_cmd": A.LOCAL_BIN + "/monarch-game check ."})


def scores_ask(gid, b):
    return _ai_task(gid, "add high scores", "Add high scores to this Godot game.\n\n" + SCORE_RULES, b)


# ── bug list: collected while playing, sent to the AI by hand ────────────
BUGS, BUGF = {}, A.STATE / "bugs.json"


def bugs_list(gid):
    """A sent bug follows its AI task: done when that worked, open again when not."""
    changed = False
    with L:
        l = BUGS.get(gid, [])
        for x in l:
            if x["state"] != "sent":
                continue
            t = A.TASKS.get(x.get("task"), {}); st = t.get("state"); got = (t.get("last") or {}).get("outcome")
            if st == "done" and got in ("no-changes", "discarded"):
                x.update(state="open", note="the AI changed nothing" if got == "no-changes" else "you threw the AI's work away"); changed = True
            elif st == "done":
                x.update(state="done", note="the AI says it is fixed: play it to check"); changed = True
            elif st in ("failed", "cancelled", None):
                x.update(state="open", note="the AI task " + (st or "was deleted")); changed = True
            elif st == "needs_review":
                x["note"] = "waiting for your review in night shift"
        out = [dict(x) for x in l]
    if changed:
        _save(BUGF, BUGS)
    return out


def bug_add(gid, b):
    _src(gid)
    text = (b.get("text") or "").strip()[:2000]
    if not text:
        raise ValueError("say what is wrong")
    x = {"id": uuid.uuid4().hex[:8], "text": text, "t": time.time(), "state": "open", "build": META.get(gid, {}).get("build", "")}
    with L:
        l = BUGS.setdefault(gid, [])
        if len(l) >= 200:
            raise ValueError("this list is full: clear the fixed ones first")
        l.append(x)
    _save(BUGF, BUGS)
    return x


def bug_action(gid, act, b):
    ids = set(b.get("ids") or [])
    with L:
        l = BUGS.get(gid, [])
        picked = [x for x in l if x["id"] in ids]
    if not picked:
        raise ValueError("pick at least one bug")
    if act == "send":
        picked = [x for x in picked if x["state"] != "sent"]
        if not picked:
            raise ValueError("those are already with the AI")
        lines = "\n".join(f"{i + 1}. {x['text']}" for i, x in enumerate(picked))
        t = _ai_task(gid, f"fix {len(picked)} bug{'s' if len(picked) > 1 else ''}",
                     "The person played this Godot game and wrote down these problems. Fix every one of them, "
                     "and change nothing else about how the game plays:\n\n" + lines +
                     "\n\nIn your summary say, per number, what was wrong and what you changed.", b)
        for x in picked:
            x.update(state="sent", task=t["id"], note="")
        _save(BUGF, BUGS)
        return {"ok": True, "task": t["id"], "sent": len(picked)}
    with L:
        if act == "delete":
            BUGS[gid] = [x for x in l if x["id"] not in ids]
        elif act in ("open", "done"):
            for x in picked:
                x.update(state=act, note="")
        elif act == "edit":
            text = (b.get("text") or "").strip()[:2000]
            if not text:
                raise ValueError("say what is wrong")
            picked[0]["text"] = text
        else:
            raise ValueError("unknown action")
    _save(BUGF, BUGS)
    return {"ok": True}


def on_task_done(t, outcome):
    """An AI task changed a game: build it again so ▶ plays the new version."""
    if t.get("kind") != "code" or outcome not in ("merged", "pushed"):
        return
    try:
        _SRC["t"] = 0
        for gid, s in sources().items():
            if s["path"] == t.get("project") and (s["kind"] or META.get(gid, {}).get("build")):
                # with a remote the AI's work went there, not into your folder: building that would show the old game
                c, o = A._run(["git", "-C", str(s["dir"]), "rev-list", "--count", "HEAD..@{upstream}"], timeout=30)
                if c == 0 and o.strip() not in ("", "0"):
                    A.notify("arcade", f"{s['name']}: the AI's change is on GitHub", "pull it into the folder on the machine, then press build it again", "warning")
                else:
                    enqueue("web", gid, True)
    except Exception as e:                     # never in the way of the task itself
        A.ev("arcade", f"could not queue a new build: {e}", "error")


# ── a zip for a friend: Linux and Windows ────────────────────────────────
def share_build(gid, tell=False):
    s = _src(gid); m = META.setdefault(gid, {}); sig = _sig(s["dir"], True)
    out = SHARE / f".{gid}"; shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
    try:
        src = _copy(s); name = re.sub(r"[^A-Za-z0-9_-]+", "-", s["name"])[:40] or "game"
        win, lin = template("windows_release_x86_64.exe"), A.ensure_templates() / "linux_release.x86_64"
        (src / "export_presets.cfg").write_text("\n".join([
            A.PRESET.format(n=0, name="MonARCH Windows", platform="Windows Desktop", path="",
                            opts=f'custom_template/release="{win}"\nbinary_format/embed_pck=true\nbinary_format/architecture="x86_64"\n'
                                 'application/modify_resources=false\ncodesign/enable=false'),
            A.PRESET.format(n=1, name="MonARCH Linux", platform="Linux", path="",
                            opts=f'custom_template/release="{lin}"\nbinary_format/embed_pck=true\nbinary_format/architecture="x86_64"')]))
        exe, elf = out / f"{name}-windows.exe", out / f"{name}-linux.x86_64"
        _export(src, "MonARCH Linux", elf); _export(src, "MonARCH Windows", exe)
        tmp = SHARE / f".{gid}.part"
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            i = zipfile.ZipInfo.from_file(elf, elf.name); i.external_attr = 0o755 << 16; i.compress_type = zipfile.ZIP_DEFLATED
            with elf.open("rb") as fh, z.open(i, "w") as dst:
                shutil.copyfileobj(fh, dst, 1 << 20)
            z.write(exe, exe.name)
            z.writestr("READ ME.txt", f"{s['name']}\r\n\r\nLinux (Arch and others): unzip, then run ./{elf.name}\r\n"
                                      f"Windows: unzip, then double-click {exe.name}. Windows may warn about an unknown\r\n"
                                      f"publisher: More info -> Run anyway.\r\n\r\nMade with Godot (godotengine.org/license).\r\n")
        tmp.replace(SHARE / f"{gid}.zip")
        with L:
            m.update(share_sig=sig, share_error="", share_name=f"{name}.zip")
        A.notify("arcade", f"{s['name']}: the zip is ready", "download it from the games card and send it to a friend")
    except Exception as e:
        with L:
            m["share_error"] = str(e)[:400]
        A.notify("arcade", f"{s['name']}: making the zip failed", str(e)[:200], "error")
    finally:
        shutil.rmtree(out, ignore_errors=True)
        _save(METAF, META)


# ── gallery: sprites, sheets, models ─────────────────────────────────────
_GAL = {"t": 0, "v": None}
TODO = []                  # models waiting for a preview
TWAKE = threading.Event()
INLINE = 24_000            # a PNG up to this size travels inside the answer


def _thumb(p):
    st = p.stat()
    return THUMBS / (hashlib.sha1(f"{p}|{st.st_size}|{st.st_mtime_ns}".encode()).hexdigest()[:20] + ".png")


def gallery():
    with L:
        if _GAL["v"] and time.time() - _GAL["t"] < 15:
            return _GAL["v"]
    games, budget = [], 1_500_000
    for gid, s in sources().items():
        d = s["dir"]; items, sheets, parts = [], set(), set()
        art = d / "art"
        pngs = [p for p in sorted(art.rglob("*.png")) if p.is_file()] if art.is_dir() else []
        for p in pngs:
            meta = A._jload(p.with_suffix(".json"), None) if p.with_suffix(".json").exists() else None
            if isinstance(meta, dict) and all(isinstance(meta.get(k), int) and meta[k] > 0 for k in ("frame_width", "frame_height", "columns", "frames")):
                sheets.add(p); parts.add(p.stem)
        for p in pngs:
            rel = str(p.relative_to(d))
            # the single frames of a sheet are not shown again: art/hero/idle_1.png is in art/hero_idle.png
            if p not in sheets and any(re.fullmatch(re.escape(x) + r"_?\d*", f"{p.parent.name}_{p.stem}") for x in parts):
                continue
            it = {"kind": "sprite", "name": p.stem, "rel": rel, "size": p.stat().st_size}
            if p in sheets:
                meta = A._jload(p.with_suffix(".json"), {})
                it["anim"] = {"w": meta["frame_width"], "h": meta["frame_height"], "cols": meta["columns"], "n": meta["frames"], "fps": float(meta.get("fps") or 8)}
            if it["size"] <= INLINE and budget > it["size"]:
                it["data"] = "data:image/png;base64," + base64.b64encode(p.read_bytes()).decode(); budget -= it["size"]
            items.append(it)
            if len(items) >= 150:
                break
        mdl = d / "assets" / "models"
        for p in sorted(mdl.glob("*.glb"))[:80] if mdl.is_dir() else []:
            t = _thumb(p); it = {"kind": "model", "name": p.stem, "rel": str(p.relative_to(d)), "size": p.stat().st_size, "ready": t.exists()}
            if not it["ready"]:
                with L:
                    if p not in TODO:
                        TODO.append(p)
                TWAKE.set()
            items.append(it)
        if items:
            games.append({"id": gid, "name": s["name"], "kind": s["kind"], "items": items})
    v = {"games": games, "pending": len(TODO)}
    with L:
        _GAL.update(t=time.time(), v=v)
    return v


def thumb_loop():
    while True:
        with L:
            p = TODO.pop(0) if TODO else None
        if not p:
            TWAKE.wait(300); TWAKE.clear(); continue
        try:
            t = _thumb(p); tmp = t.with_name("part-" + t.name)
            c, o = A._run([*NICE, "sculta", "convert", "--size", "256", "--view", "iso", str(p), str(tmp)], timeout=90)
            if c == 0 and tmp.exists():
                tmp.replace(t)
            else:                              # an empty file: tried, and there is no picture
                t.write_bytes(b"")
            old = sorted(THUMBS.glob("*.png"), key=lambda f: f.stat().st_mtime)[:-600]
            for f in old:
                f.unlink(missing_ok=True)
        except OSError:
            pass
        _GAL["t"] = 0


def gallery_file(gid, rel):
    d = _src(gid)["dir"].resolve(); p = (d / rel).resolve()
    if not str(p).startswith(str(d) + "/") or not p.is_file() or p.suffix.lower() not in (".png", ".glb"):
        raise ValueError("no such picture")
    if p.suffix.lower() == ".glb":
        p = _thumb(p)
        if not p.exists() or not p.stat().st_size:
            raise ValueError("no preview")
    return p


# ── game ideas from the local AI ─────────────────────────────────────────
IDEA = {"state": "", "ideas": [], "error": "", "t": 0, "kind": ""}
IDEA_SCHEMA = {"type": "object", "properties": {"ideas": {"type": "array", "minItems": 4, "maxItems": 4, "items": {
    "type": "object", "properties": {"name": {"type": "string", "maxLength": 30}, "idea": {"type": "string", "maxLength": 330}},
    "required": ["name", "idea"]}}}, "required": ["ideas"]}


def ideas_start(b):
    kind = b.get("kind") if b.get("kind") in ("2d", "3d") else "2d"
    if A.busy_reason():
        raise ValueError("not now: " + A.busy_reason())
    if A.NS["running"]:
        raise ValueError("the AI is busy with a night shift task: ask again when it is done")
    with L:
        if IDEA["state"] == "thinking":
            return ideas_get()
        IDEA.update(state="thinking", error="", t=time.time(), kind=kind)
    threading.Thread(target=_ideas, args=(kind, str(b.get("about") or "")[:300]), daemon=True).start()
    return ideas_get()


def _ideas(kind, about):
    try:
        model = A.G["ai_loaded"]()[0] or "chat"
        look = "pixel-art 2D" if kind == "2d" else "low-poly 3D"
        msg = (f"Suggest 4 different small {look} games that one person can finish in a weekend in Godot. "
               + (f"They should have to do with: {about}. " if about else "Make them varied and a little unusual. ")
               + "For each: a short name, and an idea of 2 sentences that says what the player does, the one twist, and how you win or lose. "
                 'Answer as JSON: {"ideas":[{"name":"...","idea":"..."}]}')
        r = A.G["ai_api"]("POST", "/v1/chat/completions", {
            "model": model, "messages": [{"role": "user", "content": msg}], "temperature": 1.0, "max_tokens": 900,
            "response_format": {"type": "json_schema", "json_schema": {"name": "ideas", "schema": IDEA_SCHEMA}},
            "chat_template_kwargs": {"enable_thinking": False}}, timeout=900)
        txt = r["choices"][0]["message"]["content"]
        got = json.loads(txt[txt.index("{"):txt.rindex("}") + 1])["ideas"]
        got = [{"name": str(x["name"])[:40].strip(), "idea": str(x["idea"])[:500].strip()} for x in got if x.get("name") and x.get("idea")]
        if not got:
            raise ValueError("the AI had no ideas")
        IDEA.update(state="done", ideas=got[:4], t=time.time(), model=model)
    except Exception as e:
        IDEA.update(state="failed", error=f"the AI did not answer: {e}"[:300], t=time.time())


def ideas_get():
    return dict(IDEA, secs=round(time.time() - IDEA["t"]) if IDEA["state"] == "thinking" else 0)


# ── shared notes and to-dos ──────────────────────────────────────────────
NOTES, NOTEF = [], A.STATE / "notes.json"


def notes_post(b):
    act = b.get("action") or "add"; text = str(b.get("text") or "").strip()[:20000]
    with L:
        x = next((n for n in NOTES if n["id"] == b.get("id")), None)
        if act == "add":
            if not text:
                raise ValueError("write something first")
            if len(NOTES) >= 500:
                raise ValueError("500 notes is the limit: delete some first")
            x = {"id": uuid.uuid4().hex[:8], "kind": "todo" if b.get("kind") == "todo" else "note", "text": text, "done": False,
                 "t": time.time(), "rev": 1}
            NOTES.insert(0, x)
        elif not x:
            raise ValueError("that note was deleted on another device")
        elif act == "edit":
            if not text:
                raise ValueError("a note cannot be empty: delete it instead")
            if b.get("rev") and b["rev"] != x["rev"]:      # never overwrite what another device wrote
                raise ValueError("it changed on another device: copy your text and open it again")
            x.update(text=text, t=time.time(), rev=x["rev"] + 1)
        elif act == "done":
            x.update(done=bool(b.get("on")), rev=x["rev"] + 1)
        elif act == "delete":
            NOTES.remove(x)
        else:
            raise ValueError("unknown action")
        A._jsave(NOTEF, NOTES, private=True)
        return {"ok": True, "note": x, "notes": NOTES}


# ── files: a few folders of the home folder; nothing hidden, no deleting ─
FOLDERS = ("Games", "Projects", "Documents", "Downloads", "Pictures", "Videos", "Music", "3D")
SECRET = re.compile(r"(?i)(\.(key|pem|p12|pfx|jks|keystore|kdbx|pass|ovpn|gpg)$|^id_(rsa|ed25519|ecdsa)|secret|credential|password)")


def _fs(p, must="any"):
    parts = [x for x in str(p or "").split("/") if x]
    if not parts or parts[0] not in FOLDERS or any(x.startswith(".") for x in parts):
        raise ValueError("that folder is not shared")
    root = (A.HOME / parts[0]).resolve(); q = (A.HOME / "/".join(parts)).resolve()
    if q != root and not str(q).startswith(str(root) + "/"):
        raise ValueError("that folder is not shared")          # a link that leads out
    if any(x.startswith(".") for x in q.relative_to(root).parts) or any(SECRET.search(x) for x in q.relative_to(root).parts):
        raise ValueError("that file is not shared")
    if must == "dir" and not q.is_dir() or must == "file" and not q.is_file():
        raise ValueError("it is not there any more")
    return q


def fs_list(p):
    if not str(p or "").strip("/"):
        return {"path": "", "dirs": [{"name": f} for f in FOLDERS if (A.HOME / f).is_dir()], "files": [], "more": 0}
    d = _fs(p, "dir"); dirs, files, more = [], [], 0
    with os.scandir(d) as it:
        for e in it:
            if e.name.startswith(".") or SECRET.search(e.name):
                continue
            if len(dirs) + len(files) >= 3000:
                more += 1; continue
            try:
                if e.is_dir():
                    dirs.append({"name": e.name})
                elif e.is_file():
                    st = e.stat(); files.append({"name": e.name, "size": st.st_size, "t": st.st_mtime})
            except OSError:
                continue
    k = lambda x: x["name"].lower()
    return {"path": "/".join(x for x in str(p).split("/") if x), "dirs": sorted(dirs, key=k), "files": sorted(files, key=k), "more": more}


def fs_link(p):
    """A short-lived address, so a browser streams a big file to disk itself."""
    _fs(p, "file"); exp = int(time.time()) + 300
    s = hmac.new(A.G["TOKEN"].encode(), f"dl/{exp}/{p}".encode(), hashlib.sha256).hexdigest()[:32]
    return {"url": f"/dl/{exp}/{s}?p={quote(p)}"}


def dl(h, path, query):
    m = re.fullmatch(r"/dl/(\d+)/([0-9a-f]{32})", path); p = parse_qs(query).get("p", [""])[0]
    if not m or int(m.group(1)) < time.time() or not hmac.compare_digest(
            m.group(2), hmac.new(A.G["TOKEN"].encode(), f"dl/{m.group(1)}/{p}".encode(), hashlib.sha256).hexdigest()[:32]):
        return h.send(403, {"error": "this download link has ended: click the file again"})
    try:
        return h.send_file(_fs(p, "file"))
    except ValueError as e:
        return h.send(404, {"error": str(e)})


def fs_upload(h, q):
    d = _fs(q.get("dir", [""])[0], "dir")
    name = Path(q.get("name", [""])[0].replace("\\", "/")).name.strip()
    if not name or name.startswith(".") or SECRET.search(name) or len(name.encode()) > 200:
        raise ValueError("that file name is not allowed")
    n = int(h.headers.get("Content-Length", 0) or 0)
    if n > shutil.disk_usage(d).free - 5e9:
        raise ValueError("not enough free space on the server")
    tmp = d / f".{uuid.uuid4().hex[:8]}.part"; left = n
    try:
        with tmp.open("wb") as fh:
            while left > 0:
                chunk = h.rfile.read(min(left, 1 << 20))
                if not chunk:
                    break
                fh.write(chunk); left -= len(chunk)
        if left:
            raise ValueError("the upload was interrupted")
        stem, suf, i = Path(name).stem, Path(name).suffix, 1
        while True:                            # never over an existing file
            dest = d / (name if i == 1 else f"{stem} ({i}){suf}")
            try:
                os.link(tmp, dest); break
            except FileExistsError:
                i += 1
    finally:
        tmp.unlink(missing_ok=True)
    A.ev("files", f"received {dest.name} into {d.relative_to(A.HOME)} ({n / 1e6:.1f} MB)")
    return {"ok": True, "name": dest.name}


# ── site watcher ─────────────────────────────────────────────────────────
SITES, SITEF = {}, A.STATE / "sites.json"        # url -> state
SWAKE = threading.Event()


def _probe(url):
    t = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "monarch-site-watch"}), timeout=15) as r:
            r.read(2048); return True, r.status, round((time.time() - t) * 1000), ""
    except urllib.error.HTTPError as e:        # it answered: only 5xx means broken
        return e.code < 500, e.code, round((time.time() - t) * 1000), "" if e.code < 500 else f"answers {e.code}"
    except Exception as e:
        return False, 0, 0, str(getattr(e, "reason", e))[:120]


def _online():
    for host in (("1.1.1.1", 443), ("9.9.9.9", 443)):
        try:
            socket.create_connection(host, 5).close(); return True
        except OSError:
            continue
    return False


def site_loop():
    time.sleep(10)
    while True:
        net = None
        for url in list(SITES):
            ok, code, ms, err = _probe(url)
            if not ok:
                net = _online() if net is None else net
                if not net:
                    continue                    # the server's own internet is out: says nothing about the site
            with L:
                s = SITES.get(url)
                if s is None:
                    continue
                now = time.time(); s.update(last=now, code=code, ms=ms, error=err)
                s["fails"] = 0 if ok else s.get("fails", 0) + 1
                day = time.strftime("%Y-%m-%d"); d = s.setdefault("days", {}).setdefault(day, [0, 0]); d[0] += 1; d[1] += ok
                for k in sorted(s["days"])[:-30]:
                    del s["days"][k]
                was = s.get("up")
                if ok:
                    s["up"] = True
                elif s["fails"] >= 2:
                    s["up"] = False
                turned = was is not None and was != s["up"] if s.get("up") is not None else False
                if was != s.get("up"):
                    s["changed"] = now
            if turned or (was is None and s.get("up") is False):
                host = url.split("//")[1].split("/")[0]
                A.notify("sites", f"{host} is {'back' if s['up'] else 'down'}", "" if s["up"] else (err or "no answer"), "info" if s["up"] else "error")
        _save(SITEF, SITES)
        failing = any(s.get("fails") for s in SITES.values())
        SWAKE.wait(45 if failing else 240); SWAKE.clear()


def sites_post(b):
    url = str(b.get("url") or "").strip()
    if b.get("action") == "remove":
        with L:
            SITES.pop(url, None)
    else:
        if "://" not in url:
            url = "https://" + url
        if not re.fullmatch(r"https?://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:\d+)?(/\S*)?", url) or len(url) > 300:
            raise ValueError("type a web address, e.g. example.com")
        with L:
            if len(SITES) >= 20:
                raise ValueError("20 sites is the limit")
            SITES.setdefault(url, {"added": time.time()})
        SWAKE.set()
    _save(SITEF, SITES)
    return sites_get()


def sites_get():
    with L:
        return {"sites": [{"url": u, **{k: s.get(k) for k in ("up", "code", "ms", "last", "changed", "error")},
                           "days": [[k, *v] for k, v in sorted(s.get("days", {}).items())][-30:]} for u, s in SITES.items()]}


# ── AI report: what the models wrote, per day ────────────────────────────
AIDAYS, AIF = {}, A.STATE / "ai-days.json"
_AI = {"model": "", "c": None, "saved": 0}
CNT = {"llamacpp:tokens_predicted_total": "out", "llamacpp:tokens_predicted_seconds_total": "out_s",
       "llamacpp:prompt_tokens_total": "in", "llamacpp:prompt_seconds_total": "in_s"}


def ai_sample_loop():
    while True:
        time.sleep(30)
        ai_sample()


def ai_sample():
    """Add what llama.cpp counted since the last look (it starts at 0 on every load)."""
    mid, st = A.G["ai_loaded"]()
    if not mid or st != "loaded":
        _AI.update(model="", c=None); return
    try:
        txt = A.G["ai_api"]("GET", f"/metrics?model={mid}", timeout=5)
    except Exception:
        return
    c = {}
    for line in txt.splitlines():
        k = line.split(" ")[0]
        if k in CNT:
            c[CNT[k]] = float(line.split()[1])
    if not c:
        return
    p = _AI["c"] if _AI["model"] == mid else None
    if p is None and "boot" not in _AI:         # the engine restarted, the model did not: already counted
        p = AIDAYS.get("_last", {}).get("c") if AIDAYS.get("_last", {}).get("model") == mid else None
    _AI["boot"] = True
    if p and any(c.get(k, 0) < p.get(k, 0) for k in c):
        p = None                                # the model was loaded again
    d = {k: c[k] - (p or {}).get(k, 0) for k in c}
    _AI.update(model=mid, c=c)
    if d.get("out", 0) <= 0 and d.get("in", 0) <= 0:
        return
    with L:
        day = AIDAYS.setdefault(time.strftime("%Y-%m-%d"), {}).setdefault(mid, {})
        for k, v in d.items():
            day[k] = round(day.get(k, 0) + v, 2)
        AIDAYS["_last"] = {"model": mid, "c": c}
        for k in sorted(k for k in AIDAYS if k != "_last")[:-90]:
            del AIDAYS[k]
    _save(AIF, AIDAYS)


_REP = {"key": None, "v": []}


def _reports():
    """Night shift reports, only the short facts; read again only when one was added."""
    fs = sorted(A.REPORTS.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)[:120]
    key = (len(fs), fs[0].name if fs else "")
    if _REP["key"] != key:
        out = []
        for f in fs:
            r = A._jload(f, {})
            if r.get("ended"):
                out.append({k: r.get(k) for k in ("id", "task", "title", "outcome", "model", "started", "ended", "files_changed", "error")})
        _REP.update(key=key, v=out)
    return _REP["v"]


def ai_report():
    with L:
        days = {k: v for k, v in AIDAYS.items() if k != "_last"}
    jobs = {}
    for r in _reports():
        jobs.setdefault(time.strftime("%Y-%m-%d", time.localtime(r["started"])), []).append(
            {"title": r["title"], "outcome": r["outcome"], "model": r["model"], "secs": round(r["ended"] - r["started"]), "id": r["id"], "task": r["task"]})
    out = []
    for i in range(14):
        k = (datetime.now() - timedelta(days=i)).strftime("%Y-%m-%d")
        ms = [{"model": m, "out": round(v.get("out", 0)), "in": round(v.get("in", 0)),
               "tps": round(v["out"] / v["out_s"], 1) if v.get("out_s") else None} for m, v in days.get(k, {}).items()]
        out.append({"day": k, "models": sorted(ms, key=lambda x: -x["out"]), "out": sum(x["out"] for x in ms), "jobs": jobs.get(k, [])})
    return {"days": out}


# ── morning briefing ─────────────────────────────────────────────────────
_BR = {"t": 0, "v": None}


def briefing():
    with L:
        if _BR["v"] and time.time() - _BR["t"] < 30:
            return _BR["v"]
    now = datetime.now()
    since = (now if now.hour >= 20 else now - timedelta(days=1)).replace(hour=20, minute=0, second=0, microsecond=0).timestamp()
    need, did = [], []
    G = A.G
    for t in list(A.TASKS.values()):
        if t.get("state") == "needs_review":
            need.append({"text": f"look at what the AI made: {t['title']}", "go": "15"})
    for r in _reports():
        if r["ended"] < since:
            continue
        mins = max(1, round((r["ended"] - r["started"]) / 60)); took = f"{mins // 60} h {mins % 60} min" if mins >= 60 else f"{mins} min"
        if r["outcome"] in ("pushed", "merged", "built"):
            did.append({"text": f"AI finished: {r['title']} ({took})", "ok": True, "go": "15"})
        elif r["outcome"] == "no-changes":
            did.append({"text": f"AI changed nothing: {r['title']} ({took})", "go": "15"})
        elif r["outcome"] not in ("needs_review", "cancelled"):
            need.append({"text": f"AI task failed: {r['title']}", "go": "15"})
    for gid, m in list(META.items()):
        s = sources().get(gid)
        if not s:
            continue
        if (m.get("t") or 0) >= since:
            did.append({"text": f"{s['name']} is ready in the arcade", "ok": True, "go": "22"})
        n = sum(1 for x in bugs_list(gid) if x["state"] == "open")
        if n:
            need.append({"text": f"{n} bug{'s' if n > 1 else ''} waiting in {s['name']}: send them when you want", "go": "22", "soft": True})
    if (A.BREPO / "config").exists() and A.BCACHE["data"]:
        sn = A.BCACHE["data"].get("snapshots") or []
        if sn and sn[0].get("time"):
            t = datetime.fromisoformat(re.sub(r"\.\d+", "", sn[0]["time"]).replace("Z", "+00:00")).timestamp()
            if t >= since:
                did.append({"text": "your PC was backed up", "ok": True, "go": "18"})
            elif time.time() - t > 3 * 86400:
                need.append({"text": f"your PC's last backup is {round((time.time() - t) / 86400)} days old", "go": "18"})
    for u, s in list(SITES.items()):
        host = u.split("//")[1].split("/")[0]
        if s.get("up") is False:
            need.append({"text": f"{host} is down", "go": "25"})
        elif s.get("up"):
            d = [v for k, v in s.get("days", {}).items() if k >= time.strftime("%Y-%m-%d", time.localtime(since))]
            tot, good = sum(x[0] for x in d), sum(x[1] for x in d)
            did.append({"text": f"{host} is up" + (f", but missed {tot - good} of {tot} checks" if good < tot else ""), "ok": good == tot, "go": "25"})
    du = shutil.disk_usage(A.HOME); used = 100 * (1 - du.free / du.total)
    (need if used > 85 else did).append({"text": f"disk {used:.0f}% full, {du.free / 1e9:.0f} GB free", "ok": used <= 85})
    try:
        pu = G["upd_pending"]() or {}; n = (pu.get("system") or 0) + (pu.get("aur") or 0)
        if n:
            need.append({"text": f"{n} system update{'s' if n > 1 else ''} waiting", "go": "update", "soft": True})
    except Exception:
        pass
    todo = sum(1 for n in NOTES if n["kind"] == "todo" and not n["done"])
    if todo:
        need.append({"text": f"{todo} open to-do{'s' if todo > 1 else ''}", "go": "23", "soft": True})
    nxt = sorted((t for t in A.TASKS.values() if t.get("state") in ("scheduled", "waiting")), key=lambda t: t.get("run_at", 0))[:3]
    toks = sum(v.get("out", 0) for k in {time.strftime("%Y-%m-%d"), time.strftime("%Y-%m-%d", time.localtime(since))} for v in AIDAYS.get(k, {}).values())
    v = {"since": since, "need": need, "did": did, "next": [{"title": t["title"], "at": t["run_at"]} for t in nxt], "tokens": round(toks),
         "hour": now.hour}
    with L:
        _BR.update(t=time.time(), v=v)
    return v


BRF = A.STATE / "briefing-day"


def briefing_loop():
    """Once a day, after 7:00: one notice with the short version."""
    while True:
        time.sleep(120)
        day = time.strftime("%Y-%m-%d"); h = datetime.now().hour
        if not 7 <= h < 12 or (BRF.exists() and BRF.read_text() == day):
            continue
        BRF.write_text(day)
        b = briefing(); must = [x for x in b["need"] if not x.get("soft")]
        A.notify("briefing", "Morning briefing", (f"{len(must)} thing{'s' if len(must) > 1 else ''} need{'s' if len(must) == 1 else ''} you: {must[0]['text']}" if must
                                                  else "nothing needs you") + (f" · {sum(1 for x in b['did'] if x['text'].startswith('AI finished'))} AI tasks finished"
                                                                              if any(x["text"].startswith("AI finished") for x in b["did"]) else ""))


# ── status extras and routing ────────────────────────────────────────────
def status_extra():
    s = sources().get(NOW["gid"]) if NOW["gid"] else None
    with L:
        return {"arcade_building": s["name"] if s else "", "sites_down": [u.split("//")[1].split("/")[0] for u, x in SITES.items() if x.get("up") is False]}


def get(path, q):
    one = lambda k, d="": q.get(k, [d])[0]
    simple = {"/api/arcade": arcade_list, "/api/gallery": gallery, "/api/games/ideas": ideas_get, "/api/sites": sites_get,
              "/api/ai/report": ai_report, "/api/briefing": briefing, "/api/notes": lambda: {"notes": NOTES}}
    if path in simple:
        return simple[path]()
    m = re.fullmatch(r"/api/arcade/([a-z0-9-]+)/(bugs|scores)", path)
    if m:
        _src(m.group(1))
        return {"bugs": bugs_list(m.group(1))} if m.group(2) == "bugs" else {"scores": SCORES.get(m.group(1), [])}
    if path == "/api/gallery/file":
        return ("file", gallery_file(one("g"), one("p")))
    if path == "/api/fs":
        return fs_list(one("p"))
    if path == "/api/fs/get":
        return ("file", _fs(one("p"), "file"))
    m = re.fullmatch(r"/api/share/([a-z0-9-]+)/[^/]+", path)
    if m:
        _src(m.group(1)); p = SHARE / f"{m.group(1)}.zip"
        if not p.is_file():
            raise ValueError("make the zip first")
        return ("file", p)
    return None


def post(path, b):
    if path == "/api/games/ideas":
        return ideas_start(b)
    if path == "/api/notes":
        return notes_post(b)
    if path == "/api/sites":
        return sites_post(b)
    if path == "/api/fs/link":
        return fs_link(str(b.get("p") or ""))
    m = re.fullmatch(r"/api/arcade/([a-z0-9-]+)/(build|share|score|want-scores|bug|bugs/(?:send|delete|open|done|edit)|clear-scores)", path)
    if m:
        gid, act = m.groups(); _src(gid)
        if act == "build":
            return enqueue("web", gid)
        if act == "share":
            return enqueue("share", gid)
        if act == "score":
            return score_add(gid, b)
        if act == "want-scores":
            return scores_ask(gid, b)
        if act == "clear-scores":
            with L:
                SCORES.pop(gid, None)
            _save(SCOREF, SCORES); return {"ok": True}
        if act == "bug":
            return bug_add(gid, b)
        return bug_action(gid, act.split("/")[1], b)
    return None
