
/*
 * ゲーム全体の設定
 *
 * 数値を変更したい場合は、基本的にこのファイルを編集してください。
 * 距離・速度は、現段階ではマップ上のテスト用単位です。
 */

export const GAME_CONFIG = {
  // ==============================
  // 人数・試合時間
  // ==============================
  MIN_PLAYERS: 5,
  MAX_PLAYERS: 15,

  DISCUSSION_SECONDS: 120,
  VOTING_SECONDS: 60,

  // ==============================
  // プレイヤーの移動
  // ==============================
  // マップ上の座標は0～100で扱う
  PLAYER_SPEED: 24,
  PLAYER_RADIUS: 1.7,

  // ==============================
  // 距離
  // ==============================
  KILL_RANGE: 3,
  ABILITY_RANGE: 4,
  INTERACT_RANGE: 6,
  VENT_RANGE: 4,
  REPORT_RANGE: 3,

  // ==============================
  // クールダウン
  // ==============================
  NORMAL_KILL_COOLDOWN: 30,
  NORMAL_ABILITY_COOLDOWN: 15,

  // ==============================
  // 視界
  // ==============================
  CREW_VISION: 12,
  IMPOSTOR_VISION: 16,
  BLACKOUT_VISION: 4,

  // ==============================
  // タスク
  // ==============================
  TOTAL_TASKS_PER_PLAYER: 10,
  COMMON_TASKS: 2,
  LONG_TASKS: 2,
  SHORT_TASKS: 6,

  // タスクを完了するまでの基本時間（ミリ秒）
  TASK_DURATION_MS: {
    common: 5000,
    long: 9000,
    short: 3500
  },

  // ==============================
  // ロビー更新
  // ==============================
  ROOM_REFRESH_MS: 10000,
  POSITION_SEND_MS: 100,
  POSITION_HEARTBEAT_MS: 1800,

  // ==============================
  // テスト機能
  // ==============================
  // ロビー移動テストでは全員がテスト操作可能
  ENABLE_LOCAL_WORLD_TEST: true
};


// ==============================
// 人数別の陣営配分
// ==============================
// 配分を変えたい場合は、ここを編集してください。
// village = 村陣営
// impostor = インポスター陣営
// third = 第三陣営（ジャッカルを含む）

export const FACTION_DISTRIBUTION = {
  5:  { village: 3, impostor: 1, third: 1 },
  6:  { village: 3, impostor: 1, third: 2 },
  7:  { village: 3, impostor: 2, third: 2 },
  8:  { village: 4, impostor: 2, third: 2 },
  9:  { village: 4, impostor: 2, third: 3 },
  10: { village: 5, impostor: 2, third: 3 },
  11: { village: 5, impostor: 2, third: 4 },
  12: { village: 5, impostor: 3, third: 4 },
  13: { village: 6, impostor: 3, third: 4 },
  14: { village: 6, impostor: 3, third: 5 },
  15: { village: 6, impostor: 3, third: 6 }
};


// ==============================
// 役職の抽選設定
// ==============================

export const ROLE_CONFIG = {
  // 同じ役職を同じ陣営の抽選で重複させない
  ALLOW_DUPLICATE_AT_START: false,

  // 黒猫・マッドメイトは村側の抽選枠から選ぶ
  COLLABORATOR_POOL: "village",

  // ジャッカルは第三陣営の人数枠に含める
  JACKAL_POOL: "third"
};
