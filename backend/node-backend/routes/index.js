/**
 * Route registry and default dependencies for server.js.
 */
const { getServiceClient } = require("../lib/supabase");
const { createSupabaseStore } = require("../lib/store-supabase");
const { authenticate } = require("../lib/auth");
const { createExecutorClient } = require("../lib/executor-client");
const { generateGrokJson } = require("../ai/grok");

const allRoutes = [
  ...require("./quizzes").routes,
  ...require("./challenges").routes,
  ...require("./ai").routes,
  ...require("./circuit-io").routes,
  ...require("./run").routes,
  ...require("./classes").routes,
  ...require("./progress").routes,
];

/** @returns {import("../lib/types").Deps} */
function defaultDeps() {
  const supabase = getServiceClient();
  return {
    supabase,
    store: supabase ? createSupabaseStore(supabase) : null,
    authenticate,
    executor: createExecutorClient(process.env),
    generateJson: generateGrokJson,
  };
}

module.exports = { allRoutes, defaultDeps };
