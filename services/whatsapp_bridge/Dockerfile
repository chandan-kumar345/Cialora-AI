FROM node:22-alpine

RUN apk add --no-cache ca-certificates

WORKDIR /service
COPY package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund

COPY server.mjs daemon.mjs ./
RUN mkdir -p /service/auth-data && chown -R node:node /service

ENV NODE_ENV=production \
    PORT=8080 \
    WHATSAPP_AUTH_DIR=/service/auth-data

USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
