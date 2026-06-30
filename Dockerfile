FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8787
ENV OLLAMA_BASE_URL=http://host.docker.internal:11434
ENV OLLAMA_MODEL=qwen2.5:1.5b

COPY package.json ./
COPY lib ./lib
COPY public ./public
COPY server.js ./server.js
COPY mcp-server.js ./mcp-server.js
COPY README.md ./README.md

EXPOSE 8787

CMD ["node", "server.js"]
