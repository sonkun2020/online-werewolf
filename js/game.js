
import { supabase, getAccessToken } from "./supabase.js";

/* =====================================================
   ゲーム状態
===================================================== */

let movementChannel = null;
let movementTimer = null;
let heartbeatTimer = null;
let syncTimer = null;

let currentRoom = null;
let currentUser = null;
let currentName = "";

let players = new Map();
let deadBodies = new Map();

let myPosition = { x: 50, y: 50 };
let lastServerPosition = { x: 50, y: 50 };

let pressedDirections = new Set();
let lastMoveTime = 0;
let lastSyncTime = 0;
let mobileControlsReady = false;
let movementLocked = false;

const MOVE_INTERVAL = 100;
const MOVE_DISTANCE = 1.5;
const PLAYER_RADIUS = 1.5;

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


/* =====================================================
   共通処理
===================================================== */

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

function distanceBetween(a, b) {
  return Math.sqrt(
    Math.pow(a.x - b.x, 2) +
    Math.pow(a.y - b.y, 2)
  );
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


/* =====================================================
   プレイヤー表示
===================================================== */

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

  token.classList.toggle("player-dead", player.is_alive === false);

  updatePlayerPosition(player);
}

function renderAllPlayers() {
  const layer = document.getElementById("player-layer");
  if (!layer) return;

  layer.innerHTML = "";

  for (const player of players.values()) {
    renderPlayer(player);
  }

  updatePlayerCount();
}

function updatePlayerCount() {
  const count = document.getElementById("game-player-count");

  if (count) {
    count.textContent = players.size + "人";
  }
}

function updateGameMessage(message) {
  const element = document.getElementById("movement-message");

  if (element) {
    element.textContent = message;
  }
}


/* =====================================================
   他プレイヤーとの位置同期
===================================================== */

async function broadcastPosition() {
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
    x: clamp(payload.x, 0, 100),
    y: clamp(payload.y, 0, 100),
    is_alive: true
  };

  const oldPlayer = players.get(player.user_id);

  if (oldPlayer?.is_alive === false) {
    return;
  }

  players.set(player.user_id, player);
  renderPlayer(player);
  updatePlayerCount();
}

function receivePlayerLeft(payload) {
  if (!payload?.user_id) return;

  players.delete(payload.user_id);

  const token = document.getElementById(
    "player-" + payload.user_id
  );

  if (token) token.remove();

  updatePlayerCount();
}

function receivePlayerDied(payload) {
  if (!payload?.user_id) return;

  const player = players.get(payload.user_id);

  if (player) {
    player.is_alive = false;
    players.set(payload.user_id, player);
    renderPlayer(player);
  }

  if (
    typeof payload.x === "number" &&
    typeof payload.y === "number"
  ) {
    deadBodies.set(payload.user_id, {
      user_id: payload.user_id,
      display_name: payload.display_name || "プレイヤー",
      x: payload.x,
      y: payload.y
    });
  }
}


/* =====================================================
   サーバー位置同期
===================================================== */

async function savePositionToServer() {
  if (!currentRoom || !currentUser || movementLocked) return;

  const now = Date.now();

  if (now - lastSyncTime < 180) return;

  lastSyncTime = now;

  const { data, error } = await supabase.rpc(
    "update_my_match_position",
    {
      p_room_id: currentRoom.id,
      p_x: myPosition.x,
      p_y: myPosition.y
    }
  );

  if (error) {
    console.warn("位置同期に失敗:", error.message);

    myPosition = { ...lastServerPosition };

    const me = players.get(currentUser.id);

    if (me) {
      me.x = myPosition.x;
      me.y = myPosition.y;
      renderPlayer(me);
    }

    updateGameMessage("位置同期エラー：" + error.message);
    return;
  }

  if (data?.success) {
    lastServerPosition = {
      x: Number(data.x),
      y: Number(data.y)
    };

    myPosition = { ...lastServerPosition };

    const me = players.get(currentUser.id);

    if (me) {
      me.x = myPosition.x;
      me.y = myPosition.y;
      renderPlayer(me);
    }

    await broadcastPosition();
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
  if (!movementChannel || !currentUser || movementLocked) return;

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
}

function moveFromInput() {
  if (movementLocked) return;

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
   キーボード操作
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


/* =====================================================
   ゲーム開始処理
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
   ゲーム画面・位置同期開始
===================================================== */

export async function initializeMovement(room, user, displayName) {
  await stopMovement();

  currentRoom = room;
  currentUser = user;
  currentName = displayName;

  players = new Map();
  deadBodies = new Map();

  movementLocked = false;

  myPosition = getSpawnPosition(user.id);
  lastServerPosition = { ...myPosition };

  const mapName = room.map_name === "airship"
    ? "THE AIRSHIP"
    : "POLUS";

  const mapNameElement = document.getElementById("game-map-name");

  if (mapNameElement) {
    mapNameElement.textContent = mapName;
  }

  const playerNameElement = document.getElementById("game-player-name");

  if (playerNameElement) {
    playerNameElement.textContent = "プレイヤー：" + displayName;
  }

  const statusElement = document.getElementById("game-status");

  if (statusElement) {
    statusElement.textContent = "移動できます";
  }

  // サーバー側で初期位置を取得
  const { data: spawnData, error: spawnError } = await supabase.rpc(
    "initialize_my_match_position",
    {
      p_room_id: room.id
    }
  );

  if (spawnError) {
    throw new Error("初期位置の取得に失敗しました: " + spawnError.message);
  }

  if (
    spawnData?.success &&
    typeof spawnData.x === "number" &&
    typeof spawnData.y === "number"
  ) {
    myPosition = {
      x: spawnData.x,
      y: spawnData.y
    };

    lastServerPosition = { ...myPosition };
  }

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
    ({ payload }) => receivePlayerLeft(payload)
  );

  movementChannel.on(
    "broadcast",
    { event: "player_died" },
    ({ payload }) => receivePlayerDied(payload)
  );

  movementChannel.on(
    "broadcast",
    { event: "meeting_changed" },
    () => {
      window.dispatchEvent(
        new CustomEvent("game:meeting-updated")
      );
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

  await broadcastPosition();

  movementTimer = setInterval(
    moveFromInput,
    MOVE_INTERVAL
  );

  syncTimer = setInterval(
    savePositionToServer,
    200
  );

  heartbeatTimer = setInterval(() => {
    broadcastPosition();
  }, 2000);

  setupKeyboard();
  setupMobileControls();

  updateGameMessage("オンライン位置同期中");
}


/* =====================================================
   キル
===================================================== */

export async function killPlayer(targetUserId) {
  if (!currentRoom || !currentUser) {
    throw new Error("試合情報がありません。");
  }

  if (!targetUserId) {
    throw new Error("対象プレイヤーが指定されていません。");
  }

  const target = players.get(targetUserId);

  if (!target) {
    throw new Error("対象プレイヤーが見つかりません。");
  }

  if (target.is_alive === false) {
    throw new Error("対象プレイヤーは既に死亡しています。");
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
    throw new Error(data?.message || "キルに失敗しました。");
  }

  const selfDied = data.self_died === true;
  const victimId = selfDied ? currentUser.id : targetUserId;

  const victim = players.get(victimId);

  if (victim) {
    victim.is_alive = false;
    players.set(victimId, victim);
    renderPlayer(victim);

    deadBodies.set(victimId, {
      user_id: victimId,
      display_name: victim.display_name,
      x: victim.x,
      y: victim.y
    });
  }

  if (movementChannel && victim) {
    await movementChannel.send({
      type: "broadcast",
      event: "player_died",
      payload: {
        user_id: victimId,
        display_name: victim.display_name,
        x: victim.x,
        y: victim.y
      }
    });
  }

  if (selfDied) {
    movementLocked = true;
    stopInput();
    updateGameMessage("シェリフの誤射により死亡しました。");
  } else {
    updateGameMessage("キルしました。");
  }

  return data;
}


/* =====================================================
   死体通報
===================================================== */

export async function reportBody(bodyUserId) {
  if (!currentRoom || !currentUser) {
    throw new Error("試合情報がありません。");
  }

  if (!bodyUserId) {
    throw new Error("通報する死体を選択してください。");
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

  movementLocked = true;
  stopInput();

  if (movementChannel) {
    await movementChannel.send({
      type: "broadcast",
      event: "meeting_changed",
      payload: {
        phase: "discussion"
      }
    });
  }

  updateGameMessage("会議が始まりました。");

  return data;
}


/* =====================================================
   会議情報取得
===================================================== */

export async function getMeetingState() {
  if (!currentRoom) {
    throw new Error("試合情報がありません。");
  }

  const { data, error } = await supabase.rpc(
    "get_meeting_state_secure",
    {
      p_room_id: currentRoom.id
    }
  );

  if (error) {
    throw new Error("会議情報の取得に失敗しました: " + error.message);
  }

  if (data?.active) {
    movementLocked = true;
    stopInput();
  } else {
    movementLocked = false;
  }

  return data;
}


/* =====================================================
   投票開始
===================================================== */

export async function beginVoting() {
  if (!currentRoom) {
    throw new Error("試合情報がありません。");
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

  if (movementChannel) {
    await movementChannel.send({
      type: "broadcast",
      event: "meeting_changed",
      payload: {
        phase: "voting"
      }
    });
  }

  return data;
}


/* =====================================================
   投票
===================================================== */

export async function castVote(targetUserId, isSkip = false) {
  if (!currentRoom) {
    throw new Error("試合情報がありません。");
  }

  const { data, error } = await supabase.rpc(
    "cast_vote_secure",
    {
      p_room_id: currentRoom.id,
      p_target_user_id: targetUserId || null,
      p_is_skip: isSkip
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return data;
}


/* =====================================================
   投票終了
===================================================== */

export async function finishMeeting() {
  if (!currentRoom) {
    throw new Error("試合情報がありません。");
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

  movementLocked = false;

  if (data?.exiled_user_id) {
    const exiled = players.get(data.exiled_user_id);

    if (exiled) {
      exiled.is_alive = false;
      players.set(data.exiled_user_id, exiled);
      renderPlayer(exiled);
    }
  }

  if (movementChannel) {
    await movementChannel.send({
      type: "broadcast",
      event: "meeting_changed",
      payload: {
        phase: "finished"
      }
    });
  }

  updateGameMessage(
    data?.exiled_user_id
      ? "投票が終了しました。追放者がいます。"
      : "投票が終了しました。追放者はいません。"
  );

  return data;
}


/* =====================================================
   死体情報
===================================================== */

export function getNearbyDeadBodies(maxDistance = 5) {
  const result = [];

  for (const body of deadBodies.values()) {
    const distance = distanceBetween(myPosition, body);

    if (distance <= maxDistance) {
      result.push({
        ...body,
        distance
      });
    }
  }

  return result;
}


/* =====================================================
   会議中の移動停止
===================================================== */

export function setMovementLocked(locked) {
  movementLocked = Boolean(locked);

  if (movementLocked) {
    stopInput();
  }
}


/* =====================================================
   ゲーム画面の位置同期停止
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

  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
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
  deadBodies.clear();

  const layer = document.getElementById("player-layer");

  if (layer) {
    layer.innerHTML = "";
  }

  currentRoom = null;
  currentUser = null;
  currentName = "";

  movementLocked = false;
  mobileControlsReady = false;
}
