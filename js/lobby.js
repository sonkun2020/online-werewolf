
import { supabase } from "./supabase.js";

let currentRoom = null;
let currentUser = null;

let roomChannel = null;
let lobbyMapChannel = null;
let lobbyMoveTimer = null;
let lobbyHeartbeat = null;

let lobbyPlayers = new Map();
let lobbyPosition = { x: 50, y: 50 };
let lobbyDirections = new Set();

const LOBBY_COLORS = [
  "#e74c3c", "#3498db", "#f1c40f",
  "#2ecc71", "#9b59b6", "#e67e22",
  "#ecf0f1", "#795548", "#ff69b4",
  "#00bcd4", "#8bc34a", "#607d8b",
  "#ff5722", "#cddc39", "#673ab7"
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

  return {
    x: 15 + (value % 70),
    y: 20 + ((value >>> 8) % 60)
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function getCurrentRoom() {
  return currentRoom;
}

export function setCurrentUser(user) {
  currentUser = user;
}

export async function createRoom(settings) {
  if (!currentUser) throw new Error("ログインしていません。");

  const roomCode = makeCode();

  const { data: room, error } = await supabase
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

  if (error) throw error;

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
    await supabase.from("rooms").delete().eq("id", room.id);
    throw memberError;
  }

  currentRoom = room;
  return room;
}

export async function getOpenRooms() {
  const { data, error } = await supabase
    .from("rooms")
    .select(`
      id,
      room_code,
      map_name,
      discussion_seconds,
      created_at,
      room_members!inner(id,left_at)
    `)
    .eq("visibility", "open")
    .eq("status", "waiting")
    .is("room_members.left_at", null)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return data ?? [];
}

export async function joinRoomByCode(code, displayName) {
  if (!currentUser) throw new Error("ログインしていません。");

  const roomCode = code.trim().toUpperCase();

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("*")
    .eq("room_code", roomCode)
    .eq("status", "waiting")
    .maybeSingle();

  if (roomError) throw roomError;
  if (!room) throw new Error("部屋が見つからないか、開始済みです。");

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
    .maybeSingle();

  if (existingError) throw existingError;

  if (existing) {
    const { error } = await supabase
      .from("room_members")
      .update({
        display_name: displayName,
        is_connected: true,
        left_at: null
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
    .eq("user_id", currentUser.id);

  if (error) throw error;

  currentRoom = null;
}

export async function deleteCurrentRoom() {
  if (!currentRoom || !currentUser) {
    throw new Error("部屋情報がありません。");
  }

  const roomId = currentRoom.id;

  await stopLobbyMap();
  stopRoomUpdates();

  const { error } = await supabase
    .from("rooms")
    .delete()
    .eq("id", roomId)
    .eq("host_user_id", currentUser.id);

  if (error) throw error;

  currentRoom = null;
}

export async function getRoomMembers() {
  if (!currentRoom) return [];

  const { data, error } = await supabase
    .from("room_members")
    .select("*")
    .eq("room_id", currentRoom.id)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  return data ?? [];
}

export async function startRoomUpdates(onUpdate) {
  if (!currentRoom) return;

  stopRoomUpdates();

  roomChannel = supabase
    .channel("room-members-" + currentRoom.id)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_members",
        filter: "room_id=eq." + currentRoom.id
      },
      onUpdate
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "rooms",
        filter: "id=eq." + currentRoom.id
      },
      onUpdate
    )
    .subscribe();
}

export function stopRoomUpdates() {
  if (roomChannel) {
    supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
}

/* ロビーマップ */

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

async function sendLobbyPosition() {
  if (!lobbyMapChannel || !currentUser) return;

  await lobbyMapChannel.send({
    type: "broadcast",
    event: "lobby_position",
    payload: {
      user_id: currentUser.id,
      display_name: window.currentLobbyDisplayName || "プレイヤー",
      x: lobbyPosition.x,
      y: lobbyPosition.y
    }
  });
}

function receiveLobbyPosition(payload) {
  if (!payload?.user_id || payload.user_id === currentUser?.id) return;

  if (
    typeof payload.x !== "number" ||
    typeof payload.y !== "number"
  ) return;

  const player = {
    user_id: payload.user_id,
    display_name: String(payload.display_name || "プレイヤー").slice(0, 12),
    x: clamp(payload.x, 2, 98),
    y: clamp(payload.y, 5, 94)
  };

  lobbyPlayers.set(player.user_id, player);
  drawLobbyPlayer(player);
}

function moveLobbyPlayer(dx, dy) {
  if (!lobbyMapChannel || !currentUser) return;

  lobbyPosition.x = clamp(lobbyPosition.x + dx * 1.5, 2, 98);
  lobbyPosition.y = clamp(lobbyPosition.y + dy * 1.5, 5, 94);

  const me = {
    user_id: currentUser.id,
    display_name: window.currentLobbyDisplayName || "プレイヤー",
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

  if (dx && dy) {
    dx *= 0.7071;
    dy *= 0.7071;
  }

  if (dx || dy) moveLobbyPlayer(dx, dy);
}

function lobbyKeyDown(event) {
  const key = event.key.toLowerCase();
  const map = {
    w: "up", arrowup: "up",
    s: "down", arrowdown: "down",
    a: "left", arrowleft: "left",
    d: "right", arrowright: "right"
  };

  const direction = map[key];
  if (!direction) return;

  if (document.getElementById("waiting-screen").classList.contains("hidden")) {
    return;
  }

  event.preventDefault();
  lobbyDirections.add(direction);
}

function lobbyKeyUp(event) {
  const key = event.key.toLowerCase();
  const map = {
    w: "up", arrowup: "up",
    s: "down", arrowdown: "down",
    a: "left", arrowleft: "left",
    d: "right", arrowright: "right"
  };

  if (map[key]) lobbyDirections.delete(map[key]);
}

function setupLobbyButtons() {
  document.querySelectorAll(".lobby-direction").forEach(button => {
    const direction = button.dataset.lobbyDirection;

    button.addEventListener("pointerdown", event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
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
}

export async function startLobbyMap(room, user, displayName) {
  await stopLobbyMap();

  window.currentLobbyDisplayName = displayName;
  lobbyPosition = spawnFor(user.id);
  lobbyPlayers = new Map();

  const me = {
    user_id: user.id,
    display_name: displayName,
    x: lobbyPosition.x,
    y: lobbyPosition.y
  };

  lobbyPlayers.set(user.id, me);
  renderLobbyPlayers();

  lobbyMapChannel = supabase.channel(
    "lobby-map-" + room.id,
    { config: { broadcast: { self: false } } }
  );

  lobbyMapChannel.on(
    "broadcast",
    { event: "lobby_position" },
    ({ payload }) => receiveLobbyPosition(payload)
  );

  await new Promise((resolve, reject) => {
    lobbyMapChannel.subscribe(status => {
      if (status === "SUBSCRIBED") resolve();

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        reject(new Error("ロビーマップに接続できませんでした。"));
      }
    });
  });

  await sendLobbyPosition();

  lobbyMoveTimer = setInterval(moveFromLobbyInput, 100);
  lobbyHeartbeat = setInterval(sendLobbyPosition, 2000);

  window.addEventListener("keydown", lobbyKeyDown);
  window.addEventListener("keyup", lobbyKeyUp);

  setupLobbyButtons();
}

export async function stopLobbyMap() {
  lobbyDirections.clear();

  window.removeEventListener("keydown", lobbyKeyDown);
  window.removeEventListener("keyup", lobbyKeyUp);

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
