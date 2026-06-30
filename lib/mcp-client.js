import { spawn } from 'node:child_process';

function createRpcError(message, code = -32603, data = undefined) {
  const error = new Error(message);
  error.code = code;
  error.data = data;
  return error;
}

export class StdioRpcClient {
  constructor(command, args, options = {}) {
    this.command = command;
    this.args = args;
    this.options = options;
    this.process = null;
    this.buffer = '';
    this.pending = new Map();
    this.nextId = 1;
    this.ready = false;
  }

  async connect() {
    if (this.process) {
      return;
    }

    this.process = spawn(this.command, this.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: this.options.cwd,
      env: this.options.env ?? process.env,
    });

    this.process.stdout.setEncoding('utf8');
    this.process.stderr.setEncoding('utf8');
    this.process.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let newlineIndex = this.buffer.indexOf('\n');
      while (newlineIndex >= 0) {
        const line = this.buffer.slice(0, newlineIndex).trim();
        this.buffer = this.buffer.slice(newlineIndex + 1);
        if (line) {
          this.handleMessage(line);
        }
        newlineIndex = this.buffer.indexOf('\n');
      }
    });

    this.process.on('exit', (code, signal) => {
      const reason = `MCP server exited with code ${code ?? 'null'} and signal ${signal ?? 'null'}.`;
      for (const [, pending] of this.pending) {
        pending.reject(createRpcError(reason));
      }
      this.pending.clear();
      this.process = null;
      this.ready = false;
    });

    this.process.stderr.on('data', (chunk) => {
      if (this.options.onStderr) {
        this.options.onStderr(String(chunk));
      }
    });

    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      clientInfo: {
        name: 'taskbridge-host',
        version: '1.0.0',
      },
      capabilities: {
        tools: {},
      },
    });

    this.ready = true;
  }

  async request(method, params = {}) {
    if (!this.process) {
      throw createRpcError('The MCP client is not connected.');
    }

    const id = this.nextId++;
    const payload = {
      jsonrpc: '2.0',
      id,
      method,
      params,
    };

    const pendingPromise = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });

    this.process.stdin.write(`${JSON.stringify(payload)}\n`);
    return pendingPromise;
  }

  handleMessage(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch (error) {
      throw createRpcError(`Invalid MCP response: ${error.message}`);
    }

    if (message.id === undefined || message.id === null) {
      return;
    }

    const pending = this.pending.get(message.id);
    if (!pending) {
      return;
    }

    this.pending.delete(message.id);

    if (message.error) {
      pending.reject(createRpcError(message.error.message || 'MCP request failed', message.error.code, message.error.data));
      return;
    }

    pending.resolve(message.result);
  }

  async initialize() {
    if (!this.process) {
      await this.connect();
    }
    return this.request('initialize', {
      protocolVersion: '2024-11-05',
      clientInfo: {
        name: 'taskbridge-host',
        version: '1.0.0',
      },
      capabilities: {
        tools: {},
      },
    });
  }

  async listTools() {
    const result = await this.request('tools/list', {});
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  async callTool(name, argumentsObject) {
    const result = await this.request('tools/call', {
      name,
      arguments: argumentsObject,
    });
    return result;
  }

  async close() {
    if (!this.process) {
      return;
    }
    this.process.kill();
    this.process = null;
    this.ready = false;
  }
}
