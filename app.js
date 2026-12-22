"use strict";

const STORAGE_KEY = "anjisTimerState";
const state = loadState();
let timerFrame = null;
let timerRunning = false;
let timerStart = 0;
let holdStart = 0;
let holdReady = false;
let holdTimeout = null;
let inspectionActive = false;
let inspectionSeconds = 15;
let inspectionInterval = null;
let touchState = "idle";

const $ = (id) => document.getElementById(id);

let actionModalResolve = null;

function openActionModal({ title = "Confirm", message = "", input = null, confirmText = "Confirm", cancelText = "Cancel", danger = false } = {}) {
  return new Promise(resolve => {
    actionModalResolve = resolve;
    $("actionModalTitle").textContent = title;
    $("actionModalMessage").textContent = message;
    $("actionModalConfirm").textContent = confirmText;
    $("actionModalCancel").textContent = cancelText;
    $("actionModalConfirm").classList.toggle("danger-confirm", danger);
    const inputField = $("actionModalInput");
    inputField.classList.toggle("hidden", input === null);
    inputField.value = input ?? "";
    $("actionModalCancel").classList.toggle("hidden", input === null && cancelText === "");
    $("actionModal").classList.remove("hidden");
    if (input !== null) {
      inputField.focus();
      inputField.select();
    } else {
      $("actionModalConfirm").focus();
    }
  });
}

function closeActionModal(result) {
  $("actionModal").classList.add("hidden");
  const resolve = actionModalResolve;
  actionModalResolve = null;
  if (resolve) resolve(result);
}

$("closeActionModal").onclick = () => closeActionModal(null);
$("actionModalCancel").onclick = () => closeActionModal(null);
$("actionModalConfirm").onclick = () => {
  if (!$("actionModalInput").classList.contains("hidden")) closeActionModal($("actionModalInput").value);
  else closeActionModal(true);
};
$("actionModal").addEventListener("click", e => { if (e.target === $("actionModal")) closeActionModal(null); });
$("actionModalInput").addEventListener("keydown", e => {
  if (e.key === "Enter") $("actionModalConfirm").click();
  if (e.key === "Escape") closeActionModal(null);
});

function defaultState() {
  return {
    sessions: [{ id: uid(), name: "Session 1", solves: [], puzzle: "3" }],
    currentSessionId: null,
    sound: false,
    dark: false,
    inspection: false
  };
}

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.sessions) && saved.sessions.length) {
      saved.currentSessionId ||= saved.sessions[0].id;
      return saved;
    }
  } catch (_) {}
  const fresh = defaultState();
  fresh.currentSessionId = fresh.sessions[0].id;
  return fresh;
}

function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function currentSession() { return state.sessions.find(s => s.id === state.currentSessionId) || state.sessions[0]; }

function formatTime(ms) {
  if (ms == null || !Number.isFinite(ms)) return "—";
  if (ms >= 60000) {
    const m = Math.floor(ms / 60000);
    const s = (ms % 60000) / 1000;
    return `${m}:${s.toFixed(2).padStart(5, "0")}`;
  }
  return (ms / 1000).toFixed(2);
}

function effectiveSolves(solves) { return solves.filter(s => !s.dnf); }

function mean(solves) {
  const valid = effectiveSolves(solves);
  if (!valid.length) return null;
  return valid.reduce((sum, s) => sum + s.time, 0) / valid.length;
}

function averageOf(solves, n) {
  if (solves.length < n) return "—";
  const window = solves.slice(-n);
  if (window.every(s => s.dnf)) return "DNF";
  if (window.filter(s => s.dnf).length > 1) return "DNF";
  const sorted = [...window].sort((a, b) => (a.dnf ? Infinity : a.time) - (b.dnf ? Infinity : b.time));
  const middle = sorted.slice(1, -1);
  if (middle.some(s => s.dnf)) return "DNF";
  return middle.reduce((sum, s) => sum + s.time, 0) / middle.length;
}

function randomInt(max) { return Math.floor(Math.random() * max); }

function cubeScramble(size) {
  const faces = size === 2 ? ["R", "U", "F"] : ["R", "L", "U", "D", "F", "B"];
  const length = size === 2 ? 11 : size === 3 ? 20 : size === 4 ? 44 : 60;
  const moves = [];
  let previous = "";
  for (let i = 0; i < length; i++) {
    let face;
    do { face = faces[randomInt(faces.length)]; } while (face === previous);
    previous = face;
    let notation = face;
    if (size >= 4) {
      const wide = randomInt(5) === 0;
      if (wide) notation += "w";
    }
    const suffix = ["", "'", "2"][randomInt(3)];
    moves.push(notation + suffix);
  }
  return moves.join(" ");
}

function pyraScramble() {
  const tips = ["L", "R", "U", "B"];
  const moves = [];
  for (let i = 0; i < 11; i++) moves.push(tips[randomInt(tips.length)] + (randomInt(2) ? "'" : ""));
  for (const tip of tips) if (randomInt(3) === 0) moves.push(tip + "w" + (randomInt(2) ? "'" : ""));
  return moves.join(" ");
}

function megaScramble() {
  const moves = [];
  for (let i = 0; i < 70; i++) {
    const direction = randomInt(2) ? "+" : "-";
    moves.push(`${["R","U","F","D","L","B"][randomInt(6)]}${direction}${randomInt(6) + 1}`);
  }
  return moves.join(" ");
}

function generateScramble(puzzle) {
  if (puzzle === "pyra") return pyraScramble();
  if (puzzle === "mega") return megaScramble();
  return cubeScramble(Number(puzzle));
}

function setScramble() { $("scramble").textContent = generateScramble($("puzzleSelect").value); }

function renderSessions() {
  const select = $("sessionSelect");
  select.innerHTML = "";
  state.sessions.forEach(s => {
    const option = document.createElement("option");
    option.value = s.id;
    option.textContent = s.name;
    select.appendChild(option);
  });
  select.value = state.currentSessionId;
  $("puzzleSelect").value = currentSession().puzzle || "3";
  setScramble();
}

function renderStats() {
  const session = currentSession();
  const solves = session.solves;
  const countValid = effectiveSolves(solves).length;
  $("solveCount").textContent = solves.length;
  $("sessionMean").textContent = mean(solves) == null ? "—" : formatTime(mean(solves));
  const pb = countValid ? Math.min(...effectiveSolves(solves).map(s => s.time)) : null;
  $("pb").textContent = pb == null ? "—" : formatTime(pb);
  $("ao5").textContent = typeof averageOf(solves, 5) === "number" ? formatTime(averageOf(solves, 5)) : averageOf(solves, 5);
  $("ao12").textContent = typeof averageOf(solves, 12) === "number" ? formatTime(averageOf(solves, 12)) : averageOf(solves, 12);
  $("currentSolve").textContent = solves.length ? (solves.at(-1).dnf ? "DNF" : formatTime(solves.at(-1).time)) : "—";
}

function renderHistory() {
  const session = currentSession();
  const body = $("historyBody");
  body.innerHTML = "";
  const pb = session.solves.filter(s => !s.dnf).length ? Math.min(...session.solves.filter(s => !s.dnf).map(s => s.time)) : null;
  [...session.solves].reverse().forEach((solve) => {
    const index = session.solves.indexOf(solve);
    const tr = document.createElement("tr");
    if (!solve.dnf && solve.time === pb) tr.classList.add("pb-row");
    const ao5 = averageOf(session.solves.slice(0, index + 1), 5);
    const ao12 = averageOf(session.solves.slice(0, index + 1), 12);
    tr.innerHTML = `
      <td>${index + 1}</td>
      <td class="${solve.dnf ? "dnf" : ""}">${solve.dnf ? "DNF" : formatTime(solve.time)}</td>
      <td>${typeof ao5 === "number" ? formatTime(ao5) : ao5}</td>
      <td>${typeof ao12 === "number" ? formatTime(ao12) : ao12}</td>
      <td class="row-actions"><button title="Details">⋯</button></td>`;
    tr.querySelector(".row-actions").addEventListener("click", e => { e.stopPropagation(); showDetails(index); });
    tr.addEventListener("click", () => showDetails(index));
    body.appendChild(tr);
  });
}

function render() { renderSessions(); renderStats(); renderHistory(); syncControls(); }

function showDetails(index) {
  const solve = currentSession().solves[index];
  $("detailContent").innerHTML = `
    <p><strong>Solve ${index + 1}</strong></p>
    <p>Time: ${solve.dnf ? "DNF" : formatTime(solve.time)}</p>
    <p><strong>Scramble</strong><br>${solve.scramble || "—"}</p>
    <div style="display:flex;gap:8px;margin-top:16px">
      <button class="control-btn" id="editSolve">Edit time</button>
      <button class="control-btn" id="toggleDnf">${solve.dnf ? "Remove DNF" : "Mark DNF"}</button>
      <button class="control-btn danger-text" id="deleteSolve">Delete</button>
    </div>`;
  $("detailModal").classList.remove("hidden");
  $("editSolve").onclick = async () => {
    const raw = await openActionModal({
      title: "Edit solve time",
      message: "Enter the solve time in seconds.",
      input: solve.dnf ? "" : (solve.time / 1000).toFixed(2),
      confirmText: "Save"
    });
    if (raw == null) return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      await openActionModal({ title: "Invalid time", message: "Please enter a valid positive time.", cancelText: "", confirmText: "OK" });
      return;
    }
    solve.time = Math.round(parsed * 1000);
    solve.dnf = false;
    saveState(); renderStats(); renderHistory();
  };
  $("toggleDnf").onclick = () => { solve.dnf = !solve.dnf; saveState(); renderStats(); renderHistory(); $("detailModal").classList.add("hidden"); };
  $("deleteSolve").onclick = () => {
    currentSession().solves.splice(index, 1);
    saveState(); renderStats(); renderHistory(); $("detailModal").classList.add("hidden");
  };
}

function syncControls() {
  document.body.classList.toggle("dark", !!state.dark);
  $("darkToggle").checked = !!state.dark;
  $("soundToggle").checked = !!state.sound;
  $("soundBtn").textContent = state.sound ? "♪" : "♩";
  $("inspectionToggle").checked = !!state.inspection;
  $("inspectionBtn").textContent = `Inspection: ${state.inspection ? "On" : "Off"}`;
  $("inspectionBtn").classList.toggle("active", !!state.inspection);
}

function beep(frequency = 660) {
  if (!state.sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = frequency;
    gain.gain.value = .08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, 80);
  } catch (_) {}
}

function resetTimerDisplay() {
  $("timer").textContent = "0.00";
  $("timerState").textContent = "Ready";
  $("timerArea").className = "timer-area";
  $("inspection").classList.add("hidden");
  holdReady = false;
  touchState = "idle";
}

function beginHold() {
  if (timerRunning || inspectionActive) return;
  holdStart = performance.now();
  holdReady = false;
  $("timerArea").className = "timer-area holding";
  $("timerState").textContent = "Hold";
  clearTimeout(holdTimeout);
  holdTimeout = setTimeout(() => {
    holdTimeout = null;
    holdReady = true;
    $("timerArea").className = "timer-area ready";
    $("timerState").textContent = "Release";
    beep(440);
  }, 550);
}

function releaseHold() {
  clearTimeout(holdTimeout);
  holdTimeout = null;
  if (!holdReady) { resetTimerDisplay(); return; }
  startTimer();
}

function startTimer() {
  timerRunning = true;
  timerStart = performance.now();
  $("timerArea").className = "timer-area running";
  $("timerState").textContent = "Running";
  const update = () => {
    if (!timerRunning) return;
    $("timer").textContent = formatTime(performance.now() - timerStart);
    timerFrame = requestAnimationFrame(update);
  };
  timerFrame = requestAnimationFrame(update);
  beep(880);
}

function stopTimer() {
  if (!timerRunning) return;
  timerRunning = false;
  holdReady = false;
  cancelAnimationFrame(timerFrame);
  const elapsed = Math.round(performance.now() - timerStart);
  $("timer").textContent = formatTime(elapsed);
  $("timerState").textContent = "Time";
  $("timerArea").className = "timer-area";
  beep(660);
  currentSession().solves.push({ time: elapsed, dnf: false, scramble: $("scramble").textContent, date: new Date().toISOString() });
  saveState();
  renderStats();
  renderHistory();
  setScramble();
  setTimeout(resetTimerDisplay, 1200);
}

function startInspection() {
  inspectionActive = true;
  inspectionSeconds = 15;
  $("timer").classList.add("hidden");
  $("inspection").classList.remove("hidden");
  $("inspection").textContent = inspectionSeconds;
  $("timerState").textContent = "Inspection";
  inspectionInterval = setInterval(() => {
    inspectionSeconds--;
    $("inspection").textContent = inspectionSeconds;
    if (inspectionSeconds <= 8 && inspectionSeconds >= 0) beep(330);
    if (inspectionSeconds <= 0) {
      clearInterval(inspectionInterval);
      inspectionInterval = null;
      inspectionActive = false;
      $("inspection").textContent = "+2";
    }
  }, 1000);
}

function finishInspection() {
  clearInterval(inspectionInterval);
  inspectionInterval = null;
  inspectionActive = false;
  $("timer").classList.remove("hidden");
  $("inspection").classList.add("hidden");
}

function keyDown(e) {
  if (e.code !== "Space" || e.repeat) return;
  const tag = document.activeElement?.tagName;
  if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tag)) return;
  e.preventDefault();
  if (timerRunning) { stopTimer(); return; }
  if (state.inspection && $("timer").classList.contains("hidden")) { finishInspection(); beginHold(); return; }
  if (state.inspection && !inspectionActive && $("inspection").classList.contains("hidden")) { startInspection(); return; }
  beginHold();
}

function keyUp(e) {
  if (e.code !== "Space") return;
  e.preventDefault();
  if (!timerRunning && (holdTimeout !== null || holdReady)) releaseHold();
}

$("sessionSelect").addEventListener("change", e => {
  state.currentSessionId = e.target.value;
  saveState(); render();
  setScramble();
});
$("newSessionBtn").onclick = async () => {
  const name = await openActionModal({
    title: "New session",
    message: "Name your new session.",
    input: `Session ${state.sessions.length + 1}`,
    confirmText: "Create"
  });
  if (!name) return;
  const session = { id: uid(), name: name.trim(), solves: [], puzzle: "3" };
  state.sessions.push(session); state.currentSessionId = session.id; saveState(); render();
};
$("renameSessionBtn").onclick = async () => {
  const session = currentSession();
  const name = await openActionModal({
    title: "Rename session",
    message: "Enter a new name.",
    input: session.name,
    confirmText: "Save"
  });
  if (!name) return;
  session.name = name.trim(); saveState(); renderSessions();
};
$("deleteSessionBtn").onclick = async () => {
  if (state.sessions.length === 1) {
    await openActionModal({ title: "Cannot delete", message: "You need at least one session.", cancelText: "", confirmText: "OK" });
    return;
  }
  const confirmed = await openActionModal({
    title: "Delete session",
    message: `Delete "${currentSession().name}"?`,
    confirmText: "Delete",
    danger: true
  });
  if (!confirmed) return;
  state.sessions = state.sessions.filter(s => s.id !== state.currentSessionId);
  state.currentSessionId = state.sessions[0].id; saveState(); render();
};
$("clearSessionBtn").onclick = async () => {
  const confirmed = await openActionModal({
    title: "Reset session",
    message: "Reset all solves in this session?",
    confirmText: "Reset",
    danger: true
  });
  if (confirmed) { currentSession().solves = []; saveState(); renderStats(); renderHistory(); }
};
$("deleteLastBtn").onclick = () => {
  if (!currentSession().solves.length) return;
  currentSession().solves.pop(); saveState(); renderStats(); renderHistory();
};
$("newScrambleBtn").onclick = setScramble;
$("puzzleSelect").addEventListener("change", e => {
  currentSession().puzzle = e.target.value; saveState(); setScramble();
});

$("settingsBtn").onclick = () => { $("settingsPanel").classList.add("open"); $("drawerBackdrop").classList.remove("hidden"); $("settingsPanel").setAttribute("aria-hidden", "false"); };
function closeSettings() { $("settingsPanel").classList.remove("open"); $("drawerBackdrop").classList.add("hidden"); $("settingsPanel").setAttribute("aria-hidden", "true"); }
$("closeSettings").onclick = closeSettings;
$("drawerBackdrop").onclick = closeSettings;
$("themeBtn").onclick = () => { state.dark = !state.dark; saveState(); syncControls(); };
$("darkToggle").onchange = e => { state.dark = e.target.checked; saveState(); syncControls(); };
$("soundBtn").onclick = () => { state.sound = !state.sound; saveState(); syncControls(); };
$("soundToggle").onchange = e => { state.sound = e.target.checked; saveState(); syncControls(); };
$("inspectionBtn").onclick = () => { state.inspection = !state.inspection; saveState(); syncControls(); };
$("inspectionToggle").onchange = e => { state.inspection = e.target.checked; saveState(); syncControls(); };
$("closeModal").onclick = () => $("detailModal").classList.add("hidden");
$("detailModal").addEventListener("click", e => { if (e.target === $("detailModal")) $("detailModal").classList.add("hidden"); });

$("exportBtn").onclick = () => {
  const rows = [["number","time_seconds","dnf","scramble","date"]];
  currentSession().solves.forEach((s,i) => rows.push([i+1,(s.time/1000).toFixed(3),s.dnf?"true":"false",`"${(s.scramble||"").replaceAll('"','""')}"`,s.date||""]));
  const blob = new Blob([rows.map(r => r.join(",")).join("\n")], {type:"text/csv"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${currentSession().name}-solves.csv`; a.click(); URL.revokeObjectURL(a.href);
};
$("importInput").onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  const text = await file.text();
  const lines = text.trim().split(/\r?\n/).slice(1);
  const imported = lines.map(line => {
    const [num, time, dnf, ...rest] = line.match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g)?.map(v => v.replace(/^"|"$/g,"").replace(/""/g,'"')) || [];
    return { time: Math.round(Number(time)*1000), dnf: dnf === "true", scramble: rest.join(",").replace(/^"|"$/g,""), date: new Date().toISOString() };
  }).filter(s => Number.isFinite(s.time) && s.time > 0);
  currentSession().solves.push(...imported); saveState(); renderStats(); renderHistory(); e.target.value = "";
};

const touch = $("touchControl");
touch.addEventListener("pointerdown", e => { e.preventDefault(); touch.setPointerCapture(e.pointerId); if (timerRunning) stopTimer(); else if (!inspectionActive) beginHold(); });
touch.addEventListener("pointerup", e => { e.preventDefault(); if (!timerRunning) releaseHold(); });
touch.addEventListener("pointercancel", () => { clearTimeout(holdTimeout); resetTimerDisplay(); });
$("timerArea").addEventListener("pointerdown", e => {
  if (e.target === touch || e.pointerType === "mouse") return;
  if (timerRunning) stopTimer(); else if (!inspectionActive) beginHold();
});
$("timerArea").addEventListener("pointerup", e => { if (e.target !== touch && e.pointerType !== "mouse" && !timerRunning) releaseHold(); });

document.addEventListener("keydown", keyDown);
document.addEventListener("keyup", keyUp);
window.addEventListener("blur", () => { clearTimeout(holdTimeout); if (!timerRunning) resetTimerDisplay(); });

render();
