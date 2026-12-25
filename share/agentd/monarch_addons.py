"""MonARCH dashboard engine add-ons (loaded by bin/monarch-agentd).

  Night shift      scheduled coding tasks (OpenCode, headless) and 3D models
                   (Sculta), each with its own start time; results pushed to
                   main unless the task asks for a review first
  code chat        answers about a project from a small full-text index, so
                   the model reads little and answers fast
  playtest         Godot builds for the PC (Linux), Android only when asked
  notices          numbered notifications the apps show (/api/notices)
  clipboard        a shared clipboard between the dashboard, apps and laptop
  backups          the PC's restic backups on this machine: list and delete
  ad blocking      AdGuard Home status and switches
  (monarch_extras.py: arcade, gallery, notes, files, sites, briefing, ...)
  apps             the latest app builds, for download over the tailnet

Everything here uses the engine's own helpers (event, ai_api, sh, ...), given
to init() as the engine's globals.
"""
import json, os, re, shutil, signal, sqlite3, subprocess, threading, time, uuid, zipfile, base64
from datetime import datetime, timedelta
from pathlib import Path
import urllib.request

G = {}                                   # the engine's globals
HOME = Path.home()
STATE = Path(os.environ.get("XDG_STATE_HOME") or HOME / ".local/state") / "monarch"
DATA = Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local/share") / "monarch"
CFG = Path(os.environ.get("XDG_CONFIG_HOME") or HOME / ".config") / "monarch"
LOCAL_BIN = str(HOME / ".local/bin")
ENV = dict(os.environ, PATH=LOCAL_BIN + ":" + os.environ.get("PATH", "/usr/local/bin:/usr/bin"))
L = threading.RLock()


def init(engine_globals):
    global G
    G = engine_globals          # the live dict, so changes the engine makes are seen here
    for d in (STATE, DATA / "nightshift" / "reports", DATA / "nightshift" / "work", DATA / "playtest", DATA / "apps"):
        d.mkdir(parents=True, exist_ok=True)
    _load_notices(); _load_clips(); _load_tasks(); _load_games()
    global X
    import monarch_extras as X  # arcade, gallery, notes, files, sites, briefing
    X.init()


def start():
    for f in (nightshift_loop, notice_watch, playtest_loop):
        threading.Thread(target=f, daemon=True).start()
    X.start()


def ev(src, text, level="info"):
    G["event"](src, text, level)


def _jload(p, default):
    try:
        return json.loads(Path(p).read_text())
    except Exception:
        return default


def _jsave(p, obj, private=False):
    p = Path(p); tmp = p.with_suffix(p.suffix + ".part")
    tmp.write_text(json.dumps(obj, indent=1))
    if private:
        tmp.chmod(0o600)
    tmp.replace(p)


ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def _run(cmd, cwd=None, timeout=600, env=None):
    """(exit code, combined output without colour codes). Never raises for a failing command."""
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout, env=env or ENV)
        return r.returncode, ANSI.sub("", r.stdout + r.stderr)
    except subprocess.TimeoutExpired as e:
        return 124, f"timed out after {timeout} s\n" + ((e.stdout or b"").decode(errors="replace") if isinstance(e.stdout, bytes) else (e.stdout or ""))
    except Exception as e:
        return 127, str(e)


def slug(s, n=40):
    return (re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-") or "item")[:n]


def busy_reason():
    """Why scheduled work must not start now, or ''."""
    if G["MAINTF"].exists():
        return "maintenance"
    if G["UPD"].get("watching"):
        return "system update"
    if G.get("PAUSED"):
        return "on battery"
    return ""


# ── notices: what the apps show as notifications ─────────────────────────
NOTICES = []
NFILE = STATE / "notices.json"


def _load_notices():
    NOTICES[:] = _jload(NFILE, [])[-200:]


def notify(kind, title, body="", level="info", data=None):
    with L:
        nid = (NOTICES[-1]["id"] + 1) if NOTICES else 1
        NOTICES.append({"id": nid, "t": time.time(), "kind": kind, "title": title, "body": body, "level": level,
                        **({"data": data} if data else {})})
        del NOTICES[:-200]
        _jsave(NFILE, NOTICES)
    ev(kind, f"{title}" + (f": {body}" if body else ""), "warning" if level == "warning" else ("error" if level == "error" else "info"))


def notices(since=0):
    with L:
        return {"last": NOTICES[-1]["id"] if NOTICES else 0, "notices": [n for n in NOTICES if n["id"] > since][-50:]}


_told = {}


def _once(key, every=86400):
    """True once per `every` seconds for this key."""
    now = time.time()
    if now - _told.get(key, 0) < every:
        return False
    _told[key] = now
    return True


def notice_watch():
    was_in = None
    while True:
        time.sleep(60)
        try:
            du = shutil.disk_usage(HOME)
            used = 100 * (1 - du.free / du.total)
            if used > 85 and _once("disk"):
                notify("disk", f"Disk {used:.0f}% full", f"{du.free / 1e9:.0f} GB left on the server.", "warning")
            hot = G["temps"]() or 0
            if hot >= 92 and _once("hot", 3600):
                notify("heat", f"Running hot: {hot:.0f}°C", "Check the vents; it slows down to protect itself.", "warning")
            now_in = G["_slow"]["data"].get("signed_in")
            if was_in is False and now_in:
                notify("signin", "Signed in on the server")
            was_in = now_in if now_in is not None else was_in
            try:
                pu = G["upd_pending"]() or {}
                n = (pu.get("system") or 0) + (pu.get("aur") or 0)
            except Exception:
                n = 0
            if n and _once("updates", 86400):
                notify("update", f"{n} updates waiting", "⇪ update in the dashboard installs them and restarts.")
            if ADG_CONF.exists() and not G["unit_active"]("adguardhome.service") and _once("adblock", 3600):
                notify("adblock", "Ad blocking is down", "Devices that use the server for DNS cannot look names up.", "error")
        except Exception as e:
            ev("notices", f"watch: {e}", "error")


# ── shared clipboard ─────────────────────────────────────────────────────
CLIPS = []
CLIPF = CFG / "clipboard.json"


def _load_clips():
    CLIPS[:] = _jload(CLIPF, [])[-20:]


def clip_add(text, src="dashboard"):
    if not isinstance(text, str) or not text.strip():
        raise ValueError("nothing to share")
    if len(text.encode()) > 100_000:
        raise ValueError("clips are text up to 100 kB")
    with L:
        CLIPS.append({"id": uuid.uuid4().hex[:8], "t": time.time(), "text": text, "from": str(src)[:40]})
        del CLIPS[:-20]
        _jsave(CLIPF, CLIPS, private=True)
    if src != "laptop" and G["_slow"]["data"].get("signed_in"):
        try:   # also on this machine's own clipboard
            subprocess.run(["wl-copy"], input=text, text=True, timeout=5, env=_wl_env())
        except Exception:
            pass
    return {"ok": True}


def _wl_env():
    rt = os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
    sock = next((p.name for p in sorted(Path(rt).glob("wayland-*")) if not p.name.endswith(".lock")), "wayland-1")
    return dict(ENV, XDG_RUNTIME_DIR=rt, WAYLAND_DISPLAY=sock)


def clip_from_laptop():
    r = subprocess.run(["wl-paste", "--no-newline", "--type", "text"], capture_output=True, text=True, timeout=5, env=_wl_env())
    if r.returncode != 0 or not r.stdout:
        raise ValueError("the laptop's clipboard is empty (or holds no text)")
    return clip_add(r.stdout[:100_000], "laptop")


def clip_clear():
    with L:
        CLIPS.clear(); _jsave(CLIPF, CLIPS, private=True)
    return {"ok": True}


# ── Night shift ──────────────────────────────────────────────────────────
TASKS = {}
TFILE = STATE / "nightshift.json"
REPORTS = DATA / "nightshift" / "reports"
WORKD = DATA / "nightshift" / "work"
NS = {"running": None, "proc": None}
MODELS = ("fast", "code", "chat", "muse")
TRIES, TURNS = 4, 3     # tries in one turn; turns a task gets (other due tasks go in between)
HOUSE = """You are working unattended (Night shift): nobody will answer questions, so
make sensible choices and say what you chose. You are in a git worktree of the
project. Do the whole task, keep the change focused, run the project's tests or
build if it has them and fix what fails. Do not commit, push or switch branches:
the runner does that. Reading is slow on this machine and long output fills your
memory: find the place with grep -n first, then read only the lines around it
(150 at most), never a whole long file. Make the change itself; a plan or notes
are not enough. Finish with a short summary of what you changed and how you
checked it."""


def _load_tasks():
    TASKS.clear(); TASKS.update(_jload(TFILE, {}))
    for t in TASKS.values():      # a restart interrupted a run: go on with what it had
        if t.get("state") == "running":
            _kill_left(t)
            t["restarts"] = t.get("restarts", 0) + 1
            if t["restarts"] > 5:
                t["state"] = "failed"; t["note"] = "the server restarted six times during this task"
            else:
                t.update(state="waiting", resume=True, due=time.time(), note="continues after a restart")
    _save_tasks()


def _kill_left(t):
    """The AI of a run that the engine lost must not keep writing next to the new one."""
    pid = t.pop("pid", None)
    try:
        if pid and str(t["id"]).encode() in Path(f"/proc/{pid}/environ").read_bytes():
            os.killpg(pid, signal.SIGKILL)
    except Exception:
        pass


def _fresh(t):
    """Forget what earlier tries left, so the task starts from the newest code."""
    for k in ("resume", "turn", "restarts", "due", "base", "try", "note", "was"):
        t.pop(k, None)


def _save_tasks():
    with L:
        _jsave(TFILE, TASKS)


def _proj(p):
    q = Path(os.path.expanduser(p or "")).resolve()
    if not (q / ".git").exists():
        raise ValueError("pick a project (a git folder on the server)")
    if not str(q).startswith(str(HOME)):
        raise ValueError("projects must be in your home folder")
    return q


def task_save(b, tid=None):
    kind = b.get("kind") or "code"
    if kind not in ("code", "3d"):
        raise ValueError("kind: code or 3d")
    prompt = (b.get("prompt") or "").strip()
    if not prompt:
        raise ValueError("write what it should do")
    model = b.get("model") or "fast"
    if model not in MODELS:
        raise ValueError("model: fast, code, chat or muse")
    run_at = float(b.get("run_at") or time.time())
    repeat = b.get("repeat") or "once"
    if repeat not in ("once", "daily", "weekdays"):
        raise ValueError("repeat: once, daily or weekdays")
    t = TASKS.get(tid) or {"id": uuid.uuid4().hex[:8], "created": time.time(), "reports": [], "state": "scheduled"}
    t.update({"kind": kind, "prompt": prompt[:20000], "model": model, "run_at": run_at, "repeat": repeat,
              "title": (b.get("title") or prompt.split("\n")[0])[:80],
              "limit_h": max(0.25, min(float(b.get("limit_h") or 6), 12)),
              "review": bool(b.get("review")), "test_cmd": (b.get("test_cmd") or "").strip()[:300],
              "agent": b.get("agent") if b.get("agent") in ("game-dev", "3d-modeling", "web-dev", "music") else (t.get("agent") or "")})
    if kind == "code":
        t["project"] = "~/" + str(_proj(b.get("project")).relative_to(HOME))
    else:
        t["project"] = ""
    if t["state"] in ("done", "failed", "cancelled", "needs_review", "pushed", "built", "waiting"):
        t["state"] = "scheduled"
    if t["state"] != "running":
        _fresh(t)
    with L:
        TASKS[t["id"]] = t
    _save_tasks()
    ev("nightshift", f"{'saved' if tid else 'scheduled'}: {t['title']} at {datetime.fromtimestamp(run_at):%a %H:%M}")
    return t


def task_list():
    with L:
        ts = sorted(TASKS.values(), key=lambda t: t.get("run_at", 0))
    out = []
    for t in ts:
        x = dict(t)
        if NS["running"] == t["id"]:
            x["elapsed"] = time.time() - t.get("started", time.time())
        out.append(x)
    return {"tasks": out, "running": NS["running"], "blocked": busy_reason()}


def _next_run(t):
    d = datetime.fromtimestamp(t["run_at"])
    now = datetime.now()
    while d <= now:
        d += timedelta(days=1)
    if t["repeat"] == "weekdays":
        while d.weekday() >= 5:
            d += timedelta(days=1)
    return d.timestamp()


def nightshift_loop():
    while True:
        time.sleep(20)
        try:
            if NS["running"] or busy_reason():
                continue
            now = time.time()
            with L:
                due = sorted([t for t in TASKS.values() if t.get("state") in ("scheduled", "waiting") and (t.get("due") or t.get("run_at", 0)) <= now],
                             key=lambda t: t.get("due") or t["run_at"])
            if due:
                t = due[0]
                for o in due[1:]:
                    o["state"] = "waiting"
                NS["running"] = t["id"]
                threading.Thread(target=_run_task, args=(t,), daemon=True).start()
        except Exception as e:
            ev("nightshift", f"scheduler: {e}", "error")


def _run_task(t):
    try:
        _run_turn(t)
    except Exception as e:                 # one bad task must never stop the ones after it
        t["state"] = "failed"; t["note"] = str(e)[:200]
        ev("nightshift", f"{t['title']}: {e}", "error")
    finally:
        NS["running"] = None; NS["proc"] = None
        t.pop("pid", None); t.pop("try", None)
        try:
            _save_tasks()
        except Exception as e:
            ev("nightshift", f"could not save the tasks: {e}", "error")


def _run_turn(t):
    t["state"] = "running"; t["started"] = time.time(); t.pop("note", None)
    t["turn"] = t.get("turn", 0) + 1; _save_tasks()
    ev("nightshift", f"started: {t['title']} ({t['model']})" + (f", turn {t['turn']}" if t["turn"] > 1 else ""))
    rep = {"id": f"{t['id']}-{int(time.time())}", "task": t["id"], "title": t["title"], "kind": t["kind"],
           "started": time.time(), "model": t["model"], "turn": t["turn"]}
    retry = True
    try:
        (_run_code if t["kind"] == "code" else _run_3d)(t, rep)
    except ValueError as e:                # the project is gone: trying again cannot help
        rep["outcome"] = "failed"; rep["error"] = str(e); retry = False
    except Exception as e:
        rep["outcome"] = "failed"; rep["error"] = str(e)
    if t.get("state") == "cancelled":
        rep["outcome"] = "cancelled"
    elif retry and rep.get("outcome") in ("failed", "unfinished", None):
        if t["turn"] < TURNS:
            rep["outcome"] = "continues"
        elif rep.get("outcome") == "unfinished":
            _keep_branch(t, rep)
    rep["ended"] = time.time(); rep.pop("names", None)
    _jsave(REPORTS / f"{rep['id']}.json", rep)
    for old in sorted(REPORTS.glob("*.json"), key=lambda p: p.stat().st_mtime)[:-300]:
        old.unlink(missing_ok=True)
    for old in REPORTS.glob("*.json"):   # reports stay for 30 days
        if time.time() - old.stat().st_mtime > 30 * 86400:
            old.unlink(missing_ok=True)
    t["reports"] = ([rep["id"]] + t.get("reports", []))[:20]
    t["last"] = {"outcome": rep.get("outcome"), "report": rep["id"], "ended": rep["ended"]}
    o = rep.get("outcome")
    if o == "continues":                   # to the back of the queue, so the others get their turn
        t["state"] = "waiting"; t["due"] = time.time() + (0 if rep.get("tries") else 300)
        t["was"] = rep.get("why") or rep.get("error") or ""; t["note"] = t["was"][:200]
        ev("nightshift", f"{t['title']}: not finished ({t['note'] or 'no reason given'}); it goes on by itself")
        return
    _drop_work(t); _fresh(t)
    if o != "cancelled" and t["repeat"] != "once":
        t["state"] = "scheduled"; t["run_at"] = _next_run(t)
    elif o != "cancelled":
        t["state"] = {"pushed": "done", "merged": "done", "built": "done", "no-changes": "done"}.get(o, o or "failed")
    _save_tasks()
    X.on_task_done(t, o)
    title = f"Night shift: {t['title']}"
    if o in ("pushed", "merged"):
        notify("nightshift", title, f"done, {rep.get('files_changed', 0)} files changed, pushed to {rep.get('branch_target', 'main')}")
    elif o == "built":
        notify("nightshift", title, "3D model ready: " + ", ".join(rep.get("files", [])[:4]))
    elif o == "no-changes":
        notify("nightshift", title, "finished, nothing changed", "warning")
    elif o == "needs_review":
        notify("nightshift", title, "needs a look: " + (rep.get("why") or "on its own branch"), "warning")
    elif o != "cancelled":
        notify("nightshift", title, "failed: " + (rep.get("error") or "see the report")[:200], "error")


def _git(repo, *a, timeout=300):
    return _run(["git", "-C", str(repo), *a], timeout=timeout)


def _default_branch(repo, remote):
    if remote:
        c, o = _git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")
        if c == 0 and o.strip():
            return o.strip().split("/", 1)[1]
    for b in ("main", "master"):
        if _git(repo, "rev-parse", "--verify", "--quiet", b)[0] == 0:
            return b
    return _git(repo, "rev-parse", "--abbrev-ref", "HEAD")[1].strip() or "main"


def _tests(wt, cmd):
    if cmd:
        return cmd
    if (wt / "package.json").exists() and '"test"' in (wt / "package.json").read_text(errors="replace"):
        return "npm test --silent"
    if (wt / "Cargo.toml").exists():
        return "cargo test -q"
    if (wt / "pytest.ini").exists() or (wt / "pyproject.toml").exists() and (wt / "tests").is_dir():
        return "python -m pytest -q"
    if (wt / "project.godot").exists():
        return "godot --headless --path . --quit"
    return ""


def _ai_ready(t):
    """Wait until the AI can work (it may be restarting, updating or saved because of
    the battery). Returns the seconds waited; the task's own time does not run."""
    t0 = time.time(); told = False; poke = t0 + 60
    while t.get("state") != "cancelled":
        if not busy_reason():
            try:
                G["ai_api"]("GET", "/models", timeout=10); break
            except Exception:
                if time.time() > poke:       # it is not coming back by itself: start it
                    poke = time.time() + 300
                    _run(["systemctl", "--no-ask-password", "start", f"monarch-ai@{G.get('USER') or os.environ.get('USER', '')}.service"], timeout=90)
        if not told and time.time() - t0 > 900:
            told = True; notify("nightshift", f"Night shift: {t['title']}", "waiting: " + (busy_reason() or "the AI service does not answer") + "; it goes on by itself", "warning")
        time.sleep(5)
    return time.time() - t0


def _opencode(t, wt, rep, secs, extra=""):
    log = REPORTS / f"{rep['id']}.log"
    for k in ("timed_out", "ai_error", "interrupted"):
        rep.pop(k, None)
    # a private server: ending this process group ends all of the AI's work
    cmd = ["opencode", "run", "--standalone", "--auto", "--format", "json", "--model", f"monarch/{t['model']}",
           *(["--agent", t["agent"]] if t.get("agent") else []),
           "--title", f"Night shift: {t['title']}", HOUSE + "\n\nTask:\n" + t["prompt"] + extra]
    with log.open("w") as fh:
        oc_env = {k: v for k, v in ENV.items() if k not in ("XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME")}
        oc_env["MONARCH_NIGHTSHIFT"] = t["id"]
        p = subprocess.Popen(cmd, cwd=wt, stdout=fh, stderr=subprocess.STDOUT, env=oc_env, start_new_session=True)
        NS["proc"] = p; t["pid"] = p.pid; _save_tasks()
        end = time.time() + secs
        while p.poll() is None:
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                why = busy_reason()
                if why != "system update":            # that one lets running work finish
                    rep["interrupted"] = why or rep.get("interrupted")
                if rep["interrupted"] or time.time() > end or t.get("state") == "cancelled":
                    rep["timed_out"] = not rep["interrupted"] and time.time() > end
                    for sig, wait in ((signal.SIGTERM, 5), (signal.SIGKILL, 5)):
                        try:
                            os.killpg(p.pid, sig); p.wait(timeout=wait)
                        except (subprocess.TimeoutExpired, ProcessLookupError):
                            pass
        try:
            os.killpg(p.pid, signal.SIGKILL)      # anything it left running
        except ProcessLookupError:
            pass
    rep["ai_exit"] = p.returncode
    text = []
    for line in log.read_text(errors="replace").splitlines():   # the AI's own words from the JSON events
        try:
            e = json.loads(line)
        except Exception:
            continue
        s = json.dumps(e)
        for m in re.finditer(r'"text": "((?:[^"\\]|\\.)*)"', s):
            try:
                text.append(json.loads('"' + m.group(1) + '"'))
            except Exception:
                pass
    rep["ai_summary"] = (text[-1] if text else "")[-4000:]
    for line in reversed(log.read_text(errors="replace").splitlines()):
        if '"type":"error"' in line.replace(" ", ""):
            try:
                rep["ai_error"] = json.loads(line)["error"].get("message", "")[:500]
            except Exception:
                rep["ai_error"] = line[-500:]
            break
    rep["log_tail"] = log.read_text(errors="replace")[-3000:]


def _failed_before(repo, ref, cmd, out, wt):
    """True when the untouched project fails this test with the same errors."""
    old = WORKD / (wt.name + "-before")
    _git(repo, "worktree", "remove", "--force", str(old)); shutil.rmtree(old, ignore_errors=True)
    if _git(repo, "worktree", "add", "--detach", str(old), ref)[0]:
        return False
    try:
        c, o = _run(["bash", "-lc", cmd], cwd=old, timeout=1800)
    finally:
        _git(repo, "worktree", "remove", "--force", str(old)); shutil.rmtree(old, ignore_errors=True)

    def errors(s, d):
        s = re.sub(r"0x[0-9a-f]+|(?<=:)\d+", "#", s.replace(str(d), "."))   # addresses, line numbers
        return {x.strip() for x in s.splitlines() if re.search(r"error|fail|✗|not ok", x, re.I)}
    new = errors(out, wt)
    return c not in (0, 124, 127) and bool(new) and new <= errors(o, old)


def _drop_work(t):
    """Remove a task's worktree, and its branch unless you still have to look at it."""
    if t.get("kind") != "code" or not t.get("project"):
        return
    try:
        repo = _proj(t["project"])
    except ValueError:
        return
    wt = WORKD / t["id"]
    if wt.exists():
        _git(repo, "worktree", "remove", "--force", str(wt)); shutil.rmtree(wt, ignore_errors=True)
    _git(repo, "worktree", "prune")
    if (t.get("last") or {}).get("outcome") != "needs_review" and t.get("state") != "needs_review":
        _git(repo, "branch", "-D", f"nightshift/{t['id']}")


def _check(t, rep, repo, wt, base_sha):
    """Stage what the AI made and test it. Returns what is still wrong, or ''."""
    # the AI may have committed, or switched branches, by itself: that is work too
    _git(wt, "symbolic-ref", "HEAD", f"refs/heads/nightshift/{t['id']}")
    _git(wt, "reset", "-q", "--soft", base_sha)
    # Staged before the tests, so files the tests touch are never part of the work.
    # Godot also rewrites *.import files by itself: alone, they are not a change.
    _git(wt, "add", "-A")
    names = [n.strip('"') for n in _git(wt, "diff", "--cached", "--name-only")[1].splitlines()]
    if names and all(n.endswith((".import", ".uid")) for n in names):
        _git(wt, "reset", "-q", "--hard"); names = []
    rep["names"] = names; rep.pop("tests", None)
    tc = _tests(wt, t.get("test_cmd")) if names else ""
    if tc:
        c, o = _run(["bash", "-lc", tc], cwd=wt, timeout=1800)
        rep["tests"] = {"cmd": tc, "ok": c == 0, "output": o[-6000:]}
        if c and _failed_before(repo, base_sha, tc, o, wt):
            rep["tests"].update(ok=True, note="these tests failed the same way before the AI started")
        # what the tests left behind is not the AI's work (all of that is staged)
        _git(wt, "checkout", "-q", "--", "."); _git(wt, "clean", "-fdq")
        if not rep["tests"]["ok"]:
            return "tests failed"
    return ""


def _run_code(t, rep):
    repo = _proj(t["project"])
    remote = _git(repo, "remote", "get-url", "origin")[0] == 0
    if remote:
        _git(repo, "fetch", "--quiet", "origin", timeout=300)
    base = _default_branch(repo, remote)
    rep["branch_target"] = base
    start_ref = f"origin/{base}" if remote else base
    wt = WORKD / t["id"]; br = f"nightshift/{t['id']}"
    keep = bool(t.get("resume") and t.get("base") and _git(wt, "rev-parse", "--verify", "--quiet", t["base"] + "^{commit}")[0] == 0
                and _git(wt, "rev-parse", "--abbrev-ref", "HEAD")[1].strip() == br)
    if not keep:
        if wt.exists():
            _git(repo, "worktree", "remove", "--force", str(wt)); shutil.rmtree(wt, ignore_errors=True)
        _git(repo, "worktree", "prune")
        c, o = _git(repo, "worktree", "add", "-B", br, str(wt), start_ref)
        if c:
            raise RuntimeError("could not make a worktree: " + o[-400:])
        t["base"] = _git(wt, "rev-parse", "HEAD")[1].strip()
    t["resume"] = True; _save_tasks()
    rep["branch"] = br; rep["tries"] = []
    asks_text = bool(re.search(r"readme|\.md\b|docs?\b|document|notes?\b|changelog|write[- ]?up", t["prompt"].split("Follow the project's own style")[0], re.I))
    end = time.time() + t["limit_h"] * 3600
    problem = (t.pop("was", "") or "it was cut off") if keep else ""; done = False; n = 0; idle = 0
    while n < TRIES and time.time() < end - 60:
        end += _ai_ready(t)
        if t.get("state") == "cancelled":
            return
        n += 1; t["try"] = n; t0 = time.time()
        extra = ""
        if problem:
            stat = _git(wt, "diff", "--cached", "--stat")[1][-1500:].strip()
            extra = ("\n\nThis is a new try, you do not remember the last one. " + (f"What it changed is still in this folder (see `git diff --cached`):\n{stat}\n" if stat else "It had changed nothing yet.\n")
                     + f"What went wrong: {problem}.\n" + (f"The test output:\n{rep['tests']['output'][-2500:]}\n" if problem == "tests failed" and rep.get("tests") else "")
                     + "Go on from there and finish the task.")
        # no single try may eat all the time: a fresh start gets unstuck where going on does not
        _opencode(t, wt, rep, min(end - time.time(), max(3600, t["limit_h"] * 3600 / 2)), extra)
        if t.get("state") == "cancelled":
            return
        broken = _check(t, rep, repo, wt, t["base"]); names = rep["names"]
        if rep.get("interrupted"):
            n -= 1; problem = "it was interrupted (" + rep["interrupted"] + ")"; done = False; continue
        if rep.get("timed_out"):
            problem = "it ran out of time"
        elif rep.get("ai_exit") or rep.get("ai_error"):
            problem = "the AI stopped: " + (rep.get("ai_error") or f"exit {rep.get('ai_exit')}")
        elif broken:
            problem = broken
        elif not names:
            idle += 1
            if idle > 1:
                rep["outcome"] = "no-changes"; return
            problem = "it ended without changing any file. If nothing needs changing, say why"
        elif not asks_text and all(x.endswith((".md", ".txt")) for x in names):
            problem = "it only wrote notes. Make the change in the game or program itself"
        else:
            problem = ""
        rep["tries"].append({"secs": round(time.time() - t0), "problem": problem, "files": len(names)})
        done = not problem
        if done:
            break
        ev("nightshift", f"{t['title']}: try {n}: {problem[:200]}")
        if time.time() - t0 < 60:
            time.sleep(min(300, 30 * n))      # it fell over at once: give the cause time to pass
    _describe(t, rep, wt)
    if not done:
        rep["why"] = problem or "it ran out of time"
        if t["turn"] >= TURNS and not rep.get("names"):
            rep["outcome"] = "failed"; rep["error"] = rep.pop("why"); return
        rep["outcome"] = "unfinished"; return
    msg = f"Night shift: {t['title']}\n\n{t['prompt'][:1500]}\n\nMade unattended by MonARCH Night shift ({t['model']} model)."
    c, o = _git(wt, "commit", "-q", "-m", msg)
    if c:
        raise RuntimeError("commit failed: " + o[-400:])
    rep["commit"] = _git(wt, "rev-parse", "--short", "HEAD")[1].strip()
    if t["review"]:
        rep["why"] = "you asked to review it first"; _keep_branch(t, rep, True); return
    why = _land(t, rep, repo, wt, base, remote)
    if t.get("state") == "cancelled":
        return
    if not why:
        rep["outcome"] = "pushed" if remote else "merged"; return
    rep["why"] = why
    if why.startswith("the newest") and t["turn"] < TURNS:      # somebody changed the same lines: do it again on top of theirs
        t["resume"] = False; rep["outcome"] = "unfinished"; return
    _keep_branch(t, rep, True)


def _describe(t, rep, wt):
    rep["diffstat"] = _git(wt, "diff", "--cached", "--stat")[1][-4000:]
    rep["files_changed"] = len(rep.pop("names", []) or _git(wt, "diff", "--cached", "--name-only")[1].splitlines())
    rep["diff"] = _git(wt, "diff", "--cached")[1][:200_000]
    if rep["files_changed"]:
        rep["names"] = True
    else:
        rep.pop("names", None)


def _keep_branch(t, rep, committed=False):
    """The last resort: leave the work on its own branch for you to look at."""
    repo = _proj(t["project"]); wt = WORKD / t["id"]; br = f"nightshift/{t['id']}"
    if not committed:
        c, o = _git(wt, "commit", "-q", "-m", f"Night shift (not finished): {t['title']}\n\n{rep.get('why', '')}")
        if c:
            rep["outcome"] = "failed"; rep["error"] = rep.get("why") or o[-300:]; return
        rep["commit"] = _git(wt, "rev-parse", "--short", "HEAD")[1].strip()
    if _git(repo, "remote", "get-url", "origin")[0] == 0:
        c, o = _push(rep, wt, f"+HEAD:refs/heads/{br}")      # replaces only this task's own old branch
        rep["branch_pushed"] = c == 0
        if c:
            rep["push_output"] = o[-1500:]
    rep["outcome"] = "needs_review"


def _push(rep, wt, ref):
    c, o = _git(wt, "push", "origin", ref, timeout=300)
    if c and "GH007" in o:            # GitHub keeps your address private and refuses it: sign with its no-reply one
        c2, who = _run(["gh", "api", "user", "--jq", '"\\(.id)+\\(.login)@users.noreply.github.com"'], timeout=60)
        if c2 == 0 and "noreply" in who:
            _git(wt, "-c", f"user.email={who.strip()}", "commit", "--amend", "-q", "--no-verify", "--no-edit", "--reset-author")
            rep["commit"] = _git(wt, "rev-parse", "--short", "HEAD")[1].strip()
            c, o = _git(wt, "push", "origin", ref, timeout=300)
    return c, o


def _land(t, rep, repo, wt, base, remote):
    """Put finished work on the default branch, never forced. Returns why not, or ''."""
    for i in range(12):
        if t.get("state") == "cancelled":
            return "stopped"
        if remote:
            c, o = _push(rep, wt, f"HEAD:refs/heads/{base}")
            if c == 0:
                # bring your own copy up to date when nothing in it is unsaved, so ▶ plays the new version
                _git(repo, "fetch", "--quiet", "origin")
                if _git(repo, "rev-parse", "--abbrev-ref", "HEAD")[1].strip() == base and not _git(repo, "status", "--porcelain")[1].strip():
                    _git(repo, "merge", "--ff-only", "-q", f"origin/{base}")
                return ""
            rep["push_output"] = o[-1500:]
            if not re.search(r"non-fast-forward|fetch first|cannot lock ref|stale info", o):
                if re.search(r"could not resolve|unable to access|timed? ?out|connection|network|early eof|hung up|50\d", o, re.I) and not re.search(r"denied|40[13]", o, re.I):
                    ev("nightshift", f"{t['title']}: no way to reach the git server; trying again")
                    for _ in range(min(600, 15 * 2 ** i) // 5):
                        if t.get("state") == "cancelled":
                            return "stopped"
                        time.sleep(5)
                    continue
                return f"the push to {base} was refused"
            _git(repo, "fetch", "--quiet", "origin", timeout=300); onto = f"origin/{base}"
        else:
            br = f"nightshift/{t['id']}"
            if _git(repo, "rev-parse", "--abbrev-ref", "HEAD")[1].strip() == base:
                c, o = _git(repo, "merge", "--ff-only", "-q", br)     # git itself refuses to touch your unsaved files
            else:
                c, o = _git(repo, "fetch", "-q", ".", f"{br}:{base}")
            if c == 0:
                return ""
            if re.search(r"overwritten|unstaged|uncommitted", o):
                return f"you have unsaved changes to the same files in {base}"
            onto = base
        # the branch moved on meanwhile: put the work on top of it and test it again
        _git(wt, "checkout", "-q", "--", ".")       # files the tests touched
        if _git(wt, "rebase", "-q", onto)[0]:
            _git(wt, "rebase", "--abort")
            return f"the newest {base} changed the same lines"
        t["base"] = _git(wt, "rev-parse", onto)[1].strip()
        rep["commit"] = _git(wt, "rev-parse", "--short", "HEAD")[1].strip()
        tc = _tests(wt, t.get("test_cmd"))
        if tc:
            c, o = _run(["bash", "-lc", tc], cwd=wt, timeout=1800); _git(wt, "checkout", "-q", "--", "."); _git(wt, "clean", "-fdq")
            if c and not _failed_before(repo, onto, tc, o, wt):
                rep["tests"] = {"cmd": tc, "ok": False, "output": o[-6000:]}
                return f"the newest {base} and this work do not pass the tests together"
    return "the git server could not be reached for a long time" if remote else f"{base} kept changing"


def task_merge(tid):
    t = TASKS.get(tid) or {}
    repo = _proj(t.get("project")); br = f"nightshift/{tid}"
    remote = _git(repo, "remote", "get-url", "origin")[0] == 0
    base = _default_branch(repo, remote)
    if remote:
        _git(repo, "fetch", "--quiet", "origin")
        c, o = _git(repo, "push", "origin", f"{br}:{base}")
        if c:
            raise ValueError(f"{base} has moved on since the task ran; merge {br} by hand (git merge {br})")
        _git(repo, "push", "origin", "--delete", br)
    else:
        cur = _git(repo, "rev-parse", "--abbrev-ref", "HEAD")[1].strip()
        if cur != base or _git(repo, "merge", "--ff-only", "-q", br)[0]:
            raise ValueError(f"could not fast-forward {base}; merge {br} by hand")
    _git(repo, "branch", "-D", br)
    t["state"] = "done"; t["last"] = {**(t.get("last") or {}), "outcome": "merged"}; _save_tasks()
    X.on_task_done(t, "merged")
    ev("nightshift", f"merged {br} into {base}")
    return {"ok": True}


def task_discard(tid):
    t = TASKS.get(tid) or {}
    repo = _proj(t.get("project")); br = f"nightshift/{tid}"
    _git(repo, "branch", "-D", br)
    if _git(repo, "remote", "get-url", "origin")[0] == 0:
        _git(repo, "push", "origin", "--delete", br)
    t["state"] = "done"; t["last"] = {**(t.get("last") or {}), "outcome": "discarded"}; _save_tasks()
    ev("nightshift", f"threw away {br}")
    return {"ok": True}


def task_action(tid, action, b):
    if tid not in TASKS:
        raise ValueError("no such task")
    t = TASKS[tid]
    if action == "edit":
        return task_save(b, tid)
    if action == "delete":
        if NS["running"] == tid:
            raise ValueError("it is running: cancel it first")
        _drop_work(t)
        with L:
            TASKS.pop(tid, None)
        _save_tasks(); return {"ok": True}
    if action == "run-now":
        if NS["running"] == tid:
            raise ValueError("already running")
        if t["state"] not in ("waiting", "scheduled"):
            _fresh(t)
        t.pop("due", None); t["run_at"] = time.time() - 1; t["state"] = "scheduled"; _save_tasks()
        return {"ok": True, "blocked": busy_reason()}
    if action == "cancel":
        if NS["running"] == tid:         # the run sees this within seconds and stops the AI
            t["state"] = "cancelled"
        elif t["state"] in ("scheduled", "waiting"):
            t["state"] = "cancelled"; _drop_work(t); _fresh(t)
        _save_tasks(); return {"ok": True}
    if action == "merge":
        return task_merge(tid)
    if action == "discard":
        return task_discard(tid)
    raise ValueError("unknown action")


def report_get(rid):
    if not re.fullmatch(r"[0-9a-f]{8}-\d+", rid or ""):
        raise ValueError("bad report id")
    p = REPORTS / f"{rid}.json"
    if not p.exists():
        raise ValueError("no such report")
    return json.loads(p.read_text())


# ── 3D models with Sculta ────────────────────────────────────────────────
MODELS3D = HOME / "3D" / "sculta"
SPEC = {}


def _sculta_spec():
    """Sculta's own language reference, tested recipes and pitfalls (SKILL.md
    beside the build, sections 3 on), else the short `sculta spec`."""
    if "t" not in SPEC:
        txt = ""
        exe = shutil.which("sculta", path=ENV["PATH"])
        if exe:
            for d in Path(exe).resolve().parents:
                f = d / "SKILL.md"
                if f.is_file():
                    t = f.read_text(errors="replace")
                    i = t.find("## 3.")
                    txt = t[i:] if i >= 0 else t
                    break
        SPEC["t"] = txt[:16000] or _run(["sculta", "spec"], timeout=20)[1]
    return SPEC["t"]


def _code_block(s):
    m = re.findall(r"```(?:[a-zA-Z-]*)\n(.*?)```", s, re.S)
    return (m[-1] if m else s).strip()


def _run_3d(t, rep):
    name = slug(t["title"], 30) + "-" + time.strftime("%Y%m%d-%H%M")
    out = MODELS3D / name; out.mkdir(parents=True, exist_ok=True)
    sys_msg = ("You write Sculta-Pipe scripts (a 3D modeling language) and nothing else. Reply with ONE code block "
               "holding the whole script. Use only the functions and arguments in the reference below; start from the "
               "closest recipe. Sizes are in metres unless the script sets units(\"mm\"). The last named part is "
               "exported.\n\n" + _sculta_spec())
    msgs = [{"role": "system", "content": sys_msg}, {"role": "user", "content": t["prompt"]}]
    rep["attempts"] = []
    deadline = time.time() + t["limit_h"] * 3600
    for i in range(6):
        if t.get("state") == "cancelled" or time.time() > deadline:
            rep["outcome"] = "cancelled" if t.get("state") == "cancelled" else "failed"
            rep.setdefault("error", "it ran out of time"); shutil.rmtree(out, ignore_errors=True); return
        deadline += _ai_ready(t)
        if t.get("state") == "cancelled":
            continue
        r = G["ai_api"]("POST", "/v1/chat/completions", {"model": t["model"], "messages": msgs, "temperature": 0.2},
                        timeout=max(60, int(deadline - time.time())))
        reply = r["choices"][0]["message"]["content"]
        code = _code_block(reply)
        (out / "model.sculta").write_text(code + "\n")
        c, o = _run(["sculta", "eval", "--strict", "--critique", "-o", "model.glb,model.stl,model.step",
                     "--render", "preview.png", "--view", "quad", "model.sculta"], cwd=out, timeout=120)
        rep["attempts"].append({"ok": c == 0, "output": o[-1500:]})
        if c == 0:
            rep["outcome"] = "built"; rep["folder"] = str(out)
            rep["files"] = sorted(p.name for p in out.iterdir() if p.is_file())
            rep["ai_summary"] = o[-1500:]
            return
        msgs += [{"role": "assistant", "content": reply},
                 {"role": "user", "content": "Sculta rejected it:\n" + o[-1500:] + "\nFix the script and send the whole script again."}]
    rep["outcome"] = "failed"; rep["error"] = "Sculta could not build the model after 6 tries"
    rep["last_script"] = (out / "model.sculta").read_text(errors="replace")[-6000:] if (out / "model.sculta").exists() else ""
    shutil.rmtree(out, ignore_errors=True)    # only finished models stay in ~/3D/sculta


def model_file(rid, name):
    rep = report_get(rid)
    folder = Path(rep.get("folder") or "/nonexistent")
    p = (folder / Path(name).name)
    if not str(folder).startswith(str(MODELS3D)) or not p.is_file():
        raise ValueError("no such file")
    return p


# ── code chat: a small full-text index per project ───────────────────────
IDX = STATE / "codeindex"
SKIP = re.compile(r"(^|/)(node_modules|target|dist|build|\.godot|vendor|venv|\.venv|__pycache__|\.next|out|gen)/|"
                  r"\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|zst|tar|gguf|bin|so|a|o|exe|dll|apk|aab|mp[34]|wav|ogg|"
                  r"glb|gltf|stl|blend|ttf|otf|woff2?|lock)$|package-lock\.json$")
STOP = set("the a an and or of to in on for is are was it this that with how what where which who why do does can i my "
           "me we you be by from at as not if then else into about there their our your get set use used".split())


def _index(repo):
    IDX.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(IDX / (slug(str(repo.relative_to(HOME)), 60) + ".v2.db"))
    db.execute("create table if not exists files(path primary key, mtime)")
    db.execute("create virtual table if not exists chunks using fts5(path unindexed, start unindexed, text, tokenize='porter unicode61')")
    have = dict(db.execute("select path, mtime from files"))
    c, o = _git(repo, "ls-files", "-z", timeout=60)
    paths = [p for p in o.split("\0") if p and not SKIP.search(p)]
    seen = set()
    for rel in paths:
        f = repo / rel
        try:
            st = f.stat()
        except OSError:
            continue
        seen.add(rel)
        if st.st_size > 300_000 or have.get(rel) == st.st_mtime:
            continue
        try:
            raw = f.read_bytes()
        except OSError:
            continue
        if b"\0" in raw[:4096]:
            continue
        lines = raw.decode(errors="replace").splitlines()
        db.execute("delete from chunks where path = ?", (rel,))
        for i in range(0, max(len(lines), 1), 30):   # 40-line chunks, 10 lines overlap
            db.execute("insert into chunks values (?, ?, ?)", (rel, i + 1, rel + "\n" + "\n".join(lines[i:i + 40])))
        db.execute("insert or replace into files values (?, ?)", (rel, st.st_mtime))
    for rel in set(have) - seen:
        db.execute("delete from chunks where path = ?", (rel,)); db.execute("delete from files where path = ?", (rel,))
    db.commit()
    return db


def code_search(repo, question, budget=5000, most=5):
    db = _index(repo)
    words = [w for w in re.findall(r"[A-Za-z_][A-Za-z0-9_]{2,}", question) if w.lower() not in STOP]
    parts = []
    for w in words[:12]:
        parts.append(f'"{w}"')
        for sub in re.split(r"_|(?<=[a-z])(?=[A-Z])", w):   # snake_case and camelCase pieces too
            if len(sub) > 2 and sub.lower() not in STOP and sub != w:
                parts.append(f'"{sub}"')
    parts = list(dict.fromkeys(parts))
    if not parts:
        return []
    rows, seen = [], set()
    # every word in one chunk first, then most of them, then any
    for q in [" AND ".join(parts)] + ([" OR ".join(f"({a} AND {b})" for i, a in enumerate(parts) for b in parts[i + 1:])] if len(parts) > 2 else []) + [" OR ".join(parts)]:
        for row in db.execute("select path, start, text, bm25(chunks) as r from chunks where chunks match ? order by r limit 12", (q,)):
            if (row[0], row[1]) not in seen:
                seen.add((row[0], row[1])); rows.append(row)
        if len(rows) >= 6:
            break
    out, used = [], 0
    for path, start, text, _ in rows:
        body = text.split("\n", 1)[1] if "\n" in text else text
        if used + len(body) > budget:
            continue
        out.append({"path": path, "line": int(start), "text": body}); used += len(body)
        if len(out) >= most:
            break
    return out


def code_chat(messages, project):
    t0 = time.time()
    repo = _proj(project)
    q = next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user"), "")
    hits = code_search(repo, q)
    ctx = "\n\n".join(f"--- {h['path']}:{h['line']}\n{h['text']}" for h in hits) or "(nothing in the project matched)"
    cur, st = G["ai_loaded"]()
    # whatever is loaded answers: on this CPU the small chat model reads no faster than
    # the 35B-A3B one, so swapping models would only add a load; nothing loaded: chat
    model = cur or "chat"
    sys_msg = (f"You answer questions about the project {repo.name}. Use the excerpts below (file:line headers). "
               "Cite file:line for every claim. If the excerpts do not answer it, say which files to look at. Be brief.\n\n" + ctx)
    hist = [m for m in messages[-6:] if m.get("role") in ("user", "assistant")]
    r = G["ai_api"]("POST", "/v1/chat/completions", {"model": model, "messages": [{"role": "system", "content": sys_msg}] + hist,
                                                     "temperature": 0.2, "max_tokens": 700,
                                                     "chat_template_kwargs": {"enable_thinking": False}}, timeout=600)
    return {"reply": r["choices"][0]["message"]["content"], "sources": [f"{h['path']}:{h['line']}" for h in hits],
            "model": model, "seconds": round(time.time() - t0, 1)}


# ── playtest builds (Godot) ──────────────────────────────────────────────
GAMES = {}
GFILE = STATE / "playtest.json"
PT = DATA / "playtest"
GBUILD = {"running": None}


def _load_games():
    GAMES.clear(); GAMES.update(_jload(GFILE, {}))


def _save_games():
    with L:
        _jsave(GFILE, GAMES)


def godot_version():
    v = _run(["godot", "--version"], timeout=20)[1].strip().splitlines()[-1:]   # 4.8.stable.arch_linux.<hash>
    m = re.match(r"(\d+\.\d+(?:\.\d+)?)\.(\w+)", v[0] if v else "")
    return (m.group(1), m.group(2)) if m else (None, None)


def templates_dir():
    ver, kind = godot_version()
    return HOME / ".local/share/godot/export_templates" / f"{ver}.{kind}", ver, kind


def ensure_templates(android=False):
    d, ver, kind = templates_dir()
    need = ["linux_release.x86_64", "linux_debug.x86_64"] + (["android_release.apk", "android_debug.apk", "android_source.zip"] if android else [])
    if all((d / n).exists() for n in need):
        return d
    if not ver:
        raise RuntimeError("Godot is not installed (sudo pacman -S godot)")
    url = f"https://github.com/godotengine/godot/releases/download/{ver}-{kind}/Godot_v{ver}-{kind}_export_templates.tpz"
    tmp = PT / "templates.tpz"
    ev("playtest", f"downloading Godot {ver} export templates once (about 1 GB; only what is needed is kept)")
    c, o = _run(["curl", "-fL", "--retry", "5", "-C", "-", "-o", str(tmp), url], timeout=7200)
    if c:
        raise RuntimeError("could not download the export templates: " + o[-300:])
    d.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(tmp) as z:
        for n in z.namelist():
            base = n.split("/", 1)[-1]
            if base in need or base == "version.txt":
                with z.open(n) as src, (d / base).open("wb") as dst:
                    shutil.copyfileobj(src, dst)
    for n in ("linux_release.x86_64", "linux_debug.x86_64"):
        (d / n).chmod(0o755)
    tmp.unlink(missing_ok=True)
    return d


PRESET = """[preset.{n}]

name="{name}"
platform="{platform}"
runnable=true
export_filter="all_resources"
include_filter=""
exclude_filter=""
export_path="{path}"

[preset.{n}.options]

{opts}
"""


def game_add(b):
    src = (b.get("source") or "").strip()
    if not src:
        raise ValueError("pick a Godot project folder, or give a GitHub repo as owner/name")
    gid = uuid.uuid4().hex[:8]
    if re.fullmatch(r"[\w.-]+/[\w.-]+", src) and not src.startswith(("~", "/")):
        origin, name = f"https://github.com/{src}.git", src.split("/")[1]
    else:
        p = _proj(src); origin, name = str(p), p.name
    with L:
        GAMES[gid] = {"id": gid, "name": name, "origin": origin, "mobile": bool(b.get("mobile")), "builds": [], "last_commit": ""}
    _save_games()
    threading.Thread(target=game_build, args=(gid, True), daemon=True).start()
    return GAMES[gid]


def _sync_src(g):
    src = PT / "src" / g["id"]
    if not (src / ".git").exists():
        src.parent.mkdir(parents=True, exist_ok=True)
        if g["origin"].startswith("https://github.com/"):
            c, o = _run(["gh", "repo", "clone", g["origin"][19:-4], str(src), "--", "--depth", "50"], timeout=900)
        else:
            c, o = _run(["git", "clone", "--quiet", g["origin"], str(src)], timeout=900)
        if c:
            raise RuntimeError("could not get the game's code: " + o[-300:])
    _git(src, "fetch", "--quiet", "origin", timeout=600)
    head = _git(src, "rev-parse", "--abbrev-ref", "origin/HEAD")[1].strip() or "origin/main"
    _git(src, "reset", "--hard", "--quiet", head); _git(src, "clean", "-fdq")
    return src, _git(src, "rev-parse", "--short", "HEAD")[1].strip()


def game_build(gid, force=False):
    g = GAMES.get(gid)
    if not g or GBUILD["running"]:
        return
    GBUILD["running"] = gid
    rec = {"t": time.time(), "ok": False}
    try:
        src, commit = _sync_src(g)
        if commit == g.get("last_commit") and not force:
            return
        rec["commit"] = commit
        roots = sorted(src.rglob("project.godot"), key=lambda p: len(p.parts))
        if not roots:
            raise RuntimeError("no project.godot in this repo")
        proj = roots[0].parent
        tdir = ensure_templates(android=g.get("mobile"))
        n = len(g["builds"]) + 1
        out = PT / "builds" / gid / f"{int(time.time())}-{commit}"; out.mkdir(parents=True, exist_ok=True)
        lin = out / "linux"; lin.mkdir()
        presets = [PRESET.format(n=0, name="MonARCH Linux", platform="Linux", path="",
                                 opts=f'custom_template/release="{tdir}/linux_release.x86_64"\ncustom_template/debug="{tdir}/linux_debug.x86_64"\n'
                                      'binary_format/embed_pck=true\nbinary_format/architecture="x86_64"')]
        if g.get("mobile"):
            presets.append(PRESET.format(n=1, name="MonARCH Android", platform="Android", path="",
                                         opts='gradle_build/use_gradle_build=false\npackage/unique_name="dev.monarch.playtest.' + slug(g["name"], 20).replace("-", "") + '"\n'
                                              'architectures/arm64-v8a=true\narchitectures/x86_64=false'))
        ep = proj / "export_presets.cfg"
        ep.write_text("\n".join(presets))     # only in our copy; never committed
        exe = lin / (slug(g["name"], 30) + ".x86_64")
        c, o = _run(["godot", "--headless", "--path", str(proj), "--import"], timeout=1800)
        c, o = _run(["godot", "--headless", "--path", str(proj), "--export-release", "MonARCH Linux", str(exe)], timeout=1800)
        rec["log"] = o[-3000:]
        if c or not exe.exists():
            raise RuntimeError("the Linux export failed (see the log)")
        zp = out / (slug(g["name"], 30) + "-linux.zip")
        with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
            for f in lin.iterdir():
                z.write(f, f.name)
        shutil.rmtree(lin)
        rec["files"] = [zp.name]
        if g.get("mobile"):
            apk = out / (slug(g["name"], 30) + ".apk")
            c, o = _run(["godot", "--headless", "--path", str(proj), "--export-debug", "MonARCH Android", str(apk)], timeout=1800)
            if c == 0 and apk.exists():
                rec["files"].append(apk.name)
            else:
                rec["android_log"] = o[-2000:]
        rec["ok"] = True; rec["dir"] = out.name
        g["last_commit"] = commit
        notify("playtest", f"{g['name']} build ready", f"commit {commit}: ▶ play in the dashboard app")
    except Exception as e:
        rec["error"] = str(e)
        notify("playtest", f"{g['name']} build failed", str(e)[:200], "error")
    finally:
        if "commit" in rec or rec.get("error"):
            g["builds"] = ([rec] + g["builds"])[:5]
            keep = {b.get("dir") for b in g["builds"]}
            for d in (PT / "builds" / gid).glob("*") if (PT / "builds" / gid).exists() else []:
                if d.name not in keep:
                    shutil.rmtree(d, ignore_errors=True)
            _save_games()
        GBUILD["running"] = None


def playtest_loop():
    while True:
        time.sleep(600)
        if busy_reason() or NS["running"]:
            continue
        for gid in list(GAMES):
            try:
                game_build(gid)
            except Exception as e:
                ev("playtest", f"{gid}: {e}", "error")


def game_action(gid, action, b):
    g = GAMES.get(gid)
    if not g:
        raise ValueError("no such game")
    if action == "build":
        if GBUILD["running"]:
            raise ValueError("another build is running")
        threading.Thread(target=game_build, args=(gid, True), daemon=True).start(); return {"ok": True}
    if action == "mobile":
        g["mobile"] = bool(b.get("on")); _save_games(); return {"ok": True}
    if action == "remove":
        with L:
            GAMES.pop(gid, None)
        _save_games()
        shutil.rmtree(PT / "builds" / gid, ignore_errors=True); shutil.rmtree(PT / "src" / gid, ignore_errors=True)
        return {"ok": True}
    raise ValueError("unknown action")


def build_file(gid, bdir, name):
    p = PT / "builds" / gid / Path(bdir).name / Path(name).name
    if not p.is_file():
        raise ValueError("no such build")
    return p


# ── backups: the PC's restic repository on this machine ──────────────────
BREPO = HOME / "Backups" / "pc"
BPASS = CFG / "backup.pass"
BCACHE = {"t": 0, "data": None}


def _restic(*a, timeout=3600):
    env = dict(ENV, RESTIC_REPOSITORY=str(BREPO), RESTIC_PASSWORD_FILE=str(BPASS))
    return _run(["restic", *a], timeout=timeout, env=env)


def backup_setup():
    if not shutil.which("restic"):
        raise ValueError("restic is not installed on the server (monarch server install)")
    if not BPASS.exists():
        BPASS.write_text(base64.urlsafe_b64encode(os.urandom(24)).decode()); BPASS.chmod(0o600)
    if not (BREPO / "config").exists():
        BREPO.mkdir(parents=True, exist_ok=True)
        c, o = _restic("init", timeout=120)
        if c:
            raise ValueError("could not create the backup store: " + o[-300:])
        ev("backups", "made the backup store for your PC")
    import getpass
    return {"repo": f"sftp:{getpass.getuser()}@{os.uname().nodename}:{BREPO}", "path": str(BREPO), "password": BPASS.read_text().strip(),
            "keep": ["--keep-daily", "7", "--keep-weekly", "4", "--keep-monthly", "6"]}


def backups(refresh=False):
    if not (BREPO / "config").exists():
        return {"ready": False, "snapshots": [], "size": 0}
    if BCACHE["data"] and not refresh and time.time() - BCACHE["t"] < 300:
        return BCACHE["data"]
    c, o = _restic("snapshots", "--json", timeout=120)
    snaps = json.loads(o) if c == 0 and o.strip().startswith("[") else []
    size = sum(f.stat().st_size for f in BREPO.rglob("*") if f.is_file())
    data = {"ready": True, "size": size, "warn": size > 50e9,
            "snapshots": [{"id": s["id"], "short": s.get("short_id", s["id"][:8]), "time": s.get("time"), "host": s.get("hostname"),
                           "paths": s.get("paths", []), "added": (s.get("summary") or {}).get("data_added"),
                           "files": (s.get("summary") or {}).get("total_files_processed")} for s in reversed(snaps)]}
    BCACHE.update(t=time.time(), data=data)
    return data


def backup_delete(ids=None, older_days=None):
    if older_days:
        cut = datetime.now().astimezone() - timedelta(days=float(older_days))
        ids = [s["id"] for s in backups(True)["snapshots"] if s["time"] and datetime.fromisoformat(s["time"].replace("Z", "+00:00")) < cut]
    ids = [i for i in (ids or []) if re.fullmatch(r"[0-9a-f]{8,64}", i)]
    if not ids:
        raise ValueError("no backups picked")

    def go():
        c, o = _restic("forget", "--prune", *ids, timeout=7200)
        BCACHE["t"] = 0
        if c == 0:
            notify("backups", f"Deleted {len(ids)} backup{'s' if len(ids) != 1 else ''}", "space given back")
        else:
            notify("backups", "Deleting backups failed", o[-200:], "error")
    threading.Thread(target=go, daemon=True).start()
    return {"ok": True, "deleting": len(ids)}


# ── ad blocking (AdGuard Home) ───────────────────────────────────────────
ADG_CONF = CFG / "adguard.json"     # {"url": "http://127.0.0.1:3000", "user": ..., "password": ...}


def _adg(path, body=None):
    c = _jload(ADG_CONF, None)
    if not c:
        raise ValueError("ad blocking is not set up (monarch server adblock)")
    req = urllib.request.Request(c["url"] + path, data=json.dumps(body).encode() if body is not None else None,
                                 method="POST" if body is not None else "GET",
                                 headers={"Authorization": "Basic " + base64.b64encode(f"{c['user']}:{c['password']}".encode()).decode(),
                                          "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as r:
        t = r.read()
        return json.loads(t) if t.strip().startswith((b"{", b"[")) else {}


def adblock_state():
    if not ADG_CONF.exists():
        return {"installed": False}
    try:
        st = _adg("/control/status"); s = _adg("/control/stats")
        return {"installed": True, "running": True, "on": st.get("protection_enabled"),
                "paused_until": st.get("protection_disabled_until"),
                "queries": s.get("num_dns_queries"), "blocked": s.get("num_blocked_filtering"),
                "address": (G["_slow"]["data"].get("link") or {}).get("address", "")}
    except Exception as e:
        return {"installed": True, "running": False, "error": str(e)}


def adblock_set(action):
    if action == "on":
        _adg("/control/protection", {"enabled": True})
    elif action == "off":
        _adg("/control/protection", {"enabled": False})
    elif action == "pause":
        _adg("/control/protection", {"enabled": False, "duration": 600000})
    else:
        raise ValueError("action: on, off or pause")
    ev("adblock", {"on": "ad blocking on", "off": "ad blocking off", "pause": "ad blocking paused for 10 minutes"}[action])
    return adblock_state()


# ── files for your PC: dropped on the remote desktop's "to my PC" box ────
OUTBOX = []
OUTF = STATE / "outbox.json"


def _load_outbox():
    now = time.time()
    OUTBOX[:] = [o for o in _jload(OUTF, []) if now - o["t"] < 86400 and Path(o["path"]).is_file()]


def outbox_add(path):
    p = Path(os.path.expanduser(str(path or ""))).resolve()
    if not str(p).startswith(str(HOME) + "/") and not str(p).startswith("/tmp/"):
        raise ValueError("only files in your home folder can be sent")
    if not p.is_file():
        raise ValueError("only files can be sent (zip a folder first)")
    if any(part.startswith(".") for part in p.relative_to(p.anchor).parts[:-1]) and ".local/share/monarch" not in str(p):
        raise ValueError("files in hidden folders are not sent")
    o = {"id": uuid.uuid4().hex[:10], "t": time.time(), "path": str(p), "name": p.name, "size": p.stat().st_size}
    with L:
        _load_outbox(); OUTBOX.append(o); del OUTBOX[:-50]; _jsave(OUTF, OUTBOX, private=True)
    notify("outbox", f"File for your PC: {p.name}", f"{p.stat().st_size / 1e6:.1f} MB, drag it from the MonARCH shelf",
           data={"id": o["id"], "name": o["name"], "size": o["size"]})
    return {k: o[k] for k in ("id", "name", "size")}


def outbox_list():
    with L:
        _load_outbox()
        return [{k: o.get(k) for k in ("id", "name", "size", "t", "got")} for o in reversed(OUTBOX)]


def outbox_file(oid, name):
    with L:
        _load_outbox()
        o = next((o for o in OUTBOX if o["id"] == oid and o["name"] == name), None)
        if o:   # when a device last downloaded it (the dashboard shows "picked up")
            o["got"] = time.time(); _jsave(OUTF, OUTBOX, private=True)
    if not o:
        raise ValueError("that file is no longer offered (they last a day)")
    return Path(o["path"])


# ── app downloads ────────────────────────────────────────────────────────
APPS = DATA / "apps"


def apps():
    out = []
    for p in sorted(APPS.glob("*")):
        if p.is_file() and p.suffix in (".zst", ".deb", ".AppImage", ".apk") or p.name == "SHA256SUMS":
            out.append({"name": p.name, "size": p.stat().st_size, "t": p.stat().st_mtime})
    return out


def app_file(name):
    p = APPS / Path(name).name
    if not p.is_file():
        raise ValueError("no such file")
    return p



# ── home VPN (WireGuard wg0 + its web page; see monarch-vpn) ─────────────
VPN_DIR = HOME / "VPN"


def vpn_state():
    try:
        d = json.loads(Path("/run/monarch/vpn.json").read_text())
    except Exception:
        return {"installed": Path("/etc/systemd/system/wg-dashboard.service").exists(), "up": False}
    d["installed"] = True
    d["stale"] = time.time() - d.get("t", 0) > 120
    d["profiles"] = sorted(p.stem for p in VPN_DIR.glob("*.conf")) if VPN_DIR.is_dir() else []
    d["lan"] = _lan_ip()
    return d


def _lan_ip():
    try:
        out = subprocess.run(["ip", "-4", "-o", "addr", "show", "scope", "global"], capture_output=True, text=True, timeout=3).stdout
        for line in out.splitlines():
            f = line.split()
            if f[1] not in ("tailscale0", "wg0") and not f[1].startswith(("docker", "br-", "virbr")):
                return f[3].split("/")[0]
    except Exception:
        pass
    return ""


def vpn_file(name, kind):
    name = Path(name).name
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", name):
        raise ValueError("no such profile")
    p = VPN_DIR / (f"{name}.conf" if kind == "conf" else f"{name}-qr.png")
    if not p.is_file():
        raise ValueError("no such profile")
    return p


# ── sprites: Pixelorama + monarch-sprite (game art) ───────────────────────
_PX = {"t": 0, "v": None}


def sprites_state():
    if time.time() - _PX["t"] > 30 or _PX["v"] is None:
        try:
            r = subprocess.run([LOCAL_BIN + "/monarch-sprite", "status", "--json"], capture_output=True, text=True, timeout=10, env=ENV)
            _PX["v"] = json.loads(r.stdout)
        except Exception as e:
            _PX["v"] = {"installed": False, "error": str(e)}
        _PX["t"] = time.time()
    return _PX["v"]


# ── games: pick 2D (Pixelorama sprites) or 3D (Sculta models) ────────────
GAMES_DIR = Path(os.environ.get("MONARCH_GAMES_DIR") or HOME / "Games")
GAME_TOOLS = {"2d": "Pixelorama sprites", "3d": "Sculta models"}
GAME_PROMPT = {
    "2d": """Build the smallest playable version of this 2D pixel-art game in this Godot 4
project: {idea}

Read AGENTS.md first and follow its pipeline. ALL art is pixel art: draw each
frame as a PNG with a short Pillow script (one palette for the whole game,
transparent background, 1-px dark outline) into art/, then turn frames into
SpriteFrames with `monarch-sprite sheet ... --godot` and use them with
AnimatedSprite2D. Tiles: one PNG grid for a TileSet. Replace the starter
sprite with the game's own art. The person touches up the art in Pixelorama
afterwards, so keep every sprite as its own PNG. Do not use Sculta or 3D.
Then `monarch game check .` must pass. End with how to play and what to tune.""",
    "3d": """Build the smallest playable version of this 3D game in this Godot 4 project:
{idea}

Read AGENTS.md first and follow its pipeline. Every model (characters, props,
level pieces) is a Sculta script in sculta/<name>.sculta (read `sculta spec`
first), built with `monarch game models .` into assets/models/*.glb and
loaded in scenes; strict mode must pass. Keep models low-poly and lights few
(Intel iGPU). Pixel sprites only for UI or particles, via monarch-sprite.
Then `monarch game check .` must pass. End with how to play and what to tune.""",
}


def _game_kind(d):
    f = d / ".monarch-game"
    if f.exists():
        k = f.read_text().strip()
        if k in GAME_TOOLS:
            return k
    if any((d / "sculta").glob("*.sculta")):
        return "3d"
    return "2d" if any((d / "art").glob("*.tres")) else "3d"


def games_list():
    out = []
    if GAMES_DIR.is_dir():
        with L:
            tasks = list(TASKS.values())
        for d in sorted(GAMES_DIR.iterdir()):
            if not (d / "project.godot").exists():
                continue
            k = _game_kind(d); rel = "~/" + str(d.relative_to(HOME)) if str(d).startswith(str(HOME)) else str(d)
            ts = sorted([t for t in tasks if t.get("project") == rel], key=lambda t: t.get("run_at", 0))
            last = ts[-1] if ts else None
            out.append({"name": d.name, "path": rel, "kind": k, "tool": GAME_TOOLS[k],
                        "sprites": len(list((d / "art").glob("*.tres"))), "pngs": len(list((d / "art").rglob("*.png"))),
                        "pxo": len(list((d / "art").rglob("*.pxo"))), "models": len(list((d / "assets/models").glob("*.glb"))),
                        "mtime": max((p.stat().st_mtime for p in (d, d / ".git") if p.exists()), default=0),
                        "task": {k2: last.get(k2) for k2 in ("id", "state", "title", "run_at", "last")} if last else None})
    return {"games": sorted(out, key=lambda g: -g["mtime"]), "dir": str(GAMES_DIR),
            "pixelorama": {k: sprites_state().get(k) for k in ("installed", "version", "running")},
            "sculta": bool(shutil.which("sculta", path=ENV["PATH"]))}


def game_new(b):
    name = re.sub(r"\s+", " ", (b.get("name") or "").strip())[:60]
    kind = b.get("kind")
    if not name:
        raise ValueError("name the game")
    if kind not in GAME_TOOLS:
        raise ValueError("pick 2D or 3D")
    c, o = _run([LOCAL_BIN + "/monarch-game", "new", name, "--" + kind], timeout=600,
                env=dict(ENV, MONARCH_GAMES_DIR=str(GAMES_DIR)))
    if c:
        raise ValueError((o.strip().splitlines() or ["could not make the game"])[-1][-300:])
    d = GAMES_DIR / re.sub(r"[^A-Za-z0-9_-]+", "-", name)
    ev("games", f"new {kind.upper()} game: {name} ({GAME_TOOLS[kind]})")
    res = {"name": d.name, "path": "~/" + str(d.relative_to(HOME)), "kind": kind, "tool": GAME_TOOLS[kind], "task": None}
    idea = (b.get("idea") or "").strip()
    if idea and b.get("scores"):          # only when asked for
        idea += "\n\n" + X.SCORE_RULES
    X._SRC["t"] = 0
    if idea and b.get("when") != "none":
        res["task"] = game_task(d, kind, idea, b)
    return res


def game_task(d, kind, idea, b):
    when = b.get("when") or "now"
    run_at = time.time() if when == "now" else float(when)
    return task_save({"kind": "code", "project": str(d), "agent": "game-dev",
                      "prompt": GAME_PROMPT[kind].format(idea=idea[:6000]),
                      "title": f"{d.name} ({kind.upper()}): {idea.splitlines()[0][:50]}",
                      "model": b.get("model") or "fast", "run_at": run_at, "limit_h": b.get("limit_h") or 6,
                      "test_cmd": LOCAL_BIN + "/monarch-game check ."})


def game_more(name, b):
    d = GAMES_DIR / Path(name).name
    if not (d / "project.godot").exists():
        raise ValueError("no such game")
    idea = (b.get("idea") or "").strip()
    if not idea:
        raise ValueError("say what to add or change")
    kind = _game_kind(d)
    prompt = GAME_PROMPT[kind].split("\n\n", 1)[1]          # the same art rules
    return task_save({"kind": "code", "project": str(d), "agent": "game-dev",
                      "prompt": f"Work on this {kind.upper()} Godot game: {idea[:6000]}\n\n" + prompt,
                      "title": f"{d.name}: {idea.splitlines()[0][:60]}", "model": b.get("model") or "fast",
                      "run_at": time.time() if (b.get("when") or "now") == "now" else float(b["when"]),
                      "limit_h": b.get("limit_h") or 6, "test_cmd": LOCAL_BIN + "/monarch-game check ."})


def game_open_art(name):
    d = GAMES_DIR / Path(name).name
    if not (d / "art").is_dir():
        raise ValueError("this game has no art folder")
    files = sorted((d / "art").glob("*.pxo")) or sorted((d / "art").glob("*.png"))
    subprocess.Popen([LOCAL_BIN + "/monarch-sprite", "open", *map(str, files[:8])], env=ENV,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    return {"opened": [f.name for f in files[:8]]}

# ── status extras and routing ────────────────────────────────────────────
def status_extra():
    bios = ""
    try:
        bios = Path("/sys/class/firmware-attributes/hp-bioscfg/attributes/Battery Health Manager/current_value").read_text().strip()
    except Exception:
        pass
    cur = TASKS.get(NS["running"] or "")
    return {"notices_last": NOTICES[-1]["id"] if NOTICES else 0, "battery_bios": bios,
            "nightshift": {"running": cur["title"] if cur else "", "next": min([t["run_at"] for t in TASKS.values() if t.get("state") in ("scheduled", "waiting")] or [0])},
            "playtest_building": GAMES.get(GBUILD["running"] or "", {}).get("name", ""),
            "pixelorama": {k: sprites_state().get(k) for k in ("installed", "version", "running")},
            **X.status_extra()}


def get(path, q):
    """GET routes: a JSON-able result, ("file", Path), or None when not ours."""
    one = lambda k, d="": q.get(k, [d])[0]
    if path == "/api/notices":
        return notices(int(one("since", "0") or 0))
    if path == "/api/clipboard":
        with L:
            return {"clips": list(reversed(CLIPS))}
    if path == "/api/nightshift":
        return task_list()
    m = re.match(r"^/api/nightshift/report/([0-9a-f]{8}-\d+)$", path)
    if m:
        return report_get(m.group(1))
    m = re.match(r"^/api/nightshift/report/([0-9a-f]{8}-\d+)/file/([^/]+)$", path)
    if m:
        return ("file", model_file(m.group(1), m.group(2)))
    if path == "/api/playtest":
        return {"games": list(GAMES.values()), "building": GBUILD["running"], "godot": godot_version()[0]}
    m = re.match(r"^/api/playtest/([0-9a-f]{8})/([^/]+)/([^/]+)$", path)
    if m:
        return ("file", build_file(*m.groups()))
    if path == "/api/backups":
        return backups(one("refresh") == "1")
    if path == "/api/adblock":
        return adblock_state()
    if path == "/api/apps":
        return apps()
    if path == "/api/outbox":
        return outbox_list()
    if path == "/api/games":
        return games_list()
    if path == "/api/sprites":
        return sprites_state()
    if path == "/api/vpn":
        return vpn_state()
    m = re.match(r"^/api/vpn/(conf|qr)/([^/]+)$", path)
    if m:
        return ("file", vpn_file(m.group(2), m.group(1)))
    m = re.match(r"^/api/outbox/([0-9a-f]{10})/([^/]+)$", path)
    if m:
        from urllib.parse import unquote
        return ("file", outbox_file(m.group(1), unquote(m.group(2))))
    m = re.match(r"^/api/apps/([^/]+)$", path)
    if m:
        return ("file", app_file(m.group(1)))
    return X.get(path, q)


def post(path, b):
    r = X.post(path, b)
    if r is not None:
        return r
    if path == "/api/clipboard":
        return clip_add(b.get("text"), b.get("from") or "dashboard")
    if path == "/api/clipboard/laptop":
        return clip_from_laptop()
    if path == "/api/clipboard/clear":
        return clip_clear()
    if path == "/api/outbox":
        return outbox_add(b.get("path"))
    if path == "/api/nightshift":
        return task_save(b)
    m = re.match(r"^/api/nightshift/([0-9a-f]{8})/(edit|delete|run-now|cancel|merge|discard)$", path)
    if m:
        return task_action(m.group(1), m.group(2), b)
    if path == "/api/codechat":
        return code_chat(b.get("messages") or [], b.get("project"))
    if path == "/api/playtest":
        return game_add(b)
    m = re.match(r"^/api/playtest/([0-9a-f]{8})/(build|mobile|remove)$", path)
    if m:
        return game_action(m.group(1), m.group(2), b)
    if path == "/api/backups/setup":
        return backup_setup()
    if path == "/api/backups/delete":
        return backup_delete(b.get("ids"), b.get("older_days"))
    if path == "/api/adblock":
        return adblock_set(b.get("action"))
    if path == "/api/games":
        return game_new(b)
    m = re.match(r"^/api/games/([A-Za-z0-9_-]+)/(more|open-art)$", path)
    if m:
        return game_more(m.group(1), b) if m.group(2) == "more" else game_open_art(m.group(1))
    return None
