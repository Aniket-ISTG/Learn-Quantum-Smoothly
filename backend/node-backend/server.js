const fs = require("fs");
const path = require("path");
const http = require("http");
const { simulateCircuit } = require("./circuit");
const { createRouter } = require("./lib/router");
const { allRoutes, defaultDeps } = require("./routes");

// ========================================
// Load environment variables
// ========================================

const envPath = path.join(__dirname, ".env.local");

if (process.env.LQS_SKIP_ENV_FILE !== "1" && fs.existsSync(envPath)) {
  const parsed = fs.readFileSync(envPath, "utf8");

  for (const line of parsed.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (
      !trimmed ||
      trimmed.startsWith("#") ||
      !trimmed.includes("=")
    ) {
      continue;
    }

    const [key, ...rest] = trimmed.split("=");
    const value = rest.join("=").trim();

    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

// ========================================
// Execution service configuration
// ========================================

const EXECUTION_SERVICE_URL = (
  process.env.EXECUTION_SERVICE_URL || ""
).replace(/\/+$/, "");

const EXECUTION_TIMEOUT = 120000;

// ========================================
// Import AI modules
// ========================================

const {
  generalTutorPrompt,
  circuitAnalysisPrompt,
  circuitOptimizationPrompt,
  learningPathPrompt,
} = require("./ai/prompts.js");

const {
  generateGrokJson,
  streamGrokText,
} = require("./ai/grok.js");

const {
  validateCircuit,
} = require("./ai/circuit-analysis.js");

const {
  parseCircuitAnalysis,
  parseOptimization,
  parseLearningPath,
} = require("./ai/validation.js");

// ========================================
// Server configuration
// ========================================

const PORT = Number(process.env.PORT || 4000);
const FRONTEND_ORIGIN =
  process.env.FRONTEND_ORIGIN || "http://localhost:3000";

// ========================================
// CORS
// ========================================

function setCorsHeaders(res) {
  // Same origin rules as lib/http.js (FRONTEND_ORIGIN may be a comma-separated list).
  const cors = require("./lib/http").corsHeaders(res.req);
  res.setHeader("Access-Control-Allow-Origin", cors["Access-Control-Allow-Origin"]);
  res.setHeader("Vary", "Origin");

  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );

  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );
}

// ========================================
// Response helpers
// ========================================

function sendJson(res, statusCode, payload) {
  if (res.headersSent) {
    return;
  }

  setCorsHeaders(res);

  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });

  res.end(JSON.stringify(payload));
}

function sendStream(res, readableStream) {
  setCorsHeaders(res);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });

  const reader = readableStream.body?.getReader?.();

  if (!reader) {
    res.end();
    return;
  }

  async function pump() {
    try {
      const { value, done } = await reader.read();

      if (done) {
        res.end();
        return;
      }

      res.write(Buffer.from(value));

      await pump();
    } catch (error) {
      console.error("AI stream error:", error);

      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  pump();
}

// ========================================
// Read request body
// ========================================

async function readRequestBody(req) {
  let body = "";

  for await (const chunk of req) {
    body += chunk.toString();

    if (body.length > 1024 * 1024) {
      throw new Error("Request body is too large.");
    }
  }

  return body;
}

// ========================================
// AI Chat Handler
// ========================================

async function handleChat(req, res) {
  let body;

  try {
    body = await readRequestBody(req);
  } catch {
    return sendJson(res, 400, {
      error: "Unable to read request body.",
    });
  }

  let payload;

  try {
    payload = JSON.parse(body || "{}");
  } catch {
    return sendJson(res, 400, {
      error: "Invalid JSON request.",
    });
  }

  console.log("Chat request received");

  if (payload.context?.circuit || payload.context?.circuitJson) {
    console.log(
      "Chat request includes active quantum circuit context:",
      payload.context.circuitSummary || "Quirk circuit attached"
    );
  }

  if (
    !payload.context ||
    typeof payload.message !== "string" ||
    !payload.message.trim()
  ) {
    return sendJson(res, 400, {
      error: "A message and context are required.",
    });
  }

  const messages = [
    ...(Array.isArray(payload.messages)
      ? payload.messages
      : []),

    {
      role: "user",
      content: payload.message.slice(0, 4000),
    },
  ].slice(-12);

  try {
    const upstream = await streamGrokText(
      generalTutorPrompt(payload.context),
      messages
    );

    sendStream(res, upstream);
  } catch (error) {
    console.error("========== CHAT ERROR ==========");
    console.error(error);
    console.error("================================");

    return sendJson(res, 500, {
      error:
        error instanceof Error
          ? error.message
          : "Unable to contact the AI service.",
      retryable: true,
    });
  }
}

// ========================================
// Circuit Simulation Handler
// ========================================

async function handleSimulate(req, res) {
  let body;

  try {
    body = await readRequestBody(req);
  } catch {
    return sendJson(res, 400, {
      error: "Unable to read request body.",
      code: "INVALID_REQUEST",
    });
  }

  let payload;

  try {
    payload = JSON.parse(body);
  } catch {
    return sendJson(res, 400, {
      error: "Invalid JSON request.",
      code: "INVALID_JSON",
    });
  }

  const result = simulateCircuit(payload);

  return sendJson(res, result.status, result.body);
}

// ========================================
// Circuit Analysis Handler
// ========================================

async function handleAnalyze(req, res) {
  let body;

  try {
    body = await readRequestBody(req);
  } catch {
    return sendJson(res, 400, {
      error: "Unable to read request body.",
    });
  }

  let payload;

  try {
    payload = JSON.parse(body || "{}");
  } catch {
    return sendJson(res, 400, {
      error: "Invalid JSON request.",
    });
  }

  if (!payload.context || !payload.circuit) {
    return sendJson(res, 400, {
      error: "Circuit and context are required.",
    });
  }

  const deterministicIssues = validateCircuit(
    payload.circuit
  );

  const systemPrompt = circuitAnalysisPrompt(
    payload.context,
    JSON.stringify(
      deterministicIssues,
      null,
      2
    )
  );

  try {
    const result = await generateGrokJson(
      systemPrompt,
      JSON.stringify({
        circuit: payload.circuit,
        simulation: payload.simulation,
        note: payload.note ?? "",
      })
    );

    const parsed = parseCircuitAnalysis(
      result,
      deterministicIssues
    );

    return sendJson(res, 200, parsed);
  } catch (error) {
    console.error(
      "Circuit analysis error:",
      error
    );

    return sendJson(res, 500, {
      error:
        error instanceof Error
          ? error.message
          : "Unable to analyze the circuit.",
      retryable: true,
    });
  }
}

// ========================================
// Circuit Optimization Handler
// ========================================

async function handleOptimize(req, res) {
  let body;

  try {
    body = await readRequestBody(req);
  } catch {
    return sendJson(res, 400, {
      error: "Unable to read request body.",
    });
  }

  let payload;

  try {
    payload = JSON.parse(body || "{}");
  } catch {
    return sendJson(res, 400, {
      error: "Invalid JSON request.",
    });
  }

  if (!payload.context || !payload.circuit) {
    return sendJson(res, 400, {
      error: "Circuit and context are required.",
    });
  }

  try {
    const result = await generateGrokJson(
      circuitOptimizationPrompt(
        payload.context
      ),
      JSON.stringify({
        circuit: payload.circuit,
        note: payload.note ?? "",
      })
    );

    return sendJson(
      res,
      200,
      parseOptimization(result)
    );
  } catch (error) {
    console.error(
      "Circuit optimization error:",
      error
    );

    return sendJson(res, 500, {
      error:
        error instanceof Error
          ? error.message
          : "Unable to optimize the circuit.",
      retryable: true,
    });
  }
}

// ========================================
// Learning Path Handler
// ========================================

async function handleLearningPath(req, res) {
  let body;

  try {
    body = await readRequestBody(req);
  } catch {
    return sendJson(res, 400, {
      error: "Unable to read request body.",
    });
  }

  let payload;

  try {
    payload = JSON.parse(body || "{}");
  } catch {
    return sendJson(res, 400, {
      error: "Invalid JSON request.",
    });
  }

  if (!payload.context) {
    return sendJson(res, 400, {
      error: "Context is required.",
    });
  }

  try {
    const result = await generateGrokJson(
      learningPathPrompt(
        payload.context
      ),
      JSON.stringify({
        context: payload.context,
        note: payload.note ?? "",
      })
    );

    return sendJson(
      res,
      200,
      parseLearningPath(result)
    );
  } catch (error) {
    console.error(
      "Learning path error:",
      error
    );

    return sendJson(res, 500, {
      error:
        error instanceof Error
          ? error.message
          : "Unable to generate the learning path.",
      retryable: true,
    });
  }
}


// ========================================
// HTTP Server
// ========================================

const deps = defaultDeps();
const router = createRouter(allRoutes, deps);

const server =
  http.createServer(
    async (
      req,
      res
    ) => {
      try {
        setCorsHeaders(res);

        // ========================================
        // CORS preflight
        // ========================================

        if (
          req.method ===
          "OPTIONS"
        ) {
          res.writeHead(
            204
          );

          return res.end();
        }

        if (await router(req, res)) return;

        const url =
          new URL(
            req.url,
            `http://${
              req.headers.host ||
              "localhost"
            }`
          );

        // ========================================
        // Health check
        // ========================================

        if (
          url.pathname === "/health" &&
          req.method === "GET"
        ) {
          return sendJson(res, 200, {
            status: "ok",
            executionServiceConfigured:
              Boolean(EXECUTION_SERVICE_URL),
            dataConfigured: Boolean(deps.store),
          });
        }

        // ========================================
        // AI chat endpoint
        // ========================================

        if (
          url.pathname ===
            "/api/ai/chat" &&
          req.method ===
            "POST"
        ) {
          return await handleChat(
            req,
            res
          );
        }

        // ========================================
        // Circuit analysis endpoint
        // ========================================

        if (
          url.pathname ===
            "/api/ai/analyze-circuit" &&
          req.method ===
            "POST"
        ) {
          return await handleAnalyze(
            req,
            res
          );
        }

        // ========================================
        // Circuit optimization endpoint
        // ========================================

        if (
          url.pathname ===
            "/api/ai/optimize-circuit" &&
          req.method ===
            "POST"
        ) {
          return await handleOptimize(
            req,
            res
          );
        }

        // ========================================
        // Learning path endpoint
        // ========================================

        if (
          url.pathname ===
            "/api/ai/learning-path" &&
          req.method ===
            "POST"
        ) {
          return await handleLearningPath(
            req,
            res
          );
        }

        // ========================================
        // Circuit simulation endpoint
        // ========================================

        if (
          url.pathname ===
            "/api/circuit/simulate" &&
          req.method ===
            "POST"
        ) {
          return await handleSimulate(
            req,
            res
          );
        }

        // ========================================
        // Unknown route
        // ========================================

        return sendJson(
          res,
          404,
          {
            error:
              "Not found.",
          }
        );
      } catch (
        error
      ) {
        console.error(
          "Server error:",
          error
        );

        if (
          !res.headersSent
        ) {
          return sendJson(
            res,
            500,
            {
              error:
                "Internal server error.",
            }
          );
        }

        if (
          !res.writableEnded
        ) {
          res.end();
        }
      }
    }
  );

// ========================================
// Start server
// ========================================

server.listen(PORT, "0.0.0.0", () => {
  console.log(`AI backend running on port ${PORT}`);
});