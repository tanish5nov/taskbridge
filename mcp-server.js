import { toolDefinitions } from './lib/tools.js';

function createRpcError(message, code = -32603, data = undefined) {
  return {
    code,
    message,
    ...(data !== undefined ? { data } : {}),
  };
}

function toolResultText(text) {
  return {
    content: [
      {
        type: 'text',
        text: String(text),
      },
    ],
    isError: false,
  };
}

const toolMap = new Map(toolDefinitions.map((tool) => [tool.name, tool]));

async function handleRequest(method, params) {
  if (method === 'initialize') {
    return {
      protocolVersion: '2024-11-05',
      serverInfo: {
        name: 'taskbridge-mcp',
        version: '1.0.0',
      },
      capabilities: {
        tools: {},
      },
    };
  }

  if (method === 'tools/list') {
    return {
      tools: toolDefinitions.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    };
  }

  if (method === 'tools/call') {
    const name = String(params?.name || '').trim();
    const tool = toolMap.get(name);
    if (!tool) {
      throw createRpcError(`Unknown tool: ${name}`, -32602);
    }

    try {
      const result = await tool.handler(params?.arguments ?? {});
      return toolResultText(result);
    } catch (error) {
      throw createRpcError(error.message || 'Tool execution failed.', -32000);
    }
  }

  throw createRpcError(`Unsupported method: ${method}`, -32601);
}

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let newlineIndex = buffer.indexOf('\n');
  while (newlineIndex >= 0) {
    const line = buffer.slice(0, newlineIndex).trim();
    buffer = buffer.slice(newlineIndex + 1);
    if (line) {
      handleLine(line).catch((error) => {
        process.stderr.write(`${error.stack || error.message}\n`);
      });
    }
    newlineIndex = buffer.indexOf('\n');
  }
});

async function handleLine(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch (error) {
    writeMessage({
      jsonrpc: '2.0',
      id: null,
      error: createRpcError(`Invalid JSON request: ${error.message}`, -32700),
    });
    return;
  }

  if (!message || message.jsonrpc !== '2.0') {
    writeMessage({
      jsonrpc: '2.0',
      id: message?.id ?? null,
      error: createRpcError('Invalid JSON-RPC envelope.', -32600),
    });
    return;
  }

  if (message.method) {
    if (message.id === undefined || message.id === null) {
      return;
    }

    try {
      const result = await handleRequest(message.method, message.params ?? {});
      writeMessage({
        jsonrpc: '2.0',
        id: message.id,
        result,
      });
    } catch (error) {
      writeMessage({
        jsonrpc: '2.0',
        id: message.id,
        error: {
          code: error.code ?? -32603,
          message: error.message ?? 'MCP request failed.',
          ...(error.data !== undefined ? { data: error.data } : {}),
        },
      });
    }
    return;
  }

  writeMessage({
    jsonrpc: '2.0',
    id: message.id ?? null,
    error: createRpcError('Notification handling is not implemented.', -32601),
  });
}

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
