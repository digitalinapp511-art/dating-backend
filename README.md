# Ember Dating App — Backend API

Real-time Node.js + Express + Socket.io + SQLite (`node:sqlite`) backend for the Ember Dating App.

## Requirements
- **Node.js >= 22.13.0** (Node 24.x recommended — uses built-in `node:sqlite`)

## Local Development
```bash
npm install
npm run dev
```

## Production Build & Start
```bash
npm install
npm run build
npm start
```

## Environment Variables
See `.env.example`:
- `NODE_ENV=production`
- `PORT` (automatically assigned on Hostinger; defaults to `3001` locally)
- `JWT_SECRET` (required strong random secret in production)
- `DB_PATH` (optional, defaults to `./data/dating.db`)
- `UPLOADS_DIR` (optional, defaults to `./uploads`)
- `CORS_ORIGIN` (optional, defaults to `*`)

## Key Endpoints
- `GET /` — API status JSON
- `GET /api/health` — Health + SQLite DB check
- `GET /api/auth/demo-accounts` — Demo accounts (`maya@ember.app`, `aarav@ember.app`, password `demo1234`)
- `POST /api/auth/register` & `POST /api/auth/login`
- `GET /api/discover`, `POST /api/swipes`, `POST /api/swipes/rewind`, `GET /api/likes/received`
- `GET /api/matches`, `GET /api/matches/:matchId/messages`, `POST /api/matches/:matchId/messages`, `POST /api/matches/:matchId/image`
- Socket.io real-time events (`match:new`, `message:new`, `typing:update`, `messages:read`, `presence:update`)
