const canvas = document.getElementById("tetris");
const ctx = canvas.getContext("2d");
const previewCanvas = document.getElementById("next-piece");
const previewCtx = previewCanvas.getContext("2d");
const scoreElement = document.getElementById("score");
const highScoreElement = document.getElementById("high-score");
const linesElement = document.getElementById("lines");
const levelElement = document.getElementById("level");
const statusElement = document.getElementById("status");
const playButton = document.getElementById("play-button");
const pauseButton = document.getElementById("pause-button");
const restartButton = document.getElementById("restart-button");
const soundButton = document.getElementById("sound-button");

const BLOCK_SIZE = 40,
  GRID_COLS = 10,
  GRID_ROWS = 20,
  EMPTY_CELL = -1;
const INITIAL_DROP_DELAY = 900,
  MIN_DROP_DELAY = 100,
  KEY_REPEAT_DELAY = 150,
  KEY_REPEAT_INTERVAL = 55;
const SHAPES = [
  [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
  [
    [1, 1],
    [1, 1],
  ],
  [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  [
    [1, 1, 1],
    [0, 1, 0],
    [0, 0, 0],
  ],
  [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
];
const COLORS = [
  "#00f0f0",
  "#0000f0",
  "#f0a000",
  "#f0f000",
  "#00f000",
  "#a000f0",
  "#f00000",
];
const SOUND_PRESETS = {
  move: [250, 0.035, "sine", 0.025], softDrop: [190, 0.045, "triangle", 0.04],
  rotate: [490, 0.075, "triangle", 0.045], hardDrop: [95, 0.12, "sawtooth", 0.05],
  clear: [760, 0.18, "sine", 0.07], gameOver: [120, 0.42, "sine", 0.065],
  start: [520, 0.16, "triangle", 0.05], pause: [330, 0.08, "sine", 0.035],
};
const KEY_ACTIONS = {
  ArrowLeft: "moveLeft",
  ArrowRight: "moveRight",
  ArrowDown: "moveDown",
  ArrowUp: "rotate",
  Shift: "hardDrop",
  r: "restart",
  R: "restart",
  p: "pause",
  P: "pause",
};
const REPEATING_ACTIONS = new Set(["moveLeft", "moveRight", "moveDown"]);

let state = createInitialState();
let animationFrameId = null;
let previousTime = 0;
const heldInputs = new Map();
let audioContext = null;
let soundEnabled = localStorage.getItem("tetrisSound") !== "off";
const lastSoundTime = new Map();
let clearEffect = null;
let impactUntil = 0;

function randomIndex(length) {
  return Math.floor(Math.random() * length);
}

function createGrid() {
  return Array.from({ length: GRID_ROWS }, () =>
    Array(GRID_COLS).fill(EMPTY_CELL),
  );
}
function createPiece(id) {
  const shape = SHAPES[id];
  return {
    id,
    shape,
    position: { x: randomIndex(GRID_COLS - shape[0].length + 1), y: 0 },
  };
}
function createInitialState() {
  const firstId = randomIndex(SHAPES.length);
  return {
    grid: createGrid(),
    currentPiece: createPiece(firstId),
    nextPieceId: randomIndex(SHAPES.length),
    score: 0,
    lines: 0,
    level: 1,
    dropProgress: 0,
    running: false,
    paused: false,
    gameOver: false,
  };
}
function playSound(name) {
  if (!soundEnabled || !SOUND_PRESETS[name]) return;
  const timestamp = performance.now();
  const minimumGap = name === "move" || name === "softDrop" ? 45 : 0;
  if (timestamp - (lastSoundTime.get(name) || 0) < minimumGap) return;
  lastSoundTime.set(name, timestamp);
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  audioContext ||= new AudioContext();
  if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  const [frequency, duration, type, volume] = SOUND_PRESETS[name];
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (name === "clear" || name === "start") oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.5, now + duration);
  if (name === "gameOver") oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.45, now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}
function updateSoundControl() {
  soundButton.textContent = soundEnabled ? "Sound: On" : "Sound: Off";
  soundButton.setAttribute("aria-pressed", String(soundEnabled));
  soundButton.setAttribute("aria-label", soundEnabled ? "Turn sound off" : "Turn sound on");
}
function triggerCanvasEffect(className) {
  canvas.classList.remove(className);
  requestAnimationFrame(() => canvas.classList.add(className));
  window.setTimeout(() => canvas.classList.remove(className), 220);
}
function bumpStat(element) {
  const card = element.closest(".stat-card");
  card?.classList.remove("is-updated");
  requestAnimationFrame(() => card?.classList.add("is-updated"));
  window.setTimeout(() => card?.classList.remove("is-updated"), 380);
}
function fits(grid, shape, x, y) {
  return shape.every((row, rowIndex) =>
    row.every((solid, columnIndex) => {
      if (!solid) return true;
      const gridX = x + columnIndex,
        gridY = y + rowIndex;
      return (
        gridY < 0 ||
        (gridY < GRID_ROWS &&
          gridX >= 0 &&
          gridX < GRID_COLS &&
          grid[gridY][gridX] === EMPTY_CELL)
      );
    }),
  );
}
function movePiece(x, y) {
  if (
    !fits(
      state.grid,
      state.currentPiece.shape,
      state.currentPiece.position.x + x,
      state.currentPiece.position.y + y,
    )
  )
    return false;
  state.currentPiece.position.x += x;
  state.currentPiece.position.y += y;
  return true;
}
function rotatePiece() {
  const rotated = state.currentPiece.shape[0].map((_, column) =>
    state.currentPiece.shape.map((row) => row[column]).reverse(),
  );
  if (
    fits(
      state.grid,
      rotated,
      state.currentPiece.position.x,
      state.currentPiece.position.y,
    )
  )
    state.currentPiece.shape = rotated;
}
function attachPiece() {
  const { id, shape, position } = state.currentPiece;
  shape.forEach((row, y) =>
    row.forEach((solid, x) => {
      if (solid && position.y + y >= 0)
        state.grid[position.y + y][position.x + x] = id;
    }),
  );
}
function clearLines() {
  const remaining = state.grid.filter(
    (row) => !row.every((cell) => cell !== EMPTY_CELL),
  );
  const cleared = GRID_ROWS - remaining.length;
  while (remaining.length < GRID_ROWS)
    remaining.unshift(Array(GRID_COLS).fill(EMPTY_CELL));
  state.grid = remaining;
  return cleared;
}
function saveHighScore() {
  const highScore = Math.max(
    Number(localStorage.getItem("highScore")) || 0,
    state.score,
  );
  localStorage.setItem("highScore", String(highScore));
  highScoreElement.textContent = String(highScore).padStart(7, "0");
  bumpStat(highScoreElement);
}
function lockPiece() {
  attachPiece();
  const clearedRows = state.grid
    .map((row, index) => (row.every((cell) => cell !== EMPTY_CELL) ? index : -1))
    .filter((index) => index >= 0);
  const cleared = clearLines();
  if (cleared) {
    state.lines += cleared;
    state.level = Math.floor(state.lines / 10) + 1;
    state.score += cleared * state.level;
    clearEffect = { rows: clearedRows, until: performance.now() + 230 };
    playSound("clear");
    bumpStat(scoreElement);
    bumpStat(linesElement);
    if (state.lines % 10 === 0) bumpStat(levelElement);
  }
  const nextPiece = createPiece(state.nextPieceId);
  state.nextPieceId = randomIndex(SHAPES.length);
  if (
    !fits(
      state.grid,
      nextPiece.shape,
      nextPiece.position.x,
      nextPiece.position.y,
    )
  ) {
    state.gameOver = true;
    state.running = false;
    saveHighScore();
    playSound("gameOver");
    statusElement.textContent = "Game over. Restart to play again.";
    statusElement.dataset.mode = "gameover";
    updateControls();
    return;
  }
  state.currentPiece = nextPiece;
}
function dropPiece() {
  state.dropProgress = 0;
  if (!movePiece(0, 1)) lockPiece();
}
function hardDrop() {
  while (movePiece(0, 1)) {}
  impactUntil = performance.now() + 200;
  triggerCanvasEffect("is-impact");
  lockPiece();
}
function dropDelay() {
  return Math.max(MIN_DROP_DELAY, INITIAL_DROP_DELAY - (state.level - 1) * 70);
}
function handleAction(action) {
  if (!state.running || state.paused || state.gameOver) return;
  if (action === "moveLeft") movePiece(-1, 0);
  if (action === "moveRight") movePiece(1, 0);
  if (action === "moveDown") dropPiece();
  if (action === "rotate") { rotatePiece(); triggerCanvasEffect("is-active"); }
  if (action === "hardDrop") hardDrop();
  playSound(action === "rotate" ? "rotate" : action === "hardDrop" ? "hardDrop" : action === "moveDown" ? "softDrop" : "move");
}
function updateHeldInputs(dt) {
  heldInputs.forEach((input, action) => {
    input.elapsed += dt;
    if (input.elapsed >= KEY_REPEAT_DELAY) {
      input.repeatElapsed += dt;
      if (input.repeatElapsed >= KEY_REPEAT_INTERVAL) {
        input.repeatElapsed = 0;
        handleAction(action);
      }
    }
  });
}
function update(dt) {
  updateHeldInputs(dt);
  state.dropProgress += dt;
  if (state.dropProgress >= dropDelay()) dropPiece();
}
function drawBlock(context, color, x, y) {
  const inset = 3;
  const gradient = context.createLinearGradient(x, y, x + BLOCK_SIZE, y + BLOCK_SIZE);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.08, color);
  gradient.addColorStop(0.64, color);
  gradient.addColorStop(1, "#0a1024");
  context.save();
  context.shadowColor = color;
  context.shadowBlur = 10;
  context.fillStyle = gradient;
  context.fillRect(x + inset, y + inset, BLOCK_SIZE - inset * 2, BLOCK_SIZE - inset * 2);
  context.shadowBlur = 0;
  context.strokeStyle = "rgba(255,255,255,.55)";
  context.lineWidth = 1;
  context.strokeRect(x + inset + .5, y + inset + .5, BLOCK_SIZE - inset * 2 - 1, BLOCK_SIZE - inset * 2 - 1);
  context.fillStyle = "rgba(255,255,255,.26)";
  context.fillRect(x + inset + 3, y + inset + 3, BLOCK_SIZE - inset * 2 - 6, 3);
  context.restore();
}
function drawShape(context, shape, id, offsetX, offsetY) {
  shape.forEach((row, y) =>
    row.forEach((solid, x) => {
      if (solid)
        drawBlock(
          context,
          COLORS[id],
          offsetX + x * BLOCK_SIZE,
          offsetY + y * BLOCK_SIZE,
        );
    }),
  );
}
function render() {
  const boardGradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  boardGradient.addColorStop(0, "#101b42");
  boardGradient.addColorStop(.5, "#080e24");
  boardGradient.addColorStop(1, "#160d36");
  ctx.fillStyle = boardGradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(120,185,255,.12)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += BLOCK_SIZE) { ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, canvas.height); ctx.stroke(); }
  for (let y = 0; y <= canvas.height; y += BLOCK_SIZE) { ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(canvas.width, y + .5); ctx.stroke(); }
  state.grid.forEach((row, y) =>
    row.forEach((cell, x) =>
      cell !== EMPTY_CELL && drawBlock(ctx, COLORS[cell], x * BLOCK_SIZE, y * BLOCK_SIZE),
    ),
  );
  drawShape(
    ctx,
    state.currentPiece.shape,
    state.currentPiece.id,
    state.currentPiece.position.x * BLOCK_SIZE,
    state.currentPiece.position.y * BLOCK_SIZE,
  );
  previewCtx.fillStyle = "#0a0f27";
  previewCtx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);
  const shape = SHAPES[state.nextPieceId];
  drawShape(
    previewCtx,
    shape,
    state.nextPieceId,
    (previewCanvas.width - shape[0].length * BLOCK_SIZE) / 2,
    (previewCanvas.height - shape.length * BLOCK_SIZE) / 2,
  );
  scoreElement.textContent = String(state.score).padStart(7, "0");
  linesElement.textContent = state.lines;
  levelElement.textContent = state.level;
  if (clearEffect && performance.now() < clearEffect.until) {
    const alpha = (clearEffect.until - performance.now()) / 230;
    ctx.fillStyle = `rgba(176,255,255,${alpha * .8})`;
    clearEffect.rows.forEach((row) => ctx.fillRect(0, row * BLOCK_SIZE, canvas.width, BLOCK_SIZE));
  } else clearEffect = null;
  if (impactUntil > performance.now()) {
    ctx.fillStyle = `rgba(255,255,255,${(impactUntil - performance.now()) / 200 * .18})`;
    ctx.fillRect(0, canvas.height - BLOCK_SIZE * 2, canvas.width, BLOCK_SIZE * 2);
  }
  if (state.paused || state.gameOver) {
    ctx.fillStyle = "rgba(4,7,22,.84)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = "800 40px system-ui";
    ctx.fillStyle = state.paused ? "#fbd26a" : "#ff7dbb";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      state.paused ? "PAUSED" : "GAME OVER",
      canvas.width / 2,
      canvas.height / 2,
    );
    ctx.font = "600 14px system-ui";
    ctx.fillStyle = "#d8e6ff";
    ctx.fillText(state.paused ? "Press P or Resume to continue" : "Press Restart to play again", canvas.width / 2, canvas.height / 2 + 38);
  }
}
function stopLoop() {
  if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
  animationFrameId = null;
}
function gameLoop(time) {
  animationFrameId = null;
  if (!state.running || state.paused || state.gameOver) return;
  const dt = Math.min(time - previousTime, 100);
  previousTime = time;
  update(dt);
  render();
  if (state.running && !state.paused && !state.gameOver)
    animationFrameId = requestAnimationFrame(gameLoop);
}
function startLoop() {
  if (
    animationFrameId === null &&
    state.running &&
    !state.paused &&
    !state.gameOver
  ) {
    previousTime = performance.now();
    animationFrameId = requestAnimationFrame(gameLoop);
  }
}
function updateControls() {
  const active = state.running || state.paused || state.gameOver;
  playButton.textContent = active ? "New Game" : "Play Game";
  pauseButton.disabled = !state.running && !state.paused;
  pauseButton.textContent = state.paused ? "Resume" : "Pause";
  restartButton.disabled = !active;
}
function startNewGame() {
  stopLoop();
  heldInputs.clear();
  state = createInitialState();
  state.running = true;
  statusElement.textContent = "Game in progress.";
  statusElement.dataset.mode = "playing";
  updateControls();
  playSound("start");
  triggerCanvasEffect("is-active");
  render();
  startLoop();
}
function togglePause() {
  if (!state.running && !state.paused) return;
  state.paused = !state.paused;
  if (state.paused) {
    stopLoop();
    heldInputs.clear();
    statusElement.textContent = "Game paused.";
    statusElement.dataset.mode = "paused";
    playSound("pause");
    render();
  } else {
    statusElement.textContent = "Game resumed.";
    statusElement.dataset.mode = "playing";
    playSound("pause");
    startLoop();
  }
  updateControls();
}
function onKeyDown(event) {
  const action = KEY_ACTIONS[event.key];
  if (!action || !(state.running || state.paused || state.gameOver)) return;
  event.preventDefault();
  if (action === "restart") {
    if (!event.repeat) startNewGame();
    return;
  }
  if (action === "pause") {
    if (!event.repeat) togglePause();
    return;
  }
  if (state.paused || state.gameOver) return;
  if (REPEATING_ACTIONS.has(action)) {
    if (!heldInputs.has(action)) {
      heldInputs.set(action, { elapsed: 0, repeatElapsed: 0 });
      handleAction(action);
    }
  } else if (!event.repeat) handleAction(action);
}
function onKeyUp(event) {
  const action = KEY_ACTIONS[event.key];
  if (action && REPEATING_ACTIONS.has(action)) heldInputs.delete(action);
}
function bindTouchControls() {
  document.querySelectorAll("[data-action]").forEach((button) => {
    const action = button.dataset.action;
    const release = (event) => {
      event.preventDefault();
      heldInputs.delete(action);
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      if (REPEATING_ACTIONS.has(action)) {
        if (!heldInputs.has(action)) {
          heldInputs.set(action, { elapsed: 0, repeatElapsed: 0 });
          handleAction(action);
        }
      } else handleAction(action);
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("pointerleave", (event) => {
      if (event.buttons === 0) release(event);
    });
  });
}

playButton.addEventListener("click", startNewGame);
pauseButton.addEventListener("click", togglePause);
restartButton.addEventListener("click", startNewGame);
soundButton.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  localStorage.setItem("tetrisSound", soundEnabled ? "on" : "off");
  updateSoundControl();
  if (soundEnabled) playSound("start");
});
window.addEventListener("keydown", onKeyDown);
window.addEventListener("keyup", onKeyUp);
bindTouchControls();
highScoreElement.textContent = String(Number(localStorage.getItem("highScore")) || 0).padStart(7, "0");
updateSoundControl();
updateControls();
render();
