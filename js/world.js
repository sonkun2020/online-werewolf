
import { GAME_CONFIG } from "./game-config.js";

/*
 * マップの座標は0～100の割合。
 * x = 左からの位置
 * y = 上からの位置
 *
 * obstacle = 通行できない範囲
 * task = タスクの場所
 * vent = ベントの場所
 * repair = サボタージュ修理場所
 */

export const MAPS = {

  polus: {
    id: "polus",
    name: "POLUS",

    rooms: [
      { name: "DROP SHIP", x: 5, y: 5, w: 20, h: 18 },
      { name: "STORAGE", x: 35, y: 5, w: 20, h: 20 },
      { name: "OFFICE", x: 65, y: 5, w: 25, h: 20 },
      { name: "LABORATORY", x: 5, y: 38, w: 25, h: 25 },
      { name: "SPECIMEN", x: 68, y: 38, w: 25, h: 25 },
      { name: "COMMUNICATIONS", x: 5, y: 75, w: 20, h: 18 },
      { name: "ELECTRICAL", x: 38, y: 75, w: 20, h: 18 },
      { name: "O2", x: 72, y: 75, w: 20, h: 18 }
    ],

    obstacles: [
      { x: 27, y: 24, width: 10, height: 20 },
      { x: 56, y: 25, width: 10, height: 16 },
      { x: 30, y: 60, width: 12, height: 12 },
      { x: 60, y: 62, width: 10, height: 10 }
    ],

    tasks: [
      { id: "p_task_1", name: "配線", x: 14, y: 17, type: "short" },
      { id: "p_task_2", name: "データ送信", x: 43, y: 16, type: "long" },
      { id: "p_task_3", name: "管理室", x: 78, y: 17, type: "short" },
      { id: "p_task_4", name: "標本整理", x: 17, y: 50, type: "common" },
      { id: "p_task_5", name: "温度調整", x: 80, y: 50, type: "short" },
      { id: "p_task_6", name: "通信調整", x: 15, y: 84, type: "long" },
      { id: "p_task_7", name: "電力調整", x: 48, y: 84, type: "short" },
      { id: "p_task_8", name: "酸素調整", x: 82, y: 84, type: "common" }
    ],

    vents: [
      { id: "p_vent_1", x: 30, y: 17, links: ["p_vent_2"] },
      { id: "p_vent_2", x: 54, y: 48, links: ["p_vent_1", "p_vent_3"] },
      { id: "p_vent_3", x: 78, y: 83, links: ["p_vent_2"] }
    ],

    repairPoints: [
      { id: "p_repair_1", name: "電気設備", x: 48, y: 84 },
      { id: "p_repair_2", name: "通信設備", x: 15, y: 84 },
      { id: "p_repair_3", name: "酸素設備", x: 82, y: 84 }
    ]
  },


  airship: {
    id: "airship",
    name: "THE AIRSHIP",

    rooms: [
      { name: "COCKPIT", x: 5, y: 5, w: 22, h: 20 },
      { name: "VAULT", x: 38, y: 5, w: 22, h: 20 },
      { name: "RECORDS", x: 70, y: 5, w: 24, h: 20 },
      { name: "KITCHEN", x: 5, y: 39, w: 22, h: 20 },
      { name: "MAIN HALL", x: 38, y: 37, w: 24, h: 24 },
      { name: "SHOWERS", x: 70, y: 39, w: 24, h: 20 },
      { name: "CARGO", x: 5, y: 75, w: 22, h: 18 },
      { name: "ENGINE", x: 39, y: 75, w: 22, h: 18 },
      { name: "GAP ROOM", x: 70, y: 75, w: 24, h: 18 }
    ],

    obstacles: [
      { x: 29, y: 24, width: 8, height: 18 },
      { x: 62, y: 24, width: 8, height: 18 },
      { x: 28, y: 60, width: 10, height: 14 },
      { x: 62, y: 60, width: 9, height: 14 }
    ],

    tasks: [
      { id: "a_task_1", name: "操縦調整", x: 15, y: 17, type: "short" },
      { id: "a_task_2", name: "金庫作業", x: 49, y: 16, type: "long" },
      { id: "a_task_3", name: "記録整理", x: 82, y: 17, type: "common" },
      { id: "a_task_4", name: "キッチン作業", x: 15, y: 50, type: "short" },
      { id: "a_task_5", name: "メインホール", x: 50, y: 50, type: "common" },
      { id: "a_task_6", name: "シャワー室", x: 82, y: 50, type: "short" },
      { id: "a_task_7", name: "貨物室", x: 15, y: 84, type: "long" },
      { id: "a_task_8", name: "エンジン", x: 50, y: 84, type: "short" },
      { id: "a_task_9", name: "ギャップルーム", x: 82, y: 84, type: "short" }
    ],

    vents: [
      { id: "a_vent_1", x: 31, y: 17, links: ["a_vent_2"] },
      { id: "a_vent_2", x: 51, y: 32, links: ["a_vent_1", "a_vent_3"] },
      { id: "a_vent_3", x: 79, y: 50, links: ["a_vent_2", "a_vent_4"] },
      { id: "a_vent_4", x: 51, y: 84, links: ["a_vent_3"] }
    ],

    repairPoints: [
      { id: "a_repair_1", name: "操縦室設備", x: 15, y: 17 },
      { id: "a_repair_2", name: "電気設備", x: 50, y: 84 },
      { id: "a_repair_3", name: "通信設備", x: 82, y: 17 }
    ]
  }
};


export function getMap(mapName) {
  return MAPS[mapName] ?? MAPS.polus;
}


export function getDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}


export function canMoveTo(x, y, mapName, radius = GAME_CONFIG.PLAYER_RADIUS) {
  const map = getMap(mapName);

  if (x < 2 || x > 98 || y < 5 || y > 95) {
    return false;
  }

  for (const o of map.obstacles) {
    const cx = Math.max(o.x, Math.min(x, o.x + o.width));
    const cy = Math.max(o.y, Math.min(y, o.y + o.height));

    if ((x - cx) ** 2 + (y - cy) ** 2 < radius ** 2) {
      return false;
    }
  }

  return true;
}


export function renderWorldMap(container, mapName) {
  const map = getMap(mapName);
  container.replaceChildren();

  container.style.position = "relative";
  container.style.overflow = "hidden";

  const label = document.createElement("div");
  label.className = "lobby-map-label";
  label.textContent = map.name;
  container.append(label);

  for (const room of map.rooms) {
    const el = document.createElement("div");
    el.className = "lobby-map-room";
    el.textContent = room.name;
    Object.assign(el.style, {
      left: room.x + "%",
      top: room.y + "%",
      width: room.w + "%",
      height: room.h + "%"
    });
    container.append(el);
  }

  for (const obstacle of map.obstacles) {
    const el = document.createElement("div");
    el.className = "lobby-obstacle";
    Object.assign(el.style, {
      left: obstacle.x + "%",
      top: obstacle.y + "%",
      width: obstacle.width + "%",
      height: obstacle.height + "%"
    });
    container.append(el);
  }

  for (const task of map.tasks) {
    const el = document.createElement("div");
    el.className = "world-marker world-task";
    el.textContent = "T";
    el.title = "タスク：" + task.name;
    Object.assign(el.style, {
      position: "absolute",
      left: task.x + "%",
      top: task.y + "%",
      transform: "translate(-50%, -50%)",
      zIndex: "3",
      width: "18px",
      height: "18px",
      borderRadius: "50%",
      background: "#eab308",
      color: "#111827",
      fontSize: "11px",
      fontWeight: "bold",
      textAlign: "center",
      lineHeight: "18px",
      border: "1px solid #fff"
    });
    container.append(el);
  }

  for (const vent of map.vents) {
    const el = document.createElement("div");
    el.className = "world-marker world-vent";
    el.textContent = "V";
    el.title = "ベント";
    Object.assign(el.style, {
      position: "absolute",
      left: vent.x + "%",
      top: vent.y + "%",
      transform: "translate(-50%, -50%)",
      zIndex: "3",
      width: "17px",
      height: "17px",
      borderRadius: "4px",
      background: "#64748b",
      color: "white",
      fontSize: "10px",
      fontWeight: "bold",
      textAlign: "center",
      lineHeight: "17px",
      border: "1px solid #fff"
    });
    container.append(el);
  }

  const playerLayer = document.createElement("div");
  playerLayer.id = "lobby-player-layer";
  playerLayer.style.position = "absolute";
  playerLayer.style.inset = "0";
  playerLayer.style.zIndex = "5";
  playerLayer.style.pointerEvents = "none";
  container.append(playerLayer);

  return map;
}


// ローカルテスト用の状態
export function createWorldTestState() {
  return {
    completedTasks: [],
    activeSabotage: null,
    sabotageStartedAt: null
  };
}


export function performWorldTestAction(action, position, mapName, state) {
  const map = getMap(mapName);

  if (action === "task") {
    const remaining = map.tasks
      .filter(task => !state.completedTasks.includes(task.id))
      .map(task => ({ ...task, distance: getDistance(position, task) }))
      .filter(task => task.distance <= GAME_CONFIG.INTERACT_RANGE)
      .sort((a, b) => a.distance - b.distance);

    if (!remaining.length) {
      return { state, message: "近くに未完了のタスクがありません。" };
    }

    const target = remaining[0];
    state.completedTasks.push(target.id);

    return {
      state,
      message: `「${target.name}」をテスト完了しました。 (${state.completedTasks.length}/${map.tasks.length})`
    };
  }

  if (action === "vent") {
    const nearby = map.vents
      .map(vent => ({ ...vent, distance: getDistance(position, vent) }))
      .filter(vent => vent.distance <= GAME_CONFIG.VENT_RANGE)
      .sort((a, b) => a.distance - b.distance);

    if (!nearby.length) {
      return { state, message: "ベントの近くまで移動してください。" };
    }

    const current = nearby[0];
    const destinationId = current.links[0];
    const destination = map.vents.find(v => v.id === destinationId);

    if (!destination) {
      return { state, message: "移動先のベントが設定されていません。" };
    }

    return {
      state,
      teleport: { x: destination.x, y: destination.y },
      message: `ベントで移動しました。移動先：${destination.id}`
    };
  }

  if (action === "sabotage") {
    if (state.activeSabotage) {
      const repair = map.repairPoints
        .map(point => ({ ...point, distance: getDistance(position, point) }))
        .filter(point => point.distance <= GAME_CONFIG.INTERACT_RANGE)
        .sort((a, b) => a.distance - b.distance)[0];

      if (!repair) {
        return { state, message: "修理設備の近くまで移動してください。" };
      }

      const fixed = state.activeSabotage;
      state.activeSabotage = null;
      state.sabotageStartedAt = null;

      return { state, message: `${fixed}を修理しました。` };
    }

    const types = ["停電", "通信妨害", "酸素異常"];
    state.activeSabotage = types[Math.floor(Math.random() * types.length)];
    state.sabotageStartedAt = Date.now();

    return {
      state,
      message: `テスト用サボタージュ「${state.activeSabotage}」を発生させました。`
    };
  }

  return { state, message: "操作を認識できませんでした。" };
}
