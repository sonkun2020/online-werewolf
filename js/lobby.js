
import { supabase } from "./supabase.js";
import { SmoothMovement } from "./smooth-movement.js";

let currentRoom = null;
let currentUser = null;
let roomChannel = null;
let lobbyMapChannel = null;
let mover = null;

const COLORS = [
  "#e74c3c",
  "#3498db",
  "#f1c40f",
  "#2ecc71",
  "#9b59b6",
  "#e67e22",
  "#ecf0f1",
  "#795548",
  "#ff69b4",
  "#00bcd4",
  "#8bc34a",
  "#607d8b",
  "#ff5722",
  "#cddc39",
  "#673ab7"
];

const OBSTACLES = [
  { x: 43, y: 31, width: 14, height: 27 },
  { x: 18, y: 61, width: 14, height: 9 },
  { x: 70, y: 19, width: 13, height: 10 }
];

function hashId(id) {
  let value = 0;

  for (const char of id) {
    value = (value * 31 + char.charCodeAt(0)) >>> 0;
  }

  return value;
}

function colorFor(id) {
  return COLORS[hashId(id) % COLORS.length];
}

function spawnFor(id) {
  const hash = hashId(id);

  const points = [
    { x: 12 + hash % 15, y: 84 },
    { x: 38 + hash % 20, y: 84 },
    { x: 72 + hash % 15, y: 84 },
    { x: 12 + hash % 15, y: 12 },
    { x: 76 + hash % 15, y: 84 }
  ];

  return points[hash % points.length];
}

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";

  for (let i = 0; i < 6; i++) {
    result += chars[
      Math.floor(Math.random() * chars.length)
    ];
  }

  return result;
}

export function getCurrentRoom() {
  return currentRoom;
}

export function setCurrentUser(user) {
  currentUser = user;
}

export async function createRoom(settings) {
  if (!currentUser) {
    throw new Error("ログインしていません。");
  }

  const roomCode = makeCode();

  const {
    data: room,
    error
  } = await supabase
    .from("rooms")
    .insert({
      room_code: roomCode,
      visibility: settings.visibility,
      status: "waiting",
      host_user_id: currentUser.id,
      map_name: settings.map,
      discussion_seconds: settings.discussionSeconds,
      max_players: 15
    })
    .select()
    .single();

  if (error) throw error;

  const {
    error: memberError
  } = await supabase
    .from("room_members")
    .insert({
      room_id: room.id,
      user_id: currentUser.id,
      display_name: settings.displayName,
      player_color: "green",
      outfit_id: "default",
      is_connected: true
    });

  if (memberError) {
    await supabase
      .from("rooms")
      .delete()
      .eq("id", room.id);

    throw memberError;
  }

  currentRoom = room;

  return room;
}

export async function getOpenRooms() {
  const {
    data,
    error
  } = await supabase
    .from("rooms")
    .select(
      "id,room_code,map_name,discussion_seconds,created_at,max_players"
    )
    .eq("visibility", "open")
    .eq("status", "waiting")
    .order("created_at", { ascending: false });

  if (error) throw error;

  const rooms = [];

  for (const room of data ?? []) {
    const {
      count,
      error: countError
    } = await supabase
      .from("room_members")
      .select("id", {
        count: "exact",
        head: true
      })
      .eq("room_id", room.id)
      .is("left_at", null);

    if (countError) throw countError;

    const activeCount = count ?? 0;

    if (
      activeCount > 0 &&
      activeCount < (room.max_players || 15)
    ) {
      rooms.push({
        ...room,
        active_count: activeCount
      });
    }
  }

  return rooms;
}

export async function joinRoomByCode(code, displayName) {
  if (!currentUser) {
    throw new Error("ログインしていません。");
  }

  const {
    data,
    error
  } = await supabase.rpc("join_room_by_code", {
    p_room_code: code.trim().toUpperCase(),
    p_display_name: displayName
  });

  if (error) throw error;

  const room = Array.isArray(data) ? data[0] : data;

  if (!room) {
    throw new Error("部屋が見つからないか、参加できません。");
  }

  currentRoom = room;

  return room;
}

export async function joinOpenRoom(roomId, displayName) {
  const {
    data: room,
    error
  } = await supabase
    .from("rooms")
    .select("room_code")
    .eq("id", roomId)
    .eq("visibility", "open")
    .eq("status", "waiting")
    .maybeSingle();

  if (error) throw error;

  if (!room) {
    throw new Error("部屋が見つかりません。");
  }

  return joinRoomByCode(room.room_code, displayName);
}

export async function getRoomMembers() {
  if (!currentRoom) return [];

  const {
    data,
    error
  } = await supabase.rpc(
    "get_room_members_for_client",
    {
      p_room_id: currentRoom.id
    }
  );

  if (error) throw error;

  return data ?? [];
}

export async function leaveRoom() {
  if (!currentRoom || !currentUser) return;

  const roomId = currentRoom.id;

  await stopLobbyMap();
  stopRoomUpdates();

  const {
    error
  } = await supabase
    .from("room_members")
    .update({
      left_at: new Date().toISOString(),
      is_connected: false
    })
    .eq("room_id", roomId)
    .eq("user_id", currentUser.id)
    .is("left_at", null);

  if (error) throw error;

  currentRoom = null;
}

export async function deleteCurrentRoom() {
  if (!currentRoom || !currentUser) {
    throw new Error("部屋情報がありません。");
  }

  const roomId = currentRoom.id;

  const {
    error
  } = await supabase
    .from("rooms")
    .delete()
    .eq("id", roomId)
    .eq("host_user_id", currentUser.id);

  if (error) throw error;

  currentRoom = null;
}

export function startRoomUpdates(onUpdate) {
  if (!currentRoom) return;

  stopRoomUpdates();

  roomChannel = supabase
    .channel("room-watch-" + currentRoom.id)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_members",
        filter: "room_id=eq." + currentRoom.id
      },
      payload => {
        onUpdate({
          ...payload,
          table: "room_members"
        });
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "rooms",
        filter: "id=eq." + currentRoom.id
      },
      payload => {
        onUpdate({
          ...payload,
          table: "rooms"
        });
      }
    )
    .subscribe(status => {
      if (status === "CHANNEL_ERROR") {
        console.error(
          "ロビー更新チャンネルに接続できません。"
        );
      }
    });
}

export function stopRoomUpdates() {
  if (roomChannel) {
    supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
}

export async function startLobbyMap(
  room,
  user,
  displayName
) {
  await stopLobbyMap();

  currentRoom = room;
  currentUser = user;

  const start = spawnFor(user.id);

  lobbyMapChannel = supabase.channel(
    "lobby-map-" + room.id,
    {
      config: {
        broadcast: {
          self: false
        }
      }
    }
  );

  lobbyMapChannel.on(
    "broadcast",
    { event: "position" },
    ({ payload }) => {
      mover?.updateRemote(payload);
    }
  );

  lobbyMapChannel.on(
    "broadcast",
    { event: "left" },
    ({ payload }) => {
      if (payload?.user_id) {
        mover?.removeRemote(payload.user_id);
      }
    }
  );

  await new Promise((resolve, reject) => {
    lobbyMapChannel.subscribe(status => {
      if (status === "SUBSCRIBED") {
        resolve();
      }

      if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT"
      ) {
        reject(
          new Error(
            "ロビーマップの同期に失敗しました。Realtime設定を確認してください。"
          )
        );
      }
    });
  });

  mover = new SmoothMovement({
    layerId: "lobby-player-layer",
    scopeId: "waiting-screen",

    tokenPrefix: "lobby-player-",
    tokenClass: "lobby-player-token",
    bodyClass: "lobby-player-body",
    nameClass: "lobby-player-name",

    buttonSelector: ".lobby-direction",
    directionAttribute: "lobbyDirection",

    user,
    displayName,

    x: start.x,
    y: start.y,

    speed: 24,
    radius: 1.7,
    obstacles: OBSTACLES,

    onSend: async payload => {
      if (!lobbyMapChannel) return;

      const {
        error
      } = await lobbyMapChannel.send({
        type: "broadcast",
        event: "position",
        payload: {
          ...payload,
          color: colorFor(user.id)
        }
      });

      if (error) {
        console.warn(
          "位置送信失敗:",
          error.message
        );
      }
    }
  });

  mover.start();

  // すでに参加している人を表示する
  const members = await getRoomMembers();

  for (const member of members) {
    if (member.user_id === user.id) continue;

    const point = spawnFor(member.user_id);

    mover.updateRemote({
      user_id: member.user_id,
      display_name: member.display_name,
      x: point.x,
      y: point.y,
      color: colorFor(member.user_id),
      facing: "right"
    });
  }

  await mover.sendNow();
}

export async function stopLobbyMap() {
  if (mover) {
    mover.stop();
    mover = null;
  }

  if (lobbyMapChannel) {
    if (currentUser) {
      await lobbyMapChannel.send({
        type: "broadcast",
        event: "left",
        payload: {
          user_id: currentUser.id
        }
      });
    }

    await supabase.removeChannel(lobbyMapChannel);
    lobbyMapChannel = null;
  }
}
