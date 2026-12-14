

import { supabase, getAccessToken } from "./supabase.js";

export async function startGame(roomId) {
  const token = await getAccessToken();

  if (!token) {
    throw new Error("ログイン情報がありません。");
  }

  const { data, error } = await supabase.functions.invoke(
    "game-start",
    {
      body: {
        room_id: roomId
      },
      headers: {
        Authorization: "Bearer " + token
      }
    }
  );

  if (error) {
    throw new Error(
      "ゲーム開始に失敗しました: " + error.message
    );
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data;
}

export function showGameScreen(room) {
  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("lobby-screen").classList.add("hidden");
  document.getElementById("waiting-screen").classList.add("hidden");
  document.getElementById("game-screen").classList.remove("hidden");

  document.getElementById("game-status").textContent =
    "ゲームが開始されました。";

  document.getElementById("game-map").textContent =
    "マップ：" + (room.map_name ?? "未設定");

  document.getElementById("game-role").textContent =
    "役職：ゲームデータ取得待ち";
}
