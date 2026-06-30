import { createCapabilityFailureMessage, rankToolsForQuery, summarizeTools } from './tools.js';
import { extractJsonObject, ollamaChat } from './ollama.js';

function buildCandidatePayload(candidateTools) {
  return candidateTools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }));
}

function buildRouterPrompt(query, candidateTools) {
  const capabilities = candidateTools.length
    ? JSON.stringify(buildCandidatePayload(candidateTools), null, 2)
    : '[]';

  return [
    'You are the routing layer for a small TaskBridge demo.',
    'Return valid JSON only. No markdown, no code fences, no commentary.',
    'Decide whether the request should use a tool, be answered directly, or be refused.',
    'Use this schema:',
    '{',
    '  "decision": "tool_call" | "llm_answer" | "cannot_do",',
    '  "tool_name": string | null,',
    '  "arguments": object,',
    '  "answer": string,',
    '  "reason": string',
    '}',
    'Rules:',
    '- Choose "tool_call" only when one of the provided tools can satisfy the request.',
    '- Choose "llm_answer" only when the model can answer or write the response directly without external action.',
    '- Choose "cannot_do" when neither the tools nor direct reasoning should claim to perform the action.',
    '- For "tool_call", set tool_name to one of the provided tool names and fill arguments with only the necessary fields.',
    '- For "llm_answer", set tool_name to null, arguments to {}, and answer to the final response.',
    '- For "cannot_do", set tool_name to null, arguments to {}, and answer to an empty string.',
    '- Keep the response concise.',
    '',
    `User query: ${query}`,
    '',
    `Available tools: ${capabilities}`,
  ].join('\n');
}

function parseRouterResponse(rawText) {
  const parsed = extractJsonObject(rawText);
  const decision = String(parsed.decision || '').trim();
  const toolName = parsed.tool_name === null ? null : String(parsed.tool_name || '').trim();
  const argumentsObject = parsed.arguments && typeof parsed.arguments === 'object' ? parsed.arguments : {};
  const answer = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';
  const reason = typeof parsed.reason === 'string' ? parsed.reason.trim() : '';

  if (!['tool_call', 'llm_answer', 'cannot_do'].includes(decision)) {
    throw new Error(`Invalid router decision: ${decision || 'missing decision'}`);
  }

  if (decision === 'tool_call' && !toolName) {
    throw new Error('The router did not provide a tool name.');
  }

  return {
    decision,
    toolName,
    arguments: argumentsObject,
    answer,
    reason,
    raw: parsed,
  };
}

async function askForDirectAnswer({ query, ollamaBaseUrl, ollamaModel }) {
  const messages = [
    {
      role: 'system',
      content: [
        'You are the answer layer for a small local assistant.',
        'Answer the user directly without mentioning tools.',
        'If the request needs an unavailable external capability, say: This action cannot be performed because the system has no available capability for it.',
        'Keep the answer concise and factual.',
      ].join(' '),
    },
    {
      role: 'user',
      content: query,
    },
  ];

  const response = await ollamaChat({
    baseUrl: ollamaBaseUrl,
    model: ollamaModel,
    messages,
    temperature: 0,
  });

  const answer = String(response.content || '').trim();
  if (!answer) {
    throw new Error('The model returned an empty direct answer.');
  }

  return {
    decision: 'llm_answer',
    toolName: null,
    arguments: {},
    answer,
    reason: 'Answered directly by the LLM because no suitable tool was selected.',
    candidateTools: [],
    raw: response.raw,
    retryUsed: false,
  };
}

export async function routeQuery({
  query,
  tools,
  ollamaBaseUrl,
  ollamaModel,
}) {
  const rankedTools = rankToolsForQuery(query, tools);
  const candidateTools = summarizeTools(rankedTools);

  if (!candidateTools.length) {
    try {
      return await askForDirectAnswer({
        query,
        ollamaBaseUrl,
        ollamaModel,
      });
    } catch (error) {
      return {
        decision: 'cannot_do',
        toolName: null,
        arguments: {},
        answer: createCapabilityFailureMessage(),
        reason: `Direct answer fallback failed: ${error.message}`,
        candidateTools: [],
        raw: null,
        retryUsed: false,
      };
    }
  }

  const prompt = buildRouterPrompt(query, candidateTools);
  const messages = [
    { role: 'system', content: 'Return JSON only.' },
    { role: 'user', content: prompt },
  ];

  let rawResponse;
  try {
    rawResponse = await ollamaChat({
      baseUrl: ollamaBaseUrl,
      model: ollamaModel,
      messages,
      temperature: 0,
    });
  } catch (error) {
    return {
      decision: 'cannot_do',
      toolName: null,
      arguments: {},
      answer: createCapabilityFailureMessage(),
      reason: `Ollama routing failed: ${error.message}`,
      candidateTools,
      raw: null,
      retryUsed: false,
    };
  }

  try {
    const parsed = parseRouterResponse(rawResponse.content);
    return {
      ...parsed,
      candidateTools,
      raw: rawResponse.raw,
      retryUsed: false,
    };
  } catch (firstError) {
    const retryMessages = [
      ...messages,
      {
        role: 'assistant',
        content: rawResponse.content,
      },
      {
        role: 'user',
        content: [
          'Your previous response was invalid or incomplete.',
          'Output only valid JSON matching the required schema.',
          'Do not include markdown or extra text.',
        ].join(' '),
      },
    ];

    const retryResponse = await ollamaChat({
      baseUrl: ollamaBaseUrl,
      model: ollamaModel,
      messages: retryMessages,
      temperature: 0,
    });

    try {
      const parsed = parseRouterResponse(retryResponse.content);
      return {
        ...parsed,
        candidateTools,
        raw: retryResponse.raw,
        retryUsed: true,
      };
    } catch {
      return {
        decision: 'cannot_do',
        toolName: null,
        arguments: {},
        answer: createCapabilityFailureMessage(),
        reason: firstError.message,
        candidateTools,
        raw: retryResponse.raw,
        retryUsed: true,
      };
    }
  }
}

export function buildToolLookup(tools) {
  const toolMap = new Map();
  for (const tool of tools) {
    toolMap.set(tool.name, tool);
  }
  return toolMap;
}
