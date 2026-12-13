FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    flex \
    bison \
    gcc \
    g++ \
    default-jdk \
    make \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

RUN make -C compiler && npm run build

EXPOSE 3001

CMD ["node", "server/index.js"]
