# ВЕРЮ — НЕ ВЕРЮ: один контейнер (Node отдаёт и API/WebSocket, и собранный клиент)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3001 DATA_DIR=/data CLIENT_DIST=/app/client/dist
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/client/dist ./client/dist
COPY server/package.json ./server/package.json
RUN cd server && npm install --omit=dev --no-audit --no-fund
VOLUME ["/data"]
EXPOSE 3001
CMD ["node", "server/dist/index.js"]
