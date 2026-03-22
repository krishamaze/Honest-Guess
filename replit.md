# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Unified Social Inbox — an Expo mobile app for managing Instagram and Threads DMs and posts from a single interface. BYOC (Bring Your Own Credentials) model.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (ESM bundle for API server)
- **Mobile**: Expo SDK 54, React Native, Expo Router v6

## Artifacts

### `artifacts/mobile` — Unified Social Inbox (Expo)
- Expo mobile app with 3 tabs: Inbox, Posts, Settings
- Dark minimalist UI (#080808 background)
- Screens: Inbox, Posts, Settings, conversation/[id], compose, new-post, add-account, add-friend
- Port: 18115 (Expo Metro bundler)
- Uses `@workspace/api-client-react` React Query hooks

### `artifacts/api-server` — API Server (Express)
- REST API at port 8080, all routes under `/api`
- Platform adapters: Instagram (instagram-private-api), Threads (threads-api)
- AES-256-GCM credential encryption
- Adapter cache with 30-min TTL

## Structure

```text
artifacts-monorepo/
├── artifacts/
│   ├── api-server/         # Express API server
│   └── mobile/             # Expo mobile app
├── lib/
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/
└── pnpm-workspace.yaml
```

## Database Schema

- `social_accounts` — one per platform (Instagram/Threads), encrypted credentials
- `friends` — cross-platform contacts with display name
- `friend_platform_handles` — platform handles per friend (unique per friend+platform)
- Enums: `platform` (instagram|threads), `account_status` (active|error|disconnected)

## API Endpoints

- `GET /api/healthz` — health check
- `GET/POST /api/accounts` — list/create social accounts (one per platform)
- `GET/PUT/DELETE /api/accounts/:id` — manage accounts
- `GET/POST /api/friends` — list/create contacts
- `GET/PUT/DELETE /api/friends/:id` — manage contacts
- `POST /api/friends/:id/handles` — add/update platform handle
- `DELETE /api/friends/:id/handles/:platform` — remove platform handle
- `GET /api/inbox` — unified conversation list (parallel multi-account fetch)
- `POST /api/inbox/sync` — trigger sync
- `GET /api/inbox/:conversationId/messages` — get messages
- `POST /api/inbox/:conversationId/reply` — reply (platform-locked)
- `POST /api/inbox/new` — start new conversation (platform selection required)
- `GET /api/posts?accountId=` — list posts for account
- `POST /api/posts` — create post
- `DELETE /api/posts/:postId?accountId=` — delete post

## Key Notes

- **One account per platform**: 409 returned if slot occupied
- **Threads DMs**: **Not supported** — the Threads API (threads-api npm package, which reverse-engineers the Threads mobile app) provides no direct messaging endpoints. The adapter returns empty conversations/messages and throws on send/reply. This is a hard platform limitation; the app surfaces it clearly in the UI with banners and disabled flows. The architecture is ready to support Threads DMs if Meta ever exposes a DM API.
- **Instagram text-only posts**: not supported; must attach image
- **BYOC model**: users provide their own credentials; ToS risk is on end user
- **Credential encryption**: CREDENTIALS_ENCRYPTION_KEY env var (32 chars); uses AES-256-GCM
- **Adapter cache**: 30-min in-memory cache keyed by `platform:accountId`
- **setBaseUrl**: Called at module level in `_layout.tsx` using `EXPO_PUBLIC_DOMAIN`

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` with `composite: true`. Always typecheck from root: `pnpm run typecheck`.

## Development

- Push schema: `pnpm --filter @workspace/db run push-force`
- Codegen: `pnpm --filter @workspace/api-spec run codegen`
- Run API: `pnpm --filter @workspace/api-server run dev`
- Run mobile: `pnpm --filter @workspace/mobile run dev`
