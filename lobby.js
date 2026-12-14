

import { supabase } from "./supabase.js";

let currentRoom = null;
let currentUser = null;
let roomChannel = null;

function createRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";

  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }

  return code;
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

  const roomCode = createRoomCode();

  const { data: room, error: roomError } = await supabase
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

  if (roomError) {
    throw roomError;
  }

  const { error: memberError } = await supabase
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
  const { data, error } = await supabase
    .from("rooms")
    .select(`
      id,
      room_code,
      map_name,
      discussion_seconds,
      created_at,
      room_members(id)
    `)
    .eq("visibility", "open")
    .eq("status", "waiting")
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function joinRoomByCode(code, displayName) {
  if (!currentUser) {
    throw new Error("ログインしていません。");
  }

  const roomCode = code.trim().toUpperCase();

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("*")
    .eq("room_code", roomCode)
    .eq("status", "waiting")
    .maybeSingle();

  if (roomError) {
    throw roomError;
  }

  if (!room) {
    throw new Error("部屋が見つからないか、ゲームが開始されています。");
  }

  const { count, error: countError } = await supabase
    .from("room_members")
    .select("*", { count: "exact", head: true })
    .eq("room_id", room.id)
    .is("left_at", null);

  if (countError) {
    throw countError;
  }

  if ((count ?? 0) >= room.max_players) {
    throw new Error("この部屋は満員です。");
  }

  const { data: existing, error: existingError } = await supabase
    .from("room_members")
    .select("id")
    .eq("room_id", room.id)
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (existingError) {
    throw existingError;
  }

  if (existing) {
    const { error } = await supabase
      .from("room_members")
      .update({
        display_name: displayName,
        is_connected: true,
        left_at: null
      })
      .eq("id", existing.id);

    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("room_members")
      .insert({
        room_id: room.id,
        user_id: currentUser.id,
        display_name: displayName,
        player_color: "green",
        outfit_id: "default",
        is_connected: true
      });

    if (error) throw error;
  }

  currentRoom = room;
  return room;
}

export async function joinOpenRoom(roomId, displayName) {
  const { data: room, error } = await supabase
    .from("rooms")
    .select("room_code")
    .eq("id", roomId)
    .maybeSingle();

  if (error) throw error;
  if (!room) throw new Error("部屋が見つかりません。");

  return joinRoomByCode(room.room_code, displayName);
}

export async function leaveRoom() {
  if (!currentRoom || !currentUser) return;

  const { error } = await supabase
    .from("room_members")
    .update({
      left_at: new Date().toISOString(),
      is_connected: false
    })
    .eq("room_id", currentRoom.id)
    .eq("user_id", currentUser.id);

  if (error) throw error;

  stopRoomUpdates();
  currentRoom = null;
}

export async function getRoomMembers() {
  if (!currentRoom) return [];

  const { data, error } = await supabase
    .from("room_members")
    .select("*")
    .eq("room_id", currentRoom.id)
    .is("left_at", null)
    .order("joined_at", { ascending: true });

  if (error) throw error;

  return data ?? [];
}

export async function startRoomUpdates(onUpdate) {
  if (!currentRoom) return;

  stopRoomUpdates();

  roomChannel = supabase
    .channel("room-" + currentRoom.id)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_members",
        filter: "room_id=eq." + currentRoom.id
      },
      onUpdate
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "rooms",
        filter: "id=eq." + currentRoom.id
      },
      onUpdate
    )
    .subscribe();
}

export function stopRoomUpdates() {
  if (roomChannel) {
    supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
}
