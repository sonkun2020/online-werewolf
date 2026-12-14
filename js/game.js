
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
const GAME_WALLS = [
  { x: 8, y: 20, w: 25, h: 55 },
  { x: 39, y: 12, w: 24, h: 35 },
  { x: 68, y: 45, w: 25, h: 42 }
];

const MAP_WIDTH = 100;
const MAP_HEIGHT = 100;
const MOVE_INTERVAL = 100;
const MOVE_DISTANCE = 1.5;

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

function getPlayerColor(userId) {
  let value = 0;

  for (let i = 0; i < userId.length; i++) {
    value = (value * 31 + userId.charCodeAt(i)) >>> 0;
  }

  return COLORS[value % COLORS.length];
}

function getSpawnPosition(userId) {
  let value = 0;

  for (let i = 0; i < userId.length; i++) {
    value = (value * 31 + userId.charCodeAt(i)) >>> 0;
  }

  return {
    x: 43 + (value % 14),
    y: 88
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function updatePlayerPosition(player) {
  const token = document.getElementById("player-" + player.user_id);

  if (!token) return;

  token.style.left = player.x + "%";
  token.style.top = player.y + "%";
}

function renderPlayer(player) {
  const layer = document.getElementById("player-layer");

  if (!layer) return;

  let token = document.getElementById("player-" + player.user_id);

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
    player.user_id === currentUser.id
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

  document.getElementById("game-player-count").textContent =
    players.size + "人";
}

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

function receivePosition(payload) {
  if (!payload || !payload.user_id) return;

  if (payload.user_id === currentUser.id) return;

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

  document.getElementById("game-player-count").textContent =
    players.size + "人";
}

function collidesWithWall(x, y) {
  const radiusX = 1.8;
  const radiusY = 3.0;
  return GAME_WALLS.some(w =>
    x + radiusX > w.x && x - radiusX < w.x + w.w &&
    y + radiusY > w.y && y - radiusY < w.y + w.h
  );
}

function movePlayer(dx, dy) {
  if (!movementChannel) return;

  const nextX = clamp(myPosition.x + dx * MOVE_DISTANCE, 2, 98);
  const nextY = clamp(myPosition.y + dy * MOVE_DISTANCE, 5, 94);
  // 横・縦を個別に判定し、壁に沿って移動できるようにする
  if (!collidesWithWall(nextX, myPosition.y)) myPosition.x = nextX;
  if (!collidesWithWall(myPosition.x, nextY)) myPosition.y = nextY;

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

  // 斜め移動が速くならないようにする
  if (dx !== 0 && dy !== 0) {
    dx *= 0.7071;
    dy *= 0.7071;
  }

  const now = Date.now();

  if (now - lastMoveTime < MOVE_INTERVAL) return;

  lastMoveTime = now;
  movePlayer(dx, dy);
}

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

  event.preventDefault();
  pressedDirections.add(direction);
}

function handleKeyUp(event) {
  const direction = keyToDirection(event.key);

  if (!direction) return;

  pressedDirections.delete(direction);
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

function setupMobileControls() {
  if (mobileControlsReady) return;
  mobileControlsReady = true;
  const buttons = document.querySelectorAll(".direction-button");

  buttons.forEach(button => {
    const direction = button.dataset.direction;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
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
}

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
    ({ payload }) => {
      receivePosition(payload);
    }
  );

  movementChannel.on(
    "broadcast",
    { event: "player_left" },
    ({ payload }) => {
      if (payload?.user_id) {
        players.delete(payload.user_id);

        const token = document.getElementById(
          "player-" + payload.user_id
        );

        if (token) token.remove();

        document.getElementById("game-player-count").textContent =
          players.size + "人";
      }
    }
  );

  await new Promise((resolve, reject) => {
    movementChannel.subscribe(status => {
      if (status === "SUBSCRIBED") {
        resolve();
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        reject(new Error("位置同期チャンネルに接続できませんでした。"));
      }
    });
  });

  await sendPosition();

  heartbeatTimer = setInterval(() => {
    sendPosition();
  }, 2000);

  movementTimer = setInterval(moveFromInput, 30);

  setupKeyboard();
  setupMobileControls();

  document.getElementById("movement-message").textContent =
    "オンライン位置同期中（壁・障害物あり）";
}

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
    await movementChannel.send({
      type: "broadcast",
      event: "player_left",
      payload: {
        user_id: currentUser?.id
      }
    });

    await supabase.removeChannel(movementChannel);
    movementChannel = null;
  }

  players.clear();
  currentRoom = null;
  currentUser = null;
}
