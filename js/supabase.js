
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://cubmyeqyrdugdixfrlbj.supabase.co";
const SUPABASE_ANON_KEY =
  "sb_publishable_b81D0J3V-zMbngOPNWyljg_ulH40iYt";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

export async function loginAnonymously() {
  const {
    data: sessionData,
    error: sessionError
  } = await supabase.auth.getSession();

  if (sessionError) throw sessionError;

  if (sessionData.session) {
    return sessionData.session.user;
  }

  const {
    data,
    error
  } = await supabase.auth.signInAnonymously();

  if (error) throw error;

  return data.user;
}

export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();

  if (error) throw error;

  return data.user;
}

export async function getAccessToken() {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;

  return data.session?.access_token ?? null;
}
