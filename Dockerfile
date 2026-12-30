FROM node:22-slim
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
ENV PORT=3000 DB_FILE=/data/olkartan.db
VOLUME /data
EXPOSE 3000
CMD ["node","server/server.mjs"]
