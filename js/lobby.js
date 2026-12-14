import { supabase } from "./supabase.js";

let currentRoom = null, currentUser = null, roomChannel = null, lobbyMapChannel = null;
let lobbyMoveTimer = null, lobbyHeartbeat = null;
let lobbyPlayers = new Map(), lobbyPosition = { x: 50, y: 82 }, lobbyDirections = new Set();
let lobbyDisplayName = "";
const COLORS = ["#e74c3c", "#3498db", "#f1c40f", "#2ecc71", "#9b59b6", "#e67e22", "#ecf0f1", "#795548", "#ff69b4", "#00bcd4", "#8bc34a", "#607d8b", "#ff5722", "#cddc39", "#673ab7"];
const LOBBY_WALLS = [
  { x: 7, y: 20, w: 25, h: 50 },
  { x: 37, y: 12, w: 28, h: 55 },
  { x: 70, y: 25, w: 24, h: 45 }
];
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
function colorFor(id) { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0; return COLORS[n % COLORS.length]; }
function spawnFor(id) { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0; return { x: 39 + (n % 20), y: 82 + ((n >>> 5) % 8) }; }
function collides(x, y) {
  const radiusX = 1.8, radiusY = 3.0;
  return LOBBY_WALLS.some(w => x + radiusX > w.x && x - radiusX < w.x + w.w && y + radiusY > w.y && y - radiusY < w.y + w.h);
}
function tryMove(dx, dy) {
  const nx = clamp(lobbyPosition.x + dx * 1.25, 2, 98);
  const ny = clamp(lobbyPosition.y + dy * 1.25, 5, 94);
  // X/Yを分けて判定することで壁沿いに移動できる
  if (!collides(nx, lobbyPosition.y)) lobbyPosition.x = nx;
  if (!collides(lobbyPosition.x, ny)) lobbyPosition.y = ny;
}
export function getCurrentRoom() { return currentRoom; }
export function setCurrentUser(user) { currentUser = user; }

export async function createRoom(settings) {
  if (!currentUser) throw new Error("ログインしていません。");
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const roomCode = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  const { data: room, error } = await supabase.from("rooms").insert({
    room_code: roomCode, visibility: settings.visibility, status: "waiting", host_user_id: currentUser.id,
    map_name: settings.map, discussion_seconds: settings.discussionSeconds, max_players: 15
  }).select().single();
  if (error) throw error;
  const { error: memberError } = await supabase.from("room_members").insert({
    room_id: room.id, user_id: currentUser.id, display_name: settings.displayName,
    player_color: "green", outfit_id: "default", is_connected: true
  });
  if (memberError) { await supabase.from("rooms").delete().eq("id", room.id); throw memberError; }
  currentRoom = room; return room;
}

export async function getOpenRooms() {
  const { data, error } = await supabase.from("rooms")
    .select("id,room_code,map_name,discussion_seconds,created_at,max_players")
    .eq("visibility", "open").eq("status", "waiting").order("created_at", { ascending: false });
  if (error) throw error;
  const rooms = data ?? [];
  // 参加人数を別クエリで数え、埋め込みリレーションのRLS依存を避ける
  return await Promise.all(rooms.map(async room => {
    const result = await supabase.from("room_members").select("id", { count: "exact", head: true })
      .eq("room_id", room.id).is("left_at", null);
    if (result.error) throw result.error;
    return { ...room, active_count: result.count ?? 0 };
  }));
}

async function addMember(room, displayName) {
  const { data: existing, error: findError } = await supabase.from("room_members")
    .select("id").eq("room_id", room.id).eq("user_id", currentUser.id).maybeSingle();
  if (findError) throw findError;
  if (existing) {
    const { error } = await supabase.from("room_members").update({ display_name: displayName, is_connected: true, left_at: null })
      .eq("id", existing.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("room_members").insert({ room_id: room.id, user_id: currentUser.id,
      display_name: displayName, player_color: "green", outfit_id: "default", is_connected: true });
    if (error) throw error;
  }
  currentRoom = room;
}
export async function joinRoomByCode(code, displayName) {
  if (!currentUser) throw new Error("ログインしていません。");
  const { data: room, error } = await supabase.from("rooms").select("*")
    .eq("room_code", code.trim().toUpperCase()).eq("status", "waiting").maybeSingle();
  if (error) throw error;
  if (!room) throw new Error("部屋が見つからないか、開始済みです。");
  const { count, error: countError } = await supabase.from("room_members").select("id", { count: "exact", head: true })
    .eq("room_id", room.id).is("left_at", null);
  if (countError) throw countError;
  if ((count ?? 0) >= room.max_players) throw new Error("この部屋は満員です。");
  await addMember(room, displayName); return room;
}
export async function joinOpenRoom(roomId, displayName) {
  const { data: room, error } = await supabase.from("rooms").select("*").eq("id", roomId).maybeSingle();
  if (error) throw error;
  if (!room) throw new Error("部屋が見つかりません。");
  if (room.visibility !== "open" || room.status !== "waiting") throw new Error("この部屋には参加できません。");
  const { count, error: countError } = await supabase.from("room_members").select("id", { count: "exact", head: true }).eq("room_id", roomId).is("left_at", null);
  if (countError) throw countError;
  if ((count ?? 0) >= room.max_players) throw new Error("この部屋は満員です。");
  await addMember(room, displayName); return room;
}
export async function leaveRoom() {
  if (!currentRoom || !currentUser) return;
  const roomId = currentRoom.id;
  stopRoomUpdates();
  const { error } = await supabase.from("room_members").update({ left_at: new Date().toISOString(), is_connected: false })
    .eq("room_id", roomId).eq("user_id", currentUser.id).is("left_at", null);
  if (error) throw error;
  currentRoom = null;
}
export async function deleteCurrentRoom() {
  if (!currentRoom || !currentUser) throw new Error("部屋情報がありません。");
  const roomId = currentRoom.id;
  stopRoomUpdates();
  const { data, error } = await supabase.from("rooms").delete().eq("id", roomId).eq("host_user_id", currentUser.id).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("部屋を削除できませんでした。部屋主か確認してください。");
  currentRoom = null;
}
export async function getRoomMembers() {
  if (!currentRoom) return [];
  const { data, error } = await supabase.from("room_members").select("id,user_id,display_name,joined_at,left_at,is_connected")
    .eq("room_id", currentRoom.id).is("left_at", null).order("joined_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}
export async function startRoomUpdates(onUpdate) {
  if (!currentRoom) return;
  stopRoomUpdates();
  roomChannel = supabase.channel("room-members-" + currentRoom.id)
    .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: "room_id=eq." + currentRoom.id }, payload => onUpdate({ ...payload, table: "room_members" }))
    .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: "id=eq." + currentRoom.id }, payload => onUpdate({ ...payload, table: "rooms" }))
    .subscribe();
}
export function stopRoomUpdates() { if (roomChannel) { supabase.removeChannel(roomChannel); roomChannel = null; } }

function drawLobbyPlayer(player) {
  const layer = document.getElementById("lobby-player-layer"); if (!layer) return;
  let token = document.getElementById("lobby-player-" + player.user_id);
  if (!token) {
    token = document.createElement("div"); token.id = "lobby-player-" + player.user_id; token.className = "lobby-player-token";
    const body = document.createElement("div"); body.className = "lobby-player-body";
    const name = document.createElement("div"); name.className = "lobby-player-name";
    token.append(body, name); layer.append(token);
  }
  token.classList.toggle("is-me", player.user_id === currentUser?.id);
  token.style.setProperty("--player-color", colorFor(player.user_id));
  token.style.left = player.x + "%"; token.style.top = player.y + "%";
  token.querySelector(".lobby-player-name").textContent = player.display_name;
}
function renderLobbyPlayers() { const layer = document.getElementById("lobby-player-layer"); if (!layer) return; layer.replaceChildren(); lobbyPlayers.forEach(drawLobbyPlayer); }
async function sendLobbyPosition() {
  if (!lobbyMapChannel || !currentUser) return;
  const { error } = await lobbyMapChannel.send({ type: "broadcast", event: "lobby_position", payload: {
    user_id: currentUser.id, display_name: lobbyDisplayName, x: lobbyPosition.x, y: lobbyPosition.y
  }});
  if (error) console.warn("ロビー位置送信失敗", error);
}
function receiveLobbyPosition(p) {
  if (!p?.user_id || p.user_id === currentUser?.id || typeof p.x !== "number" || typeof p.y !== "number") return;
  const player = { user_id: p.user_id, display_name: String(p.display_name || "プレイヤー").slice(0, 12), x: clamp(p.x, 2, 98), y: clamp(p.y, 5, 94) };
  lobbyPlayers.set(player.user_id, player); drawLobbyPlayer(player);
}
function moveLobbyPlayer(dx, dy) {
  if (!lobbyMapChannel || !currentUser) return;
  tryMove(dx, dy);
  const me = { user_id: currentUser.id, display_name: lobbyDisplayName, x: lobbyPosition.x, y: lobbyPosition.y };
  lobbyPlayers.set(currentUser.id, me); drawLobbyPlayer(me); sendLobbyPosition();
}
function moveFromLobbyInput() {
  let dx = Number(lobbyDirections.has("right")) - Number(lobbyDirections.has("left"));
  let dy = Number(lobbyDirections.has("down")) - Number(lobbyDirections.has("up"));
  if (!dx && !dy) return;
  if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }
  moveLobbyPlayer(dx, dy);
}
const KEY_DIR = { w: "up", arrowup: "up", s: "down", arrowdown: "down", a: "left", arrowleft: "left", d: "right", arrowright: "right" };
function lobbyKeyDown(e) {
  const d = KEY_DIR[e.key.toLowerCase()]; if (!d || document.getElementById("waiting-screen")?.classList.contains("hidden")) return;
  e.preventDefault(); lobbyDirections.add(d);
}
function lobbyKeyUp(e) { const d = KEY_DIR[e.key.toLowerCase()]; if (d) lobbyDirections.delete(d); }
function setupLobbyButtons() {
  document.querySelectorAll(".lobby-direction").forEach(button => {
    const d = button.dataset.lobbyDirection;
    button.addEventListener("pointerdown", e => { e.preventDefault(); button.setPointerCapture(e.pointerId); lobbyDirections.add(d); });
    const release = e => { e.preventDefault(); lobbyDirections.delete(d); };
    button.addEventListener("pointerup", release); button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", () => lobbyDirections.delete(d));
  });
}
export async function startLobbyMap(room, user, displayName) {
  await stopLobbyMap(); lobbyDisplayName = displayName; lobbyPosition = spawnFor(user.id); lobbyPlayers = new Map();
  lobbyPlayers.set(user.id, { user_id: user.id, display_name: displayName, ...lobbyPosition }); renderLobbyPlayers();
  lobbyMapChannel = supabase.channel("lobby-map-" + room.id, { config: { broadcast: { self: false } } });
  lobbyMapChannel.on("broadcast", { event: "lobby_position" }, ({ payload }) => receiveLobbyPosition(payload));
  await new Promise((resolve, reject) => lobbyMapChannel.subscribe(status => {
    if (status === "SUBSCRIBED") resolve();
    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error("ロビーマップに接続できませんでした。"));
  }));
  await sendLobbyPosition(); lobbyMoveTimer = setInterval(moveFromLobbyInput, 100); lobbyHeartbeat = setInterval(sendLobbyPosition, 1500);
  window.addEventListener("keydown", lobbyKeyDown); window.addEventListener("keyup", lobbyKeyUp); window.addEventListener("blur", () => lobbyDirections.clear());
  setupLobbyButtons();
}
export async function stopLobbyMap() {
  lobbyDirections.clear(); window.removeEventListener("keydown", lobbyKeyDown); window.removeEventListener("keyup", lobbyKeyUp);
  if (lobbyMoveTimer) clearInterval(lobbyMoveTimer); lobbyMoveTimer = null;
  if (lobbyHeartbeat) clearInterval(lobbyHeartbeat); lobbyHeartbeat = null;
  if (lobbyMapChannel) { await supabase.removeChannel(lobbyMapChannel); lobbyMapChannel = null; }
  lobbyPlayers.clear(); const layer = document.getElementById("lobby-player-layer"); if (layer) layer.replaceChildren();
}
