

import {
  supabase,
  loginAnonymously
} from "./supabase.js";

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
  showGameScreen
} from "./game.js";

let currentUser = null;
let displayName = "";
let isHost = false;

const $ = (id) => document.getElementById(id);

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
      map.textContent =
        "マップ：" + room.map_name;

      const count = document.createElement("p");
      count.textContent =
        "参加人数：" + (room.room_members?.length ?? 0) + "/15";

      info.append(title, map, count);

      const button = document.createElement("button");
      button.textContent = "参加";
      button.addEventListener("click", async () => {
        try {
          await joinOpenRoom(room.id, getDisplayName());
          await enterWaitingRoom();
        } catch (error) {
          setMessage("lobby-message", error.message);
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

async function enterWaitingRoom(room = getCurrentRoom()) {
  if (!room) {
    throw new Error("部屋情報を取得できませんでした。");
  }

  showScreen("waiting-screen");

  $("current-room-code").textContent = room.room_code;
  $("current-map").textContent = room.map_name;
  $("current-discussion").textContent =
    room.discussion_seconds + "秒";

  isHost = room.host_user_id === currentUser.id;

  $("host-controls").classList.toggle("hidden", !isHost);

  await refreshMembers();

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

  const room = getCurrentRoom();

  if (room) {
    const myMember = members.find(
      member => member.user_id === currentUser.id
    );

    if (!myMember) {
      setMessage("waiting-message", "部屋から退出しています。");
      return;
    }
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
    showGameScreen(room);
  }
}

async function leaveCurrentRoom() {
  try {
    await leaveRoom();

    showScreen("lobby-screen");
    setMessage("lobby-message", "部屋を退出しました。");

    await refreshRooms();
  } catch (error) {
    setMessage("waiting-message", error.message);
  }
}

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
    const result = await startGame(room.id);

    console.log("Game started:", result);

    showGameScreen(room);
  } catch (error) {
    console.error(error);
    setMessage("waiting-message", error.message);
  } finally {
    button.disabled = false;
    button.textContent = "ゲーム開始";
  }
}

function setupButtons() {
  $("login-button").addEventListener("click", login);

  $("display-name").addEventListener("keydown", event => {
    if (event.key === "Enter") login();
  });

  $("show-create-room").addEventListener("click", () => {
    $("create-room-area").classList.toggle("hidden");
    $("join-room-area").classList.add("hidden");
  });

  $("show-join-room").addEventListener("click", () => {
    $("join-room-area").classList.toggle("hidden");
    $("create-room-area").classList.add("hidden");
  });

  $("create-room-button").addEventListener("click", createNewRoom);
  $("join-room-button").addEventListener("click", joinPrivateRoom);
  $("refresh-rooms").addEventListener("click", refreshRooms);
  $("leave-room-button").addEventListener("click", leaveCurrentRoom);
  $("start-game-button").addEventListener("click", beginGame);
}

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
