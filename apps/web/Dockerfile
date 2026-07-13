FROM node:20-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS builder
# Set working directory
WORKDIR /app
# Install system dependencies (needed for Prisma)
RUN apk add --no-cache openssl

# Copy root configurations
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Copy all packages and apps (we need shared and web)
COPY packages ./packages
COPY apps/web ./apps/web

# Install dependencies for the entire workspace
RUN pnpm install --frozen-lockfile

# Generate Prisma Client
WORKDIR /app/apps/web
RUN npx prisma generate

# Build the shared package first
WORKDIR /app
RUN pnpm --filter @wadquant/shared build

# Build the Next.js app
WORKDIR /app/apps/web
ENV NEXT_TELEMETRY_DISABLED 1
RUN pnpm build

# Runner stage
FROM base AS runner
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1

# Create a non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Set the correct permission for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder /app/apps/web/public ./apps/web/public

# Copy the standalone output
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static

# Copy the Prisma schema
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/prisma ./apps/web/prisma

# Copy the locally-installed prisma CLI and generated client (including the
# .prisma directory produced by `prisma generate` in the builder stage) so we
# can run `prisma db push` at runtime without installing packages globally as
# root, which the non-root "nextjs" user has no permission to write to.
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/node_modules ./apps/web/node_modules

USER nextjs

EXPOSE 3000
ENV PORT 3000

# server.js is created by next build from the standalone output
# We use a shell command to push the db schema before starting the server,
# using the locally installed prisma CLI copied from the builder stage above.
CMD apps/web/node_modules/.bin/prisma db push --schema=apps/web/prisma/schema.prisma --accept-data-loss && node apps/web/server.js
