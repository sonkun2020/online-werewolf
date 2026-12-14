
import { supabase } from "./supabase.js";

let currentRoom = null;
let currentUser = null;
let currentDisplayName = "";

let roomChannel = null;
let lobbyMapChannel = null;

let lobbyMoveTimer = null;
let lobbyHeartbeat = null;

let lobbyPlayers = new Map();
let lobbyPosition = { x: 50, y: 50 };
let lobbyDirections = new Set();

let lobbyButtonsReady = false;
let lastLobbyMove = 0;

const MOVE_INTERVAL = 100;
const MOVE_DISTANCE = 1.5;
const PLAYER_RADIUS = 1.5;

const LOBBY_COLORS = [
  "#e74c3c", "#3498db", "#f1c40f",
  "#2ecc71", "#9b59b6", "#e67e22",
  "#ecf0f1", "#795548", "#ff69b4",
  "#00bcd4", "#8bc34a", "#607d8b",
  "#ff5722", "#cddc39", "#673ab7"
];

/*
 * 障害物の位置
 * CSSのleft/top/width/heightと同じ割合で指定
 */
const LOBBY_OBSTACLES = [
  { x: 35, y: 18, width: 4, height: 50 },
  { x: 65, y: 18, width: 4, height: 45 },
  { x: 42, y: 76, width: 28, height: 4 }
];

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";

  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }

  return code;
}

function colorFor(userId) {
  let value = 0;

  for (const char of userId) {
    value = (value * 31 + char.charCodeAt(0)) >>> 0;
  }

  return LOBBY_COLORS[value % LOBBY_COLORS.length];
}

function spawnFor(userId) {
  let value = 0;

  for (const char of userId) {
    value = (value * 31 + char.charCodeAt(0)) >>> 0;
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

  for (const obstacle of LOBBY_OBSTACLES) {
    if (circleHitsRect(x, y, PLAYER_RADIUS, obstacle)) {
      return false;
    }
  }

  return true;
}

function moveWithCollision(dx, dy) {
  const nextX = clamp(
    lobbyPosition.x + dx,
    2,
    98
  );

  const nextY = clamp(
    lobbyPosition.y + dy,
    5,
    94
  );

  // X方向だけ先に判定。壁に沿って移動できるようにする
  if (canMoveTo(nextX, lobbyPosition.y)) {
    lobbyPosition.x = nextX;
  }

  // Y方向も別々に判定
  if (canMoveTo(lobbyPosition.x, nextY)) {
    lobbyPosition.y = nextY;
  }
}

export function getCurrentRoom() {
  return currentRoom;
}

export function setCurrentUser(user) {
  currentUser = user;
}

/* 部屋作成 */

export async function createRoom(settings) {
  if (!currentUser) {
    throw new Error("ログインしていません。");
  }

  let room = null;
  let lastError = null;

  // コードの重複に備えて最大3回試す
  for (let attempt = 0; attempt < 3; attempt++) {
    const roomCode = makeCode();

    const result = await supabase
      .from("rooms")
      .insert({
        room_code: roomCode,
        visibility: settings.visibility,
        status: "waiting",
        host_user_id: currentUser.id,
        map_name: settings.map,
        discussion_seconds: settings.discussionSeconds,
        max_players: 15
      })
      .select()
      .single();

    if (!result.error) {
      room = result.data;
      break;
    }

    lastError = result.error;

    // 一意制約違反以外は再試行しない
    if (result.error.code !== "23505") {
      throw result.error;
    }
  }

  if (!room) {
    throw lastError || new Error("部屋を作成できませんでした。");
  }

  const { error: memberError } = await supabase
    .from("room_members")
    .insert({
      room_id: room.id,
      user_id: currentUser.id,
      display_name: settings.displayName,
      player_color: "green",
      outfit_id: "default",
      is_connected: true
    });

  if (memberError) {
    // 作成者がホストなので、作成に失敗した部屋を削除
    await supabase
      .from("rooms")
      .delete()
      .eq("id", room.id)
      .eq("host_user_id", currentUser.id);

    throw memberError;
  }

  currentRoom = room;
  currentDisplayName = settings.displayName;

  return room;
}

/* 公開部屋一覧 */

export async function getOpenRooms() {
  const { data, error } = await supabase
    .from("rooms")
    .select(`
      id,
      room_code,
      map_name,
      discussion_seconds,
      created_at,
      max_players,
      room_members!inner(id,left_at)
    `)
    .eq("visibility", "open")
    .eq("status", "waiting")
    .is("room_members.left_at", null)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data || []).map(room => ({
    ...room,
    room_members: room.room_members || []
  }));
}

/* 部屋コードで参加 */

export async function joinRoomByCode(code, displayName) {
  if (!currentUser) {
    throw new Error("ログインしていません。");
  }

  const roomCode = code.trim().toUpperCase();

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("*")
    .eq("room_code", roomCode)
    .eq("status", "waiting")
    .maybeSingle();

  if (roomError) throw roomError;

  if (!room) {
    throw new Error(
      "部屋が見つからないか、参加する権限がありません。"
    );
  }

  const { count, error: countError } = await supabase
    .from("room_members")
    .select("*", { count: "exact", head: true })
    .eq("room_id", room.id)
    .is("left_at", null);

  if (countError) throw countError;

  if ((count ?? 0) >= room.max_players) {
    throw new Error("この部屋は満員です。");
  }

  const { data: existing, error: existingError } = await supabase
    .from("room_members")
    .select("id")
    .eq("room_id", room.id)
    .eq("user_id", currentUser.id)
    .is("left_at", null)
    .maybeSingle();

  if (existingError) throw existingError;

  if (existing) {
    const { error } = await supabase
      .from("room_members")
      .update({
        display_name: displayName,
        is_connected: true
      })
      .eq("id", existing.id);

    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("room_members")
      .insert({
        room_id: room.id,
        user_id: currentUser.id,
        display_name: displayName,
        player_color: "green",
        outfit_id: "default",
        is_connected: true
      });

    if (error) throw error;
  }

  currentRoom = room;
  currentDisplayName = displayName;

  return room;
}

export async function joinOpenRoom(roomId, displayName) {
  const { data: room, error } = await supabase
    .from("rooms")
    .select("room_code")
    .eq("id", roomId)
    .maybeSingle();

  if (error) throw error;
  if (!room) throw new Error("部屋が見つかりません。");

  return joinRoomByCode(room.room_code, displayName);
}

/* 部屋退出 */

export async function leaveRoom() {
  if (!currentRoom || !currentUser) return;

  const roomId = currentRoom.id;

  await stopLobbyMap();
  stopRoomUpdates();

  const { error } = await supabase
    .from("room_members")
    .update({
      left_at: new Date().toISOString(),
      is_connected: false
    })
    .eq("room_id", roomId)
    .eq("user_id", currentUser.id)
    .is("left_at", null);

  if (error) throw error;

  currentRoom = null;
  currentDisplayName = "";
}

/* 部屋削除 */

export async function deleteCurrentRoom() {
  if (!currentRoom || !currentUser) {
    throw new Error("部屋情報がありません。");
  }

  const roomId = currentRoom.id;

  await stopLobbyMap();
  stopRoomUpdates();

  const { data, error } = await supabase
    .from("rooms")
    .delete()
    .eq("id", roomId)
    .eq("host_user_id", currentUser.id)
    .select("id");

  if (error) throw error;

  if (!data || data.length === 0) {
    throw new Error("部屋を削除できませんでした。部屋主か確認してください。");
  }

  currentRoom = null;
  currentDisplayName = "";
}

/* 参加者一覧 */

export async function getRoomMembers() {
  if (!currentRoom) return [];

  const { data, error } = await supabase
    .from("room_members")
    .select("id,user_id,display_name,player_color,joined_at,is_connected")
    .eq("room_id", currentRoom.id)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  return data || [];
}

/* ロビー更新購読 */

export async function startRoomUpdates(onUpdate) {
  if (!currentRoom) return;

  stopRoomUpdates();

  const roomId = currentRoom.id;

  roomChannel = supabase
    .channel("room-updates-" + roomId)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_members",
        filter: "room_id=eq." + roomId
      },
      payload => onUpdate?.(payload)
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "rooms",
        filter: "id=eq." + roomId
      },
      payload => onUpdate?.(payload)
    );

  await new Promise((resolve, reject) => {
    roomChannel.subscribe(status => {
      if (status === "SUBSCRIBED") {
        resolve();
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        reject(new Error("ロビー更新の接続に失敗しました。"));
      }
    });
  });
}

export function stopRoomUpdates() {
  if (roomChannel) {
    supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
}

/* ロビーマップ描画 */

function drawLobbyPlayer(player) {
  const layer = document.getElementById("lobby-player-layer");
  if (!layer) return;

  let token = document.getElementById(
    "lobby-player-" + player.user_id
  );

  if (!token) {
    token = document.createElement("div");
    token.id = "lobby-player-" + player.user_id;
    token.className = "lobby-player-token";

    const body = document.createElement("div");
    body.className = "lobby-player-body";

    const name = document.createElement("div");
    name.className = "lobby-player-name";

    token.append(body, name);
    layer.appendChild(token);
  }

  token.classList.toggle(
    "is-me",
    player.user_id === currentUser?.id
  );

  token.style.setProperty(
    "--player-color",
    colorFor(player.user_id)
  );

  token.style.left = player.x + "%";
  token.style.top = player.y + "%";

  token.querySelector(".lobby-player-name").textContent =
    player.display_name;
}

function renderLobbyPlayers() {
  const layer = document.getElementById("lobby-player-layer");
  if (!layer) return;

  layer.innerHTML = "";

  for (const player of lobbyPlayers.values()) {
    drawLobbyPlayer(player);
  }
}

/* 位置送信 */

async function sendLobbyPosition() {
  if (!lobbyMapChannel || !currentUser) return;

  const payload = {
    user_id: currentUser.id,
    display_name: currentDisplayName,
    x: lobbyPosition.x,
    y: lobbyPosition.y,
    sent_at: Date.now()
  };

  const { error } = await lobbyMapChannel.send({
    type: "broadcast",
    event: "lobby_position",
    payload
  });

  if (error) {
    console.error("ロビー位置送信エラー:", error);
  }
}

/* 位置受信 */

function receiveLobbyPosition(payload) {
  if (!payload?.user_id) return;
  if (payload.user_id === currentUser?.id) return;

  if (
    typeof payload.x !== "number" ||
    typeof payload.y !== "number"
  ) {
    return;
  }

  const player = {
    user_id: payload.user_id,
    display_name: String(
      payload.display_name || "プレイヤー"
    ).slice(0, 12),
    x: clamp(payload.x, 2, 98),
    y: clamp(payload.y, 5, 94)
  };

  lobbyPlayers.set(player.user_id, player);
  drawLobbyPlayer(player);
}

/* 自分の移動 */

function moveLobbyPlayer(dx, dy) {
  if (!lobbyMapChannel || !currentUser) return;

  moveWithCollision(
    dx * MOVE_DISTANCE,
    dy * MOVE_DISTANCE
  );

  const me = {
    user_id: currentUser.id,
    display_name: currentDisplayName,
    x: lobbyPosition.x,
    y: lobbyPosition.y
  };

  lobbyPlayers.set(currentUser.id, me);
  drawLobbyPlayer(me);

  sendLobbyPosition();
}

function moveFromLobbyInput() {
  let dx = 0;
  let dy = 0;

  if (lobbyDirections.has("up")) dy -= 1;
  if (lobbyDirections.has("down")) dy += 1;
  if (lobbyDirections.has("left")) dx -= 1;
  if (lobbyDirections.has("right")) dx += 1;

  if (dx === 0 && dy === 0) return;

  if (dx !== 0 && dy !== 0) {
    dx *= 0.7071;
    dy *= 0.7071;
  }

  const now = Date.now();
  if (now - lastLobbyMove < MOVE_INTERVAL) return;

  lastLobbyMove = now;
  moveLobbyPlayer(dx, dy);
}

/* キーボード操作 */

function keyToLobbyDirection(key) {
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

function lobbyKeyDown(event) {
  const direction = keyToLobbyDirection(event.key);
  if (!direction) return;

  const screen = document.getElementById("waiting-screen");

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
  lobbyDirections.add(direction);
}

function lobbyKeyUp(event) {
  const direction = keyToLobbyDirection(event.key);
  if (direction) lobbyDirections.delete(direction);
}

function stopLobbyInput() {
  lobbyDirections.clear();
}

/* スマホ操作 */

function setupLobbyButtons() {
  if (lobbyButtonsReady) return;

  document.querySelectorAll(".lobby-direction").forEach(button => {
    const direction = button.dataset.lobbyDirection;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();

      try {
        button.setPointerCapture(event.pointerId);
      } catch (_) {}

      lobbyDirections.add(direction);
    });

    const release = event => {
      event.preventDefault();
      lobbyDirections.delete(direction);
    };

    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);

    button.addEventListener("lostpointercapture", () => {
      lobbyDirections.delete(direction);
    });
  });

  lobbyButtonsReady = true;
}

/* ロビーマップ開始 */

export async function startLobbyMap(room, user, displayName) {
  await stopLobbyMap();

  currentRoom = room;
  currentUser = user;
  currentDisplayName = displayName;

  lobbyPosition = spawnFor(user.id);
  lobbyPlayers = new Map();

  // DBから現在の参加者を取得し、初期表示する
  const members = await getRoomMembers();

  for (const member of members) {
    const position = member.user_id === user.id
      ? lobbyPosition
      : spawnFor(member.user_id);

    lobbyPlayers.set(member.user_id, {
      user_id: member.user_id,
      display_name: member.display_name,
      x: position.x,
      y: position.y
    });
  }

  renderLobbyPlayers();

  lobbyMapChannel = supabase.channel(
    "lobby-map-" + room.id,
    {
      config: {
        broadcast: {
          self: false
        }
      }
    }
  );

  lobbyMapChannel.on(
    "broadcast",
    { event: "lobby_position" },
    ({ payload }) => receiveLobbyPosition(payload)
  );

  await new Promise((resolve, reject) => {
    lobbyMapChannel.subscribe(status => {
      if (status === "SUBSCRIBED") {
        resolve();
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        reject(new Error("ロビーマップに接続できませんでした。"));
      }
    });
  });

  // 自分の現在位置を送信
  await sendLobbyPosition();

  lobbyMoveTimer = setInterval(
    moveFromLobbyInput,
    MOVE_INTERVAL
  );

  lobbyHeartbeat = setInterval(
    sendLobbyPosition,
    2000
  );

  window.addEventListener("keydown", lobbyKeyDown);
  window.addEventListener("keyup", lobbyKeyUp);
  window.addEventListener("blur", stopLobbyInput);

  setupLobbyButtons();
}

/* ロビーマップ停止 */

export async function stopLobbyMap() {
  stopLobbyInput();

  window.removeEventListener("keydown", lobbyKeyDown);
  window.removeEventListener("keyup", lobbyKeyUp);
  window.removeEventListener("blur", stopLobbyInput);

  if (lobbyMoveTimer) {
    clearInterval(lobbyMoveTimer);
    lobbyMoveTimer = null;
  }

  if (lobbyHeartbeat) {
    clearInterval(lobbyHeartbeat);
    lobbyHeartbeat = null;
  }

  if (lobbyMapChannel) {
    await supabase.removeChannel(lobbyMapChannel);
    lobbyMapChannel = null;
  }

  lobbyPlayers.clear();

  const layer = document.getElementById("lobby-player-layer");
  if (layer) layer.innerHTML = "";
}
