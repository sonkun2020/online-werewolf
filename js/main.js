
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
  stopRoomUpdates,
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
let roomRefreshTimer = null;

const $ = id => document.getElementById(id);

function showScreen(screenId) {
  [
    "login-screen",
    "lobby-screen",
    "waiting-screen",
    "game-screen"
  ].forEach(id => {
    const element = $(id);
    if (element) {
      element.classList.toggle("hidden", id !== screenId);
    }
  });
}

function setMessage(id, message) {
  const element = $(id);
  if (element) element.textContent = message;
}

function setConnectionStatus(message, color = "#fbbf24") {
  const element = $("connection-status");
  if (!element) return;

  element.textContent = message;
  element.style.color = color;
}

function notifyJoin(message) {
  setMessage("join-notice", message);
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

  const button = $("login-button");
  button.disabled = true;
  setMessage("login-message", "ログイン中...");

  try {
    currentUser = await loginAnonymously();
    displayName = name;

    setCurrentUser(currentUser);

    $("my-name").textContent = "ログイン中：" + displayName;

    showScreen("lobby-screen");
    setConnectionStatus("オンライン", "#34d399");

    await refreshRooms();

    if (roomRefreshTimer) clearInterval(roomRefreshTimer);
    roomRefreshTimer = setInterval(refreshRooms, 10000);
  } catch (error) {
    console.error("ログインエラー:", error);
    setMessage("login-message", "ログイン失敗: " + error.message);
    setConnectionStatus("接続エラー", "#f87171");
  } finally {
    button.disabled = false;
  }
}

/* 公開部屋一覧 */

async function refreshRooms() {
  if (!currentUser) return;

  const list = $("room-list");
  list.textContent = "読み込み中...";

  try {
    const rooms = await getOpenRooms();

    list.innerHTML = "";

    if (!rooms.length) {
      list.textContent = "現在、公開中の部屋はありません。";
      return;
    }

    for (const room of rooms) {
      const card = document.createElement("div");
      card.className = "room-card";

      const info = document.createElement("div");

      const title = document.createElement("strong");
      title.textContent = "部屋コード：" + room.room_code;

      const map = document.createElement("p");
      map.textContent =
        "マップ：" +
        (room.map_name === "airship" ? "THE AIRSHIP" : "POLUS");

      const count = document.createElement("p");
      const memberCount = room.room_members?.length ?? 0;
      count.textContent = "参加人数：" + memberCount + "/15";

      info.append(title, map, count);

      const button = document.createElement("button");
      button.textContent = "参加";
      button.disabled = memberCount >= 15;

      button.addEventListener("click", async () => {
        button.disabled = true;

        try {
          await joinOpenRoom(room.id, getDisplayName());
          await enterWaitingRoom();
        } catch (error) {
          console.error(error);
          setMessage("lobby-message", "参加できませんでした: " + error.message);
        } finally {
          button.disabled = false;
        }
      });

      card.append(info, button);
      list.appendChild(card);
    }
  } catch (error) {
    console.error("部屋一覧取得エラー:", error);
    list.textContent =
      "部屋一覧を取得できませんでした: " + error.message;
  }
}

/* 部屋作成 */

async function createNewRoom() {
  const button = $("create-room-button");
  button.disabled = true;
  setMessage("lobby-message", "部屋を作成しています...");

  try {
    const room = await createRoom({
      visibility: $("room-visibility").value,
      map: $("map-select").value,
      discussionSeconds: Number($("discussion-time").value),
      displayName: getDisplayName()
    });

    await enterWaitingRoom(room);
  } catch (error) {
    console.error("部屋作成エラー:", error);
    setMessage("lobby-message", "部屋作成失敗: " + error.message);
  } finally {
    button.disabled = false;
  }
}

/* 部屋コード参加 */

async function joinPrivateRoom() {
  const code = $("room-code-input").value.trim();

  if (!code) {
    setMessage("lobby-message", "部屋コードを入力してください。");
    return;
  }

  const button = $("join-room-button");
  button.disabled = true;

  try {
    await joinRoomByCode(code, getDisplayName());
    await enterWaitingRoom();
  } catch (error) {
    console.error("部屋参加エラー:", error);
    setMessage("lobby-message", "参加失敗: " + error.message);
  } finally {
    button.disabled = false;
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
  $("current-map").textContent =
    room.map_name === "airship" ? "THE AIRSHIP" : "POLUS";
  $("current-discussion").textContent =
    room.discussion_seconds + "秒";

  isHost = room.host_user_id === currentUser.id;

  $("host-controls").classList.toggle("hidden", !isHost);
  $("resume-game-button").classList.add("hidden");

  $("start-game-button").disabled = false;
  $("start-game-button").textContent = "ゲーム開始";

  notifyJoin("ロビーへようこそ！");
  setMessage("waiting-message", "");

  await refreshMembers();

  try {
    await startLobbyMap(room, currentUser, getDisplayName());
  } catch (error) {
    console.error("ロビーマップ接続エラー:", error);
    setMessage("waiting-message", "マップ接続エラー: " + error.message);
  }

  await startRoomUpdates(async payload => {
    try {
      if (payload?.table === "room_members") {
        if (
          payload.eventType === "INSERT" &&
          payload.new?.user_id !== currentUser.id
        ) {
          notifyJoin(
            (payload.new?.display_name || "プレイヤー") +
            " さんがロビーに参加しました！"
          );
        }

        if (
          payload.eventType === "UPDATE" &&
          payload.new?.left_at &&
          !payload.old?.left_at
        ) {
          notifyJoin(
            (payload.new?.display_name || "プレイヤー") +
            " さんがロビーから退出しました。"
          );
        }

        await refreshMembers();
      }

      await checkRoomStatus();
    } catch (error) {
      console.error("ロビー更新エラー:", error);
    }
  });
}

async function refreshMembers() {
  const members = await getRoomMembers();

  const list = $("member-list");
  list.innerHTML = "";

  $("lobby-player-count").textContent = members.length + "人";

  if (!members.length) {
    list.textContent = "参加者はいません。";
    return;
  }

  const room = getCurrentRoom();

  members.forEach(member => {
    const card = document.createElement("div");
    card.className = "member-card";

    const name = document.createElement("strong");
    name.textContent =
      member.display_name +
      (member.user_id === currentUser.id ? "（あなた）" : "");

    const role = document.createElement("span");
    role.className = "member-role";
    role.textContent =
      member.user_id === room?.host_user_id ? "部屋主" : "参加者";

    card.append(name, role);
    list.appendChild(card);
  });
}

/* ゲーム画面 */

async function openGameScreen() {
  const room = getCurrentRoom();

  if (!room || gameStarted) return;

  gameStarted = true;

  await stopLobbyMap();
  showScreen("game-screen");

  try {
    await initializeMovement(room, currentUser, getDisplayName());
  } catch (error) {
    console.error("ゲーム画面初期化エラー:", error);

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

  if (error) {
    console.error("部屋状態取得エラー:", error);
    return;
  }

  if (!data) {
    await stopLobbyMap();
    await stopRoomUpdates();

    setMessage("lobby-message", "部屋が削除されました。");
    showScreen("lobby-screen");
    return;
  }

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
  if (!gameStarted) {
    await openGameScreen();
  }
}

/* 部屋退出 */

async function leaveCurrentRoom() {
  try {
    await stopMovement();
    await stopLobbyMap();
    await stopRoomUpdates();

    gameStarted = false;

    await leaveRoom();

    showScreen("lobby-screen");
    setMessage("lobby-message", "部屋を退出しました。");

    await refreshRooms();
  } catch (error) {
    console.error("退出エラー:", error);
    setMessage("waiting-message", "退出できませんでした: " + error.message);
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
    await stopRoomUpdates();

    await deleteCurrentRoom();

    gameStarted = false;
    isHost = false;

    showScreen("lobby-screen");
    setMessage("lobby-message", "部屋を削除しました。");

    await refreshRooms();
  } catch (error) {
    console.error("部屋削除エラー:", error);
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
    console.error("ゲーム開始エラー:", error);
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
    setMessage("lobby-message", "");
  });

  $("show-join-room").addEventListener("click", () => {
    $("join-room-area").classList.remove("hidden");
    $("create-room-area").classList.add("hidden");
    setMessage("lobby-message", "");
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
    console.error("Supabase接続確認エラー:", error);
    setConnectionStatus("接続エラー", "#f87171");
  }
}

initialize();
