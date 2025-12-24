# CESYUM SAS - System Architecture

## Overview

CESYUM is a time-tracking SaaS platform with a unique architecture that separates **local activity tracking** from **centralized data storage**. The system consists of three main components:

1. **Desktop Application** - Local tracking + temporary storage + HTTP API
2. **Web Backend** - Stateless API bridge + analytics engine
3. **Web Frontend** - User interface for validation/editing

This architecture enables **user validation before database upload**, which happens on the Web application.

---

## Core Architectural Principle

```
Desktop App tracks activity → Stores LOCALLY → Web UI validates/edits → THEN uploads to PostgreSQL
```

**Key Insight**: The desktop application **NEVER directly writes to the database during tracking**. All timestamps are stored locally in JSON files until the user validates them through the web interface.

---

## Data Flow Diagrams

### 1. TRACKING PHASE (Desktop Only - No Database)

```
┌──────────────────────────────────────┐
│  Desktop App (Running Locally)       │
│  • Tracks active window/browser tabs │
│  • Matches clients automatically     │
│  • Calculates idle time              │
│  • Stores everything LOCALLY         │
└─────────────┬────────────────────────┘
              │
              ▼
      📁 logs/timestamps/
         timestamps_YYYY-MM-DD.json
         (LOCAL FILE STORAGE)

         Example:
         timestamps_2025-11-29.json
         [
           {
             "timestamp_id": 1732896000123,
             "user_id": 2,
             "process_name": "EXCEL.EXE",
             "client_id": 45,
             "start_time": "2025-11-29T09:00:00Z",
             "duration": 1800000,
             ...
           }
         ]
```

**Important**: During this phase, **NO database access occurs**. The desktop app runs completely independently.

---

### 2. WEB AUTHENTICATION (Web → Desktop Bridge)

```
┌────────────────┐
│  Web Frontend  │  User visits http://localhost:3000/login
│  (Port 3000)   │  Enters email/password
└────────┬───────┘
         │ HTTP POST /api/web/login
         ▼
┌────────────────┐
│  Web Backend   │  Authenticates user
│  (Port 8082)   │  Issues JWT token
└────────┬───────┘
         │ HTTP GET /api/desktop/settings
         │ Authorization: Bearer <JWT>
         ▼
┌────────────────┐  DesktopBridge
│  Desktop API   │◄──────────────────────────────────┐
│  (Port 8083)   │                                    │
└────────┬───────┘                                    │
         │                                            │
         │ Authenticates user session                │
         │ Starts tracking for this user             │
         ▼                                            │
  Tracking starts                          Web Backend makes HTTP
  Logs to local files                      calls to Desktop API
```

**Flow**:
1. User logs in through web frontend
2. Web backend validates credentials, issues JWT
3. Web backend notifies desktop app via HTTP bridge
4. Desktop app starts tracking session for that user
5. All activity logged to `logs/timestamps/timestamps_YYYY-MM-DD.json`

---

### 3. SYNC/VALIDATION WORKFLOW (Web Requests Local Data)

```
┌────────────────┐
│  Web Frontend  │  User: "Show me timestamps for Nov 1-7"
└────────┬───────┘
         │ HTTP POST /api/web/sync/process
         │ Body: { startDate: "2025-11-01", endDate: "2025-11-07" }
         ▼
┌────────────────┐
│  Web Backend   │  Request: Give me user's local timestamps
└────────┬───────┘
         │ DesktopBridge.syncProcess(userId, startDate, endDate)
         │ HTTP POST /api/desktop/sync/process
         ▼
┌────────────────┐
│  Desktop API   │  Reads local log files
│  (Port 8083)   │  Filters by date range
└────────┬───────┘  Applies smart filters (Phase 2.7)
         │
         ▼
  📁 logs/timestamps/timestamps_2025-11-01.json
  📁 logs/timestamps/timestamps_2025-11-02.json
  📁 ...
         │
         │ Read files, parse JSON, filter
         ▼
┌────────────────┐
│  Desktop API   │  Returns filtered timestamps
│                │  (NOT uploaded to database yet!)
└────────┬───────┘
         │ JSON response
         ▼
┌────────────────┐
│  Web Backend   │  Forwards to frontend
└────────┬───────┘
         │
         ▼
┌────────────────┐
│  Web Frontend  │  Displays timestamps for user review
│                │  User can edit, validate, or reject
└────────────────┘
```

**Critical**: At this point, timestamps are still **ONLY in local files**, NOT in the database.

---

### 4. USER EDITS (Web → Desktop → Local Files)

```
┌────────────────┐
│  Web Frontend  │  User: "Change timestamp's client from X to Y"
└────────┬───────┘  User: "Split this 2-hour block into two parts"
         │ HTTP POST /api/web/sync/save-edits
         │ Body: { batchId, edits: [...] }
         ▼
┌────────────────┐
│  Web Backend   │  Forward edit request
└────────┬───────┘
         │ DesktopBridge.syncEditsSave(userId, batchId, edits)
         │ HTTP POST /api/desktop/sync/edits/save
         ▼
┌────────────────┐
│  Desktop API   │  Receives edit operations
└────────┬───────┘
         │ Calls EditStateManager
         ▼
┌────────────────┐
│EditStateManager│  Saves edits as overlay
└────────┬───────┘  (Non-destructive editing)
         │
         ▼
  📁 logs/edits/edit_{userId}_{batchId}.json

  Example:
  {
    "userId": 2,
    "batchId": "batch_abc123",
    "edits": [
      {
        "timestamp_id": 1732896000123,
        "_editType": "modified",
        "updatedFields": {
          "client_id": 47,    ← Changed from 45 to 47
          "edited_at": "2025-11-29T10:30:00Z",
          "edited_by": 2
        }
      }
    ]
  }
```

**Key Points**:
- Edits stored as **overlays**, not applied to original logs
- Original `timestamps_*.json` files remain unchanged
- Edit overlays can be discarded, reapplied, or modified
- **STILL no database writes**

---

### 5. UPLOAD TO DATABASE (After user validation)

```
┌────────────────┐
│  Web Frontend  │  User: "Upload validated timestamps"
└────────┬───────┘  (Clicks "Confirm & Upload" button)
         │ HTTP POST /api/web/sync/upload-validated
         │ Body: { batchId, dates: ["2025-11-01", "2025-11-02"] }
         ▼
┌────────────────┐
│  Web Backend   │  Forward upload request
└────────┬───────┘
         │ DesktopBridge.syncUpload(userId, batchId, dates)
         │ HTTP POST /api/desktop/sync/upload
         ▼
┌────────────────┐
│  Desktop API   │  Calls WebSyncService.uploadValidatedBatch()
└────────┬───────┘
         │
         ▼
┌────────────────┐
│ WebSyncService │  1. Loads local timestamps from logs/timestamps/
│                │  2. Applies edit overlays from logs/edits/
│                │  3. Runs Phase 3 (Validation)
└────────┬───────┘  4. Triggers Phase 4 (Upload)
         │
         ▼
┌─────────────────┐
│SyncTriggerMgr  │  runPhase4_Upload(batchId)
└────────┬────────┘
         │
         ▼
┌──────────────────┐
│DatabaseUploadSvc │  • Pre-validates timestamps
│                  │  • Checks for duplicates
│                  │  • Uses PostgreSQL transactions
└────────┬─────────┘  • Batch inserts to database
         │
         ▼
    ┌──────────────┐
    │  PostgreSQL  │  ← ONLY NOW data enters database!
    │   Database   │
    └──────────────┘

    INSERT INTO timestamps (
      timestamp_id, user_id, process_name, client_id,
      start_time, end_time, duration, ...
    ) VALUES (...);
```

**CORRECTED Understanding**:

Yes, the **Desktop Application uploads to the database**, but:
1. **It happens ONLY when web backend requests it** via `/api/desktop/sync/upload`
2. The desktop app has `DatabaseUploadService` specifically for this purpose
3. The upload is triggered by user action in web frontend
4. This is a **controlled, validated upload** - not automatic tracking

**Why this architecture makes sense**:
- Desktop app has access to local files (logs/timestamps/, logs/edits/)
- Desktop app can efficiently process and merge edits
- Desktop app uses `DatabaseUploadService` for safe, transactional uploads
- Web backend remains stateless (no file system access needed)

---

### 6. ANALYTICS (Web Backend → Database Directly)

```
┌────────────────┐
│  Web Frontend  │  User: "Show me analytics dashboard"
└────────┬───────┘  "Client time breakdown for November"
         │ HTTP GET /api/web/analytics/clients?startDate=...&endDate=...
         ▼
┌────────────────┐
│  Web Backend   │  Uses AnalyticsService
└────────┬───────┘  Direct SQL queries (no desktop bridge)
         │
         │ SELECT client_id, client_name,
         │        SUM(duration) as total_time
         │ FROM timestamps
         │ WHERE user_id = $1
         │   AND start_time >= $2
         │   AND start_time < $3
         │ GROUP BY client_id, client_name
         ▼
    ┌──────────────┐
    │  PostgreSQL  │  Returns aggregated results
    │   Database   │
    └──────┬───────┘
         │
         ▼
┌────────────────┐
│  Web Backend   │  Returns analytics data
└────────┬───────┘
         │
         ▼
┌────────────────┐
│  Web Frontend  │  Renders charts, graphs, tables
└────────────────┘
```

**Important**: Analytics queries read **only uploaded data** from PostgreSQL. They don't see local files.

---

## Component Details

### Desktop Application

**Location**: Will be in `desktop/` after restructuring

**Purpose**:
- Track user activity (active window, browser tabs, idle time)
- Match activity to clients using intelligent algorithms
- Store timestamps locally in JSON files
- Expose HTTP API for web backend to request data
- Upload validated timestamps to database when requested

**Key Files**:
- `app.js` - Main entry point
- `db.js` - PostgreSQL connection pool (for desktop use)
- `config/database.json` - Database configuration for upload service
- `src/api/DesktopAPIServer.js` - HTTP API (port 8083)
- `src/models/TimestampLogger.js` - Writes to local JSON files
- `src/services/WebSyncService.js` - Handles upload coordination
- `src/services/DatabaseUploadService.js` - Safe database uploads (creates own pool from config)
- `src/services/EditStateManager.js` - Manages edit overlays

**Database Usage**:
- Desktop app has TWO ways to access PostgreSQL:
  1. `db.js` pool - Used by app.js and some services
  2. `DatabaseUploadService` - Creates its own pool from `config/database.json`
- This separation allows upload service to have custom connection settings (batch size, timeouts, etc.)

**Local Storage Structure**:
```
logs/
├── timestamps/           # Activity logs (one file per day)
│   ├── timestamps_2025-11-29.json
│   └── timestamps_2025-11-30.json
├── edits/               # User edit overlays
│   └── edit_{userId}_{batchId}.json
├── patches/             # Sync batch metadata
├── patched/             # Processed batch outputs
└── sync/                # Sync state tracking
```

**Ports**:
- `8081` - WebSocket server (for browser extensions)
- `8083` - HTTP API (for web backend communication)

---

### Web Backend

**Location**: Will be in `web-backend/` after restructuring
**Current file**: `app-backend.js` (to be renamed to `server.js`)

**Purpose**:
- Stateless API server for web frontend
- Bridge between frontend and desktop app (via DesktopBridge)
- Direct analytics queries to PostgreSQL
- JWT authentication

**Key Files**:
- `server.js` - Main entry point (currently `app-backend.js`)
- `db.js` - PostgreSQL connection pool (for web backend use)

**Key Services**:
- `DesktopBridge.js` - HTTP client to Desktop API (port 8083)
- `AnalyticsService.js` - SQL queries for analytics (uses db.js pool)
- `AuthService.js` - User authentication, JWT tokens (uses db.js pool)

**Database Usage**:
- Web backend uses `db.js` pool for ALL database operations
- Direct SQL queries for analytics, user management, authentication
- No local file access - everything through database or desktop bridge

**Communication Patterns**:
```javascript
// Pattern 1: Request local data from desktop
const timestamps = await desktopBridge.syncProcess(userId, startDate, endDate);
// Desktop reads local files, returns JSON

// Pattern 2: Trigger upload to database
const result = await desktopBridge.syncUpload(userId, batchId, dates);
// Desktop uploads its local files to PostgreSQL

// Pattern 3: Direct database analytics
const analytics = await analyticsService.getClientTimeBreakdown(startDate, endDate);
// Direct PostgreSQL query, no desktop involvement
```

**Port**: `8082`

---

### Web Frontend

**Location**: `web/` (already well-organized)

**Purpose**:
- User interface for login, dashboard, analytics
- Timestamp validation and editing UI
- Real-time activity status display

**Technology**: Next.js (React)

**Port**: `3000` (development)

---

## Proposed Directory Structure

```
V2_CESYUM_SAS/
│
├── README.md
├── .gitignore
├── docs/
│   ├── ARCHITECTURE.md          # This file
│   ├── API.md                   # API endpoint documentation
│   └── DEPLOYMENT.md            # Containerization guide
│
├── database/
│   ├── schema.sql
│   ├── analytics_views.sql
│   ├── migrations/
│   └── test-data/
│       └── generate_timestamps.js
│
├── shared/                       # Minimal shared code (optional)
│   └── constants/               # Only if truly shared constants exist
│
├── desktop/                      #  DESKTOP APPLICATION (not present in this repository as per request)
│   ├── README.md
│   ├── package.json
│   ├── .env.example
│   ├── app.js                   # Main entry point
│   ├── cli.js
│   ├── db.js                    # Desktop PostgreSQL connection pool
│   │
│   ├── config/
│   │   └── database.json        # Database config for DatabaseUploadService
│   │
│   ├── src/
│   │   ├── api/
│   │   │   └── DesktopAPIServer.js      # HTTP API (port 8083)
│   │   │
│   │   ├── models/                       # Tracking models
│   │   │   ├── SessionManager.js
│   │   │   ├── ProcessManager.js
│   │   │   ├── TimestampLogger.js        # ★ Logs to LOCAL files
│   │   │   ├── Process.js
│   │   │   ├── ExcelProcess.js
│   │   │   ├── WordProcess.js
│   │   │   └── ... (all process types)
│   │   │
│   │   ├── services/
│   │   │   ├── WebSocketServer.js        # For extensions (port 8081)
│   │   │   ├── ExtensionDataProcessor.js
│   │   │   ├── ClientMatcher.js
│   │   │   ├── ClientService.js
│   │   │   ├── AuthService.js
│   │   │   ├── DatabaseUploadService.js  # -Uploads to PostgreSQL
│   │   │   ├── EditStateManager.js       # -Manages edit overlays
│   │   │   ├── WebSyncService.js         # -Upload coordination
│   │   │   ├── SyncTriggerManager.js
│   │   │   └── ... (other services)
│   │   │
│   │   └── config/
│   │       ├── idle_detection.json
│   │       ├── display.json
│   │       ├── tracking.json
│   │       └── stopwords.json
│   │
│   ├── logs/                             # -LOCAL DATA STORAGE
│   │   ├── timestamps/                   # Activity logs (per day)
│   │   │   └── timestamps_YYYY-MM-DD.json
│   │   ├── edits/                        # Edit overlays
│   │   ├── patches/                      # Sync batches
│   │   ├── patched/                      # Processed outputs
│   │   └── sync/                         # Sync state
│   │
│   └── cache/
│       └── clients.json
│
├── web-backend/                  # -> WEB BACKEND
│   ├── README.md
│   ├── package.json
│   ├── .env.example
│   ├── server.js                # Main entry (rename from app-backend.js)
│   ├── db.js                    # Web backend PostgreSQL connection pool
│   │
│   └── src/
│       ├── services/
│       │   ├── DesktopBridge.js         # HTTP client to Desktop API
│       │   ├── AnalyticsService.js      # Direct PostgreSQL queries
│       │   ├── AuthService.js
│       │   └── UserSettingsManager.js
│       │
│       └── routes/                       # (Optional: extract from server.js)
│
├── web/                          # ->WEB FRONTEND
│   ├── (existing Next.js structure - no changes needed)
│
├── extension/                    # ->BROWSER EXTENSION
│   ├── (existing structure - no changes needed)
│
├── tests/
│   ├── desktop/
│   ├── web-backend/
│   └── integration/
│
└── scripts/
    └── deployment/
```

---

## Environment Configuration

### Desktop `.env.example`

```env
# Desktop App Configuration
DESKTOP_API_PORT=8083          # HTTP API for web backend
WEBSOCKET_PORT=8081           # WebSocket for extensions

# Database (for uploads only)
PGUSER=postgres
PGHOST=localhost
PGDATABASE=cesyum_sas
PGPASSWORD=your_password
PGPORT=5432

# Behavior
LOG_LEVEL=info
AUTO_START_SESSION=false
AUTO_LOGIN_EMAIL=
AUTO_LOGIN_PASSWORD=

# Tracking
EXCLUDED_DOMAINS=localhost,127.0.0.1
INTENSIVE_TRACKING_DOMAINS=cegid.com,sage.com
```

### Web Backend `.env.example`

```env
# Web Backend Configuration
WEB_BACKEND_PORT=8082
DESKTOP_API_URL=http://localhost:8083    # ★ Desktop bridge
DESKTOP_API_TIMEOUT=10000

# Database (for analytics)
PGUSER=postgres
PGHOST=localhost
PGDATABASE=cesyum_sas
PGPASSWORD=your_password
PGPORT=5432

# Authentication
JWT_SECRET=your-secret-key
JWT_EXPIRY=8h

# CORS
CORS_ORIGINS=http://localhost:3000
NODE_ENV=development
```

### Web Frontend `.env.local.example`

```env
# Web Frontend Configuration
NEXT_PUBLIC_API_URL=http://localhost:8082
```

---
