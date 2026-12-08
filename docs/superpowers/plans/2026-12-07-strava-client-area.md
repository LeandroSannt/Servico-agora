# Área do Cliente com Strava — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a client-facing dashboard at `/cliente` where bike shop clients authenticate via Strava OAuth and see their equipment km (from Strava), spending history (from the system), maintenance alerts, and recent activity.

**Architecture:** Strava OAuth2 adds `stravaAthleteId` and tokens to the existing `Client` model. A new `(client-area)` route group with its own layout (no admin sidebar) serves the dashboard. API routes under `/api/cliente` fetch Strava data server-side (with token refresh) and combine it with Prisma queries for spending/service history. Equipment is linked via `stravaGearId` on the `Equipment` model.

**Tech Stack:** Next.js 14 App Router, Prisma 7, Tailwind CSS, shadcn-style components, Strava API v3 (OAuth2 + REST)

**Spec:** Brainstormed in conversation — no separate spec file. The mockup and data plan were approved.

## Global Constraints

- Node >= 22.12.0, Next.js 14.2.35, React 18, Prisma 7
- `prisma db push --config prisma/prisma.config.ts` for schema changes (no migrations folder)
- Postgres on port 5434 locally (container `servico-agora-db`)
- Auth system uses NextAuth v5 beta with JWT strategy; the client area uses its OWN session mechanism (cookie with encrypted JWT), separate from admin NextAuth
- Strava API is read-only; gear and activities cannot be created/modified
- All monetary values use `Decimal(10,2)` in Prisma
- Portuguese UI text; English code identifiers
- The `/cliente` route group must be public (not behind NextAuth middleware)

## Review Focus

1. **Strava token expiry:** Access tokens expire in 6h; if the refresh fails (revoked, network), the user should be redirected to re-authenticate, not see a broken page.
2. **Client with no Strava gear matching system equipment:** The dashboard must gracefully show equipment without km data ("Sem dados do Strava") rather than crash.
3. **Multiple clients on the same Strava account:** `stravaAthleteId` is unique per client; a second client linking the same Strava account should get a clear error.
4. **Client belonging to store that was deactivated:** The dashboard should still work (read-only data); store deactivation doesn't erase history.
5. **Empty states:** A new client with zero orders, zero equipment, and fresh Strava link should see a welcoming empty state, not a broken dashboard.

---

### Task 1: Schema Changes — Strava Fields on Client and Equipment

**Files:**
- Modify: `prisma/schema.prisma` (Client model ~line 116, Equipment model ~line 274)

**Interfaces:**
- Produces: `Client.stravaAthleteId`, `Client.stravaAccessToken`, `Client.stravaRefreshToken`, `Client.stravaTokenExpiresAt`; `Equipment.stravaGearId`

- [ ] **Step 1: Add Strava fields to Client model**

In `prisma/schema.prisma`, add after the `notes` field in the Client model:

```prisma
// Strava OAuth
stravaAthleteId    Int?      @unique @map("strava_athlete_id")
stravaAccessToken  String?   @map("strava_access_token")
stravaRefreshToken String?   @map("strava_refresh_token")
stravaTokenExpiresAt DateTime? @map("strava_token_expires_at")
```

- [ ] **Step 2: Add stravaGearId to Equipment model**

In `prisma/schema.prisma`, add after the `notes` field in the Equipment model:

```prisma
stravaGearId String? @map("strava_gear_id")
```

- [ ] **Step 3: Push schema to database**

Run: `npx prisma db push --config prisma/prisma.config.ts`
Expected: schema applied without errors

- [ ] **Step 4: Regenerate Prisma client**

Run: `npx prisma generate`
Expected: client generated successfully

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat(strava): add Strava OAuth and gear fields to Client and Equipment models"
```

---

### Task 2: Environment Variables and Strava API Client

**Files:**
- Modify: `.env.example`
- Modify: `deploy/.env.production.example`
- Create: `src/lib/strava/config.ts`
- Create: `src/lib/strava/api.ts`
- Create: `src/lib/strava/types.ts`

**Interfaces:**
- Produces:
  - `stravaConfig()` → `{ clientId, clientSecret, redirectUri }`
  - `exchangeCodeForTokens(code: string)` → `Promise<StravaTokenResponse>`
  - `refreshAccessToken(refreshToken: string)` → `Promise<StravaTokenResponse>`
  - `fetchAthleteGear(accessToken: string)` → `Promise<StravaGear[]>`
  - `fetchAthleteActivities(accessToken: string, params: { page?: number; per_page?: number; after?: number })` → `Promise<StravaActivity[]>`
  - `fetchAthleteProfile(accessToken: string)` → `Promise<StravaAthlete>`

- [ ] **Step 1: Add env vars to .env.example and deploy/.env.production.example**

Add a `STRAVA` section:

```env
# ========================================
# STRAVA (Área do Cliente)
# ========================================
STRAVA_CLIENT_ID=
STRAVA_CLIENT_SECRET=
STRAVA_REDIRECT_URI=http://localhost:3001/api/cliente/strava/callback
```

- [ ] **Step 2: Create `src/lib/strava/types.ts`**

Define TypeScript interfaces:
- `StravaTokenResponse`: `{ access_token, refresh_token, expires_at, athlete: { id, firstname, lastname } }`
- `StravaGear`: `{ id, name, primary, distance, brand_name, model_name, retired, weight }`
- `StravaAthlete`: `{ id, firstname, lastname, city, state, country, profile, measurement_preference }`
- `StravaActivity`: `{ id, name, sport_type, start_date_local, distance, moving_time, elapsed_time, total_elevation_gain, average_speed, max_speed, gear_id, kudos_count, calories }`

- [ ] **Step 3: Create `src/lib/strava/config.ts`**

Export `stravaConfig()` that reads `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_REDIRECT_URI` from `process.env` and throws if missing.
Export `stravaAuthUrl(state: string)` that builds the Strava OAuth URL with `scope=read,activity:read_all,profile:read_all`.

- [ ] **Step 4: Create `src/lib/strava/api.ts`**

Implement using `fetch` (no extra deps):
- `exchangeCodeForTokens(code)` → POST to `https://www.strava.com/oauth/token` with grant_type=authorization_code
- `refreshAccessToken(refreshToken)` → POST to `https://www.strava.com/oauth/token` with grant_type=refresh_token
- `fetchAthleteProfile(accessToken)` → GET `https://www.strava.com/api/v3/athlete`
- `fetchAthleteGear(accessToken)` → GET athlete profile, extract `.bikes` and `.shoes` arrays
- `fetchAthleteActivities(accessToken, params)` → GET `https://www.strava.com/api/v3/athlete/activities`

- [ ] **Step 5: Commit**

```bash
git add .env.example deploy/.env.production.example src/lib/strava/
git commit -m "feat(strava): add Strava API client with OAuth, gear, and activity fetching"
```

---

### Task 3: Strava OAuth Flow (Login + Callback)

**Files:**
- Modify: `src/lib/auth.config.ts` (add `/cliente` and `/api/cliente` to public routes)
- Create: `src/app/api/cliente/strava/route.ts` (initiate OAuth)
- Create: `src/app/api/cliente/strava/callback/route.ts` (handle callback)
- Create: `src/lib/strava/session.ts` (JWT cookie helpers)

**Interfaces:**
- Consumes: `stravaConfig()`, `stravaAuthUrl()`, `exchangeCodeForTokens()` from Task 2
- Produces:
  - GET `/api/cliente/strava` → redirect to Strava OAuth
  - GET `/api/cliente/strava/callback` → handle code, set session cookie, redirect to `/cliente`
  - `createClientSession(clientId: string)` → sets `cliente-session` httpOnly cookie
  - `getClientSession()` → `Promise<{ clientId: string } | null>`
  - `clearClientSession()` → removes the cookie

- [ ] **Step 1: Add `/cliente` and `/api/cliente` to public routes in auth.config.ts**

In the `authorized` callback, add `/cliente` and `/api/cliente/` to the `isPublicRoute` array.

- [ ] **Step 2: Create `src/lib/strava/session.ts`**

Client-area session using signed JWT stored in an httpOnly cookie named `cliente-session`:
- `createClientSession(clientId)` → sign JWT with `AUTH_SECRET`, set cookie with 30-day expiry
- `getClientSession()` → read cookie, verify JWT, return `{ clientId }` or null
- `clearClientSession()` → delete cookie

Use `jose` for JWT signing/verification (already a transitive dep of next-auth).

- [ ] **Step 3: Create `src/app/api/cliente/strava/route.ts`**

GET handler:
1. Generate random `state` string, store in short-lived cookie (`strava-oauth-state`, 10min, httpOnly)
2. Redirect to `stravaAuthUrl(state)`

- [ ] **Step 4: Create `src/app/api/cliente/strava/callback/route.ts`**

GET handler:
1. Verify `state` matches the cookie; clear the state cookie
2. Exchange `code` for tokens via `exchangeCodeForTokens(code)`
3. Find `Client` by `stravaAthleteId` = athlete.id from token response
4. If not found: look for a Client whose name approximately matches the athlete name (fuzzy); if still not found, redirect to `/cliente/vincular` (a future linking page) with the athlete info in a short-lived cookie
5. If found: update `stravaAccessToken`, `stravaRefreshToken`, `stravaTokenExpiresAt`
6. Call `createClientSession(client.id)`
7. Redirect to `/cliente`

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth.config.ts src/lib/strava/session.ts src/app/api/cliente/strava/
git commit -m "feat(strava): implement OAuth flow with session cookie for client area"
```

---

### Task 4: Token Refresh Middleware

**Files:**
- Create: `src/lib/strava/ensure-token.ts`

**Interfaces:**
- Consumes: `refreshAccessToken()` from Task 2, `getClientSession()` from Task 3
- Produces: `ensureStravaToken(clientId: string)` → `Promise<{ accessToken: string; client: Client } | null>`

- [ ] **Step 1: Create `src/lib/strava/ensure-token.ts`**

`ensureStravaToken(clientId)`:
1. Load Client from Prisma by id
2. If `stravaTokenExpiresAt` is within 10 minutes of now (or past), call `refreshAccessToken(stravaRefreshToken)`
3. Update Client with new tokens
4. Return `{ accessToken, client }` or null if refresh fails (token revoked)

- [ ] **Step 2: Commit**

```bash
git add src/lib/strava/ensure-token.ts
git commit -m "feat(strava): add token refresh helper for client area API routes"
```

---

### Task 5: Client Dashboard API — Financial Summary

**Files:**
- Create: `src/app/api/cliente/dashboard/route.ts`

**Interfaces:**
- Consumes: `getClientSession()` from Task 3, `ensureStravaToken()` from Task 4
- Produces: GET `/api/cliente/dashboard` → JSON with `financialSummary`, `equipment`, `recentActivities`, `maintenanceAlerts`

- [ ] **Step 1: Create `src/app/api/cliente/dashboard/route.ts`**

GET handler (protected by `getClientSession()`):

1. Load client with relations: `serviceOrders` (with services, products, equipments), `packages` (with usages), `equipments`
2. **Financial summary:**
   - `totalSpent`: sum of all non-VIP order `totalAmount`
   - `ordersCount`: count of service orders
   - `yearSpent`: sum for current year only
   - `yearOrdersCount`: count for current year
   - `activePackages`: count of ACTIVE packages
   - `remainingUses`: sum of (quantity - usages.count) for active packages
3. **Equipment with Strava km:**
   - For each equipment: load service history (services where this equipment appears via `OrderServiceEquipment`), compute `totalSpentOnEquipment`
   - If client has Strava token: call `fetchAthleteGear(accessToken)`, match by `stravaGearId`, add `totalDistance`, `retired` from Strava
   - Compute `kmSinceLastService`: current Strava km minus km at time of last service (stored nowhere yet — use current total distance for now; the last order date serves as reference)
4. **Recent activities** (if Strava connected):
   - `fetchAthleteActivities(accessToken, { per_page: 10 })`
   - Monthly summary: total distance, total time, count
5. **Maintenance alerts:**
   - Equipment where `kmSinceLastService > 2000` (configurable threshold later)

Return all data as JSON.

- [ ] **Step 2: Commit**

```bash
git add src/app/api/cliente/dashboard/
git commit -m "feat(strava): add client dashboard API combining Strava and system data"
```

---

### Task 6: Client Area Pages — Login and Dashboard

**Files:**
- Create: `src/app/(client-area)/layout.tsx`
- Create: `src/app/(client-area)/cliente/page.tsx`
- Create: `src/app/(client-area)/cliente/login/page.tsx`
- Create: `src/components/cliente/DashboardView.tsx`
- Create: `src/components/cliente/FinancialSummary.tsx`
- Create: `src/components/cliente/EquipmentList.tsx`
- Create: `src/components/cliente/ActivitySummary.tsx`
- Create: `src/components/cliente/ServiceHistory.tsx`
- Create: `src/components/cliente/MaintenanceAlerts.tsx`

**Interfaces:**
- Consumes: GET `/api/cliente/dashboard` from Task 5, `getClientSession()` from Task 3

- [ ] **Step 1: Create `src/app/(client-area)/layout.tsx`**

Minimal layout (no admin sidebar/header):
- Light background, centered container (max-w-lg like PublicOrderView)
- Company logo/name header (loaded from client's store.company)
- Simple navigation: dashboard only for now
- Redirect to `/cliente/login` if no session

- [ ] **Step 2: Create `src/app/(client-area)/cliente/login/page.tsx`**

Login page with:
- App logo/branding
- "Conectar com Strava" button linking to `/api/cliente/strava`
- Brief explanation: "Conecte seu Strava para ver seus equipamentos, km rodados e histórico de serviços"
- Strava brand button (orange, with Strava logo or icon)

- [ ] **Step 3: Create `src/components/cliente/FinancialSummary.tsx`**

Grid of 4 cards (matching the mockup):
- Total gasto (all time)
- Custo por km (totalSpent / totalStravaKm)
- Gasto este ano
- Pacotes ativos (count + remaining uses)

- [ ] **Step 4: Create `src/components/cliente/EquipmentList.tsx`**

For each equipment:
- Icon (bike/shoe based on Strava gear type, or generic wrench)
- Name + active/retired badge
- Total km (from Strava) + "Última revisão: X km" (from system)
- Progress bar showing km since last service vs 3000 km threshold
- Warning when over threshold

- [ ] **Step 5: Create `src/components/cliente/ActivitySummary.tsx`**

Cards showing:
- Km this month + activity count
- Could expand to weekly chart later

- [ ] **Step 6: Create `src/components/cliente/ServiceHistory.tsx`**

List of past services:
- Service name + equipment name + km at time
- Amount + date
- Most recent first

- [ ] **Step 7: Create `src/components/cliente/MaintenanceAlerts.tsx`**

Warning cards for equipment needing maintenance:
- Equipment name + km since last service
- "Recomendamos uma revisão a cada X km"

- [ ] **Step 8: Create `src/components/cliente/DashboardView.tsx`**

Compose all sections in order:
1. FinancialSummary
2. EquipmentList
3. MaintenanceAlerts (only if any)
4. ActivitySummary (only if Strava connected)
5. ServiceHistory

- [ ] **Step 9: Create `src/app/(client-area)/cliente/page.tsx`**

Server component:
1. `getClientSession()` — redirect to login if null
2. Fetch dashboard data server-side (call the same logic as the API route, or use internal fetch)
3. Render `<DashboardView data={...} />`

- [ ] **Step 10: Commit**

```bash
git add src/app/(client-area)/ src/components/cliente/
git commit -m "feat(strava): add client area pages with dashboard, login, and all UI components"
```

---

### Task 7: Equipment-Strava Gear Linking (Admin Side)

**Files:**
- Modify: `src/app/(authenticated)/clients/[id]/page.tsx` (or its equipment section)
- Create: `src/app/api/equipments/[id]/strava/route.ts`

**Interfaces:**
- Consumes: `fetchAthleteGear()` from Task 2, `ensureStravaToken()` from Task 4
- Produces: PATCH `/api/equipments/:id/strava` → `{ stravaGearId }` to link/unlink

- [ ] **Step 1: Create `src/app/api/equipments/[id]/strava/route.ts`**

PATCH handler:
1. Require auth (admin/employee)
2. Accept `{ stravaGearId: string | null }`
3. Update the equipment's `stravaGearId`
4. Return updated equipment

GET handler:
1. Load the equipment's client
2. If client has Strava token, fetch their gear via `fetchAthleteGear`
3. Return available Strava gear list for linking

- [ ] **Step 2: Add Strava gear linking UI to equipment management**

In the client detail page or equipment edit form:
- If client has Strava connected: show a dropdown of Strava gear to link
- Show current link status ("Vinculado ao Strava: Laranjinha — 5.544 km")
- Button to unlink

- [ ] **Step 3: Commit**

```bash
git add src/app/api/equipments/ src/app/(authenticated)/clients/
git commit -m "feat(strava): add equipment-gear linking from admin client detail page"
```

---

### Task 8: Logout and Strava Disconnect

**Files:**
- Create: `src/app/api/cliente/logout/route.ts`
- Create: `src/app/api/cliente/strava/disconnect/route.ts`

**Interfaces:**
- Consumes: `getClientSession()`, `clearClientSession()` from Task 3

- [ ] **Step 1: Create logout route**

POST `/api/cliente/logout`:
1. `clearClientSession()`
2. Redirect to `/cliente/login`

- [ ] **Step 2: Create Strava disconnect route**

POST `/api/cliente/strava/disconnect`:
1. Get client from session
2. Clear `stravaAccessToken`, `stravaRefreshToken`, `stravaTokenExpiresAt` (keep `stravaAthleteId` for re-linking)
3. Clear client session
4. Redirect to `/cliente/login`

- [ ] **Step 3: Add logout/disconnect buttons to client area layout**

Menu or profile dropdown with:
- "Sair" (logout)
- "Desconectar Strava" (revoke + logout)

- [ ] **Step 4: Commit**

```bash
git add src/app/api/cliente/logout/ src/app/api/cliente/strava/disconnect/
git commit -m "feat(strava): add logout and Strava disconnect for client area"
```

---

### Task 9: Strava Account Linking Page (New Client Flow)

**Files:**
- Create: `src/app/(client-area)/cliente/vincular/page.tsx`
- Create: `src/app/api/cliente/vincular/route.ts`

**Interfaces:**
- Consumes: Strava athlete info from OAuth callback (Task 3)

- [ ] **Step 1: Create linking API route**

POST `/api/cliente/vincular`:
1. Read athlete info from short-lived cookie (set by callback)
2. Accept `{ phone }` from form body
3. Find client by phone number in the system
4. If found and no `stravaAthleteId` yet: link, set tokens, create session, redirect to `/cliente`
5. If found but already linked to different Strava: error message
6. If not found: "Cliente não encontrado. Peça à loja para cadastrá-lo primeiro."

- [ ] **Step 2: Create linking page**

Simple form:
- Show Strava athlete name and profile picture
- "Para vincular sua conta Strava, informe o telefone cadastrado na loja"
- Phone input + "Vincular" button
- Error/success feedback

- [ ] **Step 3: Commit**

```bash
git add src/app/(client-area)/cliente/vincular/ src/app/api/cliente/vincular/
git commit -m "feat(strava): add Strava account linking page for new clients"
```

---

### Task 10: Final Polish and Testing

**Files:**
- Various: responsive tweaks, empty states, error handling

- [ ] **Step 1: Add empty states to all dashboard sections**

- FinancialSummary with zero values
- EquipmentList: "Nenhum equipamento cadastrado"
- ActivitySummary: "Conecte ao Strava para ver suas atividades"
- ServiceHistory: "Nenhum serviço realizado ainda"
- MaintenanceAlerts: none shown when no alerts

- [ ] **Step 2: Test responsive layout (mobile-first)**

The client area is primarily mobile — test at 375px width.

- [ ] **Step 3: Add Strava env vars to deploy/.env.production.example**

Ensure production template includes `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_REDIRECT_URI`.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(strava): polish client area with empty states and responsive layout"
```
