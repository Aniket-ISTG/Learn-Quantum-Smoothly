/**
 * Route registry and default dependencies for server.js.
 */
const { getServiceClient } = require("../lib/supabase");
const { createSupabaseStore } = require("../lib/store-supabase");
const { createLearningStore } = require("../lib/stores/learning-supabase");
const { createCollabStore } = require("../lib/stores/collab-supabase");
const { authenticate } = require("../lib/auth");
const { createExecutorClient } = require("../lib/executor-client");
const { generateGrokJson, generateStructured } = require("../ai/grok");

const allRoutes = [
  ...require("./quizzes").routes,
  ...require("./challenges").routes,
  ...require("./ai").routes,
  ...require("./circuit-io").routes,
  ...require("./run").routes,
  ...require("./classes").routes,
  ...require("./progress").routes,
  ...require("./learning").routes,
  ...require("./companion").routes,
  ...require("./social").routes,
  ...require("./rooms").routes,
  ...require("./codegen").routes,
  ...require("./study-plan").routes,
];

/** @returns {import("../lib/types").Deps} */
function defaultDeps() {
  const supabase = getServiceClient();
  return {
    supabase,
    store: supabase
      ? Object.assign(createSupabaseStore(supabase), createLearningStore(supabase), createCollabStore(supabase))
      : null,
    authenticate,
    executor: createExecutorClient(process.env),
    generateJson: generateGrokJson,
    generateStructured,
  };
}

module.exports = { allRoutes, defaultDeps };
