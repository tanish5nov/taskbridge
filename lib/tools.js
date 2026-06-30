const WEB_SEARCH_KEYWORDS = [
  'search',
  'google',
  'look up',
  'lookup',
  'find',
  'latest',
  'news',
  'current',
  'who is',
  'what is',
  'website',
];

const CALCULATOR_KEYWORDS = [
  'calculate',
  'math',
  'compute',
  'sum',
  'subtract',
  'multiply',
  'divide',
  'average',
  'percentage',
  'percent',
  'expression',
];

const TIME_KEYWORDS = [
  'time',
  'timezone',
  'clock',
  'date',
  'utc',
  'local time',
];

const CONVERT_KEYWORDS = [
  'convert',
  'fahrenheit',
  'celsius',
  'kelvin',
  'meter',
  'metre',
  'kilometer',
  'kilometre',
  'mile',
  'kilogram',
  'pound',
  'ounce',
  'inch',
  'centimeter',
  'gram',
];

const TOOL_ROUTING_HINTS = {
  calculator: {
    phrases: ['calculate', 'compute', 'math', 'sum', 'difference', 'product', 'quotient'],
    patterns: [
      /[0-9]\s*[+\-*/]\s*[0-9]/,
      /[0-9]\s*\(/,
      /\)\s*[+\-*/]\s*[0-9]/,
    ],
  },
  web_search: {
    phrases: ['search', 'google', 'web', 'latest', 'news', 'find', 'look up', 'lookup', 'who is', 'what is'],
    patterns: [
      /\bsearch\b/,
      /\bnews\b/,
      /\blatest\b/,
    ],
  },
  time_lookup: {
    phrases: ['time', 'timezone', 'clock', 'date', 'utc', 'now'],
    patterns: [
      /\bwhat time\b/,
      /\bcurrent time\b/,
    ],
  },
  unit_convert: {
    phrases: ['convert', 'fahrenheit', 'celsius', 'kelvin', 'mile', 'kilometer', 'kilometre', 'pound', 'gram', 'ounce'],
    patterns: [
      /\bto\b/,
      /\bfrom\b/,
    ],
  },
};

function normalizeText(value) {
  return String(value).toLowerCase();
}

function countKeywordHits(query, keywords) {
  const normalized = normalizeText(query);
  const keywordList = Array.isArray(keywords) ? keywords : [];
  return keywordList.reduce((score, keyword) => score + (normalized.includes(keyword) ? 1 : 0), 0);
}

const STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'of',
  'to',
  'for',
  'in',
  'on',
  'with',
  'by',
  'is',
  'are',
  'be',
  'this',
  'that',
  'what',
  'who',
  'when',
  'where',
  'how',
]);

function extractMeaningfulWords(text) {
  return String(text)
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.filter((word) => word.length > 2 && !STOPWORDS.has(word)) ?? [];
}

function scoreRoutingHints(toolName, query) {
  const hints = TOOL_ROUTING_HINTS[toolName];
  if (!hints) {
    return 0;
  }

  const normalizedQuery = normalizeText(query);
  let score = 0;

  for (const phrase of hints.phrases || []) {
    if (normalizedQuery.includes(phrase)) {
      score += 3;
    }
  }

  for (const pattern of hints.patterns || []) {
    if (pattern.test(normalizedQuery)) {
      score += 2;
    }
  }

  if (toolName === 'calculator') {
    const hasNumbers = /\d/.test(normalizedQuery);
    const hasOperator = /[+\-*/()]/.test(normalizedQuery);
    if (hasNumbers && hasOperator) {
      score += 6;
    }
  }

  return score;
}

function toFiniteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function stripHtml(value) {
  return String(value)
    .replaceAll(/<[^>]+>/g, '')
    .replaceAll(/&amp;/g, '&')
    .replaceAll(/&quot;/g, '"')
    .replaceAll(/&#39;/g, "'")
    .replaceAll(/&lt;/g, '<')
    .replaceAll(/&gt;/g, '>')
    .trim();
}

function tokenizeExpression(expression) {
  const tokens = [];
  let index = 0;
  const input = String(expression).trim();

  while (index < input.length) {
    const character = input[index];

    if (/\s/.test(character)) {
      index += 1;
      continue;
    }

    if (/[0-9.]/.test(character)) {
      let endIndex = index + 1;
      while (endIndex < input.length && /[0-9.]/.test(input[endIndex])) {
        endIndex += 1;
      }
      const numericToken = input.slice(index, endIndex);
      if ((numericToken.match(/\./g) || []).length > 1) {
        throw new Error('Invalid number format in expression.');
      }
      tokens.push({ type: 'number', value: Number(numericToken) });
      index = endIndex;
      continue;
    }

    if ('+-*/()'.includes(character)) {
      tokens.push({ type: 'operator', value: character });
      index += 1;
      continue;
    }

    throw new Error(`Unsupported character "${character}" in calculator expression.`);
  }

  return tokens;
}

function evaluateExpression(expression) {
  const tokens = tokenizeExpression(expression);
  let position = 0;

  function peek() {
    return tokens[position];
  }

  function consume(expectedValue) {
    const token = tokens[position];
    if (!token || token.value !== expectedValue) {
      throw new Error('Invalid calculator expression.');
    }
    position += 1;
  }

  function parsePrimary() {
    const token = tokens[position];
    if (!token) {
      throw new Error('Unexpected end of calculator expression.');
    }

    if (token.type === 'number') {
      position += 1;
      return token.value;
    }

    if (token.type === 'operator' && token.value === '(') {
      position += 1;
      const value = parseAddSub();
      consume(')');
      return value;
    }

    throw new Error('Expected a number or parenthesized expression.');
  }

  function parseUnary() {
    const token = peek();
    if (token?.type === 'operator' && token.value === '+') {
      position += 1;
      return parseUnary();
    }
    if (token?.type === 'operator' && token.value === '-') {
      position += 1;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parseMulDiv() {
    let value = parseUnary();
    while (true) {
      const token = peek();
      if (!token || token.type !== 'operator' || !['*', '/'].includes(token.value)) {
        break;
      }
      position += 1;
      const right = parseUnary();
      if (token.value === '*') {
        value *= right;
      } else {
        if (right === 0) {
          throw new Error('Division by zero.');
        }
        value /= right;
      }
    }
    return value;
  }

  function parseAddSub() {
    let value = parseMulDiv();
    while (true) {
      const token = peek();
      if (!token || token.type !== 'operator' || !['+', '-'].includes(token.value)) {
        break;
      }
      position += 1;
      const right = parseMulDiv();
      if (token.value === '+') {
        value += right;
      } else {
        value -= right;
      }
    }
    return value;
  }

  const result = parseAddSub();
  if (position !== tokens.length) {
    throw new Error('Unexpected token in calculator expression.');
  }

  return result;
}

const DISTANCE_UNITS = {
  m: 1,
  meter: 1,
  meters: 1,
  metre: 1,
  metres: 1,
  km: 1000,
  kilometer: 1000,
  kilometers: 1000,
  kilometre: 1000,
  kilometres: 1000,
  cm: 0.01,
  centimeter: 0.01,
  centimeters: 0.01,
  centimetre: 0.01,
  centimetres: 0.01,
  mm: 0.001,
  mile: 1609.344,
  miles: 1609.344,
  ft: 0.3048,
  foot: 0.3048,
  feet: 0.3048,
  in: 0.0254,
  inch: 0.0254,
  inches: 0.0254,
};

const MASS_UNITS = {
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kilogram: 1000,
  kilograms: 1000,
  lb: 453.59237,
  lbs: 453.59237,
  pound: 453.59237,
  pounds: 453.59237,
  oz: 28.349523125,
  ounce: 28.349523125,
  ounces: 28.349523125,
};

const TEMPERATURE_UNITS = {
  c: 'celsius',
  celsius: 'celsius',
  f: 'fahrenheit',
  fahrenheit: 'fahrenheit',
  k: 'kelvin',
  kelvin: 'kelvin',
};

function normalizeUnit(value) {
  return normalizeText(value).trim();
}

function getUnitCategory(unit) {
  const normalized = normalizeUnit(unit);
  if (normalized in DISTANCE_UNITS) {
    return 'distance';
  }
  if (normalized in MASS_UNITS) {
    return 'mass';
  }
  if (normalized in TEMPERATURE_UNITS) {
    return 'temperature';
  }
  return null;
}

function convertTemperature(value, fromUnit, toUnit) {
  const source = TEMPERATURE_UNITS[normalizeUnit(fromUnit)];
  const target = TEMPERATURE_UNITS[normalizeUnit(toUnit)];
  if (!source || !target) {
    throw new Error(`Unsupported temperature units: ${fromUnit} -> ${toUnit}`);
  }

  let celsiusValue;
  if (source === 'celsius') {
    celsiusValue = value;
  } else if (source === 'fahrenheit') {
    celsiusValue = (value - 32) * (5 / 9);
  } else {
    celsiusValue = value - 273.15;
  }

  if (target === 'celsius') {
    return celsiusValue;
  }
  if (target === 'fahrenheit') {
    return (celsiusValue * 9) / 5 + 32;
  }
  return celsiusValue + 273.15;
}

function convertByFactor(value, fromUnit, toUnit, table) {
  const source = table[normalizeUnit(fromUnit)];
  const target = table[normalizeUnit(toUnit)];
  if (!source || !target) {
    throw new Error(`Unsupported units: ${fromUnit} -> ${toUnit}`);
  }
  const baseValue = value * source;
  return baseValue / target;
}

function formatNumber(value) {
  const rounded = Math.abs(value) < 1e-9 ? 0 : value;
  return Number.isInteger(rounded) ? String(rounded) : String(Number(rounded.toFixed(6)));
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function webSearchTool({ query, maxResults = 3 }) {
  const searchQuery = String(query ?? '').trim();
  if (!searchQuery) {
    throw new Error('The query field is required.');
  }

  const resultLimit = Math.min(Math.max(toFiniteNumber(maxResults, 3), 1), 5);
  const url = new URL('https://api.duckduckgo.com/');
  url.searchParams.set('q', searchQuery);
  url.searchParams.set('format', 'json');
  url.searchParams.set('no_redirect', '1');
  url.searchParams.set('no_html', '1');
  url.searchParams.set('skip_disambig', '1');

  const results = [];
  const fetchErrors = [];

  try {
    const response = await fetchWithTimeout(url.toString());
    if (response.ok) {
      const data = await response.json();

      if (data.AbstractText) {
        results.push({
          title: data.Heading || searchQuery,
          snippet: data.AbstractText,
          url: data.AbstractURL || data.AbstractSource || '',
        });
      }

      function collectRelatedTopics(entries) {
        for (const entry of entries || []) {
          if (entry?.Text && entry?.FirstURL) {
            results.push({
              title: entry.Text.split(' - ')[0],
              snippet: entry.Text,
              url: entry.FirstURL,
            });
            continue;
          }
          if (Array.isArray(entry?.Topics)) {
            collectRelatedTopics(entry.Topics);
          }
        }
      }

      collectRelatedTopics(data.RelatedTopics);
    } else {
      fetchErrors.push(`Search request failed with status ${response.status}.`);
    }
  } catch (error) {
    fetchErrors.push(`Instant-answer search failed: ${error.message}`);
  }

  if (!results.length) {
    try {
      const htmlUrl = new URL('https://html.duckduckgo.com/html/');
      htmlUrl.searchParams.set('q', searchQuery);

      const htmlResponse = await fetchWithTimeout(htmlUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TaskBridge/1.0)',
        },
      });

      if (htmlResponse.ok) {
        const html = await htmlResponse.text();
        const resultPattern = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
        let match;
        while ((match = resultPattern.exec(html))) {
          results.push({
            title: stripHtml(match[2]),
            snippet: stripHtml(match[3]),
            url: match[1].trim(),
          });
        }

        if (!results.length) {
          const titleOnlyPattern = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
          while ((match = titleOnlyPattern.exec(html))) {
            results.push({
              title: stripHtml(match[2]),
              snippet: '',
              url: match[1].trim(),
            });
          }
        }
      } else {
        fetchErrors.push(`HTML search failed with status ${htmlResponse.status}.`);
      }
    } catch (error) {
      fetchErrors.push(`HTML search failed: ${error.message}`);
    }
  }

  const uniqueResults = [];
  const seen = new Set();
  for (const result of results) {
    const key = `${result.title}|${result.snippet}|${result.url}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    uniqueResults.push(result);
  }

  if (!uniqueResults.length) {
    if (fetchErrors.length) {
      return `Search could not be completed for "${searchQuery}": ${fetchErrors.join(' ')}`;
    }
    return `No direct search result was available for "${searchQuery}".`;
  }

  const lines = [`Search results for "${searchQuery}":`];
  uniqueResults.slice(0, resultLimit).forEach((result, index) => {
    lines.push(`${index + 1}. ${result.title}`);
    lines.push(`   ${result.snippet}`);
    if (result.url) {
      lines.push(`   ${result.url}`);
    }
  });

  return lines.join('\n');
}

function calculatorTool({ expression }) {
  const input = String(expression ?? '').trim();
  if (!input) {
    throw new Error('The expression field is required.');
  }

  const result = evaluateExpression(input);
  return `${input} = ${formatNumber(result)}`;
}

function timeLookupTool({ timeZone = 'UTC' }) {
  const zone = String(timeZone ?? 'UTC').trim() || 'UTC';
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      dateStyle: 'full',
      timeStyle: 'long',
    });
    return `Current time in ${zone}: ${formatter.format(now)}. UTC timestamp: ${now.toISOString()}.`;
  } catch {
    throw new Error(`Unsupported time zone: ${zone}`);
  }
}

function unitConvertTool({ value, fromUnit, toUnit }) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    throw new Error('The value field must be a valid number.');
  }

  const from = normalizeUnit(fromUnit);
  const to = normalizeUnit(toUnit);
  const category = getUnitCategory(from);
  if (!category || category !== getUnitCategory(to)) {
    throw new Error(`Unsupported conversion: ${fromUnit} -> ${toUnit}`);
  }

  let converted;
  if (category === 'temperature') {
    converted = convertTemperature(numericValue, from, to);
  } else if (category === 'distance') {
    converted = convertByFactor(numericValue, from, to, DISTANCE_UNITS);
  } else {
    converted = convertByFactor(numericValue, from, to, MASS_UNITS);
  }

  return `${formatNumber(numericValue)} ${fromUnit} = ${formatNumber(converted)} ${toUnit}`;
}

export const toolDefinitions = [
  {
    name: 'web_search',
    description: 'Search the public web and return a concise result summary.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: {
          type: 'string',
          description: 'What to search for.',
        },
        maxResults: {
          type: 'number',
          description: 'Maximum number of results to return.',
          minimum: 1,
          maximum: 5,
          default: 3,
        },
      },
      additionalProperties: false,
    },
    keywords: WEB_SEARCH_KEYWORDS,
    handler: webSearchTool,
  },
  {
    name: 'calculator',
    description: 'Evaluate a basic arithmetic expression safely.',
    inputSchema: {
      type: 'object',
      required: ['expression'],
      properties: {
        expression: {
          type: 'string',
          description: 'An arithmetic expression with +, -, *, /, and parentheses.',
        },
      },
      additionalProperties: false,
    },
    keywords: CALCULATOR_KEYWORDS,
    handler: calculatorTool,
  },
  {
    name: 'time_lookup',
    description: 'Return the current time in a requested time zone.',
    inputSchema: {
      type: 'object',
      properties: {
        timeZone: {
          type: 'string',
          description: 'An IANA time zone like Asia/Kolkata or America/New_York.',
          default: 'UTC',
        },
      },
      additionalProperties: false,
    },
    keywords: TIME_KEYWORDS,
    handler: timeLookupTool,
  },
  {
    name: 'unit_convert',
    description: 'Convert between supported temperature, distance, and mass units.',
    inputSchema: {
      type: 'object',
      required: ['value', 'fromUnit', 'toUnit'],
      properties: {
        value: {
          type: 'number',
          description: 'Numeric value to convert.',
        },
        fromUnit: {
          type: 'string',
          description: 'Source unit.',
        },
        toUnit: {
          type: 'string',
          description: 'Target unit.',
        },
      },
      additionalProperties: false,
    },
    keywords: CONVERT_KEYWORDS,
    handler: unitConvertTool,
  },
];

export function rankToolsForQuery(query, tools = toolDefinitions) {
  const normalizedQuery = normalizeText(query);
  const queryWords = extractMeaningfulWords(query);
  const scored = tools
    .map((tool) => {
      const keywordScore = countKeywordHits(normalizedQuery, tool.keywords);
      const nameScore = normalizedQuery.includes(tool.name.replaceAll('_', ' ')) ? 1 : 0;
      const descriptionWords = extractMeaningfulWords(tool.description);
      const descriptionScore = descriptionWords.reduce(
        (score, word) => score + (queryWords.includes(word) ? 1 : 0),
        0,
      );
      const routingHintScore = scoreRoutingHints(tool.name, normalizedQuery);
      return {
        ...tool,
        score: keywordScore * 3 + nameScore * 2 + descriptionScore + routingHintScore,
      };
    })
    .sort((left, right) => right.score - left.score);

  const positiveMatches = scored.filter((tool) => tool.score > 0);
  return positiveMatches;
}

export function summarizeTools(tools) {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }));
}

export function createCapabilityFailureMessage() {
  return 'This action cannot be performed because the system has no available capability for it.';
}

export function formatToolResultText(toolName, result) {
  const text = Array.isArray(result?.content)
    ? result.content
        .filter((entry) => entry?.type === 'text')
        .map((entry) => entry.text)
        .join('\n')
        .trim()
    : '';
  return text || `${toolName} completed successfully.`;
}

export function buildToolCards(tools) {
  return tools
    .map((tool) => ({
      name: tool.name,
      description: tool.description,
      schema: tool.inputSchema,
      score: tool.score ?? 0,
    }))
    .sort((left, right) => right.score - left.score);
}

export function escapeToolText(value) {
  return escapeHtml(value);
}
