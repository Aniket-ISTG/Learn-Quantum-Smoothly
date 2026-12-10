const { createClient } = require("@supabase/supabase-js");

let cached = null;
let cachedKey = "";

/**
 * One service-role client, built from env at call time. Null when either var is missing.
 * The key is never logged.
 */
function getServiceClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const id = `${url}\n${key}`;
  if (cached && cachedKey === id) return cached;
  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  cachedKey = id;
  return cached;
}

module.exports = { getServiceClient };
