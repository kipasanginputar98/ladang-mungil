# Image server Ladang Mungil. Build dari ROOT repo (butuh folder src/ untuk logika bersama):
#   docker build -f server/Dockerfile -t ladang-mungil-server .
FROM node:22-slim AS build
WORKDIR /app
COPY src ./src
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci
COPY server ./server
RUN cd server && npm run build

FROM node:22-slim
WORKDIR /app/server
ENV NODE_ENV=production PORT=2567 DATA_DIR=/data
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/server/dist ./dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 2567
CMD ["node", "dist/index.js"]
