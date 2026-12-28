# Multi-stage Dockerfile for Ethiopia Smart Nation X (ESN-X) + UEMS X
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps; else npm install --legacy-peer-deps; fi
COPY . .
# The repository root is also used to publish the GitHub Pages build. Normalize
# that generated HTML back to the Vite source entry before building the Render app.
RUN node --input-type=module -e 'import {readFileSync,writeFileSync} from "node:fs"; let h=readFileSync("index.html","utf8"); h=h.replaceAll("/ETHIOPIA-SMART-NATIONS-X/","/"); h=h.replace(/<script\\b(?=[^>]*\\btype=["\\x27]module["\\x27])[^>]*>[\\s\\S]*?<\\/script>/i, "<script type=\\"module\\" src=\\"/src/main.tsx\\"></script>"); h=h.replace(/<link\\b(?=[^>]*\\brel=["\\x27]stylesheet["\\x27])[^>]*>/gi, ""); h=h.replace(/<link\\b(?=[^>]*\\brel=["\\x27]manifest["\\x27])[^>]*>/gi, ""); h=h.replace(/<script\\b(?=[^>]*\\bid=["\\x27]vite-plugin-pwa:register-sw["\\x27])[^>]*>[\\s\\S]*?<\\/script>/i, ""); writeFileSync("index.html",h);'
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --legacy-peer-deps; else npm install --omit=dev --legacy-peer-deps; fi && npm install --no-save --legacy-peer-deps tsx
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/server ./server
COPY --from=builder /app/src ./src
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/metadata.json ./metadata.json

RUN mkdir -p /app/data/student-vault-backups && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/health || exit 1

CMD ["npx", "tsx", "server.ts"]
