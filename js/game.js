
import { supabase, getAccessToken } from "./supabase.js";

let movementChannel = null;
let movementTimer = null;
let heartbeatTimer = null;

let currentRoom = null;
let currentUser = null;
let currentName = "";

let players = new Map();
let myPosition = { x: 50, y: 50 };

let pressedDirections = new Set();
let lastMoveTime = 0;
let mobileControlsReady = false;

const MOVE_INTERVAL = 100;
const MOVE_DISTANCE = 1.5;
const PLAYER_RADIUS = 1.5;

const MAP_WIDTH = 100;
const MAP_HEIGHT = 100;

const COLORS = [
  "#e74c3c",
  "#3498db",
  "#f1c40f",
  "#2ecc71",
  "#9b59b6",
  "#e67e22",
  "#ecf0f1",
  "#795548",
  "#ff69b4",
  "#00bcd4",
  "#8bc34a",
  "#607d8b",
  "#ff5722",
  "#cddc39",
  "#673ab7"
];

/*
 * CSSのgame-wall-a/b/cと同じ位置
 */
const GAME_OBSTACLES = [
  { x: 35, y: 18, width: 4, height: 50 },
  { x: 65, y: 18, width: 4, height: 45 },
  { x: 42, y: 76, width: 28, height: 4 }
];

function getPlayerColor(userId) {
  let value = 0;

  for (let i = 0; i < userId.length; i++) {
    value = (value * 31 + userId.charCodeAt(i)) >>> 0;
  }

  return COLORS[value % COLORS.length];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function circleHitsRect(x, y, radius, rect) {
  const closestX = clamp(x, rect.x, rect.x + rect.width);
  const closestY = clamp(y, rect.y, rect.y + rect.height);

  const dx = x - closestX;
  const dy = y - closestY;

  return dx * dx + dy * dy < radius * radius;
}

function canMoveTo(x, y) {
  if (x < 2 || x > 98 || y < 5 || y > 94) {
    return false;
  }

  for (const obstacle of GAME_OBSTACLES) {
    if (circleHitsRect(x, y, PLAYER_RADIUS, obstacle)) {
      return false;
    }
  }

  return true;
}

function getSpawnPosition(userId) {
  let value = 0;

  for (let i = 0; i < userId.length; i++) {
    value = (value * 31 + userId.charCodeAt(i)) >>> 0;
  }

  const candidates = [
    { x: 15, y: 15 },
    { x: 25, y: 82 },
    { x: 50, y: 55 },
    { x: 78, y: 15 },
    { x: 85, y: 85 },
    { x: 50, y: 90 }
  ];

  const start = value % candidates.length;

  for (let i = 0; i < candidates.length; i++) {
    const point = candidates[(start + i) % candidates.length];

    if (canMoveTo(point.x, point.y)) {
      return { ...point };
    }
  }

  return { x: 10, y: 10 };
}

function moveWithCollision(dx, dy) {
  const nextX = clamp(
    myPosition.x + dx,
    2,
    98
  );

  const nextY = clamp(
    myPosition.y + dy,
    5,
    94
  );

  // 横方向の判定
  if (canMoveTo(nextX, myPosition.y)) {
    myPosition.x = nextX;
  }

  // 縦方向の判定
  if (canMoveTo(myPosition.x, nextY)) {
    myPosition.y = nextY;
  }
}

/* プレイヤー表示 */

function updatePlayerPosition(player) {
  const token = document.getElementById(
    "player-" + player.user_id
  );

  if (!token) return;

  token.style.left = player.x + "%";
  token.style.top = player.y + "%";
}

function renderPlayer(player) {
  const layer = document.getElementById("player-layer");
  if (!layer) return;

  let token = document.getElementById(
    "player-" + player.user_id
  );

  if (!token) {
    token = document.createElement("div");
    token.id = "player-" + player.user_id;
    token.className = "player-token";

    const body = document.createElement("div");
    body.className = "player-body";

    const name = document.createElement("div");
    name.className = "player-name";

    token.append(body, name);
    layer.appendChild(token);
  }

  token.classList.toggle(
    "is-me",
    player.user_id === currentUser?.id
  );

  token.style.setProperty(
    "--player-color",
    getPlayerColor(player.user_id)
  );

  token.querySelector(".player-name").textContent =
    player.display_name;

  updatePlayerPosition(player);
}

function renderAllPlayers() {
  const layer = document.getElementById("player-layer");
  if (!layer) return;

  layer.innerHTML = "";

  for (const player of players.values()) {
    renderPlayer(player);
  }

  const count = document.getElementById("game-player-count");
  if (count) count.textContent = players.size + "人";
}

/* 位置送信 */

async function sendPosition() {
  if (!movementChannel || !currentUser) return;

  const payload = {
    user_id: currentUser.id,
    display_name: currentName,
    x: myPosition.x,
    y: myPosition.y,
    sent_at: Date.now()
  };

  const { error } = await movementChannel.send({
    type: "broadcast",
    event: "position",
    payload
  });

  if (error) {
    console.error("位置送信エラー:", error);
  }
}

/* 位置受信 */

function receivePosition(payload) {
  if (!payload || !payload.user_id) return;
  if (payload.user_id === currentUser?.id) return;

  if (
    typeof payload.x !== "number" ||
    typeof payload.y !== "number" ||
    typeof payload.display_name !== "string"
  ) {
    return;
  }

  const player = {
    user_id: payload.user_id,
    display_name: payload.display_name.slice(0, 12),
    x: clamp(payload.x, 0, MAP_WIDTH),
    y: clamp(payload.y, 0, MAP_HEIGHT)
  };

  players.set(player.user_id, player);
  renderPlayer(player);

  const count = document.getElementById("game-player-count");
  if (count) count.textContent = players.size + "人";
}

/* 自分の移動 */

function movePlayer(dx, dy) {
  if (!movementChannel || !currentUser) return;

  moveWithCollision(
    dx * MOVE_DISTANCE,
    dy * MOVE_DISTANCE
  );

  const me = {
    user_id: currentUser.id,
    display_name: currentName,
    x: myPosition.x,
    y: myPosition.y
  };

  players.set(currentUser.id, me);
  renderPlayer(me);

  sendPosition();
}

function moveFromInput() {
  let dx = 0;
  let dy = 0;

  if (pressedDirections.has("up")) dy -= 1;
  if (pressedDirections.has("down")) dy += 1;
  if (pressedDirections.has("left")) dx -= 1;
  if (pressedDirections.has("right")) dx += 1;

  if (dx === 0 && dy === 0) return;

  if (dx !== 0 && dy !== 0) {
    dx *= 0.7071;
    dy *= 0.7071;
  }

  const now = Date.now();

  if (now - lastMoveTime < MOVE_INTERVAL) return;

  lastMoveTime = now;
  movePlayer(dx, dy);
}

/* キーボード */

function keyToDirection(key) {
  switch (key.toLowerCase()) {
    case "w":
    case "arrowup":
      return "up";

    case "s":
    case "arrowdown":
      return "down";

    case "a":
    case "arrowleft":
      return "left";

    case "d":
    case "arrowright":
      return "right";

    default:
      return null;
  }
}

function handleKeyDown(event) {
  const direction = keyToDirection(event.key);
  if (!direction) return;

  const screen = document.getElementById("game-screen");

  if (!screen || screen.classList.contains("hidden")) {
    return;
  }

  if (
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLTextAreaElement ||
    event.target instanceof HTMLSelectElement
  ) {
    return;
  }

  event.preventDefault();
  pressedDirections.add(direction);
}

function handleKeyUp(event) {
  const direction = keyToDirection(event.key);
  if (direction) pressedDirections.delete(direction);
}

function stopInput() {
  pressedDirections.clear();
}

function setupKeyboard() {
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", stopInput);
}

function removeKeyboard() {
  window.removeEventListener("keydown", handleKeyDown);
  window.removeEventListener("keyup", handleKeyUp);
  window.removeEventListener("blur", stopInput);
}

/* スマホ操作 */

function setupMobileControls() {
  if (mobileControlsReady) return;

  const buttons = document.querySelectorAll(".direction-button");

  buttons.forEach(button => {
    const direction = button.dataset.direction;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();

      const screen = document.getElementById("game-screen");

      if (!screen || screen.classList.contains("hidden")) {
        return;
      }

      try {
        button.setPointerCapture(event.pointerId);
      } catch (_) {}

      pressedDirections.add(direction);
    });

    const release = event => {
      event.preventDefault();
      pressedDirections.delete(direction);
    };

    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);

    button.addEventListener("lostpointercapture", () => {
      pressedDirections.delete(direction);
    });
  });

  mobileControlsReady = true;
}

/* ゲーム開始処理 */

export async function startGame(roomId) {
  const token = await getAccessToken();

  if (!token) {
    throw new Error("ログイン情報がありません。");
  }

  const { data, error } = await supabase.functions.invoke(
    "game-start",
    {
      body: {
        room_id: roomId
      },
      headers: {
        Authorization: "Bearer " + token
      }
    }
  );

  if (error) {
    throw new Error(
      "ゲーム開始に失敗しました: " + error.message
    );
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data;
}

/* ゲーム画面の位置同期開始 */

export async function initializeMovement(room, user, displayName) {
  await stopMovement();

  currentRoom = room;
  currentUser = user;
  currentName = displayName;

  players = new Map();
  myPosition = getSpawnPosition(user.id);

  const mapName = room.map_name === "airship"
    ? "THE AIRSHIP"
    : "POLUS";

  document.getElementById("game-map-name").textContent =
    mapName;

  document.getElementById("game-player-name").textContent =
    "プレイヤー：" + displayName;

  document.getElementById("game-status").textContent =
    "移動できます";

  const me = {
    user_id: user.id,
    display_name: displayName,
    x: myPosition.x,
    y: myPosition.y
  };

  players.set(user.id, me);
  renderAllPlayers();

  movementChannel = supabase.channel(
    "movement-" + room.id,
    {
      config: {
        broadcast: {
          self: false
        }
      }
    }
  );

  movementChannel.on(
    "broadcast",
    { event: "position" },
    ({ payload }) => receivePosition(payload)
  );

  movementChannel.on(
    "broadcast",
    { event: "player_left" },
    ({ payload }) => {
      if (!payload?.user_id) return;

      players.delete(payload.user_id);

      const token = document.getElementById(
        "player-" + payload.user_id
      );

      if (token) token.remove();

      const count = document.getElementById("game-player-count");
      if (count) count.textContent = players.size + "人";
    }
  );

  await new Promise((resolve, reject) => {
    movementChannel.subscribe(status => {
      if (status === "SUBSCRIBED") {
        resolve();
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        reject(
          new Error("位置同期チャンネルに接続できませんでした。")
        );
      }
    });
  });

  await sendPosition();

  heartbeatTimer = setInterval(() => {
    sendPosition();
  }, 2000);

  movementTimer = setInterval(
    moveFromInput,
    MOVE_INTERVAL
  );

  setupKeyboard();
  setupMobileControls();

  document.getElementById("movement-message").textContent =
    "オンライン位置同期中";
}

/* ゲーム画面の位置同期停止 */

export async function stopMovement() {
  stopInput();
  removeKeyboard();

  if (movementTimer) {
    clearInterval(movementTimer);
    movementTimer = null;
  }

  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  if (movementChannel) {
    if (currentUser) {
      await movementChannel.send({
        type: "broadcast",
        event: "player_left",
        payload: {
          user_id: currentUser.id
        }
      });
    }

    await supabase.removeChannel(movementChannel);
    movementChannel = null;
  }

  players.clear();

  const layer = document.getElementById("player-layer");
  if (layer) layer.innerHTML = "";

  currentRoom = null;
  currentUser = null;
  currentName = "";
}
