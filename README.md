# TaskBridge

This folder contains a small TaskBridge demo built with `HTML + CSS + JS + MCP + Ollama`.

It accepts a natural-language query, routes it to an MCP tool when a tool can handle it, answers directly with the model when no tool is needed, and returns a clear capability failure message when neither path applies.

How it works:
- A browser UI sends the query to a local Node host.
- The host asks a small Ollama Qwen model to decide between `tool_call`, `llm_answer`, and `cannot_do`.
- If a tool is needed, the host calls a local stdio MCP server and returns the tool result.

Token usage is kept low by design:
- Use a small model, `qwen2.5:1.5b`, because smaller models reduce inference cost and latency.
- Keep tool metadata compact because the router only needs enough context to choose correctly, not full tool documentation.
- Avoid long conversation history because older context increases token count without helping routing for independent queries.
- Retry only when JSON output is invalid because repeated LLM calls should be reserved for recovery, not normal control flow.
- Use deterministic preprocessing before the model because obvious matches can be resolved cheaply without spending model tokens.
- Fall back to direct model answering only when no tool fits because it preserves capability while keeping tool prompts minimal.

Tools included:
- `web_search`
- `calculator`
- `time_lookup`
- `unit_convert`

Run locally:

```bash
ollama pull qwen2.5:1.5b
npm start
```

Docker:

```bash
docker compose up --build
```

Setup guide:

1. Install `Node.js 18+` and `Docker`.
2. Install and start `Ollama`.
3. Pull the model with `ollama pull qwen2.5:1.5b`.
4. From this folder, run `npm start` for local execution or `docker compose up --build` for containerized execution.
5. Open `http://127.0.0.1:8787` in your browser.
