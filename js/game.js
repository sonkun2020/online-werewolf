
import { supabase, getAccessToken } from "./supabase.js";

/* =====================================================
   ONLINE GAME - GAME.JS
   移動 / 位置同期 / キル / 通報 / 会議 / 投票
   ===================================================== */

let movementChannel = null;
let movementTimer = null;
let heartbeatTimer = null;
let positionSaveTimer = null;

let currentRoom = null;
let currentUser = null;
let currentName = "";

let players = new Map();
let myPosition = { x: 50, y: 50 };

let pressedDirections = new Set();
let lastMoveTime = 0;
let lastPositionSaveTime = 0;
let mobileControlsReady = false;
let positionSaveRunning = false;

const MOVE_INTERVAL = 100;
const MOVE_DISTANCE = 1.5;
const PLAYER_RADIUS = 1.5;

const MAP_WIDTH = 100;
const MAP_HEIGHT = 100;

const POSITION_SAVE_INTERVAL = 200;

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

const GAME_OBSTACLES = [
  { x: 35, y: 18, width: 4, height: 50 },
  { x: 65, y: 18, width: 4, height: 45 },
  { x: 42, y: 76, width: 28, height: 4 }
];

const gameEventListeners = new Set();


/* =====================================================
   共通処理
   ===================================================== */

function getElement(id) {
  return document.getElementById(id);
}

function setMessage(id, message) {
  const element = getElement(id);
  if (element) element.textContent = message;
}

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
  const closestX = clamp(
    x,
    rect.x,
    rect.x + rect.width
  );

  const closestY = clamp(
    y,
    rect.y,
    rect.y + rect.height
  );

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


/* =====================================================
   プレイヤー情報
   ===================================================== */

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
    const point = candidates[
      (start + i) % candidates.length
    ];

    if (canMoveTo(point.x, point.y)) {
      return { ...point };
    }
  }

  return { x: 10, y: 10 };
}

function updatePlayerPosition(player) {
  const token = getElement("player-" + player.user_id);
  if (!token) return;

  token.style.left = player.x + "%";
  token.style.top = player.y + "%";
}

function renderPlayer(player) {
  const layer = getElement("player-layer");
  if (!layer) return;

  let token = getElement("player-" + player.user_id);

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

  token.classList.toggle(
    "is-dead",
    player.is_alive === false
  );

  token.style.setProperty(
    "--player-color",
    getPlayerColor(player.user_id)
  );

  const nameElement = token.querySelector(".player-name");

  if (nameElement) {
    nameElement.textContent =
      player.display_name || "プレイヤー";
  }

  if (player.is_alive === false) {
    token.style.opacity = "0.4";
  } else {
    token.style.opacity = "1";
  }

  updatePlayerPosition(player);
}

function renderAllPlayers() {
  const layer = getElement("player-layer");
  if (!layer) return;

  layer.innerHTML = "";

  for (const player of players.values()) {
    renderPlayer(player);
  }

  updatePlayerCount();
}

function updatePlayerCount() {
  const count = getElement("game-player-count");

  if (count) {
    count.textContent = players.size + "人";
  }
}


/* =====================================================
   Broadcast送信・受信
   ===================================================== */

async function broadcastEvent(event, payload) {
  if (!movementChannel) return;

  const { error } = await movementChannel.send({
    type: "broadcast",
    event,
    payload
  });

  if (error) {
    console.error("イベント送信エラー:", error);
  }
}

async function sendPosition() {
  if (!movementChannel || !currentUser) return;

  await broadcastEvent("position", {
    user_id: currentUser.id,
    display_name: currentName,
    x: myPosition.x,
    y: myPosition.y,
    is_alive: true,
    sent_at: Date.now()
  });
}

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
    display_name: payload.display_name.slice(0, 24),
    x: clamp(payload.x, 0, MAP_WIDTH),
    y: clamp(payload.y, 0, MAP_HEIGHT),
    is_alive: payload.is_alive !== false
  };

  players.set(player.user_id, player);

  renderPlayer(player);
  updatePlayerCount();
}

function receiveGameEvent(payload) {
  if (!payload || typeof payload.type !== "string") {
    return;
  }

  for (const listener of gameEventListeners) {
    try {
      listener(payload);
    } catch (error) {
      console.error("ゲームイベント処理エラー:", error);
    }
  }
}


/* =====================================================
   位置をサーバーへ保存
   ===================================================== */

async function savePositionToServer() {
  if (!currentRoom || !currentUser) return;
  if (positionSaveRunning) return;

  const now = Date.now();

  if (now - lastPositionSaveTime < POSITION_SAVE_INTERVAL) {
    return;
  }

  lastPositionSaveTime = now;
  positionSaveRunning = true;

  try {
    const { data, error } = await supabase.rpc(
      "update_my_match_position",
      {
        p_room_id: currentRoom.id,
        p_x: myPosition.x,
        p_y: myPosition.y
      }
    );

    if (error) {
      throw error;
    }

    if (data?.success !== true) {
      throw new Error("位置保存に失敗しました。");
    }

  } catch (error) {
    console.error("位置保存エラー:", error);

    setMessage(
      "movement-message",
      "位置同期エラー：" + (error.message || "通信に失敗しました。")
    );

  } finally {
    positionSaveRunning = false;
  }
}


/* =====================================================
   自分の移動
   ===================================================== */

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

  if (canMoveTo(nextX, myPosition.y)) {
    myPosition.x = nextX;
  }

  if (canMoveTo(myPosition.x, nextY)) {
    myPosition.y = nextY;
  }
}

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
    y: myPosition.y,
    is_alive: true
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


/* =====================================================
   キーボード
   ===================================================== */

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

  const screen = getElement("game-screen");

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

  if (direction) {
    pressedDirections.delete(direction);
  }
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


/* =====================================================
   スマホ操作
   ===================================================== */

function setupMobileControls() {
  if (mobileControlsReady) return;

  const buttons = document.querySelectorAll(
    ".direction-button"
  );

  buttons.forEach(button => {
    const direction = button.dataset.direction;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();

      const screen = getElement("game-screen");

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


/* =====================================================
   試合開始
   ===================================================== */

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


/* =====================================================
   移動・Realtime開始
   ===================================================== */

export async function initializeMovement(
  room,
  user,
  displayName
) {
  await stopMovement();

  currentRoom = room;
  currentUser = user;
  currentName = displayName;

  players = new Map();

  myPosition = getSpawnPosition(user.id);

  // サーバー側で決定した初期位置を取得
  const { data: spawnData, error: spawnError } =
    await supabase.rpc(
      "initialize_my_match_position",
      {
        p_room_id: room.id
      }
    );

  if (spawnError) {
    throw new Error(
      "初期位置を取得できません: " + spawnError.message
    );
  }

  if (
    typeof spawnData?.x === "number" &&
    typeof spawnData?.y === "number"
  ) {
    myPosition = {
      x: spawnData.x,
      y: spawnData.y
    };
  }

  const mapName = room.map_name === "airship"
    ? "THE AIRSHIP"
    : "POLUS";

  setMessage("game-map-name", mapName);

  setMessage(
    "game-player-name",
    "プレイヤー：" + displayName
  );

  setMessage("game-status", "移動できます");

  const me = {
    user_id: user.id,
    display_name: displayName,
    x: myPosition.x,
    y: myPosition.y,
    is_alive: true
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

      const token = getElement(
        "player-" + payload.user_id
      );

      if (token) token.remove();

      updatePlayerCount();
    }
  );

  movementChannel.on(
    "broadcast",
    { event: "game_event" },
    ({ payload }) => receiveGameEvent(payload)
  );

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(
        new Error("位置同期チャンネルへの接続がタイムアウトしました。")
      );
    }, 15000);

    movementChannel.subscribe(status => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timeout);
        resolve();
      }

      if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT"
      ) {
        clearTimeout(timeout);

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

  positionSaveTimer = setInterval(() => {
    savePositionToServer();
  }, POSITION_SAVE_INTERVAL);

  movementTimer = setInterval(
    moveFromInput,
    MOVE_INTERVAL
  );

  setupKeyboard();
  setupMobileControls();

  setMessage(
    "movement-message",
    "オンライン位置同期中"
  );
}


/* =====================================================
   キル
   ===================================================== */

export async function killPlayer(targetUserId) {
  if (!currentRoom || !currentUser) {
    throw new Error("試合に参加していません。");
  }

  if (!targetUserId) {
    throw new Error("対象プレイヤーが指定されていません。");
  }

  const { data, error } = await supabase.rpc(
    "kill_player_secure",
    {
      p_room_id: currentRoom.id,
      p_target_user_id: targetUserId
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  if (!data?.success) {
    throw new Error("キルに失敗しました。");
  }

  await broadcastEvent("game_event", {
    type: "player_killed",
    actor_user_id: currentUser.id,
    target_user_id: data.self_died
      ? currentUser.id
      : targetUserId,
    self_died: data.self_died === true,
    sent_at: Date.now()
  });

  return data;
}


/* =====================================================
   死体通報
   ===================================================== */

export async function reportBody(bodyUserId) {
  if (!currentRoom || !currentUser) {
    throw new Error("試合に参加していません。");
  }

  if (!bodyUserId) {
    throw new Error("通報対象が指定されていません。");
  }

  const { data, error } = await supabase.rpc(
    "report_body_secure",
    {
      p_room_id: currentRoom.id,
      p_body_user_id: bodyUserId
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  if (!data?.success) {
    throw new Error("通報に失敗しました。");
  }

  await broadcastEvent("game_event", {
    type: "meeting_started",
    reporter_user_id: currentUser.id,
    sent_at: Date.now()
  });

  return data;
}


/* =====================================================
   会議状態取得
   ===================================================== */

export async function getMeetingState() {
  if (!currentRoom) {
    throw new Error("試合に参加していません。");
  }

  const { data, error } = await supabase.rpc(
    "get_meeting_state_secure",
    {
      p_room_id: currentRoom.id
    }
  );

  if (error) {
    throw new Error(
      "会議情報を取得できません: " + error.message
    );
  }

  return data;
}


/* =====================================================
   投票開始
   ===================================================== */

export async function beginVoting() {
  if (!currentRoom) {
    throw new Error("試合に参加していません。");
  }

  const { data, error } = await supabase.rpc(
    "begin_voting_secure",
    {
      p_room_id: currentRoom.id
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  if (!data?.success) {
    throw new Error("投票を開始できませんでした。");
  }

  await broadcastEvent("game_event", {
    type: "voting_started",
    sent_at: Date.now()
  });

  return data;
}


/* =====================================================
   投票
   ===================================================== */

export async function castVote(
  targetUserId,
  isSkip = false
) {
  if (!currentRoom) {
    throw new Error("試合に参加していません。");
  }

  const { data, error } = await supabase.rpc(
    "cast_vote_secure",
    {
      p_room_id: currentRoom.id,
      p_target_user_id: targetUserId || null,
      p_is_skip: isSkip === true
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  if (!data?.success) {
    throw new Error("投票に失敗しました。");
  }

  await broadcastEvent("game_event", {
    type: "vote_cast",
    sent_at: Date.now()
  });

  return data;
}


/* =====================================================
   投票終了・追放
   ===================================================== */

export async function finishMeeting() {
  if (!currentRoom) {
    throw new Error("試合に参加していません。");
  }

  const { data, error } = await supabase.rpc(
    "finish_meeting_secure",
    {
      p_room_id: currentRoom.id
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  if (!data?.success) {
    throw new Error("投票を終了できませんでした。");
  }

  await broadcastEvent("game_event", {
    type: "meeting_finished",
    exiled_user_id: data.exiled_user_id || null,
    sent_at: Date.now()
  });

  return data;
}


/* =====================================================
   ゲームイベント購読
   ===================================================== */

export function onGameEvent(callback) {
  if (typeof callback !== "function") {
    return () => {};
  }

  gameEventListeners.add(callback);

  return () => {
    gameEventListeners.delete(callback);
  };
}


/* =====================================================
   プレイヤー一覧
   ===================================================== */

export function getLocalPlayers() {
  return Array.from(players.values()).map(player => ({
    ...player
  }));
}

export function getMyPosition() {
  return {
    x: myPosition.x,
    y: myPosition.y
  };
}


/* =====================================================
   移動停止・終了
   ===================================================== */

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

  if (positionSaveTimer) {
    clearInterval(positionSaveTimer);
    positionSaveTimer = null;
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

  const layer = getElement("player-layer");

  if (layer) {
    layer.innerHTML = "";
  }

  currentRoom = null;
  currentUser = null;
  currentName = "";

  positionSaveRunning = false;
  lastPositionSaveTime = 0;
}
