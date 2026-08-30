# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Bingo tracker SPA built with Vue 3 + TypeScript + Vite. Fully client-side with no backend — state persists in localStorage. Spanish-language UI (es-CL locale for speech recognition). Deployed as a Docker container behind Nginx on Kubernetes.

## Commands

- `npm run dev` — Start dev server (Vite, default port 5173)
- `npm run build` — Type-check then build for production (outputs to `/dist`)
- `npm run build-only` — Build without type checking
- `npm run type-check` — Run `vue-tsc --build` for TypeScript validation
- `npm run preview` — Preview production build locally

There are no linting or testing tools configured.

## Architecture

**Tech stack:** Vue 3 (Composition API with `<script setup>`), Vue Router, TypeScript, Tailwind CSS 4, Vite 7.

**Four views:**
- `BoardView.vue` (`/`) — Bingo number grid (75 numbers in 5 BINGO columns), speech recognition for calling numbers, call history sidebar. Also holds undo, a two-tap reset and the projection overlay (big current number for a screen the room reads from a distance; Esc exits).
- `CardsView.vue` (`/cartones`) — CRUD for bingo cards, photo upload with OCR via OpenAI Vision API (gpt-4o), HEIC-to-JPEG conversion for iOS
- `GenerateView.vue` (`/generar`) — random printable cards, letter-size print layout
- `RecordView.vue` (`/grabar`) — record your own voice for the 75 numbers, export as zip

Analytics drives these: `numero_desmarcado` carries `origen` (`celda` vs `deshacer`) precisely because a run of untoggles used to be the only way to tell "I mistapped" from "I'm clearing the board by hand". Keep that property if you touch the board.

**State management:** Single composable `useBingoState.ts` manages all app state (called numbers, cards, game modes). Uses `ref()`/`computed()` with localStorage persistence under keys: `bingo-state`, `bingo-cards`, `bingo-gamemode`, `bingo-openai-key`.

**Game modes:** completo (all 25), L, U, O, X — each defines a pattern of cells required to win.

**BINGO columns:** B=1-15, I=16-30, N=31-45, G=46-60, O=61-75. Each column has an assigned color.

**Path alias:** `@` maps to `./src` (configured in both vite.config.ts and tsconfig.app.json).

## SEO

All per-route metadata lives in `src/seo/routes.ts` (`ROUTE_SEO`) — title, description, keywords, OG image, FAQ, HowTo and body copy. **Adding a route means adding an entry there**; a test asserts `ROUTE_SEO` and the router stay in sync.

Two consumers read that single source, so runtime and build output cannot diverge:
- `src/seo/useRouteSeo.ts` — called once in `App.vue`, keeps the `<head>` in sync as the user navigates. Not per-view.
- `plugins/vite-plugin-seo.ts` — after each build, writes one prerendered HTML per route (`dist/generar.html` + `dist/generar/index.html`), plus `sitemap.xml` and `robots.txt`. Social crawlers (WhatsApp, Facebook, X) don't run JavaScript, so without this every shared link would show the home page's card.

The prerender rewrites whatever sits between the `<!-- seo:head:start -->` / `<!-- seo:body:start -->` markers in `index.html`; what's written between them is the fallback. `src/seo/render.ts` generates the body HTML consumed by both the plugin and `SeoContent.vue`.

`main.ts` must use `createHead` from `@unhead/vue/client` — the core `createUnhead` registers tags but never writes them to the DOM.

OG images are 1200x630 in `public/og/`, one per route. `/share.png` is kept as a copy of the home image because previously shared links point at it. Icons and the PWA manifest (`site.webmanifest`) come from the brand set documented in `brand/README.md` — regenerate them from `brand/icon-master.png`, don't hand-roll new ones.

## OpenAI Integration

Cards can be created by photographing a physical bingo card. The image is sent client-side to `https://api.openai.com/v1/chat/completions` (gpt-4o with vision). The API key is stored in localStorage (`bingo-openai-key`) — there is no server-side proxy.

## Commit Convention

Use [Conventional Commits](https://www.conventionalcommits.org/): `type: description` (e.g., `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `style:`, `ci:`). Keep the subject line short, lowercase, imperative.

## Deployment

Push to `main` triggers GitHub Actions (`.github/workflows/docker-push.yml`): builds Docker image → pushes to `registry.freshwork.dev` → calls deploy webhook for Kubernetes rollout restart. The Dockerfile uses a multi-stage build (Node 22 Alpine → Nginx Alpine on port 8080). Nginx resolves `try_files $uri $uri.html $uri/ /index.html` — the `$uri.html` step serves each prerendered route without a redirect that would dilute its canonical URL, and the index fallback keeps SPA routing working. HTML is served `no-cache` so a deploy never leaves stale meta tags cached.
