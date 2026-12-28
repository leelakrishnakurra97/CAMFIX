FROM node:22-slim

ENV NODE_ENV=production \
    PORT=3000

WORKDIR /app

# Install production dependencies only
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source
COPY backend/src ./backend/src
COPY backend/database ./backend/database
COPY frontend ./frontend

# Ensure runtime upload and database directories exist and are owned by non-root user
RUN mkdir -p /app/backend/uploads/qrcodes && \
    chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "backend/src/server.js"]
