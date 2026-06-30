# Implementation Plan

## 1. Define the contract
- Finalize the three router outputs: `tool_call`, `llm_answer`, `cannot_do`.
- Define the refusal text for unsupported actions.
- Decide when the LLM may answer directly.
- Decide whether multiple tool calls are allowed per query.

## 2. Choose the runtime
- Install and verify Ollama.
- Select a small Qwen model for routing.
- Confirm structured output and tool calling behavior.

## 3. Build the UI
- Create a single-page HTML interface.
- Add query input, submit action, result display, and debug output.
- Make it responsive for desktop and mobile.

## 4. Implement MCP tools
- Define a small initial tool set.
- Write schemas and descriptions for each tool.
- Implement tool execution and validation.
- Keep tool outputs compact.

## 5. Add tool discovery
- Load MCP tool metadata at startup.
- Cache the tool registry in memory.
- Refresh metadata only when needed.

## 6. Build routing
- Pre-filter candidate tools from the query.
- Send only relevant tools to the model.
- Force strict JSON output.
- Parse and validate the router response.

## 7. Add execution flow
- Execute the selected tool when routed.
- Feed tool output back to the LLM only when needed.
- Return the direct LLM answer when no tool is needed.
- Return the refusal message when the task cannot be done.

## 8. Optimize token usage
- Keep prompts short.
- Keep tool descriptions short.
- Avoid large chat history.
- Use deterministic preprocessing where possible.

## 9. Add error handling
- Handle invalid input.
- Handle model parse failures.
- Handle tool execution failures.
- Handle unavailable MCP servers or Ollama failures.

## 10. Verify the system
- Test tool-routing queries.
- Test reasoning-only queries.
- Test unsupported requests.
- Test malformed input and tool errors.

