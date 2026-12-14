
import { supabase, loginAnonymously } from "./supabase.js";

import {
  setCurrentUser,
  createRoom,
  getOpenRooms,
  joinRoomByCode,
  joinOpenRoom,
  leaveRoom,
  getRoomMembers,
  startRoomUpdates,
  getCurrentRoom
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
  const screens = [
    "login-screen",
    "lobby-screen",
    "waiting-screen",
    "game-screen"
  ];

  screens.forEach(id => {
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

    setMessage(
      "login-message",
      "ログインできませんでした: " + error.message
    );

    setConnectionStatus("接続エラー", "#f87171");
  } finally {
    $("login-button").disabled = false;
  }
}

/* 公開部屋一覧 */

async function refreshRooms() {
  $("room-list").textContent = "読み込み中...";

  try {
    const rooms = await getOpenRooms();

    $("room-list").innerHTML = "";

    if (rooms.length === 0) {
      $("room-list").textContent =
        "現在、公開中の部屋はありません。";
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

/* 部屋作成 */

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

/* 部屋参加 */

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

/* 待機部屋 */

async function enterWaitingRoom(room = getCurrentRoom()) {
  if (!room) {
    throw new Error("部屋情報を取得できませんでした。");
  }

  gameStarted = false;
  showScreen("waiting-screen");

  $("current-room-code").textContent = room.room_code;
  $("current-map").textContent = room.map_name;
  $("current-discussion").textContent =
    room.discussion_seconds + "秒";

  isHost = room.host_user_id === currentUser.id;

  $("host-controls").classList.toggle("hidden", !isHost);
  $("resume-game-button").classList.add("hidden");

  await refreshMembers();
  await checkRoomStatus();

  await startRoomUpdates(async () => {
    await refreshMembers();
    await checkRoomStatus();
  });
}

async function refreshMembers() {
  const members = await getRoomMembers();

  $("member-list").innerHTML = "";

  members.forEach(member => {
    const card = document.createElement("div");
    card.className = "member-card";

    const name = document.createElement("strong");
    name.textContent = member.display_name;

    const status = document.createElement("p");
    status.textContent = member.is_connected
      ? "オンライン"
      : "オフライン";

    card.append(name, status);
    $("member-list").appendChild(card);
  });
}

/* ゲーム画面 */

async function openGameScreen() {
  const room = getCurrentRoom();

  if (!room || gameStarted) return;

  gameStarted = true;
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

/* ゲーム画面から待機部屋へ戻る */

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
  if (gameStarted) return;

  await openGameScreen();
}

/* 部屋退出 */

async function leaveCurrentRoom() {
  try {
    await stopMovement();
    gameStarted = false;

    await leaveRoom();

    showScreen("lobby-screen");
    setMessage("lobby-message", "部屋を退出しました。");

    await refreshRooms();
  } catch (error) {
    setMessage("waiting-message", error.message);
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

  $("leave-room-button").addEventListener(
    "click",
    leaveCurrentRoom
  );

  $("start-game-button").addEventListener(
    "click",
    beginGame
  );

  $("back-to-waiting").addEventListener(
    "click",
    backToWaitingRoom
  );

  $("resume-game-button").addEventListener(
    "click",
    resumeGame
  );
}

/* 初期化 */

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
