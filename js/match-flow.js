
import { supabase } from "./supabase.js";
import {
  startGame,
  initializeMovement,
  stopMovement
} from "./game.js";
import { renderWorldMap } from "./world.js";
import { GAME_CONFIG } from "./game-config.js";
import {
  stopLobbyMap,
  stopRoomUpdates
} from "./lobby.js";

let activeRoom = null;
let activeUser = null;
let activeName = "";
let activeIsHost = false;
let roomChannel = null;
let starting = false;
let loadingRole = false;
let myMatchState = null;
let flowStarted = false;

const $ = id => document.getElementById(id);

function setWaitingMessage(text) {
  const element = $("waiting-message");

  if (element) {
    element.textContent = text;
  }
}

function showScreen(id) {
  for (const screenId of [
    "login-screen",
    "lobby-screen",
    "waiting-screen",
    "role-screen",
    "game-screen"
  ]) {
    $(screenId)?.classList.toggle(
      "hidden",
      screenId !== id
    );
  }
}

/* ==============================
   試合画面のデザイン
============================== */

function addMatchStyles() {
  if ($("match-flow-style")) return;

  const style = document.createElement("style");

  style.id = "match-flow-style";

  style.textContent = `
    .match-panel {
      max-width: 100%;
    }

    .match-eyebrow {
      color: #8ea0ff;
      font-size: 11px;
      letter-spacing: 2px;
      font-weight: 800;
      margin: 0 0 8px;
    }

    .role-card {
      margin: 22px 0;
      padding: 28px 18px;
      text-align: center;
      border: 1px solid #6674d9;
      border-radius: 14px;
      background: linear-gradient(
        145deg,
        #303957,
        #242a3c
      );
    }

    .role-card h1 {
      font-size: clamp(30px,7vw,48px);
      margin: 12px 0;
    }

    .role-faction {
      display: inline-block;
      padding: 5px 12px;
      border-radius: 20px;
      background: #46537b;
      color: #fff;
      font-weight: bold;
    }

    #role-description {
      max-width: 650px;
      margin: 0 auto;
      line-height: 1.8;
      white-space: pre-wrap;
    }

    .game-info-strip {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      margin: 10px 0;
      background: #2b3042;
      border-radius: 8px;
      font-size: 13px;
    }

    .game-map {
      min-height: 360px;
      background: radial-gradient(
        ellipse at center,
        #607b82,
        #273b49
      );
    }

    .game-map #player-layer {
      position: absolute;
      inset: 0;
      z-index: 8;
      pointer-events: none;
    }

    .game-map .player-token {
      position: absolute;
      width: 30px;
      height: 40px;
      transform: translate(-50%,-50%);
      z-index: 9;
    }

    .game-map .player-body {
      position: absolute;
      left: 3px;
      top: 2px;
      width: 25px;
      height: 28px;
      background: var(--player-color,#3498db);
      border: 2px solid #17202b;
      border-radius: 12px 12px 9px 9px;
      box-shadow: inset -4px -3px 0 #0003;
    }

    .game-map .player-body::before {
      content: "";
      position: absolute;
      left: 4px;
      top: 5px;
      width: 14px;
      height: 8px;
      background: #bde8ef;
      border: 2px solid #263744;
      border-radius: 8px;
    }

    .game-map .player-name {
      position: absolute;
      top: 36px;
      left: 50%;
      transform: translateX(-50%);
      padding: 2px 5px;
      color: #fff;
      background: #111827e8;
      border-radius: 4px;
      font-size: 10px;
      white-space: nowrap;
    }

    .game-map .player-token.is-me .player-body {
      outline: 2px solid white;
      outline-offset: 2px;
    }

    .game-controls {
      margin-top: 16px;
    }

    .game-direction {
      width: 54px;
      height: 46px;
      margin: 2px;
      padding: 5px;
      font-size: 19px;
      touch-action: none;
      user-select: none;
    }

    @media(max-width:600px) {
      .game-map {
        min-height: 260px;
      }

      .game-info-strip {
        font-size: 11px;
      }
    }
  `;

  document.head.append(style);
}

/* ==============================
   画面の作成
============================== */

function ensureMatchScreens() {
  const main = document.querySelector("main");

  if (!main) {
    throw new Error("main要素が見つかりません。");
  }

  if (!$("role-screen")) {
    const section = document.createElement("section");

    section.id = "role-screen";
    section.className = "panel hidden match-panel";

    section.innerHTML = `
      <p class="match-eyebrow">ROLE ASSIGNED</p>

      <h2>あなたの役職</h2>

      <div id="role-card" class="role-card">
        <p id="role-faction" class="role-faction">
          陣営
        </p>

        <h1 id="role-name">役職</h1>

        <p id="role-description">
          役職説明
        </p>
      </div>

      <p class="muted">
        この役職情報は、あなたの画面だけに表示されています。
      </p>

      <button
        id="enter-game-button"
        class="full-button"
      >
        ゲーム画面へ
      </button>

      <p
        id="role-message"
        class="message"
        aria-live="polite"
      ></p>

      <button
        id="exit-role-button"
        class="secondary-button full-button"
      >
        部屋を退出
      </button>
    `;

    main.append(section);
  }

  if (!$("game-screen")) {
    const section = document.createElement("section");

    section.id = "game-screen";
    section.className = "panel hidden match-panel";

    section.innerHTML = `
      <div class="section-heading game-heading">
        <div>
          <p class="match-eyebrow">ONLINE MATCH</p>
          <h2 id="game-map-name">MAP</h2>
        </div>

        <strong id="game-player-count">1人</strong>
      </div>

      <div class="game-info-strip">
        <span id="game-player-name">
          プレイヤー
        </span>

        <span id="game-status">
          準備中
        </span>
      </div>

      <div
        id="game-map"
        class="lobby-map game-map"
      ></div>

      <div class="lobby-controls game-controls">
        <button
          class="direction-button game-direction"
          data-direction="up"
          aria-label="上"
        >
          ▲
        </button>

        <div>
          <button
            class="direction-button game-direction"
            data-direction="left"
            aria-label="左"
          >
            ◀
          </button>

          <button
            class="direction-button game-direction"
            data-direction="down"
            aria-label="下"
          >
            ▼
          </button>

          <button
            class="direction-button game-direction"
            data-direction="right"
            aria-label="右"
          >
            ▶
          </button>
        </div>

        <p class="muted">
          PC：WASD / 矢印キー<br>
          スマホ：方向ボタンを押し続ける
        </p>
      </div>

      <p
        id="movement-message"
        class="message"
        aria-live="polite"
      >
        位置同期準備中
      </p>

      <p class="muted">
        現在は試合画面と移動の接続段階です。
        キル・タスク・会議・投票は次の段階で実装します。
      </p>

      <button
        id="exit-game-button"
        class="secondary-button full-button"
      >
        部屋を退出
      </button>
    `;

    main.append(section);
  }

  addMatchStyles();

  $("enter-game-button")?.addEventListener(
    "click",
    enterGameScreen
  );

  $("exit-role-button")?.addEventListener(
    "click",
    () => {
      window.dispatchEvent(
        new CustomEvent("match-flow:request-exit")
      );
    }
  );

  $("exit-game-button")?.addEventListener(
    "click",
    () => {
      window.dispatchEvent(
        new CustomEvent("match-flow:request-exit")
      );
    }
  );
}

/* ==============================
   初期設定
============================== */

export function installMatchFlow() {
  ensureMatchScreens();
}

/* ==============================
   試合開始ボタン
============================== */

function ensureStartButton() {
  const controls = $("host-controls");

  if (!controls || $("start-match-button")) return;

  const button = document.createElement("button");

  button.id = "start-match-button";
  button.type = "button";
  button.className = "full-button";
  button.textContent = "試合開始";
  button.style.marginBottom = "10px";

  button.addEventListener(
    "click",
    hostStartMatch
  );

  const deleteButton = $("delete-room-button");

  controls.insertBefore(
    button,
    deleteButton || null
  );
}

function updateStartButton() {
  const button = $("start-match-button");

  if (!button) return;

  button.classList.toggle(
    "hidden",
    !activeIsHost
  );

  button.disabled = starting;

  button.textContent = starting
    ? "開始処理中..."
    : "試合開始";
}

/* ==============================
   試合開始の監視
============================== */

export async function watchMatchRoom(
  room,
  user,
  displayName,
  isHost
) {
  await stopRoomWatcher();

  activeRoom = room;
  activeUser = user;
  activeName = displayName;
  activeIsHost = isHost;

  myMatchState = null;

  ensureMatchScreens();
  ensureStartButton();
  updateStartButton();

  roomChannel = supabase
    .channel("match-status-" + room.id)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "rooms",
        filter: "id=eq." + room.id
      },
      payload => {
        if (payload.new?.status === "playing") {
          showRoleRevealWithRetry()
            .catch(showMatchError);
        }
      }
    )
    .subscribe(status => {
      if (status === "CHANNEL_ERROR") {
        console.error(
          "試合開始通知の受信に失敗しました。"
        );
      }
    });

  if (room.status === "playing") {
    await showRoleRevealWithRetry();
  }
}

/* ==============================
   部屋主の試合開始
============================== */

async function hostStartMatch() {
  if (
    !activeRoom ||
    !activeUser ||
    !activeIsHost ||
    starting
  ) {
    return;
  }

  starting = true;

  updateStartButton();

  setWaitingMessage(
    "参加人数を確認して試合を開始しています..."
  );

  try {
    const {
      data: members,
      error
    } = await supabase.rpc(
      "get_room_members_for_client",
      {
        p_room_id: activeRoom.id
      }
    );

    if (error) throw error;

    const count = Array.isArray(members)
      ? members.length
      : 0;

    if (count < GAME_CONFIG.MIN_PLAYERS) {
      throw new Error(
        `試合開始には${GAME_CONFIG.MIN_PLAYERS}人以上必要です。現在${count}人です。`
      );
    }

    if (count > GAME_CONFIG.MAX_PLAYERS) {
      throw new Error(
        `参加人数は${GAME_CONFIG.MAX_PLAYERS}人までです。`
      );
    }

    await startGame(activeRoom.id);

    await showRoleRevealWithRetry();

  } catch (error) {
    showMatchError(error);

  } finally {
    starting = false;
    updateStartButton();
  }
}

/* ==============================
   自分の役職を取得
============================== */

async function getMyMatchState() {
  if (!activeRoom) {
    throw new Error("部屋情報がありません。");
  }

  const {
    data,
    error
  } = await supabase.rpc(
    "get_my_match_state",
    {
      p_room_id: activeRoom.id
    }
  );

  if (error) {
    throw new Error(
      "役職情報を取得できません: " +
      error.message
    );
  }

  if (!data?.my_role) {
    throw new Error(
      "自分の役職データが見つかりません。"
    );
  }

  return data;
}

/* ==============================
   役職発表
============================== */

async function showRoleRevealWithRetry() {
  if (
    loadingRole ||
    myMatchState ||
    !activeRoom ||
    !activeUser
  ) {
    return;
  }

  loadingRole = true;

  try {
    let lastError = null;

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        myMatchState = await getMyMatchState();
        break;

      } catch (error) {
        lastError = error;

        await new Promise(resolve => {
          setTimeout(resolve, 700);
        });
      }
    }

    if (!myMatchState) {
      throw lastError ||
        new Error("役職情報を取得できませんでした。");
    }

    const role = myMatchState.my_role;

    const factionLabels = {
      village: "村陣営",
      impostor: "インポスター陣営",
      third: "第三陣営"
    };

    $("role-faction").textContent =
      factionLabels[role.faction] ||
      role.faction ||
      "陣営";

    $("role-name").textContent =
      role.name ||
      role.role_name ||
      role.id ||
      "役職";

    $("role-description").textContent =
      role.description ||
      "役職説明はまだ登録されていません。";

    $("role-message").textContent = "";

    showScreen("role-screen");

  } finally {
    loadingRole = false;
  }
}

/* ==============================
   ゲーム画面へ移動
============================== */

async function enterGameScreen() {
  if (
    !activeRoom ||
    !activeUser ||
    !myMatchState ||
    flowStarted
  ) {
    return;
  }

  const button = $("enter-game-button");

  if (button) {
    button.disabled = true;
  }

  try {
    await stopLobbyMap();

    stopRoomUpdates();

    const map = renderWorldMap(
      $("game-map"),
      activeRoom.map_name
    );

    const layer = $("lobby-player-layer");

    if (layer) {
      layer.id = "player-layer";
    }

    $("game-map-name").textContent = map.name;

    showScreen("game-screen");

    await initializeMovement(
      activeRoom,
      activeUser,
      activeName
    );

    flowStarted = true;

  } catch (error) {
    showMatchError(error);

    showScreen("role-screen");

  } finally {
    if (button) {
      button.disabled = false;
    }
  }
}

/* ==============================
   エラー表示
============================== */

function showMatchError(error) {
  console.error(
    "試合進行エラー:",
    error
  );

  const text =
    error?.message || String(error);

  const roleScreen = $("role-screen");

  if (
    roleScreen &&
    !roleScreen.classList.contains("hidden")
  ) {
    $("role-message").textContent = text;

  } else {
    setWaitingMessage(text);
  }
}

/* ==============================
   終了処理
============================== */

async function stopRoomWatcher() {
  if (roomChannel) {
    await supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
}

export async function stopMatchFlow() {
  await stopRoomWatcher();

  await stopMovement();

  activeRoom = null;
  activeUser = null;
  activeName = "";
  activeIsHost = false;

  starting = false;
  loadingRole = false;

  myMatchState = null;
  flowStarted = false;
}
