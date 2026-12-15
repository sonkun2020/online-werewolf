
import { supabase, loginAnonymously } from "./supabase.js";
import {
  installMatchFlow,
  watchMatchRoom,
  stopMatchFlow
} from "./match-flow.js";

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

let currentUser = null;
let displayName = "";
let isHost = false;
let roomRefreshTimer = null;
let inRoom = false;
let isEnteringRoom = false;

const $ = id => document.getElementById(id);

function showScreen(id) {
  const screens = [
    "login-screen",
    "lobby-screen",
    "waiting-screen",
    "role-screen",
    "game-screen"
  ];

  for (const screen of screens) {
    $(screen)?.classList.toggle(
      "hidden",
      screen !== id
    );
  }
}

function message(id, text) {
  const element = $(id);

  if (element) {
    element.textContent = text;
  }
}

function status(text, color = "#fbbf24") {
  const element = $("connection-status");

  if (!element) return;

  element.textContent = text;
  element.style.color = color;
}

function safeName() {
  return displayName.trim().slice(0, 12);
}

function notice(text) {
  message("join-notice", text);
}

function mapLabel(value) {
  return value === "airship"
    ? "THE AIRSHIP"
    : "POLUS";
}

/* ==============================
   ログイン
============================== */

async function login() {
  const name = $("display-name").value.trim();

  if (!name) {
    message(
      "login-message",
      "プレイヤー名を入力してください。"
    );
    return;
  }

  if (name.length > 12) {
    message(
      "login-message",
      "名前は12文字以内にしてください。"
    );
    return;
  }

  $("login-button").disabled = true;

  message(
    "login-message",
    "ログインしています..."
  );

  try {
    currentUser = await loginAnonymously();

    if (!currentUser?.id) {
      throw new Error(
        "ユーザー情報を取得できませんでした。"
      );
    }

    displayName = name;

    setCurrentUser(currentUser);

    $("my-name").textContent = displayName;

    showScreen("lobby-screen");

    status("オンライン", "#34d399");

    await refreshRooms();

    if (roomRefreshTimer) {
      clearInterval(roomRefreshTimer);
    }

    roomRefreshTimer = setInterval(() => {
      if (!inRoom) {
        refreshRooms().catch(error => {
          console.error(
            "部屋一覧更新エラー:",
            error
          );
        });
      }
    }, 10000);

  } catch (error) {
    console.error(error);

    message(
      "login-message",
      "ログイン失敗: " + error.message
    );

    status("接続エラー", "#f87171");

  } finally {
    $("login-button").disabled = false;
  }
}

/* ==============================
   公開部屋一覧
============================== */

async function refreshRooms() {
  const list = $("room-list");

  list.textContent = "部屋を読み込み中...";

  try {
    const rooms = await getOpenRooms();

    list.replaceChildren();

    if (!rooms.length) {
      list.textContent =
        "現在、公開中の部屋はありません。";

      return;
    }

    for (const room of rooms) {
      const card = document.createElement("div");
      card.className = "room-card";

      const info = document.createElement("div");

      const title = document.createElement("strong");
      title.textContent =
        "部屋コード：" + room.room_code;

      const map = document.createElement("p");
      map.textContent =
        "マップ：" + mapLabel(room.map_name);

      const count = document.createElement("p");
      count.textContent =
        `参加人数：${room.active_count}/15`;

      info.append(title, map, count);

      const button = document.createElement("button");
      button.textContent = "参加";

      button.addEventListener("click", async () => {
        button.disabled = true;

        try {
          await joinOpenRoom(
            room.id,
            safeName()
          );

          await enterWaitingRoom();

        } catch (error) {
          console.error(error);

          message(
            "lobby-message",
            "参加できませんでした: " +
            error.message
          );

        } finally {
          button.disabled = false;
        }
      });

      card.append(info, button);
      list.append(card);
    }

  } catch (error) {
    console.error(error);

    list.textContent =
      "部屋一覧を取得できませんでした: " +
      error.message;
  }
}

/* ==============================
   部屋作成
============================== */

async function createNewRoom() {
  $("create-room-button").disabled = true;

  try {
    const room = await createRoom({
      visibility: $("room-visibility").value,
      map: $("map-select").value,
      discussionSeconds: Number(
        $("discussion-time").value
      ),
      displayName: safeName()
    });

    await enterWaitingRoom(room);

  } catch (error) {
    console.error(error);

    message(
      "lobby-message",
      "部屋作成失敗: " + error.message
    );

  } finally {
    $("create-room-button").disabled = false;
  }
}

/* ==============================
   部屋コード参加
============================== */

async function joinPrivateRoom() {
  const code = $("room-code-input").value
    .trim()
    .toUpperCase();

  if (!code) {
    message(
      "lobby-message",
      "部屋コードを入力してください。"
    );
    return;
  }

  $("join-room-button").disabled = true;

  try {
    await joinRoomByCode(code, safeName());

    await enterWaitingRoom();

  } catch (error) {
    console.error(error);

    message(
      "lobby-message",
      "参加失敗: " + error.message
    );

  } finally {
    $("join-room-button").disabled = false;
  }
}

/* ==============================
   待機ロビーへ移動
============================== */

async function enterWaitingRoom(
  room = getCurrentRoom()
) {
  if (isEnteringRoom) return;

  if (!room) {
    throw new Error(
      "部屋情報を取得できませんでした。"
    );
  }

  isEnteringRoom = true;

  try {
    inRoom = true;

    showScreen("waiting-screen");

    $("current-room-code").textContent =
      room.room_code;

    $("current-map").textContent =
      mapLabel(room.map_name);

    $("current-discussion").textContent =
      room.discussion_seconds + "秒";

    isHost =
      room.host_user_id === currentUser.id;

    $("host-controls").classList.toggle(
      "hidden",
      !isHost
    );

    notice("ロビーへようこそ！");

    message(
      "waiting-message",
      "試合開始を待っています。"
    );

    await refreshMembers();

    // ロビー内の位置同期
    await startLobbyMap(
      room,
      currentUser,
      safeName()
    );

    // 試合開始・役職発表の監視
    await watchMatchRoom(
      room,
      currentUser,
      safeName(),
      isHost
    );

    // 入退室の同期
    startRoomUpdates(async payload => {
      try {
        if (payload.table === "room_members") {
          if (
            payload.eventType === "INSERT" &&
            payload.new?.user_id !== currentUser.id
          ) {
            notice(
              `${payload.new?.display_name || "プレイヤー"} さんが参加しました！`
            );
          }

          if (
            payload.eventType === "UPDATE" &&
            payload.new?.left_at &&
            !payload.old?.left_at
          ) {
            notice(
              `${payload.new?.display_name || "プレイヤー"} さんが退出しました。`
            );
          }

          await refreshMembers();
        }

        await checkRoomStillExists();

      } catch (error) {
        console.error(
          "ロビー更新エラー:",
          error
        );
      }
    });

  } catch (error) {
    console.error(error);

    message(
      "waiting-message",
      "ロビーの準備に失敗しました: " +
      error.message
    );

  } finally {
    isEnteringRoom = false;
  }
}

/* ==============================
   参加者一覧
============================== */

async function refreshMembers() {
  const members = await getRoomMembers();

  const list = $("member-list");

  list.replaceChildren();

  $("lobby-player-count").textContent =
    `${members.length} / 15人`;

  const hostId = getCurrentRoom()?.host_user_id;

  for (const member of members) {
    const card = document.createElement("div");
    card.className = "member-card";

    const name = document.createElement("strong");

    name.textContent =
      member.display_name +
      (
        member.user_id === currentUser.id
          ? "（あなた）"
          : ""
      );

    const sub = document.createElement("p");

    if (member.user_id === hostId) {
      sub.textContent = "部屋主";
      sub.className = "member-host";
    } else {
      sub.textContent = "参加者";
    }

    card.append(name, sub);
    list.append(card);
  }
}

/* ==============================
   部屋が削除されたか確認
============================== */

async function checkRoomStillExists() {
  const room = getCurrentRoom();

  if (!room || !inRoom) return;

  const {
    data,
    error
  } = await supabase
    .from("rooms")
    .select("id,status")
    .eq("id", room.id)
    .maybeSingle();

  if (error) {
    console.warn(
      "部屋確認失敗:",
      error.message
    );
    return;
  }

  if (!data) {
    await stopMatchFlow();
    await stopLobbyMap();

    stopRoomUpdates();

    inRoom = false;
    isHost = false;

    showScreen("lobby-screen");

    message(
      "lobby-message",
      "部屋が削除されました。"
    );

    await refreshRooms();
  }
}

/* ==============================
   部屋退出
============================== */

async function leaveCurrentRoom() {
  $("leave-room-button").disabled = true;

  try {
    await stopMatchFlow();
    await leaveRoom();

    inRoom = false;
    isHost = false;

    stopRoomUpdates();

    showScreen("lobby-screen");

    message(
      "lobby-message",
      "部屋を退出しました。"
    );

    await refreshRooms();

  } catch (error) {
    console.error(error);

    message(
      "waiting-message",
      "退出失敗: " + error.message
    );

  } finally {
    $("leave-room-button").disabled = false;
  }
}

/* ==============================
   部屋削除
============================== */

async function deleteCurrentRoomFromLobby() {
  if (!isHost) {
    message(
      "waiting-message",
      "部屋主だけが削除できます。"
    );
    return;
  }

  const confirmed = confirm(
    "この部屋を削除しますか？\n参加者全員が退出します。"
  );

  if (!confirmed) return;

  $("delete-room-button").disabled = true;

  try {
    await stopMatchFlow();
    await stopLobbyMap();

    stopRoomUpdates();

    await deleteCurrentRoom();

    inRoom = false;
    isHost = false;

    showScreen("lobby-screen");

    message(
      "lobby-message",
      "部屋を削除しました。"
    );

    await refreshRooms();

  } catch (error) {
    console.error(error);

    message(
      "waiting-message",
      "削除失敗: " + error.message
    );

  } finally {
    $("delete-room-button").disabled = false;
  }
}

/* ==============================
   ボタン設定
============================== */

function setup() {
  installMatchFlow();

  window.addEventListener(
    "match-flow:request-exit",
    () => {
      leaveCurrentRoom();
    }
  );

  $("login-button").addEventListener(
    "click",
    login
  );

  $("display-name").addEventListener(
    "keydown",
    event => {
      if (event.key === "Enter") {
        login();
      }
    }
  );

  $("show-create-room").addEventListener(
    "click",
    () => {
      $("create-room-area").classList.remove("hidden");
      $("join-room-area").classList.add("hidden");
    }
  );

  $("show-join-room").addEventListener(
    "click",
    () => {
      $("join-room-area").classList.remove("hidden");
      $("create-room-area").classList.add("hidden");
    }
  );

  $("back-from-create").addEventListener(
    "click",
    () => {
      $("create-room-area").classList.add("hidden");
    }
  );

  $("back-from-join").addEventListener(
    "click",
    () => {
      $("join-room-area").classList.add("hidden");
    }
  );

  $("create-room-button").addEventListener(
    "click",
    createNewRoom
  );

  $("join-room-button").addEventListener(
    "click",
    joinPrivateRoom
  );

  $("refresh-rooms").addEventListener(
    "click",
    refreshRooms
  );

  $("leave-room-button").addEventListener(
    "click",
    leaveCurrentRoom
  );

  $("delete-room-button").addEventListener(
    "click",
    deleteCurrentRoomFromLobby
  );
}

/* ==============================
   起動
============================== */

async function initialize() {
  setup();

  try {
    const {
      error
    } = await supabase.auth.getSession();

    if (error) throw error;

    status(
      "Supabase接続準備完了",
      "#34d399"
    );

  } catch (error) {
    console.error(error);

    status(
      "接続エラー",
      "#f87171"
    );
  }
}

initialize();
