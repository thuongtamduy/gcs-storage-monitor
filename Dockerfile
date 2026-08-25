FROM node:20-alpine AS runner

WORKDIR /app

# Set production environment
ENV NODE_ENV=production
ENV PORT=3000

# Install dependencies (only production deps)
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source code
COPY public ./public
COPY server ./server

# Create secrets placeholder directory and configure permissions
RUN mkdir -p /app/secrets && chown -R node:node /app

# Switch to non-root user
USER node

EXPOSE 3000

CMD ["node", "server/server.js"]
