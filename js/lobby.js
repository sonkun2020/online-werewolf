
import { supabase } from "./supabase.js";
import { SmoothMovement } from "./smooth-movement.js";
import { GAME_CONFIG } from "./game-config.js";
import {
  getMap,
  renderWorldMap,
  createWorldTestState,
  performWorldTestAction
} from "./world.js";

let currentRoom = null;
let currentUser = null;
let roomChannel = null;
let lobbyMapChannel = null;
let mover = null;
let lobbyName = "";
let worldTestState = null;

const COLORS = [
  "#e74c3c", "#3498db", "#f1c40f", "#2ecc71", "#9b59b6",
  "#e67e22", "#ecf0f1", "#795548", "#ff69b4", "#00bcd4",
  "#8bc34a", "#607d8b", "#ff5722", "#cddc39", "#673ab7"
];

function hashId(id) {
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}

function colorFor(id) {
  return COLORS[hashId(id) % COLORS.length];
}

function spawnFor(id) {
  const h = hashId(id);
  const points = [
    { x: 12 + h % 15, y: 84 },
    { x: 38 + h % 20, y: 84 },
    { x: 72 + h % 15, y: 84 },
    { x: 12 + h % 15, y: 12 },
    { x: 76 + h % 15, y: 84 }
  ];
  return points[h % points.length];
}

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) {
    s += chars[Math.floor(Math.random() * chars.length)];
  }
  return s;
}

export function getCurrentRoom() {
  return currentRoom;
}

export function setCurrentUser(user) {
  currentUser = user;
}


// ==========================================
// 部屋作成
// ==========================================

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
      max_players: GAME_CONFIG.MAX_PLAYERS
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
    const cleanup = await supabase.from("rooms").delete().eq("id", room.id);
    if (cleanup.error) console.error("作成失敗後の部屋削除も失敗", cleanup.error);
    throw memberError;
  }

  currentRoom = room;
  return room;
}


// ==========================================
// 公開部屋一覧
// ==========================================

export async function getOpenRooms() {
  const { data, error } = await supabase
    .from("rooms")
    .select("id,room_code,map_name,discussion_seconds,created_at,max_players")
    .eq("visibility", "open")
    .eq("status", "waiting")
    .order("created_at", { ascending: false });

  if (error) throw error;

  const rows = await Promise.all((data ?? []).map(async room => {
    const { count, error: countError } = await supabase
      .from("room_members")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id)
      .is("left_at", null);

    if (countError) throw countError;

    return { ...room, active_count: count ?? 0 };
  }));

  return rows.filter(room =>
    room.active_count > 0 &&
    room.active_count <= (room.max_players || GAME_CONFIG.MAX_PLAYERS)
  );
}


// ==========================================
// 部屋参加
// ==========================================

export async function joinRoomByCode(code, displayName) {
  if (!currentUser) throw new Error("ログインしていません。");

  const { data, error } = await supabase.rpc("join_room_by_code", {
    p_room_code: code.trim().toUpperCase(),
    p_display_name: displayName
  });

  if (error) throw error;

  const room = Array.isArray(data) ? data[0] : data;
  if (!room) throw new Error("部屋が見つからないか、参加できません。");

  currentRoom = room;
  return room;
}

export async function joinOpenRoom(roomId, displayName) {
  const { data: room, error } = await supabase
    .from("rooms")
    .select("room_code")
    .eq("id", roomId)
    .eq("visibility", "open")
    .eq("status", "waiting")
    .maybeSingle();

  if (error) throw error;
  if (!room) throw new Error("部屋が見つかりません。");

  return joinRoomByCode(room.room_code, displayName);
}


// ==========================================
// 参加者取得
// ==========================================

export async function getRoomMembers() {
  if (!currentRoom) return [];

  const { data, error } = await supabase.rpc(
    "get_room_members_for_client",
    { p_room_id: currentRoom.id }
  );

  if (error) throw error;
  return data ?? [];
}


// ==========================================
// 退出・部屋削除
// ==========================================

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
}

export async function deleteCurrentRoom() {
  if (!currentRoom || !currentUser) {
    throw new Error("部屋情報がありません。");
  }

  const roomId = currentRoom.id;

  const { error } = await supabase
    .from("rooms")
    .delete()
    .eq("id", roomId)
    .eq("host_user_id", currentUser.id);

  if (error) throw error;

  currentRoom = null;
}


// ==========================================
// ロビーのRealtime更新
// ==========================================

export async function startRoomUpdates(onUpdate) {
  if (!currentRoom) return;

  stopRoomUpdates();

  roomChannel = supabase
    .channel("room-watch-" + currentRoom.id)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_members",
        filter: "room_id=eq." + currentRoom.id
      },
      payload => onUpdate({ ...payload, table: "room_members" })
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "rooms",
        filter: "id=eq." + currentRoom.id
      },
      payload => onUpdate({ ...payload, table: "rooms" })
    )
    .subscribe(status => {
      if (status === "CHANNEL_ERROR") {
        console.error("ロビー更新チャンネルに接続できません。");
      }
    });
}

export function stopRoomUpdates() {
  if (roomChannel) {
    supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
}


// ==========================================
// テスト用操作ボタン
// ==========================================

function createWorldTestControls() {
  const old = document.getElementById("world-test-controls");
  if (old) old.remove();

  const mapElement = document.getElementById("lobby-map");
  if (!mapElement) return;

  const controls = document.createElement("div");
  controls.id = "world-test-controls";

  Object.assign(controls.style, {
    marginTop: "12px",
    padding: "12px",
    borderRadius: "8px",
    background: "#2b3042",
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    alignItems: "center"
  });

  const heading = document.createElement("strong");
  heading.textContent = "マップ機能テスト";
  heading.style.width = "100%";
  controls.append(heading);

  const status = document.createElement("p");
  status.id = "world-test-status";
  status.textContent = "タスク・ベント・サボタージュをテストできます。";
  status.style.width = "100%";
  status.style.margin = "4px 0";
  controls.append(status);

  const actions = [
    { id: "test-task-button", label: "近くのタスクを完了" },
    { id: "test-vent-button", label: "ベントを使用" },
    { id: "test-sabotage-button", label: "サボタージュ／修理" }
  ];

  for (const action of actions) {
    const button = document.createElement("button");
    button.id = action.id;
    button.textContent = action.label;
    button.type = "button";
    controls.append(button);
  }

  mapElement.insertAdjacentElement("afterend", controls);

  document.getElementById("test-task-button")
    .addEventListener("click", () => runWorldTestAction("task"));

  document.getElementById("test-vent-button")
    .addEventListener("click", () => runWorldTestAction("vent"));

  document.getElementById("test-sabotage-button")
    .addEventListener("click", () => runWorldTestAction("sabotage"));
}


function runWorldTestAction(action) {
  if (!mover || !currentRoom || !worldTestState) return;

  const result = performWorldTestAction(
    action,
    mover.getPosition(),
    currentRoom.map_name,
    worldTestState
  );

  worldTestState = result.state;

  if (result.teleport) {
    mover.teleport(result.teleport.x, result.teleport.y);
    mover.sendNow();
  }

  const status = document.getElementById("world-test-status");
  if (status) {
    status.textContent = result.message;
  }
}


// ==========================================
// マップ開始
// ==========================================

export async function startLobbyMap(room, user, displayName) {
  await stopLobbyMap();

  currentRoom = room;
  currentUser = user;
  lobbyName = displayName;
  worldTestState = createWorldTestState();

  const mapElement = document.getElementById("lobby-map");
  if (!mapElement) throw new Error("マップ表示場所がありません。");

  const map = getMap(room.map_name);
  renderWorldMap(mapElement, room.map_name);

  const start = spawnFor(user.id);

  createWorldTestControls();

  lobbyMapChannel = supabase.channel(
    "lobby-map-" + room.id,
    { config: { broadcast: { self: false } } }
  );

  lobbyMapChannel.on(
    "broadcast",
    { event: "position" },
    ({ payload }) => mover?.updateRemote(payload)
  );

  lobbyMapChannel.on(
    "broadcast",
    { event: "left" },
    ({ payload }) => {
      if (payload?.user_id) mover?.removeRemote(payload.user_id);
    }
  );

  await new Promise((resolve, reject) => {
    lobbyMapChannel.subscribe(status => {
      if (status === "SUBSCRIBED") resolve();

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        reject(new Error(
          "マップ同期に失敗しました。Supabase Realtime設定を確認してください。"
        ));
      }
    });
  });

  mover = new SmoothMovement({
    layerId: "lobby-player-layer",
    scopeId: "waiting-screen",
    tokenPrefix: "lobby-player-",
    tokenClass: "lobby-player-token",
    bodyClass: "lobby-player-body",
    nameClass: "lobby-player-name",

    buttonSelector: ".lobby-direction",
    directionAttribute: "lobbyDirection",

    user,
    displayName,
    x: start.x,
    y: start.y,

    speed: GAME_CONFIG.PLAYER_SPEED,
    radius: GAME_CONFIG.PLAYER_RADIUS,
    obstacles: map.obstacles,

    onSend: async payload => {
      if (!lobbyMapChannel) return;

      const { error } = await lobbyMapChannel.send({
        type: "broadcast",
        event: "position",
        payload: {
          ...payload,
          color: colorFor(user.id)
        }
      });

      if (error) {
        console.warn("位置送信失敗", error.message);
      }
    }
  });

  mover.start();

  // 既に部屋にいる人を表示する
  const members = await getRoomMembers();

  for (const member of members) {
    if (member.user_id === user.id) continue;

    const point = spawnFor(member.user_id);

    mover.updateRemote({
      user_id: member.user_id,
      display_name: member.display_name,
      x: point.x,
      y: point.y,
      color: colorFor(member.user_id),
      facing: "right"
    });
  }

  await mover.sendNow?.();
}


// ==========================================
// マップ停止
// ==========================================

export async function stopLobbyMap() {
  if (mover) {
    mover.stop();
    mover = null;
  }

  const controls = document.getElementById("world-test-controls");
  if (controls) controls.remove();

  if (lobbyMapChannel) {
    if (currentUser) {
      await lobbyMapChannel.send({
        type: "broadcast",
        event: "left",
        payload: { user_id: currentUser.id }
      });
    }

    await supabase.removeChannel(lobbyMapChannel);
    lobbyMapChannel = null;
  }

  worldTestState = null;
}
