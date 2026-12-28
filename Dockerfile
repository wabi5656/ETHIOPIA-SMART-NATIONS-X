# Multi-stage Dockerfile for Ethiopia Smart Nation X (ESN-X) + UEMS X
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps; else npm install --legacy-peer-deps; fi
COPY . .
# The repository root is also used to publish the GitHub Pages build. Normalize
# that generated HTML back to the Vite source entry before building the Render app.
RUN node --input-type=module -e 'import {readFileSync,writeFileSync} from "node:fs"; let h=readFileSync("index.html","utf8"); h=h.replaceAll("/ETHIOPIA-SMART-NATIONS-X/","/"); const moduleStart=h.indexOf("<script type=\\"module\\""); if(moduleStart>=0){const moduleEnd=h.indexOf("</script>",moduleStart)+9; h=h.slice(0,moduleStart)+"<script type=\\"module\\" src=\\"/src/main.tsx\\"></script>"+h.slice(moduleEnd);} for (const marker of ["<link rel=\\"stylesheet\\"","<link rel=\\"manifest\\""]){const a=h.indexOf(marker); if(a>=0){const b=h.indexOf(">",a); h=h.slice(0,a)+h.slice(b+1);}} const pwaStart=h.indexOf("<script id=\\"vite-plugin-pwa:register-sw\\""); if(pwaStart>=0){const pwaEnd=h.indexOf("</script>",pwaStart)+9; h=h.slice(0,pwaStart)+h.slice(pwaEnd);} writeFileSync("index.html",h);'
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
