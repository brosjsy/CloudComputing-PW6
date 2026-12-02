FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
  && node --disable-warning=ExperimentalWarning -e "require('node:sqlite')"

COPY src ./src
COPY public ./public
COPY scripts/sqlite-snapshot.js ./scripts/sqlite-snapshot.js

ENV PORT=3000
ENV DATA_PATH=/data/bookings.db
ENV NODE_OPTIONS=--disable-warning=ExperimentalWarning

RUN mkdir -p /data
VOLUME /data
EXPOSE 3000

CMD ["node", "src/server.js"]
