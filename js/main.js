
import { supabase, loginAnonymously } from "./supabase.js";

import {
  setCurrentUser,
  createRoom,
  getOpenRooms,
  joinRoomByCode,
  joinOpenRoom,
  leaveRoom,
  deleteCurrentRoom,
  getRoomMembers,
  startRoomUpdates,
  getCurrentRoom,
  startLobbyMap,
  stopLobbyMap
} from "./lobby.js";

import {
  startGame,
  initializeMovement,
  stopMovement
} from "./game.js";

let currentUser = null;
let displayName = "";
let isHost = false;
let gameStarted = false;

const $ = id => document.getElementById(id);

function showScreen(screenId) {
  [
    "login-screen",
    "lobby-screen",
    "waiting-screen",
    "game-screen"
  ].forEach(id => {
    $(id).classList.toggle("hidden", id !== screenId);
  });
}

function setMessage(id, message) {
  $(id).textContent = message;
}

function setConnectionStatus(message, color = "#fbbf24") {
  $("connection-status").textContent = message;
  $("connection-status").style.color = color;
}

function notifyJoin(message) {
  $("join-notice").textContent = message;
}

function getDisplayName() {
  return displayName.trim();
}

/* ログイン */

async function login() {
  const name = $("display-name").value.trim();

  if (!name) {
    setMessage("login-message", "名前を入力してください。");
    return;
  }

  if (name.length > 12) {
    setMessage("login-message", "名前は12文字以内にしてください。");
    return;
  }

  $("login-button").disabled = true;
  setMessage("login-message", "ログイン中...");

  try {
    currentUser = await loginAnonymously();
    displayName = name;

    setCurrentUser(currentUser);

    $("my-name").textContent = name;
    showScreen("lobby-screen");
    setConnectionStatus("オンライン", "#34d399");

    await refreshRooms();
  } catch (error) {
    console.error(error);
    setMessage("login-message", "ログイン失敗: " + error.message);
    setConnectionStatus("接続エラー", "#f87171");
  } finally {
    $("login-button").disabled = false;
  }
}

/* 部屋一覧 */

async function refreshRooms() {
  $("room-list").textContent = "読み込み中...";

  try {
    const rooms = await getOpenRooms();

    $("room-list").innerHTML = "";

    if (rooms.length === 0) {
      $("room-list").textContent = "現在、公開中の部屋はありません。";
      return;
    }

    rooms.forEach(room => {
      const card = document.createElement("div");
      card.className = "room-card";

      const info = document.createElement("div");

      const title = document.createElement("strong");
      title.textContent = room.room_code;

      const map = document.createElement("p");
      map.textContent = "マップ：" + room.map_name;

      const count = document.createElement("p");
      count.textContent =
        "参加人数：" + (room.room_members?.length ?? 0) + "/15";

      info.append(title, map, count);

      const button = document.createElement("button");
      button.textContent = "参加";

      button.addEventListener("click", async () => {
        button.disabled = true;

        try {
          await joinOpenRoom(room.id, getDisplayName());
          await enterWaitingRoom();
        } catch (error) {
          setMessage("lobby-message", error.message);
        } finally {
          button.disabled = false;
        }
      });

      card.append(info, button);
      $("room-list").appendChild(card);
    });
  } catch (error) {
    console.error(error);
    $("room-list").textContent =
      "部屋一覧を取得できませんでした: " + error.message;
  }
}

/* 部屋作成・参加 */

async function createNewRoom() {
  try {
    const room = await createRoom({
      visibility: $("room-visibility").value,
      map: $("map-select").value,
      discussionSeconds: Number($("discussion-time").value),
      displayName: getDisplayName()
    });

    await enterWaitingRoom(room);
  } catch (error) {
    console.error(error);
    setMessage("lobby-message", error.message);
  }
}

async function joinPrivateRoom() {
  const code = $("room-code-input").value.trim();

  if (!code) {
    setMessage("lobby-message", "部屋コードを入力してください。");
    return;
  }

  try {
    await joinRoomByCode(code, getDisplayName());
    await enterWaitingRoom();
  } catch (error) {
    console.error(error);
    setMessage("lobby-message", error.message);
  }
}

/* 待機ロビー */

async function enterWaitingRoom(room = getCurrentRoom()) {
  if (!room) throw new Error("部屋情報を取得できませんでした。");

  gameStarted = false;
  showScreen("waiting-screen");

  $("current-room-code").textContent = room.room_code;
  $("current-map").textContent = room.map_name;
  $("current-discussion").textContent =
    room.discussion_seconds + "秒";

  isHost = room.host_user_id === currentUser.id;

  $("host-controls").classList.toggle("hidden", !isHost);
  $("resume-game-button").classList.add("hidden");

  notifyJoin("ロビーへようこそ！");

  await refreshMembers();

  try {
    await startLobbyMap(room, currentUser, getDisplayName());
  } catch (error) {
    console.error(error);
    setMessage("waiting-message", error.message);
  }

  await startRoomUpdates(async payload => {
    await refreshMembers();

    if (
      payload?.eventType === "INSERT" &&
      payload.new?.user_id !== currentUser.id
    ) {
      const joinedName = payload.new?.display_name || "プレイヤー";
      notifyJoin(joinedName + " さんがロビーに参加しました！");
    }

    if (
      payload?.eventType === "UPDATE" &&
      payload.new?.left_at &&
      payload.old?.left_at == null
    ) {
      notifyJoin(
        (payload.old?.display_name || "プレイヤー") +
        " さんがロビーから退出しました。"
      );
    }

    await checkRoomStatus();
  });
}

async function refreshMembers() {
  const members = await getRoomMembers();

  $("member-list").innerHTML = "";
  $("lobby-player-count").textContent = members.length + "人";

  members.forEach((member, index) => {
    const card = document.createElement("div");
    card.className = "member-card";

    const name = document.createElement("strong");
    name.textContent =
      member.display_name +
      (member.user_id === currentUser.id ? "（あなた）" : "");

    const status = document.createElement("p");
    status.textContent =
      member.user_id === getCurrentRoom()?.host_user_id
        ? "部屋主"
        : "参加者";

    card.append(name, status);
    $("member-list").appendChild(card);
  });
}

/* ゲーム開始・復帰 */

async function openGameScreen() {
  const room = getCurrentRoom();

  if (!room || gameStarted) return;

  gameStarted = true;

  await stopLobbyMap();
  showScreen("game-screen");

  try {
    await initializeMovement(room, currentUser, getDisplayName());
  } catch (error) {
    console.error(error);

    gameStarted = false;
    showScreen("waiting-screen");

    setMessage(
      "waiting-message",
      "ゲーム画面の準備に失敗しました: " + error.message
    );
  }
}

async function checkRoomStatus() {
  const room = getCurrentRoom();
  if (!room) return;

  const { data, error } = await supabase
    .from("rooms")
    .select("status")
    .eq("id", room.id)
    .maybeSingle();

  if (error || !data) return;

  if (data.status === "playing") {
    $("host-controls").classList.add("hidden");
    $("resume-game-button").classList.remove("hidden");

    if (!gameStarted) {
      await openGameScreen();
    }
  }
}

async function backToWaitingRoom() {
  await stopMovement();
  gameStarted = false;

  showScreen("waiting-screen");
  $("resume-game-button").classList.remove("hidden");

  setMessage(
    "waiting-message",
    "ゲームは進行中です。「ゲームに戻る」から再開できます。"
  );
}

async function resumeGame() {
  if (!gameStarted) await openGameScreen();
}

/* 部屋退出 */

async function leaveCurrentRoom() {
  try {
    await stopMovement();
    await stopLobbyMap();
    gameStarted = false;

    await leaveRoom();

    showScreen("lobby-screen");
    setMessage("lobby-message", "部屋を退出しました。");

    await refreshRooms();
  } catch (error) {
    setMessage("waiting-message", error.message);
  }
}

/* 部屋削除 */

async function deleteCurrentRoomFromLobby() {
  if (!isHost) {
    setMessage("waiting-message", "部屋主だけが削除できます。");
    return;
  }

  const confirmed = window.confirm(
    "この部屋を削除しますか？\n参加者全員が部屋から退出します。"
  );

  if (!confirmed) return;

  try {
    await stopMovement();
    await stopLobbyMap();

    await deleteCurrentRoom();

    gameStarted = false;
    showScreen("lobby-screen");

    setMessage("lobby-message", "部屋を削除しました。");
    await refreshRooms();
  } catch (error) {
    console.error(error);
    setMessage("waiting-message", "削除失敗: " + error.message);
  }
}

/* ゲーム開始 */

async function beginGame() {
  const room = getCurrentRoom();

  if (!room || !isHost) {
    setMessage("waiting-message", "部屋主のみ開始できます。");
    return;
  }

  const button = $("start-game-button");
  button.disabled = true;
  button.textContent = "開始処理中...";

  try {
    await startGame(room.id);
    await checkRoomStatus();
  } catch (error) {
    console.error(error);
    setMessage("waiting-message", error.message);
  } finally {
    button.disabled = false;
    button.textContent = "ゲーム開始";
  }
}

/* ボタン設定 */

function setupButtons() {
  $("login-button").addEventListener("click", login);

  $("display-name").addEventListener("keydown", event => {
    if (event.key === "Enter") login();
  });

  $("show-create-room").addEventListener("click", () => {
    $("create-room-area").classList.remove("hidden");
    $("join-room-area").classList.add("hidden");
  });

  $("show-join-room").addEventListener("click", () => {
    $("join-room-area").classList.remove("hidden");
    $("create-room-area").classList.add("hidden");
  });

  $("back-from-create").addEventListener("click", () => {
    $("create-room-area").classList.add("hidden");
  });

  $("back-from-join").addEventListener("click", () => {
    $("join-room-area").classList.add("hidden");
  });

  $("create-room-button").addEventListener("click", createNewRoom);
  $("join-room-button").addEventListener("click", joinPrivateRoom);
  $("refresh-rooms").addEventListener("click", refreshRooms);

  $("leave-room-button").addEventListener("click", leaveCurrentRoom);
  $("delete-room-button").addEventListener(
    "click",
    deleteCurrentRoomFromLobby
  );

  $("start-game-button").addEventListener("click", beginGame);
  $("back-to-waiting").addEventListener("click", backToWaitingRoom);
  $("resume-game-button").addEventListener("click", resumeGame);
}

/* 起動 */

async function initialize() {
  setupButtons();

  try {
    const { error } = await supabase.auth.getSession();
    if (error) throw error;

    setConnectionStatus("Supabase接続済み", "#34d399");
  } catch (error) {
    console.error(error);
    setConnectionStatus("接続エラー", "#f87171");
  }
}

initialize();
