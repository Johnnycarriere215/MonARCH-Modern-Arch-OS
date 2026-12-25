// The second half of the dashboard, loaded after app.js and using its helpers:
// settings, moving and hiding cards, the command bar, screensaver and sounds,
// the arcade with its bug lists and score boards, and the cards briefing,
// notes, files, sites, devices, gallery and AI report.
"use strict";
const APP = window.monarchApp || null;                  // set inside the apps
const playBase = () => APP?.base ?? cfg.base;           // where a game's page is loaded from
const cardOf = (id) => document.querySelector(`.card[data-card="${id}"]`);
const cardName = (c) => { const h = c.querySelector("h3").cloneNode(true); h.querySelectorAll("em,button,label,a,span,select,div,input").forEach((x) => x.remove()); return h.textContent.trim(); };
const quiet = (f) => async (...a) => { try { return await f(...a); } catch (e) { if (e.message !== "token") flash(e.message); } };
const tonight = () => { const d = new Date(); d.setHours(25, 0, 0, 0); return d.getTime() / 1000; };
const setHtml = (n, h) => { if (n._h !== h) { n._h = h; n.innerHTML = h; } };   // no redraw when nothing changed

// ── cards: order, hidden, and (desktop app only) size ────────────────────
const GRID = $("#cards"), CARD0 = [...GRID.children].map((c) => c.dataset.card);
const LAY = Object.assign({ order: [], off: [], size: {} }, (() => { try { return JSON.parse(localStorage.getItem("monarch.cards")) || {}; } catch { return {}; } })());
const laySave = () => localStorage.setItem("monarch.cards", JSON.stringify(LAY));
function layApply() {
  // cards that are new since the order was saved go after the one they follow by default
  const order = LAY.order.filter((k) => CARD0.includes(k));
  if (order.length) CARD0.forEach((k, i) => { if (!order.includes(k)) order.splice(i ? order.indexOf(CARD0[i - 1]) + 1 : 0, 0, k); });
  (order.length ? order : CARD0).forEach((k, i) => { const c = cardOf(k); if (GRID.children[i] !== c) GRID.insertBefore(c, GRID.children[i]); });
  for (const k of CARD0) {
    const c = cardOf(k), z = NATIVE ? LAY.size[k] : null;
    c.classList.toggle("off", LAY.off.includes(k)); c.classList.toggle("sized", !!z?.h);
    z?.w ? c.style.setProperty("--w", z.w) : c.style.removeProperty("--w"); c.style.height = z?.h ? z.h + "px" : "";
  }
}
const layOrder = () => { LAY.order = [...GRID.children].map((c) => c.dataset.card); laySave(); };
function cardShow(k, on) { LAY.off = LAY.off.filter((x) => x !== k); if (!on) LAY.off.push(k); laySave(); layApply(); }
function cardGo(k) {
  if (LAY.off.includes(k)) cardShow(k, true);
  const c = cardOf(k); if (!c) return;
  c.scrollIntoView({ block: "center" }); c.animate([{ outline: "2px solid var(--acc)" }, { outline: "2px solid transparent" }], 1400);
}
function arrange(on) {
  if (!NATIVE) return;
  document.body.classList.toggle("arrange", on); $("#arrangeBar").hidden = !on;
  for (const c of GRID.children) { c.querySelector(":scope > .grip")?.remove(); if (on) { c.scrollTop = 0; const g = document.createElement("i"); g.className = "grip"; c.append(g); } }
}
if (NATIVE) {
  let drag = null;
  GRID.addEventListener("pointerdown", (e) => {
    if (!document.body.classList.contains("arrange") || e.button) return;
    const c = e.target.closest(".card"), grip = e.target.closest(".grip"), head = e.target.closest(".card > h3");
    if (!c || (!grip && !head) || e.target.closest("button,label,a,input")) return;
    e.preventDefault(); const r = c.getBoundingClientRect();
    drag = { c, grip: !!grip, x: e.clientX, y: e.clientY, w: r.width, h: r.height, id: e.pointerId };
    GRID.setPointerCapture(e.pointerId); if (head) c.classList.add("drag");
  });
  GRID.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.grip) {
      const st = getComputedStyle(GRID), gap = parseFloat(st.columnGap), col = (GRID.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) + gap) / 12;
      const w = Math.max(2, Math.min(12, Math.round((drag.w + e.clientX - drag.x + gap) / col))), h = Math.max(120, Math.round((drag.h + e.clientY - drag.y) / 10) * 10);
      LAY.size[drag.c.dataset.card] = { w, h }; drag.c.classList.add("sized"); drag.c.style.setProperty("--w", w); drag.c.style.height = h + "px";
      return;
    }
    if (e.clientY < 60) scrollBy(0, -18); else if (e.clientY > innerHeight - 60) scrollBy(0, 18);
    const o = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest?.(".card")).find((n) => n && n !== drag.c); if (!o) return;
    const r = o.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2, ref = after ? o.nextElementSibling : o;
    if (ref !== drag.c && ref !== drag.c.nextElementSibling) GRID.insertBefore(drag.c, ref);
  });
  const end = () => { if (!drag) return; drag.c.classList.remove("drag"); drag.grip ? laySave() : layOrder(); drag = null; };
  GRID.addEventListener("pointerup", end); GRID.addEventListener("pointercancel", end);
  $("#arrangeRow").hidden = false; $("#arrangeBtn").onclick = () => { $("#prefsDlg").close(); arrange(true); GRID.scrollIntoView(); };
  $("#arrangeDone").onclick = () => arrange(false);
}
layApply();

// ── settings ─────────────────────────────────────────────────────────────
function prefsCards() {
  $("#setCards").innerHTML = [...GRID.children].map((c) => { const k = c.dataset.card;
    return `<div><label class="check"><input type="checkbox" data-card-on="${k}" ${LAY.off.includes(k) ? "" : "checked"}> ${esc(cardName(c))}</label><button type="button" class="ghost" data-card-mv="-1" data-k="${k}" aria-label="move up">↑</button><button type="button" class="ghost" data-card-mv="1" data-k="${k}" aria-label="move down">↓</button></div>`; }).join("");
}
function prefsShow() {
  document.querySelectorAll("[data-set]").forEach((n) => { n.type === "checkbox" ? (n.checked = SET[n.dataset.set]) : (n.value = String(SET[n.dataset.set])); });
  for (const [to, from] of [["#setEye", eyeSel], ["#setTheme", themeSel]]) { $(to).innerHTML = from.innerHTML; $(to).value = from.value; }
  prefsCards(); if (!$("#prefsDlg").open) $("#prefsDlg").showModal();
}
$("#settingsBtn").onclick = prefsShow;
$("#setEye").onchange = (e) => { eyeSel.value = e.target.value; setEye(e.target.value); };
$("#setTheme").onchange = (e) => { themeSel.value = e.target.value; applyTheme(e.target.value); };
$("#prefsRules").onclick = () => { $("#prefsDlg").close(); rulesShow(); };
$("#prefsConnect").onclick = () => { $("#prefsDlg").close(); openSettings(); };
$("#prefsDlg").addEventListener("input", (e) => {
  const n = e.target, k = n.dataset.set;
  if (k) { setPref(k, n.type === "checkbox" ? n.checked : k === "saver" ? +n.value : n.value.trim()); if (k === "follow") look(); if (k === "moods") moodTick(LAST); }
  if (n.dataset.cardOn) cardShow(n.dataset.cardOn, n.checked);
});
$("#prefsDlg").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input:not([type=checkbox])")) e.preventDefault(); });
$("#setCards").onclick = (e) => {
  const b = e.target.closest("[data-card-mv]"); if (!b) return;
  const c = cardOf(b.dataset.k), up = b.dataset.cardMv === "-1", o = up ? c.previousElementSibling : c.nextElementSibling; if (!o) return;
  up ? GRID.insertBefore(c, o) : GRID.insertBefore(o, c); layOrder(); prefsCards();
  $(`#setCards [data-k="${b.dataset.k}"][data-card-mv="${b.dataset.cardMv}"]`).focus();
};
$("#setReset").onclick = async () => { if (!(await ask("Show every card again, in the original order and size, on this device?", "put them back"))) return; Object.assign(LAY, { order: [], off: [], size: {} }); laySave(); layApply(); prefsCards(); };

// ── sounds (off until turned on) ─────────────────────────────────────────
let AC = null;
const TUNES = { notice: [[660, 0], [880, 0.09]], good: [[523, 0], [659, 0.08], [784, 0.16]], bad: [[220, 0], [165, 0.14]], poke: [[300, 0]] };
function sound(name, force) {
  if (!SET.sounds && !force) return;
  try {
    AC ||= new AudioContext(); if (AC.state === "suspended") AC.resume();
    for (const [f, at] of TUNES[name]) { const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + at;
      o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.24); }
  } catch { /* no sound device */ }
}
$("#sndTry").onclick = () => { sound("notice", true); setTimeout(() => sound("good", true), 500); setTimeout(() => sound("bad", true), 1100); };
document.querySelector(".eyebox").addEventListener("pointerdown", () => { if (SET.react) sound("poke"); });

// ── screensaver ──────────────────────────────────────────────────────────
let idleAt = Date.now(), SAVER = false, svXY = null, svEat = 0;
function saver(on) {
  if (on === SAVER) return;
  if (on && (document.querySelector("dialog[open]") || document.body.classList.contains("arrange"))) return;
  SAVER = on; svXY = null; document.body.classList.toggle("saver", on); $("#saverInfo").hidden = !on;
  if (on) { letGo(); saverText(); } else idleAt = Date.now();
}
function saverText() {
  const d = new Date(), s = last; $("#svClock").textContent = d.toTimeString().slice(0, 5);
  $("#svText").textContent = !s ? "" : [s.nightshift?.running && "the AI is working", s.arcade_building && `building ${s.arcade_building}`, s.jobs.running && `${s.jobs.running} job${s.jobs.running > 1 ? "s" : ""} running`, s.sites_down?.length && `${s.sites_down.join(", ")} down`].filter(Boolean).join(" · ") || `cpu ${Math.round(s.cpu.total)}% · all quiet`;
  $("#saverInfo").style.translate = `${Math.sin(d / 6e4) * 40}px ${Math.cos(d / 9e4) * 14}px`;   // never still, so nothing burns in
}
// wheel and touch stay passive: a listener that could cancel them stops the page scrolling in the desktop app (WebKitGTK)
const SCROLLS = ["wheel", "touchstart"];
for (const ev of ["pointerdown", "pointermove", "keydown", ...SCROLLS]) addEventListener(ev, (e) => {
  idleAt = Date.now(); if (!SAVER) return;
  if (ev === "pointermove") { if (!svXY) { svXY = [e.clientX, e.clientY]; return; } if (Math.hypot(e.clientX - svXY[0], e.clientY - svXY[1]) < 8) return; }
  else { e.stopPropagation(); if (e.cancelable && !SCROLLS.includes(ev)) e.preventDefault(); if (ev === "pointerdown") svEat = Date.now(); }   // the press that wakes it does nothing else
  saver(false);
}, { capture: true, passive: SCROLLS.includes(ev) });
addEventListener("click", (e) => { if (Date.now() - svEat < 700) { svEat = 0; e.stopPropagation(); e.preventDefault(); } }, true);
setInterval(() => { if (SAVER) saverText(); else if (SET.saver && !document.hidden && Date.now() - idleAt > SET.saver * 6e4) saver(true); }, 5000);
$("#saverTry").onclick = () => { $("#prefsDlg").close(); setTimeout(() => saver(true), 300); };

// ── command bar ──────────────────────────────────────────────────────────
let PAL = [], palAt = 0;
function palItems() {
  const l = [];
  for (const g of ARC) { if (g.url) l.push([`play ${g.name}`, "arcade", () => arcPlay(g.id)]); l.push([`${g.name}: bugs and scores`, "game", () => gameShow(g.id)]); }
  for (const c of GRID.children) l.push([cardName(c), LAY.off.includes(c.dataset.card) ? "hidden card" : "card", () => cardGo(c.dataset.card)]);
  l.push(["settings", "", prefsShow], ["new note", "notes", () => { cardGo("23"); $("#ntText").focus(); }], ["new night shift task", "AI", () => nsDialog(null)], ["edit the AI rules", "AI", rulesShow], ["screensaver", "", () => saver(true)]);
  if (NATIVE) l.push(["move and resize the windows", "layout", () => arrange(true)]);
  for (const m of Object.keys(MODEL_NAME)) if (last?.ai?.models?.some?.((x) => (x.id || x) === m) ?? m !== "muse") l.push([`load the ${MODEL_NAME[m]}`, "AI", quiet(() => useModel(m))]);
  for (const [b, t] of [["#stopAll", "stop the AI and every job"], ["#restartBtn", "restart the machine"], ["#updBtn", "system updates"]]) if ($(b) && !$(b).hidden) l.push([t, "machine", () => $(b).click()]);
  for (const o of eyeSel.options) l.push([`eye: ${o.textContent}`, "look", () => { eyeSel.value = o.value; setEye(o.value); }]);
  for (const o of themeSel.options) l.push([`theme: ${o.value}`, "look", () => { themeSel.value = o.value; applyTheme(o.value); }]);
  return l;
}
function palDraw() {
  const w = $("#palIn").value.toLowerCase().split(/\s+/).filter(Boolean), hit = palItems().filter(([t, k]) => w.every((x) => `${t} ${k}`.toLowerCase().includes(x)));
  PAL = hit.sort((a, b) => (w[0] ? b[0].toLowerCase().startsWith(w[0]) - a[0].toLowerCase().startsWith(w[0]) : 0)).slice(0, 40); palAt = Math.min(palAt, Math.max(0, PAL.length - 1));
  $("#palList").innerHTML = PAL.map(([t, k], i) => `<div role="option" id="pal${i}" data-i="${i}" aria-selected="${i === palAt}">${esc(t)}<small>${esc(k)}</small></div>`).join("") || `<p class="dim small">nothing by that name</p>`;
  $("#palIn").setAttribute("aria-activedescendant", PAL.length ? "pal" + palAt : ""); $("#pal" + palAt)?.scrollIntoView({ block: "nearest" });
}
function palOpen() { if (document.querySelector("dialog[open]")) return; $("#palIn").value = ""; palAt = 0; palDraw(); $("#palDlg").showModal(); $("#palIn").focus(); }
function palRun(i) { const x = PAL[i]; if (!x) return; $("#palDlg").close(); x[2](); }
$("#palBtn").onclick = palOpen; $("#palIn").oninput = () => { palAt = 0; palDraw(); };
$("#palIn").onkeydown = (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d && PAL.length) { e.preventDefault(); palAt = (palAt + d + PAL.length) % PAL.length; palDraw(); } if (e.key === "Enter") { e.preventDefault(); palRun(palAt); } };
$("#palList").onclick = (e) => { const d = e.target.closest("[data-i]"); if (d) palRun(+d.dataset.i); };
$("#palDlg").addEventListener("click", (e) => { if (e.target === $("#palDlg")) $("#palDlg").close(); });
addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); $("#palDlg").open ? $("#palDlg").close() : palOpen(); } });

// ── the games list: your games, and other Godot projects ─────────────────
function gmList() {
  const row = (g, a) => {
    const t = g?.task, st = t ? GM_STATE[t.state] || t.state : "", name = g?.name || a.name;
    const art = !g ? "Godot project" : g.kind === "2d" ? `${g.sprites} sprite${g.sprites === 1 ? "" : "s"}${g.pxo ? ` · ${g.pxo} .pxo` : ""}` : `${g.models} model${g.models === 1 ? "" : "s"}`;
    const arc = !a ? "" : a.building ? (a.building === "now" ? "getting it ready to play…" : "in line to be built") : a.error ? "does not build" : a.stale ? "changed since the last build" : "";
    return `<div class="kr"><b>${esc(name)} ${g ? `<span class="tag k${g.kind}">${g.kind.toUpperCase()}</span>` : ""}</b><span>${art}${st ? ` · <span class="st ${t.state === "running" ? "running" : ""}">${esc(st)}</span>` : ""}${arc ? ` · <span class="${a.error && !a.building ? "warn-inline" : "st"}" title="${esc(a.error)}">${arc}</span>` : ""}</span><span class="acts">`
      + (a ? (a.url ? `<button data-arc="play" data-id="${a.id}" title="play it here">▶ play</button>` : `<button data-arc="build" data-id="${a.id}" ${a.building ? "disabled" : ""} title="build it once, then play it here">▶ get ready</button>`) : "")
      + (a ? `<button class="ghost" data-arc="open" data-id="${a.id}" title="bugs, scores, zip">bugs${a.bugs.open ? ` (${a.bugs.open})` : ""}</button>` : "")
      + (g ? `<button class="ghost" data-gm="more" data-n="${esc(g.name)}" title="ask the AI to add or change something">+ ask</button>` : "")
      + (g?.kind === "2d" ? `<button class="ghost" data-gm="art" data-n="${esc(g.name)}" title="open its sprites in Pixelorama on the machine">art</button>` : "")
      + (g ? `<button class="ghost" data-gm="pc" data-p="${esc(g.path)}" title="build it for the PC in playtest">⇣ PC</button>` : "") + `</span></div>`;
  };
  const mine = new Set(GML.games.map((g) => g.path)), by = Object.fromEntries(ARC.map((a) => [a.path, a]));
  setHtml($("#gmList"), GML.games.map((g) => row(g, by[g.path])).join("") + ARC.filter((a) => !mine.has(a.path)).map((a) => row(null, a)).join("")
    || `<p class="dim small">No games yet. Name one, pick 2D or 3D, describe it, and the AI makes it.</p>`);
  if ($("#gameDlg").open) gameDraw();
}
document.addEventListener("click", quiet(async (e) => {
  const b = e.target.closest?.("[data-arc]"); if (!b) return; const id = b.dataset.id;
  if (b.dataset.arc === "play") return arcPlay(id);
  if (b.dataset.arc === "open") return gameShow(id);
  if (b.dataset.arc === "build") { b.disabled = true; await post(`/api/arcade/${id}/build`); flash("building it for the arcade: about a minute, longer for big games"); gmRefresh(); }
}));

// ── the player ───────────────────────────────────────────────────────────
let PLAY = null;   // {id, name, frame, ready, timer, scored}
const touchy = matchMedia("(pointer: coarse)").matches;
const arcSay = (t) => { $("#arcMsg").textContent = t; };
function arcPlay(id) {
  const g = ARC.find((x) => x.id === id); if (!g?.url) return flash("that game is not built yet");
  arcStop(); $("#arcName").textContent = g.name; $("#arcBugForm").hidden = true; arcSay("loading… (the first game takes longest)");
  const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts allow-pointer-lock"); f.allow = "autoplay; gamepad; fullscreen"; f.title = g.name; f.src = playBase() + g.url;
  PLAY = { id, name: g.name, frame: f, ready: false, scored: 0, timer: setTimeout(() => { if (PLAY && !PLAY.ready) arcSay("still loading: a slow connection, or the game does not start"); }, 40000) };
  $("#arcStage").replaceChildren(f); if (!$("#arcDlg").open) $("#arcDlg").showModal();
}
function arcStop() { if (PLAY) clearTimeout(PLAY.timer); PLAY = null; $("#arcStage").replaceChildren(); }
$("#arcDlg").addEventListener("close", () => { if (document.fullscreenElement) document.exitFullscreen?.(); arcStop(); idleAt = Date.now(); gmRefresh(); });
$("#arcDlg").addEventListener("cancel", (e) => { if (!$("#arcBugForm").hidden) { e.preventDefault(); $("#arcBugForm").hidden = true; } });
$("#arcClose").onclick = () => $("#arcDlg").close();
$("#arcFull").onclick = () => { const s = $("#arcStage"); (s.requestFullscreen || s.webkitRequestFullscreen)?.call(s)?.catch?.(() => {}); PLAY?.frame.focus(); };
$("#arcBug").onclick = () => { const f = $("#arcBugForm"); f.hidden = !f.hidden; if (!f.hidden) $("#arcBugText").focus(); };
$("#arcBugForm").onsubmit = quiet(async (e) => {
  e.preventDefault(); const t = $("#arcBugText").value.trim(); if (!t || !PLAY) return;
  await post(`/api/arcade/${PLAY.id}/bug`, { text: t }); $("#arcBugText").value = ""; $("#arcBugForm").hidden = true; arcSay("written down: send the list from the games card when you want"); PLAY?.frame.focus();
});
addEventListener("message", (e) => {
  if (!PLAY || e.source !== PLAY.frame.contentWindow || !e.data?.monarch) return;
  const say = (m) => PLAY.frame.contentWindow.postMessage(m, "*");
  if (e.data.type === "ready") { PLAY.ready = true; arcSay(touchy ? "" : "Esc works inside the game; ✕ stops it"); say({ type: "pad", on: touchy, look: +SET.look || 1 }); PLAY.frame.focus(); say({ type: "focus" }); }
  if (e.data.type === "look" && e.data.speed >= .3 && e.data.speed <= 3) setPref("look", +e.data.speed);
  if (e.data.type === "error") arcSay("the game reported: " + String(e.data.text).slice(0, 200));
  if (e.data.type === "score" && Number.isFinite(e.data.score) && Date.now() - PLAY.scored > 1500) {
    PLAY.scored = Date.now(); const id = PLAY.id;
    post(`/api/arcade/${id}/score`, { score: e.data.score, name: SET.player || "player", on: touchy ? "phone" : "pc" })
      .then((r) => { if (PLAY?.id === id) arcSay(r.rank ? `score ${e.data.score.toLocaleString()}: number ${r.rank} on the board` : `score ${e.data.score.toLocaleString()}`); if (r.rank === 1) { sound("good"); moodFlash("happy", 5000); } }).catch((x) => arcSay("the score was not saved: " + x.message));
  }
});

// ── one game: bug list, scores, zip ──────────────────────────────────────
let GD = null;   // {id, bugs, pick}
const gdGame = () => ARC.find((x) => x.id === GD?.id);
const gameShow = quiet(async (id) => { GD = { id, bugs: [], pick: new Set() }; $("#gdBugs")._h = null; await gdLoad(true); if (!$("#gameDlg").open) $("#gameDlg").showModal(); });
async function gdLoad(first) {
  const id = GD.id, r = await api(`/api/arcade/${id}/bugs`); if (GD?.id !== id) return;
  GD.bugs = r.bugs; if (first) GD.pick = new Set(r.bugs.filter((b) => b.state === "open").map((b) => b.id));
  gameDraw();
}
function gameDraw() {
  const g = gdGame(); if (!g) return;
  $("#gdName").textContent = g.name; $("#gdNote").textContent = g.building ? "building…" : g.error ? "does not build" : g.built ? "built " + ago(g.built) : "not built yet";
  setHtml($("#gdBugs"), GD.bugs.map((b) => `<div class="${b.state}"><input type="checkbox" data-bpick="${b.id}" ${GD.pick.has(b.id) ? "checked" : ""} ${b.state === "sent" ? "disabled" : ""} aria-label="pick this bug"><p>${esc(b.text)}<small>${ago(b.t)}${b.state === "sent" ? " · with the AI" : b.state === "done" ? " · fixed" : ""}${b.note ? " · " + esc(b.note) : ""}</small></p>`
    + (b.state === "done" ? `<button type="button" class="ghost" data-bact="open" data-b="${b.id}">still broken</button>` : b.state === "open" ? `<button type="button" class="ghost" data-bact="done" data-b="${b.id}">fixed</button>` : "")
    + (b.state !== "sent" ? `<button type="button" class="ghost" data-bact="delete" data-b="${b.id}" aria-label="delete">✕</button>` : "") + `</div>`).join("") || `<p class="dim small">Nothing on the list. Press ✎ bug while you play, or add one here.</p>`);
  const n = GD.bugs.filter((b) => GD.pick.has(b.id) && b.state !== "sent").length; $("#gdSendRow").hidden = !GD.bugs.length; $("#gdSend").disabled = !n; $("#gdSend").textContent = `send ${n || "the picked"} to the AI`;
  setHtml($("#gdScores"), g.scores === null ? `<p class="dim small">This game keeps no scores.</p><button type="button" class="ghost" data-gd="want">+ ask the AI to add high scores</button>`
    : (g.scores.length ? `<ol class="scores">${g.scores.map((s, i) => `<li><i>${i + 1}</i>${esc(s.name)}<b>${s.score.toLocaleString()}</b></li>`).join("")}</ol><button type="button" class="ghost" data-gd="clear">clear the board</button>` : `<p class="dim small">No scores yet: play a round.</p>`));
  const z = g.share;
  setHtml($("#gdActs"), (g.url ? `<button type="button" data-gd="play">▶ play</button>` : "") + `<button type="button" class="ghost" data-gd="build" ${g.building ? "disabled" : ""}>${g.building ? "building…" : "build it again"}</button>`
    + `<button type="button" class="ghost" data-gd="share" ${z.building ? "disabled" : ""}>${z.building ? "making the zip…" : z.t ? "make the zip again" : "make a zip for a friend"}</button>`
    + (z.t && !z.building ? `<button type="button" data-get="/api/share/${g.id}/${encodeURIComponent(g.name.replace(/[^\w-]+/g, "-"))}.zip" data-name="${esc(g.name.replace(/[^\w-]+/g, "-"))}.zip">⇣ zip (${size(z.size)})</button>` : ""));
  $("#gdShare").textContent = z.error ? "The zip failed: " + z.error : g.error ? "The last build failed: " + g.error : z.t ? `The zip has a Linux and a Windows version${z.stale ? "; the game changed since it was made" : ""}.` : "";
}
$("#gameDlg").addEventListener("change", (e) => { const k = e.target.dataset.bpick; if (k) { e.target.checked ? GD.pick.add(k) : GD.pick.delete(k); $("#gdBugs")._h = null; gameDraw(); } });
$("#gameDlg").addEventListener("click", quiet(async (e) => {
  const b = e.target.closest("[data-bact],[data-gd]"); if (!b || !GD) return; const g = gdGame(), p = `/api/arcade/${GD.id}/`;
  if (b.dataset.bact) { await post(p + "bugs/" + b.dataset.bact, { ids: [b.dataset.b] }); if (b.dataset.bact === "open") GD.pick.add(b.dataset.b); await gdLoad(); return gmRefresh(); }
  const a = b.dataset.gd;
  if (a === "play") { $("#gameDlg").close(); return arcPlay(g.id); }
  if (a === "build" || a === "share") { b.disabled = true; await post(p + a); }
  if (a === "want") { if (!(await ask(`Have the AI add high scores to ${g.name}? It starts ${$("#gdWhen").value === "now" ? "now" : "tonight"}.`, "yes, add them"))) return; await post(p + "want-scores", { when: $("#gdWhen").value === "now" ? "now" : tonight(), model: $("#gdModel").value }); flash("the AI is adding high scores"); }
  if (a === "clear") { if (!(await ask(`Clear every score of ${g.name}? This cannot be undone.`, "clear"))) return; await post(p + "clear-scores"); }
  gmRefresh();
}));
const gdAdd = quiet(async () => { const t = $("#gdBugText").value.trim(); if (!t) return; const x = await post(`/api/arcade/${GD.id}/bug`, { text: t }); GD.pick.add(x.id); $("#gdBugText").value = ""; await gdLoad(); gmRefresh(); });
$("#gdBugAdd").onclick = gdAdd; $("#gdBugText").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); gdAdd(); } };
$("#gdSend").onclick = quiet(async () => {
  const ids = GD.bugs.filter((b) => GD.pick.has(b.id) && b.state !== "sent").map((b) => b.id), w = $("#gdWhen").value; if (!ids.length) return; $("#gdSend").disabled = true;
  try { const r = await post(`/api/arcade/${GD.id}/bugs/send`, { ids, when: w === "now" ? "now" : tonight(), model: $("#gdModel").value }); GD.pick.clear(); flash(`${r.sent} bug${r.sent > 1 ? "s" : ""} sent: the AI starts ${w === "now" ? "now" : "tonight"}`); } finally { await gdLoad(); gmRefresh(); }
});

// ── game ideas ───────────────────────────────────────────────────────────
let ideaT = 0;
const ideaPoll = quiet(async () => {
  clearTimeout(ideaT); const r = await api("/api/games/ideas"), box = $("#gmIdeaList"); box.hidden = false; $("#gmIdeas").disabled = r.state === "thinking";
  if (r.state === "thinking") { box.innerHTML = `<p class="dim small">the AI is thinking… ${r.secs} s (usually one to three minutes)</p>`; ideaT = setTimeout(ideaPoll, 3000); return; }
  box.innerHTML = r.state === "failed" ? `<p class="warn-inline">${esc(r.error)}</p>` : r.ideas.map((x, i) => `<button type="button" data-idea="${i}"><b>${esc(x.name)}</b><span>${esc(x.idea)}</span></button>`).join("");
  box.onclick = (e) => { const b = e.target.closest("[data-idea]"); if (!b) return; const x = r.ideas[+b.dataset.idea]; $("#gmName").value = x.name; $("#gmIdea").value = x.idea; box.hidden = true; $("#gmIdea").focus(); };
});
$("#gmIdeas").onclick = quiet(async () => { await post("/api/games/ideas", { kind: gmKind(), about: $("#gmIdea").value.trim() }); ideaPoll(); });

// ── briefing ─────────────────────────────────────────────────────────────
async function brRefresh() {
  const b = await api("/api/briefing"), line = (x, c, i) => `<a class="${c}" ${x.go ? `href="#" data-go="${x.go}"` : ""}><i>${i}</i><span>${esc(x.text)}</span></a>`;
  $("#brNote").textContent = `since ${new Date(b.since * 1000).toLocaleDateString([], { weekday: "long" })} evening`;
  setHtml($("#brBody"), `<h4>needs you</h4>` + (b.need.map((x) => line(x, x.soft ? "" : "must", x.soft ? "·" : "!")).join("") || `<a class="ok"><i>✓</i><span>nothing</span></a>`)
    + (b.did.length ? `<h4>done</h4>` + b.did.map((x) => line(x, x.ok ? "ok" : "", x.ok ? "✓" : "·")).join("") : "")
    + (b.next.length ? `<h4>coming up</h4>` + b.next.map((x) => line({ text: `${x.title}, ${when(x.at)}`, go: "15" }, "", "›")).join("") : "")
    + (b.tokens ? `<h4>the AI wrote ${b.tokens.toLocaleString()} tokens</h4>` : ""));
}
$("#brBody").onclick = (e) => { const a = e.target.closest("[data-go]"); if (!a) return; e.preventDefault(); a.dataset.go === "update" ? $("#updBtn").click() : cardGo(a.dataset.go); };

// ── notes ────────────────────────────────────────────────────────────────
let NT = [];
const ntEditing = () => !!$("#ntList .ed");
function ntDraw() {
  if (ntEditing()) return;
  const l = [...NT].sort((a, b) => a.done - b.done);
  setHtml($("#ntList"), l.map((x) => `<div class="${x.done ? "done" : ""}" data-n="${x.id}">${x.kind === "todo" ? `<input type="checkbox" ${x.done ? "checked" : ""} aria-label="done">` : ""}<p title="click to edit">${esc(x.text)}</p>`
    + (x.kind === "todo" && !x.done ? `<button class="ghost" data-nt="ai" title="make it a night shift task">→ AI</button>` : "") + `<button class="ghost" data-nt="delete" aria-label="delete">✕</button></div>`).join("") || `<p class="dim small">Nothing yet. What you write here shows up on every device.</p>`);
}
async function ntRefresh() { NT = (await api("/api/notes")).notes; ntDraw(); }
const ntSend = async (b) => { NT = (await post("/api/notes", b)).notes; $("#ntList")._h = null; ntDraw(); };
$("#ntForm").onsubmit = quiet(async (e) => { e.preventDefault(); const t = $("#ntText").value.trim(); if (!t) return; await ntSend({ action: "add", kind: e.submitter?.value || "todo", text: t }); $("#ntText").value = ""; });
$("#ntText").onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("#ntForm").requestSubmit(); } };
$("#ntList").addEventListener("change", quiet(async (e) => { if (e.target.type === "checkbox") await ntSend({ action: "done", id: e.target.closest("[data-n]").dataset.n, on: e.target.checked }); }));
$("#ntList").addEventListener("click", quiet(async (e) => {
  const d = e.target.closest("[data-n]"), x = d && NT.find((n) => n.id === d.dataset.n); if (!x) return; const a = e.target.closest("[data-nt]")?.dataset.nt;
  if (a === "delete") { if (await ask(`Delete this ${x.kind === "todo" ? "to-do" : "note"} on every device? “${x.text.slice(0, 80)}”`, "delete")) await ntSend({ action: "delete", id: x.id }); return; }
  if (a === "ai") { if (!PROJECTS.length) await loadProjects(); nsDialog({ prompt: x.text, title: x.text.split("\n")[0].slice(0, 60) }); return; }
  const p = e.target.closest("p"); if (!p || ntEditing()) return;
  const t = document.createElement("textarea"); t.className = "ed"; t.value = x.text; t.rows = Math.min(12, x.text.split("\n").length + 1); p.replaceWith(t); t.focus();
  let over = false;
  const done = async (save) => {
    if (over) return; over = true; const v = t.value.trim();
    try { if (save && v && v !== x.text) NT = (await post("/api/notes", { action: "edit", id: x.id, text: v, rev: x.rev })).notes; }
    catch (err) { over = false; flash("notes: " + err.message); return; }   // keep what was typed on the screen
    t.remove(); $("#ntList")._h = null; ntDraw();
  };
  t.onblur = () => done(true); t.onkeydown = (k) => { if (k.key === "Escape") done(false); if (k.key === "Enter" && (k.ctrlKey || k.metaKey)) done(true); };
}));

// ── files ────────────────────────────────────────────────────────────────
let FSP = localStorage.getItem("monarch.fs") || "";
async function fsRefresh() {
  let r; try { r = await api("/api/fs?p=" + encodeURIComponent(FSP)); } catch (e) { if (!FSP || e.message === "token") throw e; FSP = ""; r = await api("/api/fs?p="); }
  const parts = r.path ? r.path.split("/") : [];
  setHtml($("#fsPath"), `<button data-fsd="">home</button>` + parts.map((p, i) => `<span>/</span><button data-fsd="${esc(parts.slice(0, i + 1).join("/"))}">${esc(p)}</button>`).join(""));
  const at = (n) => esc((r.path ? r.path + "/" : "") + n);
  setHtml($("#fsList"), r.dirs.map((d) => `<button data-fsd="${at(d.name)}"><i>▸</i><span>${esc(d.name)}</span><small></small></button>`).join("")
    + r.files.map((f) => `<button data-fsf="${at(f.name)}" title="download"><i>⇣</i><span>${esc(f.name)}</span><small>${f.size < 1e5 ? Math.ceil(f.size / 1024) + " KB" : size(f.size)}</small></button>`).join("")
    + (r.more ? `<p class="dim small">and ${r.more} more</p>` : "") || `<p class="dim small">empty</p>`);
  $("#fsUp").parentElement.hidden = !r.path;
}
cardOf("24").addEventListener("click", quiet(async (e) => {
  const d = e.target.closest("[data-fsd]"), f = e.target.closest("[data-fsf]");
  if (d) { FSP = d.dataset.fsd; localStorage.setItem("monarch.fs", FSP); $("#fsList").scrollTop = 0; await fsRefresh(); }
  if (f) { const p = f.dataset.fsf, name = p.split("/").pop();
    if (APP) { flash("saving " + name + "…"); return flash("⇣ saved " + (await APP.save("/api/fs/get?p=" + encodeURIComponent(p), name))); }
    const a = document.createElement("a"); a.href = cfg.base + (await post("/api/fs/link", { p })).url; a.download = name; document.body.append(a); a.click(); a.remove(); }   // the browser streams it: big files are fine
  if (APP && e.target.closest("label.btn")) { e.preventDefault(); const dir = FSP; await APP.send(dir, fsRow); fsRefresh(); }
}));
function fsRow(name) { const n = document.createElement("div"); n.className = "up"; n.textContent = `↑ ${name} 0%`; $("#fsUps").prepend(n); return (t, end) => { n.textContent = t; if (end) setTimeout(() => n.remove(), 12000); }; }
function fsSend(files) {
  const dir = FSP; if (!dir) return flash("open a folder first, then upload into it");
  for (const f of files) {
    const say = fsRow(f.name), x = new XMLHttpRequest(); x.open("POST", `${cfg.base}/api/fs/upload?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(f.name)}`); x.setRequestHeader("Authorization", "Bearer " + cfg.token);
    x.upload.onprogress = (e) => say(`↑ ${f.name} ${Math.round(e.loaded / e.total * 100)}%`); x.onerror = () => say(`✗ ${f.name}: connection lost`, true);
    x.onload = () => { let r = {}; try { r = JSON.parse(x.responseText); } catch { /* not JSON */ } say(x.status === 200 ? `✓ ${r.name}` : `✗ ${f.name}: ${r.error || x.status}`, true); fsRefresh().catch(() => {}); };
    x.send(f);
  }
}
$("#fsUp").onchange = (e) => { fsSend([...e.target.files]); e.target.value = ""; };
if (!APP) { const c = cardOf("24"); c.addEventListener("dragover", (e) => { e.preventDefault(); c.classList.add("over"); }); c.addEventListener("dragleave", () => c.classList.remove("over")); c.addEventListener("drop", (e) => { e.preventDefault(); c.classList.remove("over"); fsSend([...e.dataTransfer.files]); }); }

// ── sites ────────────────────────────────────────────────────────────────
function siDraw(r) {
  setHtml($("#siList"), r.sites.map((s) => `<div class="kr"><b class="${s.up === false ? "warn-inline" : ""}">${s.up === false ? "✗" : s.up ? "✓" : "…"} ${esc(s.url.replace(/^https:\/\//, "").replace(/\/$/, ""))}</b><span>${s.up === false ? `down since ${when(s.changed)} · ${esc(s.error || "no answer")}` : s.up ? `${s.ms} ms · ${ago(s.last)}` : "checking"} <span class="daybar" title="the last days">${s.days.slice(-14).map(([d, n, ok]) => `<i class="${ok === n ? "" : "part"}" title="${d}: ${ok} of ${n} checks fine"></i>`).join("")}</span></span><span class="acts"><button class="ghost" data-si="${esc(s.url)}" aria-label="stop watching">✕</button></span></div>`).join("") || `<p class="dim small">Add a site and the eye turns red when it goes down.</p>`);
}
async function siRefresh() { siDraw(await api("/api/sites")); }
$("#siForm").onsubmit = quiet(async (e) => { e.preventDefault(); const u = $("#siUrl").value.trim(); if (!u) return; siDraw(await post("/api/sites", { url: u })); $("#siUrl").value = ""; setTimeout(() => siRefresh().catch(() => {}), 4000); });
$("#siList").onclick = quiet(async (e) => { const b = e.target.closest("[data-si]"); if (b && await ask(`Stop watching ${b.dataset.si}?`, "stop")) siDraw(await post("/api/sites", { action: "remove", url: b.dataset.si })); });

// ── devices ──────────────────────────────────────────────────────────────
function dvDraw(s) {
  const link = s.services.link || {}, l = [...(link.devices || [])].sort((a, b) => b.online - a.online || String(b.seen).localeCompare(a.seen)); if (!SEEN.has("26")) return;
  const seen = (d) => { const t = Date.parse(d.seen); return t > 0 ? ago(t / 1000) : "a while ago"; };
  $("#dvNote").textContent = link.connected ? `${l.filter((d) => d.online).length} of ${l.length} online` : "Tailscale is off";
  setHtml($("#dvList"), l.map((d) => `<div class="kr"><b>${d.online ? "●" : "○"} ${esc(d.name)}</b><span>${esc(d.os)} · ${esc(d.ip || "")}</span><span class="acts dim">${d.online ? "online" : seen(d)}</span></div>`).join("") || `<p class="dim small">No other devices.</p>`);
  const m = l.slice(0, 10); setHtml($("#dvMap"), m.map((d, i) => { const a = i / m.length * Math.PI * 2 - Math.PI / 2, x = 160 + Math.cos(a) * 118, y = 92 + Math.sin(a) * 66; const c = d.online ? "on" : "";
    return `<line class="${c}" x1="160" y1="92" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" ${d.online ? "" : 'stroke-dasharray="3 4"'}/><g class="${c}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/><text x="${x.toFixed(1)}" y="${(y + 18).toFixed(1)}">${esc(String(d.name).slice(0, 14))}</text></g>`; }).join("") + `<g class="on"><circle cx="160" cy="92" r="12"/><text x="160" y="95">●</text><text x="160" y="116">${esc(s.host)}</text></g>`);
}

// ── gallery ──────────────────────────────────────────────────────────────
let GL2 = { games: [] }; const PICS = new Map();   // pictures that were too big to come with the list
const picKey = (g, it) => `${g}|${it.rel}|${it.size}`;
async function picUrl(g, it) {
  if (it.data) return it.data; const k = picKey(g, it); if (PICS.has(k)) return PICS.get(k);
  const p = fetch(`${cfg.base}/api/gallery/file?g=${encodeURIComponent(g)}&p=${encodeURIComponent(it.rel)}`, { headers: { Authorization: "Bearer " + cfg.token } }).then(async (r) => { if (!r.ok) throw new Error("no picture"); return URL.createObjectURL(await r.blob()); });
  PICS.set(k, p); p.catch(() => PICS.delete(k)); if (PICS.size > 300) { const o = PICS.keys().next().value; PICS.get(o).then(URL.revokeObjectURL, () => {}); PICS.delete(o); } return p;
}
async function picFill(box, g, it, max) {
  if (it.kind === "model" && !it.ready) { box.textContent = "…"; return; }
  let u; try { u = await picUrl(g, it); } catch { box.textContent = "?"; return; }
  if (it.anim) { const a = it.anim, z = max / Math.max(a.w, a.h), k = z >= 1 ? Math.floor(z) : z, i = document.createElement("i"), rows = Math.ceil(a.n / a.cols);
    Object.assign(i.style, { width: a.w * k + "px", height: a.h * k + "px", backgroundImage: `url("${u}")`, backgroundSize: `${a.w * a.cols * k}px ${a.h * rows * k}px` }); i._a = { ...a, k, f: -1 }; box.replaceChildren(i); return; }
  const im = new Image(); im.onload = () => { if (it.kind === "sprite" && Math.max(im.naturalWidth, im.naturalHeight) <= max) { im.style.imageRendering = "pixelated"; im.style.width = im.naturalWidth * Math.floor(max / Math.max(im.naturalWidth, im.naturalHeight)) + "px"; } }; im.src = u; im.alt = it.name; box.replaceChildren(im);
}
async function glRefresh() {
  const r = await api("/api/gallery"), key = JSON.stringify(r.games.map((g) => [g.id, g.items.map((i) => [i.rel, i.size, i.ready])])); if (GL2.key === key) return; GL2 = { ...r, key };
  $("#glNote").textContent = r.games.length ? `${r.games.reduce((n, g) => n + g.items.length, 0)} pieces of art` : "sprites and models from your games";
  $("#glList").innerHTML = r.games.map((g, a) => `<h4>${esc(g.name)}</h4><div class="g">${g.items.map((it, b) => `<button data-pic="${a}.${b}" title="${esc(it.rel)}"><span class="pic"></span><small>${esc(it.name)}</small></button>`).join("")}</div>`).join("") || `<p class="dim small">The art of your games shows up here.</p>`;
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); const [a, b] = e.target.dataset.pic.split("."); picFill(e.target.firstChild, GL2.games[a].id, GL2.games[a].items[b], 60); } }, { root: null, rootMargin: "100px" });
  document.querySelectorAll("#glList [data-pic]").forEach((b) => io.observe(b));
}
$("#glList").onclick = (e) => { const b = e.target.closest("[data-pic]"); if (!b) return; const [x, y] = b.dataset.pic.split("."), g = GL2.games[x], it = g.items[y];
  $("#picName").textContent = it.name; $("#picInfo").textContent = `${g.name} · ${it.rel}` + (it.anim ? ` · ${it.anim.n} frames, ${it.anim.w}×${it.anim.h}, ${it.anim.fps} a second` : ""); const s = document.createElement("span"); s.className = "pic"; $("#picBox").replaceChildren(s); picFill(s, g.id, it, 256); $("#picDlg").showModal(); };
$("#picDlg").addEventListener("close", () => $("#picBox").replaceChildren());
setInterval(() => {   // every animated sprite, and only while one can be seen
  if (document.hidden || (!SEEN.has("27") && !$("#picDlg").open)) return; const t = performance.now() / 1000;
  document.querySelectorAll(".pic i").forEach((i) => { const a = i._a, f = Math.floor(t * a.fps) % a.n; if (f === a.f) return; a.f = f; i.style.backgroundPosition = `${-(f % a.cols) * a.w * a.k}px ${-Math.floor(f / a.cols) * a.h * a.k}px`; });
}, 60);

// ── AI report ────────────────────────────────────────────────────────────
let AR = null, arAt = 0;
function arDraw() {
  const d = [...AR.days].reverse(), top = Math.max(1, ...d.map((x) => x.out)), x = AR.days[arAt], day = (k) => new Date(k + "T12:00").toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  setHtml($("#arBars"), d.map((v, i) => { const n = d.length - 1 - i, t = `${day(v.day)}: ${v.out.toLocaleString()} tokens, ${v.jobs.length} jobs`; return `<button data-ar="${n}" class="${v.out ? "has" : ""}" aria-pressed="${n === arAt}" title="${t}" aria-label="${t}"><i style="height:${Math.round(100 * v.out / top)}%"></i></button>`; }).join(""));
  const secs = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`;
  setHtml($("#arDay"), `<p>${arAt ? day(x.day) : "today"}: <b>${x.out.toLocaleString()}</b> tokens written</p>` + x.models.map((m) => `<div class="kr">${esc(MODEL_NAME[m.model] || m.model)}<span>${m.out.toLocaleString()} written${m.tps ? ` at ${m.tps}/s` : ""} · ${m.in.toLocaleString()} read</span></div>`).join("")
    + x.jobs.map((j) => `<div class="kr">${esc(j.title)}<span>${esc(NS_LABEL[j.outcome] || j.outcome)} · ${secs(j.secs)}</span></div>`).join("") + (!x.models.length && !x.jobs.length ? `<p class="dim small">The AI did nothing${arAt ? " that day" : " yet today"}.</p>` : ""));
}
async function arRefresh() { AR = await api("/api/ai/report"); arDraw(); }
$("#arBars").onclick = (e) => { const b = e.target.closest("[data-ar]"); if (b) { arAt = +b.dataset.ar; arDraw(); } };

CARDS.push(["29", brRefresh, 60], ["23", ntRefresh, 10], ["24", fsRefresh, 60], ["25", siRefresh, 60], ["27", glRefresh, 30], ["28", arRefresh, 60]);
if (last) cardsTick();

// ── every two seconds, with the machine's state (called by app.js) ───────
let noteAt = null;
window.onStatus = (s) => {
  dvDraw(s);
  if (noteAt === null) { noteAt = s.notices_last; return; }
  if (s.notices_last <= noteAt) { noteAt = s.notices_last; return; }
  const from = noteAt; noteAt = s.notices_last;
  api("/api/notices?since=" + from).then((r) => { const l = r.notices; if (!l.length) return; const bad = l.some((x) => x.level === "error"), good = l.some((x) => /ready|finished|done|pushed|is back/i.test(x.title));
    if (!bad) moodFlash(good ? "happy" : "alert", good ? 12000 : 6000); else moodFlash("alert", 6000); sound(bad ? "bad" : good ? "good" : "notice");
    if (l.some((x) => ["arcade", "sites"].includes(x.kind))) for (const k of ["22", "25", "29"]) delete RAN[k]; }).catch(() => {});
};
