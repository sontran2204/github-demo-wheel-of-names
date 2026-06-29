// --- Elements ---
const canvas = document.getElementById("wheel");
const ctx = canvas.getContext("2d");
const wheelWrap = document.getElementById("wheel-wrap");
const pointer = document.getElementById("pointer");
const spinHint = document.getElementById("spin-hint");
const entriesBox = document.getElementById("entries");
const wheelTitle = document.getElementById("wheel-title");
const wheelDescription = document.getElementById("wheel-description");
const editBtn = document.getElementById("edit-btn");
const editModal = document.getElementById("edit-modal");
const modalTitle = document.getElementById("modal-title");
const modalDescription = document.getElementById("modal-description");
const saveEditBtn = document.getElementById("save-edit");
const cancelEditBtn = document.getElementById("cancel-edit");
const error = document.getElementById("error");
const winnerText = document.getElementById("winner");
const shuffleBtn = document.getElementById("shuffle-btn");
const sortBtn = document.getElementById("sort-btn");
const resultsList = document.getElementById("results-list");
const noResults = document.getElementById("no-results");
const tabs = document.querySelectorAll(".tab");
const entriesPanel = document.getElementById("entries-panel");
const resultsPanel = document.getElementById("results-panel");
const confettiCanvas = document.getElementById("confetti");
const confettiCtx = confettiCanvas.getContext("2d");

// --- State ---
let spinning = false;
let rotation = 0;
let results = JSON.parse(localStorage.getItem("wheel-results") || "[]");
let audioCtx = null;
let confettiPieces = [];
let confettiRunning = false;
let spinFrameId = null;

const SPIN_DURATION = 5500;

// --- Wheel colors (like wheelofnames: blue, yellow, red, green) ---
const colors = ["#3369e8", "#f4b400", "#d93025", "#0f9d58"];
const confettiColors = ["#3369e8", "#f4b400", "#d93025", "#0f9d58", "#ff6b6b", "#ffd93d", "#6bcb77", "#4d96ff"];

// --- Sound effects (Web Audio — no files needed) ---
function getAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playTick() {
  const ctx = getAudio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = 600;
  osc.connect(gain);
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.1, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + 0.04);
}

// Louder final tick when the wheel stops on the winner
function playLandingTick() {
  const ctx = getAudio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = 480;
  osc.connect(gain);
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0.18, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + 0.1);
}

function playSliceTicks(fromSlice, toSlice, sliceCount) {
  let passed = fromSlice - toSlice;
  if (passed <= 0) passed += sliceCount;
  for (let i = 0; i < passed; i++) {
    playTick();
  }
}

function easeSpin(t) {
  // Fast at start, slow crawl at the end before landing
  return 1 - Math.pow(1 - t, 6);
}

function stopSpinAnimation() {
  if (spinFrameId) {
    cancelAnimationFrame(spinFrameId);
    spinFrameId = null;
  }
}

function getSliceAtPointer(rot, count) {
  const sliceSize = 360 / count;
  const angle = ((90 - rot) % 360 + 360) % 360;
  return Math.floor(angle / sliceSize) % count;
}

function updatePointerColor(rot) {
  const options = getOptions();
  if (options.length === 0) {
    pointer.style.borderRightColor = "#ccc";
    return;
  }
  const index = getSliceAtPointer(rot, options.length);
  pointer.style.borderRightColor = colors[index % colors.length];
}

// Animate wheel and play 1 tick per slice that passes the pointer
function animateSpin(startRot, endRot, sliceCount, onDone) {
  stopSpinAnimation();
  getAudio();

  const startTime = performance.now();
  let lastSlice = getSliceAtPointer(startRot, sliceCount);

  function frame(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / SPIN_DURATION, 1);
    const eased = easeSpin(progress);
    const currentRot = startRot + (endRot - startRot) * eased;
    const sliceIndex = getSliceAtPointer(currentRot, sliceCount);

    drawWheel(sliceIndex);
    canvas.style.transform = "rotate(" + currentRot + "deg)";
    updatePointerColor(currentRot);

    // 1 tick each time a new slice passes the pointer
    if (sliceIndex !== lastSlice) {
      playSliceTicks(lastSlice, sliceIndex, sliceCount);
      lastSlice = sliceIndex;
    }

    if (progress < 1) {
      spinFrameId = requestAnimationFrame(frame);
    } else {
      // Final slice + landing tick when wheel stops
      const finalSlice = getSliceAtPointer(endRot, sliceCount);
      if (finalSlice !== lastSlice) {
        playSliceTicks(lastSlice, finalSlice, sliceCount);
      }
      playLandingTick();
      spinFrameId = null;
      onDone();
    }
  }

  spinFrameId = requestAnimationFrame(frame);
}

function playWinSound() {
  const ctx = getAudio();
  const notes = [523, 659, 784, 1047];

  notes.forEach(function (freq, i) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    osc.connect(gain);
    gain.connect(ctx.destination);

    const start = ctx.currentTime + i * 0.15;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.25, start + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
    osc.start(start);
    osc.stop(start + 0.5);
  });
}

// --- Confetti celebration ---
function resizeConfetti() {
  confettiCanvas.width = window.innerWidth;
  confettiCanvas.height = window.innerHeight;
}

function startConfetti() {
  resizeConfetti();
  confettiPieces = [];

  for (let i = 0; i < 150; i++) {
    confettiPieces.push({
      x: window.innerWidth / 2 + (Math.random() - 0.5) * 300,
      y: window.innerHeight * 0.35,
      w: Math.random() * 10 + 4,
      h: Math.random() * 6 + 3,
      color: confettiColors[Math.floor(Math.random() * confettiColors.length)],
      vx: (Math.random() - 0.5) * 14,
      vy: Math.random() * -18 - 6,
      rot: Math.random() * 360,
      spin: (Math.random() - 0.5) * 12
    });
  }

  if (!confettiRunning) {
    confettiRunning = true;
    animateConfetti();
  }
}

function animateConfetti() {
  confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

  confettiPieces = confettiPieces.filter(function (p) {
    p.vy += 0.35;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.spin;

    confettiCtx.save();
    confettiCtx.translate(p.x, p.y);
    confettiCtx.rotate(p.rot * Math.PI / 180);
    confettiCtx.fillStyle = p.color;
    confettiCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    confettiCtx.restore();

    return p.y < confettiCanvas.height + 30;
  });

  if (confettiPieces.length > 0) {
    requestAnimationFrame(animateConfetti);
  } else {
    confettiRunning = false;
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }
}

function celebrate(winner, winnerIndex) {
  const winColor = colors[winnerIndex % colors.length];
  winnerText.textContent = "Winner: " + winner;
  winnerText.style.color = winColor;
  winnerText.classList.remove("celebrate");
  void winnerText.offsetWidth;
  winnerText.classList.add("celebrate");
  playWinSound();
  startConfetti();
}

// --- Get names from textarea (one per line) ---
function getOptions() {
  return entriesBox.value
    .split("\n")
    .map(function (line) { return line.trim(); })
    .filter(function (line) { return line !== ""; });
}

function saveEntries() {
  localStorage.setItem("wheel-entries", entriesBox.value);
}

function saveTitle() {
  localStorage.setItem("wheel-title", modalTitle.value);
  localStorage.setItem("wheel-description", modalDescription.value);
}

function updateTitle() {
  const title = (localStorage.getItem("wheel-title") || "").trim();
  const desc = (localStorage.getItem("wheel-description") || "").trim();

  wheelTitle.textContent = title || "Decision Wheel";

  if (desc) {
    wheelDescription.textContent = desc;
    wheelDescription.classList.remove("hidden");
  } else {
    wheelDescription.textContent = "";
    wheelDescription.classList.add("hidden");
  }
}

function openEditModal() {
  modalTitle.value = localStorage.getItem("wheel-title") || "";
  modalDescription.value = localStorage.getItem("wheel-description") || "";
  editModal.classList.remove("hidden");
  modalTitle.focus();
}

function closeEditModal() {
  editModal.classList.add("hidden");
}

function saveResults() {
  localStorage.setItem("wheel-results", JSON.stringify(results));
}

// --- Draw wheel (highlightIndex = slice under the pointer) ---
function drawWheel(highlightIndex) {
  const options = getOptions();
  const size = canvas.width;
  const center = size / 2;
  const radius = center - 8;
  const holeRadius = size * 0.12;

  ctx.clearRect(0, 0, size, size);

  if (options.length === 0) {
    // Empty wheel
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#ddd";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(center, center, holeRadius, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();

    ctx.fillStyle = "#888";
    ctx.font = "bold " + Math.round(size * 0.04) + "px Arial";
    ctx.textAlign = "center";
    ctx.fillText("Add names", center, center + holeRadius + 30);
    return;
  }

  const sliceAngle = (Math.PI * 2) / options.length;

  for (let i = 0; i < options.length; i++) {
    const start = i * sliceAngle - Math.PI / 2;
    const end = start + sliceAngle;

    // Slice
    ctx.beginPath();
    ctx.moveTo(center, center);
    ctx.arc(center, center, radius, start, end);
    ctx.closePath();
    ctx.fillStyle = colors[i % colors.length];
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Highlight the slice under the pointer
    if (i === highlightIndex) {
      ctx.beginPath();
      ctx.moveTo(center, center);
      ctx.arc(center, center, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Name on slice
    ctx.save();
    ctx.translate(center, center);
    ctx.rotate(start + sliceAngle / 2);

    const darkBg = colors[i % colors.length] === "#f4b400";
    ctx.fillStyle = darkBg ? "#000" : "#fff";
    ctx.font = "bold " + Math.max(12, Math.round(size / options.length / 3)) + "px Arial";
    ctx.textAlign = "right";

    let name = options[i];
    const maxLen = options.length > 10 ? 8 : 14;
    if (name.length > maxLen) name = name.slice(0, maxLen - 2) + "..";

    ctx.fillText(name, radius - 20, 6);
    ctx.restore();
  }

  // White center hole
  ctx.beginPath();
  ctx.arc(center, center, holeRadius, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.strokeStyle = "#ccc";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function updateSpinHint() {
  const options = getOptions();
  if (!spinning && options.length >= 2) {
    spinHint.classList.remove("hidden");
  } else {
    spinHint.classList.add("hidden");
  }
}

// --- Resize canvas to match display size ---
function resizeCanvas() {
  const wrap = canvas.parentElement;
  const size = Math.round(wrap.clientWidth);
  canvas.width = size;
  canvas.height = size;
  const options = getOptions();
  if (options.length >= 2) {
    drawWheel(getSliceAtPointer(rotation, options.length));
    updatePointerColor(rotation);
  } else {
    drawWheel(-1);
  }
}

// --- Update UI ---
function refresh() {
  const options = getOptions();
  error.textContent = options.length === 1 ? "Add at least 2 names to spin." : "";
  if (options.length >= 2) {
    const active = getSliceAtPointer(rotation, options.length);
    drawWheel(active);
    updatePointerColor(rotation);
  } else {
    drawWheel(-1);
    updatePointerColor(rotation);
  }
  updateSpinHint();
}

function showResults() {
  resultsList.innerHTML = "";
  noResults.hidden = results.length > 0;

  for (let i = results.length - 1; i >= 0; i--) {
    const li = document.createElement("li");
    li.textContent = results[i];
    resultsList.appendChild(li);
  }
}

// --- Spin ---
function spin() {
  const options = getOptions();
  if (spinning || options.length < 2) return;

  spinning = true;
  wheelWrap.classList.add("spinning");
  spinHint.classList.add("hidden");
  winnerText.textContent = "";
  winnerText.style.color = "#333";
  drawWheel(getSliceAtPointer(rotation, options.length));
  updatePointerColor(rotation);
  const winnerIndex = Math.floor(Math.random() * options.length);

  const sliceSize = 360 / options.length;
  const sliceCenter = winnerIndex * sliceSize + sliceSize / 2;
  const targetMod = ((90 - sliceCenter) % 360 + 360) % 360;
  const currentMod = ((rotation % 360) + 360) % 360;
  let delta = targetMod - currentMod;
  if (delta <= 0) delta += 360;

  const startRot = rotation;
  rotation += 360 * 5 + delta;
  const endRot = rotation;

  animateSpin(startRot, endRot, options.length, function () {
    const winner = options[winnerIndex];
    drawWheel(winnerIndex);
    updatePointerColor(rotation);
    celebrate(winner, winnerIndex);
    results.push(winner);
    saveResults();
    showResults();
    spinning = false;
    wheelWrap.classList.remove("spinning");
    refresh();
  });
}

// --- Tabs ---
tabs.forEach(function (tab) {
  tab.onclick = function () {
    tabs.forEach(function (t) { t.classList.remove("active"); });
    tab.classList.add("active");

    if (tab.dataset.tab === "entries") {
      entriesPanel.classList.remove("hidden");
      resultsPanel.classList.add("hidden");
    } else {
      entriesPanel.classList.add("hidden");
      resultsPanel.classList.remove("hidden");
    }
  };
});

// --- Toolbar ---
shuffleBtn.onclick = function () {
  const lines = getOptions();
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = lines[i];
    lines[i] = lines[j];
    lines[j] = temp;
  }
  entriesBox.value = lines.join("\n");
  saveEntries();
  refresh();
};

sortBtn.onclick = function () {
  const lines = getOptions();
  lines.sort(function (a, b) { return a.localeCompare(b); });
  entriesBox.value = lines.join("\n");
  saveEntries();
  refresh();
};

// --- Events ---
entriesBox.oninput = function () {
  saveEntries();
  refresh();
};

editBtn.onclick = openEditModal;

saveEditBtn.onclick = function () {
  saveTitle();
  updateTitle();
  closeEditModal();
};

cancelEditBtn.onclick = closeEditModal;

editModal.onclick = function (e) {
  if (e.target === editModal) closeEditModal();
};

wheelWrap.onclick = spin;

document.onkeydown = function (e) {
  if (e.ctrlKey && e.key === "Enter") {
    e.preventDefault();
    spin();
  }
};

window.onresize = function () {
  resizeCanvas();
  resizeConfetti();
};

// --- Load saved data ---
entriesBox.value = localStorage.getItem("wheel-entries") || "Ali\nBeatriz\nCharles\nDiya\nFatima\nGabriel\nHanna";
updateTitle();
showResults();
resizeCanvas();
refresh();
