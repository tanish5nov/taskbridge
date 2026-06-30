import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioRpcClient } from './lib/mcp-client.js';
import { createCapabilityFailureMessage, formatToolResultText } from './lib/tools.js';
import { routeQuery } from './lib/router.js';

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectory = resolve(currentFilePath, '..');
const publicDirectory = join(currentDirectory, 'public');

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '127.0.0.1';
const ollamaBaseUrl = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const ollamaModel = process.env.OLLAMA_MODEL || 'qwen2.5:1.5b';

const mcpClient = new StdioRpcClient('node', [join(currentDirectory, 'mcp-server.js')], {
  cwd: currentDirectory,
  onStderr: (chunk) => {
    process.stderr.write(chunk);
  },
});

let startupError = null;

async function boot() {
  try {
    await mcpClient.connect();
  } catch (error) {
    startupError = error;
    process.stderr.write(`Failed to start MCP client: ${error.message}\n`);
  }
}

await boot();

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function sendText(response, statusCode, body, contentType = 'text/plain; charset=utf-8') {
  response.writeHead(statusCode, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

async function readRequestBody(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString('utf8');
  return body ? JSON.parse(body) : {};
}

function resolveStaticFile(requestPath) {
  const safePath = requestPath === '/' ? '/index.html' : requestPath;
  const normalizedPath = safePath.split('?')[0];
  const filePath = join(publicDirectory, normalizedPath);
  if (!filePath.startsWith(publicDirectory)) {
    return null;
  }
  return filePath;
}

async function serveStatic(request, response) {
  const filePath = resolveStaticFile(new URL(request.url, 'http://localhost').pathname);
  if (!filePath) {
    sendText(response, 403, 'Forbidden');
    return;
  }

  try {
    const fileContents = await readFile(filePath);
    const contentType = mimeTypes[extname(filePath)] || 'application/octet-stream';
    response.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    });
    response.end(fileContents);
  } catch {
    sendText(response, 404, 'Not Found');
  }
}

async function handleQuery(request, response) {
  if (startupError) {
    sendJson(response, 503, {
      error: `MCP startup failed: ${startupError.message}`,
    });
    return;
  }

  let payload;
  try {
    payload = await readRequestBody(request);
  } catch {
    sendJson(response, 400, {
      error: 'Request body must be valid JSON.',
    });
    return;
  }

  const query = String(payload.query || '').trim();
  if (!query) {
    sendJson(response, 400, {
      error: 'The query field is required.',
    });
    return;
  }

  const startedAt = performance.now();
  const allTools = await mcpClient.listTools();
  const toolMap = new Map(allTools.map((tool) => [tool.name, tool]));
  const routingStartedAt = performance.now();
  const route = await routeQuery({
    query,
    tools: allTools,
    ollamaBaseUrl,
    ollamaModel,
  });
  const routingMs = Math.round(performance.now() - routingStartedAt);

  let answer = route.answer || '';
  let toolResultText = '';
  let toolResultRaw = null;
  let toolCallError = null;

  if (route.decision === 'tool_call') {
    if (!toolMap.has(route.toolName)) {
      answer = createCapabilityFailureMessage();
      toolCallError = `The router selected an unknown tool: ${route.toolName}`;
      route.decision = 'cannot_do';
      route.toolName = null;
    } else {
      const toolStart = performance.now();
      try {
        toolResultRaw = await mcpClient.callTool(route.toolName, route.arguments);
        toolResultText = formatToolResultText(route.toolName, toolResultRaw);
        answer = toolResultText;
      } catch (error) {
        toolCallError = error.message;
        answer = `${createCapabilityFailureMessage()} Tool execution failed: ${error.message}`;
      }
      route.toolMs = Math.round(performance.now() - toolStart);
    }
  } else if (route.decision === 'cannot_do') {
    answer = route.answer || createCapabilityFailureMessage();
  }

  const totalMs = Math.round(performance.now() - startedAt);

  sendJson(response, 200, {
    query,
    answer,
    decision: route.decision,
    toolName: route.toolName,
    toolArguments: route.arguments,
    candidateTools: route.candidateTools,
    toolResult: toolResultText,
    toolResultRaw,
    toolCallError,
    reason: route.reason,
    timings: {
      routingMs,
      totalMs,
      toolMs: route.toolMs ?? 0,
    },
    model: ollamaModel,
    ollamaBaseUrl,
    capabilityFailureMessage: createCapabilityFailureMessage(),
    rawRouterOutput: route.raw,
  });
}

const server = createServer(async (request, response) => {
  if (!request.url) {
    sendText(response, 400, 'Bad Request');
    return;
  }

  const url = new URL(request.url, 'http://localhost');

  if (request.method === 'GET' && url.pathname === '/api/health') {
    sendJson(response, 200, {
      ok: true,
      mcpReady: !startupError,
      model: ollamaModel,
      ollamaBaseUrl,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/query') {
    await handleQuery(request, response);
    return;
  }

  if (request.method === 'GET') {
    await serveStatic(request, response);
    return;
  }

  sendText(response, 405, 'Method Not Allowed');
});

server.on('error', (error) => {
  process.stderr.write(`HTTP server failed to start: ${error.message}\n`);
  process.exit(1);
});

server.listen(port, host, () => {
  process.stdout.write(`TaskBridge demo running at http://${host}:${port}\n`);
  process.stdout.write(`Using Ollama model ${ollamaModel} at ${ollamaBaseUrl}\n`);
});

process.on('SIGINT', async () => {
  await mcpClient.close();
  server.close(() => process.exit(0));
});

process.on('SIGTERM', async () => {
  await mcpClient.close();
  server.close(() => process.exit(0));
});
