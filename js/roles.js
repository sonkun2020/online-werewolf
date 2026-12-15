
/*
 * 全65役職データ
 *
 * faction:
 * village  = 村陣営
 * impostor = インポスター陣営
 * third    = 第三陣営
 *
 * pool:
 * village  = 村陣営の抽選枠
 * impostor = インポスターの抽選枠
 * third    = 第三陣営の抽選枠
 *
 * 黒猫・マッドメイトは村陣営枠から抽選される協力者。
 * ジャッカル系は第三陣営枠に含まれる独立したサブ陣営。
 */

export const ROLES = [

  // ==========================================
  // 村陣営 26役職
  // ==========================================

  {
    id: "crew",
    name: "クルー",
    faction: "village",
    pool: "village",
    description: "特殊な能力を持たない一般的なクルー。",
    ability: {},
    victory: "インポスター全滅、または村陣営の全タスク完了。"
  },
  {
    id: "sheriff",
    name: "シェリフ",
    faction: "village",
    pool: "village",
    description: "キルできる。村陣営をキルすると自分が倒される。",
    ability: { canKill: true, wrongFactionKill: "self_death" },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "door",
    name: "ドアー",
    faction: "village",
    pool: "village",
    description: "近くのドアを開閉できる。",
    ability: { doorControl: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "mayor",
    name: "メイヤー",
    faction: "village",
    pool: "village",
    description: "会議で3票分の投票ができる。",
    ability: { voteWeight: 3 },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "balance",
    name: "天秤",
    faction: "village",
    pool: "village",
    description: "1試合に1度、2人を指名して決選投票にできる。",
    ability: { uses: 1 },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "prosecutor",
    name: "プロセキューター",
    faction: "village",
    pool: "village",
    description: "会議中に1度、選んだ相手を強制追放できる。",
    ability: { uses: 1, forceExile: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "stuntman",
    name: "スタントマン",
    faction: "village",
    pool: "village",
    description: "自分のタスクが半分終わると、1度だけキルを防ぐ。",
    ability: { killProtection: 1, unlockTaskRate: 0.5 },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "sage",
    name: "賢者",
    faction: "village",
    pool: "village",
    description: "5秒間その場に留まり、キルを跳ね返す。再使用まで15秒。",
    ability: { duration: 5, cooldown: 15, reflectKill: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "engineer",
    name: "技術者",
    faction: "village",
    pool: "village",
    description: "ベントを自由に使え、1人でサボタージュを修理できる。",
    ability: { vent: true, soloRepair: true, unlimited: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "baker",
    name: "パン屋",
    faction: "village",
    pool: "village",
    description: "生存している場合、会議終了後にパンの通知を表示する。",
    ability: { meetingMessage: "パンが焼けました" },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "necromancer",
    name: "ネクロマンサー",
    faction: "village",
    pool: "village",
    description: "死体を特定の場所まで運ぶと復活させられる。",
    ability: { reviveByBody: true, repeatable: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "seer",
    name: "シーア",
    faction: "village",
    pool: "village",
    description: "死亡した時、自分の画面が光る。",
    ability: { trigger: "on_self_death", screenFlash: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "nice_cat",
    name: "ナイス猫又",
    faction: "village",
    pool: "village",
    description: "投票で追放された時、ランダムな相手を道連れにする。",
    ability: { trigger: "on_vote_exile", randomDrag: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "star",
    name: "スター",
    faction: "village",
    pool: "village",
    description: "全員から名前が黄色に見える。役職変更後も黄色のまま。",
    ability: { nameColor: "yellow", permanentColor: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "busker",
    name: "バスカー",
    faction: "village",
    pool: "village",
    description: "能力で一時死亡し、再使用でその場に復活できる。",
    ability: { temporaryDeath: true, reviveSelf: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "nocturnal",
    name: "夜行性",
    faction: "village",
    pool: "village",
    description: "通常時は停電時の視界。停電中は通常のクルー視界になる。",
    ability: { visionRule: "reverse_blackout" },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "village_chief",
    name: "村長",
    faction: "village",
    pool: "village",
    description: "1試合に1度、最も近いプレイヤーをシェリフに変更する。",
    ability: { uses: 1, convertTo: "sheriff" },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "dj",
    name: "DJ",
    faction: "village",
    pool: "village",
    description: "周囲のプレイヤーの画面を一瞬紫色に光らせる。",
    ability: { cooldown: 5, flashColor: "purple" },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "doctor",
    name: "ドクター",
    faction: "village",
    pool: "village",
    description: "いつでもバイタルを確認できる。",
    ability: { permanentVitals: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "task_master",
    name: "タスクマスター",
    faction: "village",
    pool: "village",
    description: "タスクをしながら移動できる。",
    ability: { moveWhileTask: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "home_guard",
    name: "自宅警備員",
    faction: "village",
    pool: "village",
    description: "タスクがなく、いつでも監視カメラを確認できる。",
    ability: { noTasks: true, permanentCameras: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "nice_red_riding_hood",
    name: "ナイス赤ずきん",
    faction: "village",
    pool: "village",
    description: "自分を倒した相手が、その死に関係する会議で追放されると復活する。",
    ability: { reviveIfKillerExiled: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "comet",
    name: "コメット",
    faction: "village",
    pool: "village",
    description: "10秒間透明になり、移動速度が2倍になる。再使用まで40秒。",
    ability: { duration: 10, speedMultiplier: 2, cooldown: 40, stillKillable: true },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "demigod",
    name: "半神",
    faction: "village",
    pool: "village",
    description: "タスクが70%完了すると、会議でインポスターを1人知る。",
    ability: { unlockTaskRate: 0.7, revealImpostor: 1 },
    victory: "村陣営の勝利条件。"
  },
  {
    id: "black_cat",
    name: "黒猫",
    faction: "impostor",
    pool: "village",
    subFaction: "collaborator",
    description: "タスク5個でインポスターを知る。ベント不可。ドア操作と擬態ができる。",
    ability: { revealAfterTasks: 5, vent: false, doorControl: true, disguise: true },
    victory: "インポスター陣営に協力する。"
  },
  {
    id: "madmate",
    name: "マッドメイト",
    faction: "impostor",
    pool: "village",
    subFaction: "collaborator",
    description: "タスク3個でインポスターを知る。ベント内で移動できない。",
    ability: { revealAfterTasks: 3, vent: true, moveInVent: false, hiddenFromImpostors: true },
    victory: "インポスター陣営に協力する。"
  },


  // ==========================================
  // インポスター陣営 17役職
  // ==========================================

  {
    id: "double_killer",
    name: "ダブルキラー",
    faction: "impostor",
    pool: "impostor",
    description: "通常キルとは別に、1試合に1度追加キルできる。",
    ability: { extraKills: 1 }
  },
  {
    id: "minimalist",
    name: "ミニマリスト",
    faction: "impostor",
    pool: "impostor",
    description: "サボタージュとドア操作ができない代わりにキル待ち時間が10秒短い。",
    ability: { sabotage: false, doors: false, cooldownReduction: 10 }
  },
  {
    id: "evil_guesser",
    name: "イビルゲッサー",
    faction: "impostor",
    pool: "impostor",
    description: "会議中に役職を推測し、正解なら相手を倒す。間違えると自分が倒される。",
    ability: { meetingGuess: true, wrongGuess: "self_death" }
  },
  {
    id: "evil_seer",
    name: "イビルシーア",
    faction: "impostor",
    pool: "impostor",
    description: "誰かがキルされたタイミングを知る。",
    ability: { detectKill: true }
  },
  {
    id: "samurai",
    name: "侍",
    faction: "impostor",
    pool: "impostor",
    description: "1試合に1度、周囲を攻撃する。使用後1秒間その場に留まる。",
    ability: { uses: 1, areaAttack: true, stopAfterUse: 1, sabotage: false }
  },
  {
    id: "penguin",
    name: "ペンギン",
    faction: "impostor",
    pool: "impostor",
    description: "近くの相手を運んでキルする。運搬中に会議が始まると相手は死亡する。",
    ability: { carryToKill: true, meetingKillsCarried: true }
  },
  {
    id: "rocket",
    name: "ロケット",
    faction: "impostor",
    pool: "impostor",
    description: "近くの相手をつかんで打ち上げる。会議でつかみは解除される。",
    ability: { grabPlayers: true, unlimitedTargets: true, meetingRelease: true }
  },
  {
    id: "cat_pumpkin",
    name: "猫かぼちゃ",
    faction: "impostor",
    pool: "impostor",
    description: "投票で追放された時、ランダムな相手を道連れにする。",
    ability: { trigger: "on_vote_exile", randomDrag: true }
  },
  {
    id: "owl",
    name: "フクロウ",
    faction: "impostor",
    pool: "impostor",
    description: "夜行性と同じ視界変化を持つインポスター。",
    ability: { visionRule: "reverse_blackout" }
  },
  {
    id: "berserker",
    name: "バーサーカ",
    faction: "impostor",
    pool: "impostor",
    description: "暴走中は速度が10%上がり、キル待ち時間が5秒になる。",
    ability: { speedMultiplier: 1.1, killCooldown: 5, killsToHideName: 3 }
  },
  {
    id: "cleaner",
    name: "クリーナー",
    faction: "impostor",
    pool: "impostor",
    description: "自分が倒した相手の死体を消せる。",
    ability: { cleanOwnBodies: true }
  },
  {
    id: "finder",
    name: "ファインダー",
    faction: "impostor",
    pool: "impostor",
    description: "1人キルすると黒猫とマッドメイトの正体が分かる。",
    ability: { revealCollaboratorsAfterKill: true }
  },
  {
    id: "bounty_hunter",
    name: "バウンティハンター",
    faction: "impostor",
    pool: "impostor",
    description: "30秒ごとに標的が変わり、標的を倒すとキル待ち時間が10秒になる。",
    ability: { targetChangeSeconds: 30, targetKillCooldown: 10 }
  },
  {
    id: "side_killer",
    name: "サイドキラー",
    faction: "impostor",
    pool: "impostor",
    description: "1試合に1度サイドキックを作れる。本人死亡後にサイドキックがキルできる。",
    ability: { createSidekick: 1, sidekickKillsAfterOwnerDeath: true }
  },
  {
    id: "boxer",
    name: "ボクサー",
    faction: "impostor",
    pool: "impostor",
    description: "サンドバッグを10回殴ると、待ち時間0秒のキルボタンを2個得る。",
    ability: { punchesRequired: 10, bonusKills: 2, vent: false }
  },
  {
    id: "gimlet",
    name: "ギムレット",
    faction: "impostor",
    pool: "impostor",
    description: "向いている方向へ直進するドリル突進を使える。ベント不可。",
    ability: { drillDash: true, vent: false }
  },
  {
    id: "sacrifice",
    name: "代償",
    faction: "impostor",
    pool: "impostor",
    description: "キル待ち時間20秒。キル時に40%で自分も倒される。",
    ability: { killCooldown: 20, selfDeathChance: 0.4, sabotageRepair: false }
  },


  // ==========================================
  // 第三陣営 19役職
  // ==========================================

  {
    id: "spelunker",
    name: "スペランカー",
    faction: "third",
    pool: "third",
    description: "最後まで生存すると勝利。ベントやドアで20%の確率で自分が倒される。",
    ability: { surviveToEnd: true, hazardChance: 0.2, sabotageRepair: false },
    takeoverPriority: 5
  },
  {
    id: "tuna",
    name: "マグロ",
    faction: "third",
    pool: "third",
    description: "最初のターン以外で4秒間停止すると自分が倒される。最後まで生存で勝利。",
    ability: { stillSeconds: 4, surviveToEnd: true },
    takeoverPriority: 4
  },
  {
    id: "scarlet",
    name: "スカーレット",
    faction: "third",
    pool: "third",
    description: "本命1人とキープ2人を選ぶ。本命の勝利に便乗できる。",
    ability: { mainTarget: 1, keepers: 2, forcedVote: 1, mutualDeath: true, cannotBeOvertaken: true }
  },
  {
    id: "fox",
    name: "妖狐",
    faction: "third",
    pool: "third",
    description: "最後まで生存、またはゲージ4以上で他陣営の勝利時に乗っ取り勝利。",
    ability: { gaugeMax: 5, gaugeDecaySeconds: 10, vent: true, sabotageRepair: false },
    takeoverPriority: 2
  },
  {
    id: "seed",
    name: "シード",
    faction: "third",
    pool: "third",
    description: "近くの相手を指定し、その相手が勝利した時に共生勝利する。",
    ability: { maxSelections: 2, reselectionSeconds: 70 }
  },
  {
    id: "teruteru",
    name: "てるてる",
    faction: "third",
    pool: "third",
    description: "タスクを3個終えて投票追放されると単独勝利。",
    ability: { tasksRequired: 3, winOnVoteExile: true, cannotBeOvertaken: true }
  },
  {
    id: "onmyoji",
    name: "陰陽師",
    faction: "third",
    pool: "third",
    description: "残り人数に数えない。タスク5個完了後、他陣営の勝利条件を乗っ取る。",
    ability: { tasksRequired: 5, excludedFromAliveCount: true, sabotageRepair: false },
    takeoverPriority: 3
  },
  {
    id: "god",
    name: "神",
    faction: "third",
    pool: "third",
    description: "最後まで生存すると勝利。全員の役職を知る。",
    ability: { seeAllRoles: true, surviveToEnd: true, sabotageRepair: false },
    takeoverPriority: 1
  },
  {
    id: "vulture",
    name: "ヴァルチャー",
    faction: "third",
    pool: "third",
    description: "死体を2つ食べると勝利する。死体の方向が分かる。",
    ability: { bodiesRequired: 2, bodyArrow: true, cannotBeOvertaken: true }
  },
  {
    id: "forgetter",
    name: "忘却者",
    faction: "third",
    pool: "third",
    description: "死体を通報すると、その死体の役職に変化し勝利条件も引き継ぐ。",
    ability: { transformOnReport: true, inheritVictory: true }
  },
  {
    id: "step_finder",
    name: "ステファインダー",
    faction: "third",
    pool: "third",
    description: "1度キルを使うと村陣営からインポスター陣営へ変化する。",
    ability: { killUses: 1, factionChangesOnKill: true, coexistWin: true }
  },
  {
    id: "citrus",
    name: "シトラス",
    faction: "third",
    pool: "third",
    description: "感染を広げ、生存者全員を感染させると勝利。本人死亡で感染解除。",
    ability: { infectionCooldown: 25, winWhenAllInfected: true, infectionClearsOnDeath: true }
  },
  {
    id: "opportunist",
    name: "オポチュニスト",
    faction: "third",
    pool: "third",
    description: "第三陣営以外の陣営が勝利した時、生存していれば共に勝利する。",
    ability: { coexistWithNonThird: true }
  },
  {
    id: "jekyll_hyde",
    name: "ジキルとハイド",
    faction: "third",
    pool: "third",
    description: "会議ごとにジキルとハイドが切り替わる。ハイド固定時は70秒以内にキルが必要。",
    ability: { switchOnMeeting: true, hydeKillLimitSeconds: 70, takeover: true },
    takeoverPriority: 6
  },
  {
    id: "schrodinger_cat",
    name: "シュレディンガーの猫",
    faction: "third",
    pool: "third",
    description: "キルされた時、キルした相手の陣営へ変化する。",
    ability: { changeFactionOnDeath: true }
  },
  {
    id: "plague",
    name: "プレイグ",
    faction: "third",
    pool: "third",
    description: "感染を広げ、生存者の80%が感染すると自分と最初の感染者にキル能力が付く。",
    ability: { infectionStaySeconds: 8, infectionRate: 0.8, killCooldown: 10 }
  },
  {
    id: "black_hat_hacker",
    name: "ブラックハットハッカー",
    faction: "third",
    pool: "third",
    description: "感染源を設定し、生存者全員の感染率が100%になると勝利する。",
    ability: { winInfectionRate: 1, teleportPauseSeconds: 10, canSeeInfection: true }
  },
  {
    id: "sloth",
    name: "ナマケモノ",
    faction: "third",
    pool: "third",
    description: "最初の会議までに死亡者がいれば勝利。いなければ40秒停止後、次の会議を生存する。",
    ability: { stillSeconds: 40, cannotVote: true },
    takeoverPriority: 7
  },
  {
    id: "chicken",
    name: "チキン",
    faction: "third",
    pool: "third",
    description: "村陣営の勝利だけを乗っ取れる。ベントやドア付近で60%の危険判定。",
    ability: { villageTakeoverOnly: true, hazardChance: 0.6, sabotageRepair: false },
    takeoverPriority: 8
  },


  // ==========================================
  // ジャッカル陣営 3役職
  // 第三陣営の人数枠に含まれる
  // ==========================================

  {
    id: "jackal",
    name: "ジャッカル",
    faction: "third",
    pool: "third",
    subFaction: "jackal",
    description: "キル可能。1度サイドキックを作れる。ベントを使用できる。",
    ability: { canKill: true, createSidekick: 1, vent: true, sidekickInheritsKillAfterOwnerDeath: true }
  },
  {
    id: "jackal_friends",
    name: "ジャッカルフレンズ",
    faction: "third",
    pool: "third",
    subFaction: "jackal",
    description: "ジャッカル陣営が存在する場合、そのメンバーを知る。",
    ability: { recognizeJackalFaction: true }
  },
  {
    id: "wave_cannon_jackal",
    name: "波動砲ジャッカル",
    faction: "third",
    pool: "third",
    subFaction: "jackal",
    description: "向いている方向に波動砲を発射する。発射中は移動できない。",
    ability: { beamDuration: 3, beamLocksMovement: true, vent: true }
  }

];


// ==========================================
// 役職データの検査
// ==========================================

export function validateRoles() {
  const ids = new Set();
  const errors = [];

  for (const role of ROLES) {
    if (ids.has(role.id)) {
      errors.push("役職IDが重複しています: " + role.id);
    }
    ids.add(role.id);

    if (!["village", "impostor", "third"].includes(role.faction)) {
      errors.push("陣営設定が不正です: " + role.name);
    }

    if (!["village", "impostor", "third"].includes(role.pool)) {
      errors.push("抽選枠が不正です: " + role.name);
    }
  }

  const counts = {
    villagePool: ROLES.filter(r => r.pool === "village").length,
    impostorPool: ROLES.filter(r => r.pool === "impostor").length,
    thirdPool: ROLES.filter(r => r.pool === "third").length,
    total: ROLES.length
  };

  if (counts.villagePool !== 26) errors.push("村抽選枠は26役職ではありません。");
  if (counts.impostorPool !== 17) errors.push("インポスター抽選枠は17役職ではありません。");
  if (counts.thirdPool !== 22) errors.push("第三陣営抽選枠は22役職ではありません。");
  if (counts.total !== 65) errors.push("役職総数は65ではありません。");

  return { valid: errors.length === 0, errors, counts };
}

export function getRolesByPool(pool) {
  return ROLES.filter(role => role.pool === pool);
}

export function getRoleById(id) {
  return ROLES.find(role => role.id === id) ?? null;
}

export const FACTION_VICTORY_RULES = {
  village: {
    description: "インポスター陣営を全滅させる、または村陣営の全タスクを完了する。"
  },

  impostor: {
    description: "残り人数とインポスター陣営の人数が同じになり、キル可能な役職が他陣営に残っていない場合に勝利する。"
  },

  third: {
    description: "役職ごとに異なる個別勝利条件を判定する。"
  },

  jackal: {
    description: "インポスター陣営と同じ条件で勝利する。ジャッカル陣営は第三陣営の人数枠に含む。"
  }
};

export const TAKEOVER_PRIORITY = [
  "god",
  "fox",
  "onmyoji",
  "tuna",
  "spelunker",
  "jekyll_hyde",
  "sloth",
  "chicken"
];
