
import { supabase } from "./supabase.js";

import {
  startGame,
  initializeMovement,
  stopMovement,
  killPlayer,
  reportBody,
  getNearbyDeadBodies,
  getMeetingState,
  beginVoting,
  castVote,
  finishMeeting,
  setMovementLocked
} from "./game.js";

import { renderWorldMap } from "./world.js";
import { GAME_CONFIG } from "./game-config.js";
import { stopLobbyMap, stopRoomUpdates } from "./lobby.js";


/* =====================================================
   状態
===================================================== */

let activeRoom = null;
let activeUser = null;
let activeName = "";
let activeIsHost = false;

let roomChannel = null;

let starting = false;
let loadingRole = false;
let myMatchState = null;
let flowStarted = false;

let meetingTimer = null;
let meetingBusy = false;
let currentMeeting = null;
let lastMeetingPhase = null;
let meetingResultMessage = "";

const $ = id => document.getElementById(id);


/* =====================================================
   画面共通
===================================================== */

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

function showMatchError(error) {
  console.error("試合進行エラー:", error);

  const message = error?.message || String(error);

  const roleScreen = $("role-screen");

  if (roleScreen && !roleScreen.classList.contains("hidden")) {
    $("role-message").textContent = message;
  } else {
    const element = $("movement-message");

    if (element) {
      element.textContent = message;
    } else {
      setWaitingMessage(message);
    }
  }
}


/* =====================================================
   CSS
===================================================== */

function addMatchStyles() {
  if ($("match-flow-style")) return;

  const style = document.createElement("style");

  style.id = "match-flow-style";

  style.textContent = `
    .match-panel {
      max-width:100%;
    }

    .match-eyebrow {
      color:#8ea0ff;
      font-size:11px;
      letter-spacing:2px;
      font-weight:800;
      margin:0 0 8px;
    }

    .role-card {
      margin:22px 0;
      padding:28px 18px;
      text-align:center;
      border:1px solid #6674d9;
      border-radius:14px;
      background:linear-gradient(145deg,#303957,#242a3c);
    }

    .role-card h1 {
      font-size:clamp(30px,7vw,48px);
      margin:12px 0;
    }

    .role-faction {
      display:inline-block;
      padding:5px 12px;
      border-radius:20px;
      background:#46537b;
      color:#fff;
      font-weight:bold;
    }

    #role-description {
      max-width:650px;
      margin:0 auto;
      line-height:1.8;
      white-space:pre-wrap;
    }

    .game-info-strip {
      display:flex;
      justify-content:space-between;
      gap:10px;
      padding:10px 12px;
      margin:10px 0;
      background:#2b3042;
      border-radius:8px;
      font-size:13px;
    }

    .game-map {
      min-height:360px;
      background:radial-gradient(ellipse at center,#607b82,#273b49);
    }

    .game-map #player-layer {
      position:absolute;
      inset:0;
      z-index:8;
      pointer-events:none;
    }

    .game-map .player-token {
      position:absolute;
      width:30px;
      height:40px;
      transform:translate(-50%,-50%);
      z-index:9;
    }

    .game-map .player-body {
      position:absolute;
      left:3px;
      top:2px;
      width:25px;
      height:28px;
      background:var(--player-color,#3498db);
      border:2px solid #17202b;
      border-radius:12px 12px 9px 9px;
      box-shadow:inset -4px -3px 0 #0003;
    }

    .game-map .player-body::before {
      content:"";
      position:absolute;
      left:4px;
      top:5px;
      width:14px;
      height:8px;
      background:#bde8ef;
      border:2px solid #263744;
      border-radius:8px;
    }

    .game-map .player-name {
      position:absolute;
      top:36px;
      left:50%;
      transform:translateX(-50%);
      padding:2px 5px;
      color:#fff;
      background:#111827e8;
      border-radius:4px;
      font-size:10px;
      white-space:nowrap;
    }

    .game-map .player-token.is-me .player-body {
      outline:2px solid white;
      outline-offset:2px;
    }

    .game-map .player-token.player-dead {
      opacity:.35;
      filter:grayscale(1);
    }

    .game-controls {
      margin-top:16px;
    }

    .game-direction {
      width:54px;
      height:46px;
      margin:2px;
      padding:5px;
      font-size:19px;
      touch-action:none;
      user-select:none;
    }

    .game-action-panel {
      margin-top:18px;
      padding:14px;
      border-radius:12px;
      background:#222b3b;
      border:1px solid #46536a;
    }

    .game-action-panel h3 {
      margin:0 0 12px;
      font-size:16px;
    }

    .game-action-row {
      display:flex;
      flex-wrap:wrap;
      gap:8px;
      margin:8px 0;
    }

    .game-action-row button {
      flex:1;
      min-width:100px;
    }

    .game-action-row select {
      flex:1;
      min-width:150px;
      padding:10px;
      border-radius:7px;
    }

    .game-action-button {
      border:0;
      border-radius:8px;
      padding:11px 14px;
      color:white;
      background:#5367bd;
      font-weight:bold;
      cursor:pointer;
    }

    .game-action-button:disabled {
      opacity:.45;
      cursor:not-allowed;
    }

    .game-kill-button {
      background:#c0392b;
    }

    .game-report-button {
      background:#d18b24;
    }

    .game-vote-button {
      background:#3c8c68;
    }

    .meeting-panel {
      margin-top:16px;
      padding:16px;
      border:2px solid #d6a63c;
      border-radius:12px;
      background:#332f24;
    }

    .meeting-panel h3 {
      margin:0 0 10px;
    }

    .meeting-timer {
      font-size:30px;
      font-weight:bold;
      text-align:center;
      margin:12px 0;
    }

    .meeting-result {
      padding:12px;
      margin-top:10px;
      background:#202838;
      border-radius:8px;
      white-space:pre-wrap;
    }

    @media(max-width:600px) {
      .game-map {
        min-height:260px;
      }

      .game-info-strip {
        font-size:11px;
      }
    }
  `;

  document.head.append(style);
}


/* =====================================================
   画面生成
===================================================== */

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
        <p id="role-faction" class="role-faction">陣営</p>
        <h1 id="role-name">役職</h1>
        <p id="role-description">役職説明</p>
      </div>

      <p class="muted">
        この役職情報は、あなたの画面だけに表示されています。
      </p>

      <button id="enter-game-button" class="full-button">
        ゲーム画面へ
      </button>

      <p id="role-message" class="message" aria-live="polite"></p>

      <button id="exit-role-button" class="secondary-button full-button">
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
        <span id="game-player-name">プレイヤー</span>
        <span id="game-status">準備中</span>
      </div>

      <div id="game-map" class="lobby-map game-map"></div>

      <div class="lobby-controls game-controls">
        <button class="direction-button game-direction"
          data-direction="up" aria-label="上">▲</button>

        <div>
          <button class="direction-button game-direction"
            data-direction="left" aria-label="左">◀</button>

          <button class="direction-button game-direction"
            data-direction="down" aria-label="下">▼</button>

          <button class="direction-button game-direction"
            data-direction="right" aria-label="右">▶</button>
        </div>

        <p class="muted">
          PC：WASD / 矢印キー<br>
          スマホ：方向ボタンを押し続ける
        </p>
      </div>

      <p id="movement-message" class="message" aria-live="polite">
        位置同期準備中
      </p>

      <div class="game-action-panel">
        <h3>アクション</h3>

        <div class="game-action-row">
          <select id="kill-target-select">
            <option value="">キル対象を選択</option>
          </select>

          <button id="kill-action-button"
            class="game-action-button game-kill-button">
            キル
          </button>
        </div>

        <div class="game-action-row">
          <select id="report-target-select">
            <option value="">通報する死体を選択</option>
          </select>

          <button id="report-action-button"
            class="game-action-button game-report-button">
            通報
          </button>
        </div>

        <p id="action-message" class="message" aria-live="polite"></p>
      </div>

      <div id="meeting-panel" class="meeting-panel hidden">
        <h3 id="meeting-title">会議</h3>

        <p id="meeting-description">
          会議が始まりました。
        </p>

        <div id="meeting-timer" class="meeting-timer">--:--</div>

        <div id="discussion-controls" class="game-action-row">
          <button id="begin-voting-button"
            class="game-action-button game-vote-button">
            投票開始
          </button>
        </div>

        <div id="voting-controls" class="hidden">
          <div class="game-action-row">
            <select id="vote-target-select">
              <option value="">投票する相手を選択</option>
            </select>
          </div>

          <div class="game-action-row">
            <button id="vote-action-button"
              class="game-action-button game-vote-button">
              投票する
            </button>

            <button id="skip-vote-button"
              class="game-action-button">
              スキップ
            </button>
          </div>

          <p id="vote-message" class="message"></p>
        </div>

        <div id="meeting-result" class="meeting-result hidden"></div>
      </div>

      <button id="exit-game-button"
        class="secondary-button full-button"
        style="margin-top:18px">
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

  $("exit-role-button")?.addEventListener("click", () => {
    window.dispatchEvent(
      new CustomEvent("match-flow:request-exit")
    );
  });

  $("exit-game-button")?.addEventListener("click", () => {
    window.dispatchEvent(
      new CustomEvent("match-flow:request-exit")
    );
  });

  $("kill-action-button")?.addEventListener(
    "click",
    handleKill
  );

  $("report-action-button")?.addEventListener(
    "click",
    handleReport
  );

  $("begin-voting-button")?.addEventListener(
    "click",
    handleBeginVoting
  );

  $("vote-action-button")?.addEventListener(
    "click",
    handleVote
  );

  $("skip-vote-button")?.addEventListener(
    "click",
    handleSkipVote
  );
}


/* =====================================================
   初期化
===================================================== */

export function installMatchFlow() {
  ensureMatchScreens();
}


/* =====================================================
   試合開始ボタン
===================================================== */

function ensureStartButton() {
  const controls = $("host-controls");

  if (!controls || $("start-match-button")) return;

  const button = document.createElement("button");

  button.id = "start-match-button";
  button.type = "button";
  button.className = "full-button";
  button.textContent = "試合開始";
  button.style.marginBottom = "10px";

  button.addEventListener("click", hostStartMatch);

  const deleteButton = $("delete-room-button");

  controls.insertBefore(button, deleteButton || null);
}

function updateStartButton() {
  const button = $("start-match-button");

  if (!button) return;

  button.classList.toggle("hidden", !activeIsHost);
  button.disabled = starting;

  button.textContent = starting
    ? "開始処理中..."
    : "試合開始";
}


/* =====================================================
   部屋監視
===================================================== */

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
  flowStarted = false;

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
          showRoleRevealWithRetry().catch(showMatchError);
        }
      }
    )
    .subscribe(status => {
      if (status === "CHANNEL_ERROR") {
        console.error("試合開始通知の受信に失敗しました。");
      }
    });

  if (room.status === "playing") {
    await showRoleRevealWithRetry();
  }
}


/* =====================================================
   ホストの試合開始
===================================================== */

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
    const { data: members, error } = await supabase.rpc(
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


/* =====================================================
   自分の役職取得
===================================================== */

async function getMyMatchState() {
  if (!activeRoom) {
    throw new Error("部屋情報がありません。");
  }

  const { data, error } = await supabase.rpc(
    "get_my_match_state",
    {
      p_room_id: activeRoom.id
    }
  );

  if (error) {
    throw new Error(
      "役職情報を取得できません: " + error.message
    );
  }

  if (!data?.my_role) {
    throw new Error("自分の役職データが見つかりません。");
  }

  return data;
}


/* =====================================================
   役職表示
===================================================== */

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

        await new Promise(resolve =>
          setTimeout(resolve, 700)
        );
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


/* =====================================================
   ゲーム画面へ
===================================================== */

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

    startMeetingWatcher();

    refreshActionTargets();

  } catch (error) {
    showMatchError(error);
    showScreen("role-screen");

  } finally {
    if (button) {
      button.disabled = false;
    }
  }
}


/* =====================================================
   対象選択リスト更新
===================================================== */

function refreshActionTargets() {
  if (!myMatchState) return;

  const players = myMatchState.players || [];

  const killSelect = $("kill-target-select");

  if (killSelect) {
    const previous = killSelect.value;

    killSelect.innerHTML =
      '<option value="">キル対象を選択</option>';

    for (const player of players) {
      if (
        !player.is_alive ||
        player.user_id === activeUser.id
      ) {
        continue;
      }

      const option = document.createElement("option");

      option.value = player.user_id;
      option.textContent = player.display_name;

      killSelect.append(option);
    }

    if (
      [...killSelect.options].some(
        option => option.value === previous
      )
    ) {
      killSelect.value = previous;
    }
  }

  refreshReportTargets();
  refreshVoteTargets();
}

function refreshReportTargets() {
  const select = $("report-target-select");

  if (!select) return;

  const previous = select.value;

  select.innerHTML =
    '<option value="">通報する死体を選択</option>';

  const bodies = getNearbyDeadBodies(5);

  for (const body of bodies) {
    const option = document.createElement("option");

    option.value = body.user_id;
    option.textContent =
      body.display_name + "（近くの死体）";

    select.append(option);
  }

  if (
    [...select.options].some(
      option => option.value === previous
    )
  ) {
    select.value = previous;
  }
}

function refreshVoteTargets() {
  const select = $("vote-target-select");

  if (!select || !currentMeeting?.players) return;

  const previous = select.value;

  select.innerHTML =
    '<option value="">投票する相手を選択</option>';

  for (const player of currentMeeting.players) {
    if (
      !player.is_alive ||
      player.user_id === activeUser?.id
    ) {
      continue;
    }

    const option = document.createElement("option");

    option.value = player.user_id;
    option.textContent = player.display_name;

    select.append(option);
  }

  if (
    [...select.options].some(
      option => option.value === previous
    )
  ) {
    select.value = previous;
  }
}


/* =====================================================
   キル処理
===================================================== */

async function handleKill() {
  const targetId = $("kill-target-select")?.value;

  if (!targetId) {
    $("action-message").textContent =
      "キル対象を選択してください。";

    return;
  }

  const button = $("kill-action-button");

  button.disabled = true;

  try {
    await killPlayer(targetId);

    $("action-message").textContent =
      "キル処理が完了しました。";

    refreshReportTargets();

  } catch (error) {
    $("action-message").textContent =
      error.message || String(error);

  } finally {
    button.disabled = false;
  }
}


/* =====================================================
   通報処理
===================================================== */

async function handleReport() {
  const bodyId = $("report-target-select")?.value;

  if (!bodyId) {
    $("action-message").textContent =
      "近くに通報できる死体がありません。";

    return;
  }

  const button = $("report-action-button");

  button.disabled = true;

  try {
    await reportBody(bodyId);

    $("action-message").textContent =
      "死体を通報しました。";

    await updateMeetingState();

  } catch (error) {
    $("action-message").textContent =
      error.message || String(error);

  } finally {
    button.disabled = false;
  }
}


/* =====================================================
   会議監視
===================================================== */

function startMeetingWatcher() {
  stopMeetingWatcher();

  updateMeetingState().catch(showMatchError);

  meetingTimer = setInterval(() => {
    updateMeetingState().catch(error => {
      console.warn("会議情報更新エラー:", error);
    });
  }, 1000);
}

function stopMeetingWatcher() {
  if (meetingTimer) {
    clearInterval(meetingTimer);
    meetingTimer = null;
  }
}

async function updateMeetingState() {
  if (!flowStarted || meetingBusy) return;

  meetingBusy = true;

  try {
    const state = await getMeetingState();

    currentMeeting = state;

    if (!state.active) {
      if (lastMeetingPhase && lastMeetingPhase !== "finished") {
        showMeetingFinished();
      }

      lastMeetingPhase = state.phase || null;

      return;
    }

    lastMeetingPhase = state.phase;

    renderMeeting(state);

    const remaining = Math.max(
      0,
      Math.ceil(
        (new Date(state.ends_at).getTime() - Date.now()) / 1000
      )
    );

    if (remaining <= 0) {
      if (state.phase === "discussion") {
        await tryBeginVoting();

      } else if (state.phase === "voting") {
        await tryFinishMeeting();
      }
    }

  } finally {
    meetingBusy = false;
  }
}


/* =====================================================
   会議画面表示
===================================================== */

function renderMeeting(state) {
  const panel = $("meeting-panel");

  if (!panel) return;

  panel.classList.remove("hidden");

  const discussion = state.phase === "discussion";
  const voting = state.phase === "voting";

  $("meeting-title").textContent =
    discussion ? "議論時間" : "投票時間";

  $("meeting-description").textContent =
    discussion
      ? "全員で話し合ってください。"
      : "追放するプレイヤーを選んで投票してください。";

  $("discussion-controls").classList.toggle(
    "hidden",
    !discussion
  );

  $("voting-controls").classList.toggle(
    "hidden",
    !voting
  );

  const remaining = Math.max(
    0,
    Math.ceil(
      (new Date(state.ends_at).getTime() - Date.now()) / 1000
    )
  );

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;

  $("meeting-timer").textContent =
    String(minutes).padStart(2, "0") +
    ":" +
    String(seconds).padStart(2, "0");

  refreshVoteTargets();

  if (voting && state.my_vote) {
    $("vote-message").textContent =
      "投票済みです。投票先は変更できます。";
  }
}


/* =====================================================
   投票開始
===================================================== */

async function handleBeginVoting() {
  await tryBeginVoting(true);
}

async function tryBeginVoting(showError = false) {
  if (meetingBusy && !showError) return;

  try {
    const result = await beginVoting();

    if (result?.success) {
      $("meeting-description").textContent =
        "投票が始まりました。";

      await updateMeetingState();
    }

  } catch (error) {
    if (showError) {
      $("meeting-description").textContent =
        error.message || String(error);
    }
  }
}


/* =====================================================
   投票
===================================================== */

async function handleVote() {
  const targetId = $("vote-target-select")?.value;

  if (!targetId) {
    $("vote-message").textContent =
      "投票する相手を選択してください。";

    return;
  }

  const button = $("vote-action-button");

  button.disabled = true;

  try {
    await castVote(targetId, false);

    $("vote-message").textContent =
      "投票しました。";

    await updateMeetingState();

  } catch (error) {
    $("vote-message").textContent =
      error.message || String(error);

  } finally {
    button.disabled = false;
  }
}

async function handleSkipVote() {
  const button = $("skip-vote-button");

  button.disabled = true;

  try {
    await castVote(null, true);

    $("vote-message").textContent =
      "スキップしました。";

    await updateMeetingState();

  } catch (error) {
    $("vote-message").textContent =
      error.message || String(error);

  } finally {
    button.disabled = false;
  }
}


/* =====================================================
   投票終了
===================================================== */

async function tryFinishMeeting() {
  try {
    const result = await finishMeeting();

    if (result?.success) {
      meetingResultMessage = result.exiled_user_id
        ? "投票が終了しました。追放者が決まりました。"
        : "投票が終了しました。追放者はいません。";

      await updateMeetingState();
      showMeetingFinished();
    }

  } catch (error) {
    console.warn("投票終了処理:", error.message);
  }
}

function showMeetingFinished() {
  const panel = $("meeting-panel");

  if (!panel) return;

  panel.classList.remove("hidden");

  $("meeting-title").textContent = "会議終了";

  $("meeting-description").textContent =
    "会議が終了しました。";

  $("meeting-timer").textContent = "終了";

  $("discussion-controls").classList.add("hidden");
  $("voting-controls").classList.add("hidden");

  const result = $("meeting-result");

  result.classList.remove("hidden");

  result.textContent =
    meetingResultMessage ||
    "会議が終了しました。";
}


/* =====================================================
   エラー表示
===================================================== */

function showMatchError(error) {
  console.error("試合進行エラー:", error);

  const text = error?.message || String(error);

  const roleScreen = $("role-screen");

  if (
    roleScreen &&
    !roleScreen.classList.contains("hidden")
  ) {
    $("role-message").textContent = text;

  } else {
    const message = $("movement-message");

    if (message) {
      message.textContent = text;
    } else {
      setWaitingMessage(text);
    }
  }
}


/* =====================================================
   チャンネル停止
===================================================== */

async function stopRoomWatcher() {
  if (roomChannel) {
    await supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
}


/* =====================================================
   試合進行停止
===================================================== */

export async function stopMatchFlow() {
  stopMeetingWatcher();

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

  currentMeeting = null;
  lastMeetingPhase = null;
  meetingResultMessage = "";
}
