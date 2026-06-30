# Requirements

## Goal
Build a basic TaskBridge-like system using `HTML + CSS + JS + MCP + Ollama`.

## Core behavior
- Accept natural-language user queries.
- Use an LLM to decide whether a tool should be called, arguments should be extracted, or the query should be answered directly.
- Use MCP to expose and execute tools.
- Support dynamic query types rather than a fixed query taxonomy.
- If no tool fits, let the LLM attempt a direct answer if it can do so honestly.
- If neither tool execution nor direct LLM reasoning can satisfy the request, return a clear capability failure message.

## Tooling approach
- Start with a small set of sample tools.
- Keep tools practical and easy to demonstrate.
- Prefer deterministic tools where possible.
- Keep tool schemas small and explicit.

## Token and latency goals
- Minimize prompt size.
- Minimize tool metadata sent to the LLM.
- Prefer structured outputs.
- Avoid unnecessary multi-turn reasoning.
- Cache static tool metadata.

## LLM choice
- Use Ollama as the local runtime.
- Start with a small Qwen model.
- Keep the router prompt strict so the model returns only the required decision data.

## Failure behavior
- If a relevant tool exists, use the tool first.
- If no tool exists, ask the LLM whether it can complete the task directly.
- If the LLM cannot honestly perform the task, return a refusal that explains the system lacks the capability.
