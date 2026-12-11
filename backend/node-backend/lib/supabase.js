const { createClient } = require("@supabase/supabase-js");

const CLIENT_OPTIONS = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

let cached = null;
let cachedKey = "";
let cachedAuth = null;
let cachedAuthKey = "";

/**
 * One service-role client, built from env at call time. Null when either var is missing.
 * The key is never logged.
 */
function getServiceClient() {
  const url = process.env.SUPABASE_URL;
  // New Supabase secret key (sb_secret_...), or the legacy service_role JWT.
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const id = `${url}\n${key}`;
  if (cached && cachedKey === id) return cached;
  cached = createClient(url, key, CLIENT_OPTIONS);
  cachedKey = id;
  return cached;
}

/**
 * One anon-key client for verifying user JWTs with auth.getUser(token), built from env at
 * call time. Null when SUPABASE_URL or SUPABASE_ANON_KEY is missing. Never reads the service
 * key. The key is never logged.
 */
function getAuthClient() {
  const url = process.env.SUPABASE_URL;
  // New Supabase publishable key (sb_publishable_...), or the legacy anon JWT.
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const id = `${url}\n${key}`;
  if (cachedAuth && cachedAuthKey === id) return cachedAuth;
  cachedAuth = createClient(url, key, CLIENT_OPTIONS);
  cachedAuthKey = id;
  return cachedAuth;
}

module.exports = { getServiceClient, getAuthClient };
