# 🏦 LoanVault — Loan Management System

A full-stack **MERN** (MongoDB, Express, React, Node.js) Loan Management System with **DaisyUI** for the UI layer. Features secure authentication, role-based access control (RBAC), two-factor authentication (2FA), a complete loan application workflow, and comprehensive customer (borrower) management with KYC verification.

---

## 📋 Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Architecture](#-architecture)
- [Prerequisites](#-prerequisites)
- [Installation & Setup](#-installation--setup)
- [Environment Configuration](#-environment-configuration)
- [Local services with Docker](#local-services-with-docker)
- [Testing](#testing)
- [Running the Application](#-running-the-application)
- [Demo Accounts](#-demo-accounts)
- [API Endpoints](#-api-endpoints)
- [Project Structure](#-project-structure)
- [Security Features](#-security-features)
- [Production Deployment](#-production-deployment)

---

## ✨ Features

### 🔐 User & Role Management
- **User Authentication**: Registration, login/logout, session management with JWT (access + refresh tokens)
- **Email Verification**: Account activation via email verification links
- **Password Reset**: Secure password recovery via email
- **Multi-Role Access**:
  - **Admin** — Full system access, user management, configuration, reporting
  - **Loan Officer** — Manage/evaluate/process loan applications, verify KYC
  - **Manager/Approver** — Review and approve/reject loan applications, assess risk
  - **Customer/Borrower** — Submit applications, view loan status, create borrower profile
- **RBAC**: Fine-grained role-based access control with permission mapping
- **Two-Factor Authentication (2FA)**: Optional TOTP via authenticator apps (Google Authenticator, Authy, etc.) with backup codes
- **Account Security**: Password hashing (bcrypt, 12 rounds), account lockout after 5 failed attempts, rate limiting

### 👤 Customer (Borrower) Management
- **Customer Profile Creation**
  - Detailed borrower profiles with personal information (name, email, phone, DOB, gender, civil status, nationality)
  - Multi-step creation form with validation
  - PH-localized address fields (barangay, province, city)
  - Current and permanent address management
- **KYC (Know Your Customer) Verification**
  - Document upload system supporting PDF, JPG, PNG (max 5MB)
  - Document categories: Government ID, Proof of Address, Employment Proof, Income Proof, Other
  - PH-specific document types: SSS ID, PhilHealth ID, Postal ID, Voters ID, PRC ID, Barangay Certificate, DTI Registration, ITR
  - Per-document verification/rejection workflow by officers
  - Overall KYC status tracking: Not Started → In Progress → Pending Review → Verified / Rejected
  - View uploaded documents in browser (images and PDFs)
- **Employment Information**
  - Employment status, employer details, position, department
  - Monthly income and years employed
  - Employer contact details
  - Other income sources
- **Customer Risk Profile**
  - Risk level categorization: Low, Medium, High
  - Risk score (0–100) with visual progress indicator
  - Risk factors tracking with positive/negative/neutral impact
  - Assessment history with officer attribution
- **Document Management**
  - Upload and store supporting documents (base64 storage)
  - Organized by category with document type classification
  - View and download uploaded files directly in browser
  - Document status tracking: Pending → Verified / Rejected
  - Rejection reasons for failed documents
- **Customer Loan History**
  - Complete record of all previous and active loans per borrower
  - Summary statistics: total loans, total borrowed, active, completed, rejected, defaulted
  - Direct links to individual loan detail pages
  - Loan details: amount, status, interest rate, term, monthly payment, dates

### 💰 Loan Management
- Multi-step loan application form with estimated monthly payment calculator (15% monthly rate)
- Loan workflow: Draft → Submitted → Under Review → Approved/Rejected → Disbursed
- Role-based loan actions (submit, process, approve, reject, disburse)
- Loan status timeline/history
- Notes system on each loan
- Search and filter loans
- Currency: Philippine Peso (₱)

### 📊 Dashboard & Reporting
- Role-specific dashboards with relevant KPIs
- Loan statistics by status and type
- Customer statistics with KYC and risk breakdowns (admin/officer)
- User distribution charts (admin)
- Activity audit logs

### 🎨 UI/UX
- DaisyUI components with custom light/dark themes
- Responsive sidebar layout with role-filtered navigation
- Theme toggle (light/dark)
- Toast notifications
- Loading states and page transition animations
- Tabbed interfaces for complex views (Customer Detail)
- Modal dialogs for document upload, KYC review, risk assessment
- Google Fonts: Outfit (headings), DM Sans (body), JetBrains Mono (code)

---

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 18, Vite, TailwindCSS, DaisyUI 4, React Router 6, Axios, React Hot Toast, React Icons, Recharts |
| **Backend** | Node.js, Express 4, Mongoose 8, JWT, bcryptjs, Speakeasy (2FA), QRCode, Nodemailer, pino (logging), zod (configuration) |
| **Database** | MongoDB |
| **Security** | Helmet, CORS, Rate Limiting, HTTP-only Cookies, Token Rotation |
| **Quality** | Vitest, Supertest, mongodb-memory-server, React Testing Library, MSW, Playwright, ESLint, Prettier, GitHub Actions |

---

## 🏗 Architecture

```
Client (React + DaisyUI)  ←→  API Server (Express)  ←→  MongoDB
     ↕                              ↕
  JWT Tokens                  Nodemailer (SMTP)
  (httpOnly cookies)          Email Verification
                              Password Reset
                              2FA OTP
```

---

## 📦 Prerequisites

- **Node.js** 22 or newer (the test and lint tools need at least 20.19)
- **npm** ≥ 9.x
- **MongoDB** ≥ 6.0 (local, MongoDB Atlas, or the Docker setup in [Local services with Docker](#local-services-with-docker))
- **Docker** (optional), for the local services
- **Git**

---

## 🚀 Installation & Setup

### 1. Clone / Extract the project

```bash
# If downloaded as zip:
unzip loan-management-system.zip
cd loan-management-system
```

### 2. Install all dependencies

```bash
# Install root, server, and client dependencies
npm run install:all

# Or install individually:
npm install
cd server && npm install
cd ../client && npm install
```

### 3. Configure environment variables

```bash
# Copy the template
cp server/.env.example server/.env

# Edit with your settings
nano server/.env
```

### 4. Seed the database

```bash
cd server
npm run seed
```

This creates demo accounts (see Demo Accounts below).

### 5. Start development servers

```bash
# From root directory — starts both server and client
npm run dev

# Or start separately:
npm run server:dev    # Backend on port 5000
npm run client:dev    # Frontend on port 5173
```

### 6. Open your browser

```
http://localhost:5173
```

---

## ⚙️ Environment Configuration

Copy `server/.env.example` to `server/.env`. Every setting in the example has a comment.

| Variable | Required | Notes |
|----------|----------|-------|
| `NODE_ENV` | Yes | `development`, `test`, or `production` |
| `MONGODB_URI` | Yes | Starts with `mongodb://` or `mongodb+srv://`. The example points at the Docker replica set. It also connects to a plain local MongoDB, but transactions need a replica set. |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Yes | In production, each must be at least 32 characters, the two must differ, and neither may be the `.env.example` placeholder. |
| `CLIENT_URL` | Yes | The client's address, for CORS and email links |
| `PORT` | No | Default `5000` |
| `EMAIL_TRANSPORT` | No | `console` prints each email, links included, to the API log. `smtp` sends it. Default: `console` in development, `smtp` everywhere else. Production refuses `console`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | For `smtp` | The example points at Mailpit. Leave `SMTP_USER` empty for a server that needs no login. |
| `EMAIL_FROM`, `EMAIL_FROM_NAME` | No | The sender of every email |
| `LOG_LEVEL` | No | `fatal`, `error`, `warn`, `info` (default), `debug`, `trace`, or `silent` |
| `JWT_EXPIRE`, `JWT_REFRESH_EXPIRE`, `TWO_FA_APP_NAME`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | No | Token lifetimes, the app name shown in authenticator apps, and the general rate limit |
| `REDIS_URL`, `S3_*` | No | Point at the Docker services. Nothing reads them yet. Phase 4 uses `S3_*`. |

The API checks these settings when it starts. If any are missing or invalid, it prints their names, never their values, and exits. When a host such as Vercel imports the app instead, it throws the same error, so the deployment shows it.

Logs are JSON lines on standard output, and readable text lines in development. Passwords, tokens, cookies, authorization headers, 2FA secrets, and file contents are replaced with `[Redacted]`. Request logs leave out headers, and hide the token in email verification and password reset links.

---

## Local services with Docker

Docker is optional: the API runs against any MongoDB, including a plain local installation. Later phases need the services in `docker-compose.yml`. Every port is published on 127.0.0.1 only, so nothing is reachable from your network.

| Service | Address | Used for |
|---------|---------|----------|
| MongoDB 7, single-node replica set `rs0` | `localhost:27017` | The database. Transactions need a replica set. |
| Redis 7 | `localhost:6379` | Shared rate limits and background jobs in later phases |
| MinIO (S3-compatible storage) | API `localhost:9000`, console http://localhost:9001 | KYC documents, from phase 4. Bucket `loanvault-documents`, user `loanvault`, password `loanvault-local-secret` |
| Mailpit | SMTP `localhost:1025`, inbox http://localhost:8025 | Catches every email the API sends |

```bash
docker compose up -d       # Start all services
docker compose ps          # Wait until mongo, redis, minio, and mailpit show "healthy"
docker compose logs mongo  # Show one service's log
docker compose stop        # Stop the services and keep their data
docker compose down -v     # Remove the services and delete their data
```

The defaults in `server/.env.example` point at these services. To read emails in Mailpit instead of the API log, set `EMAIL_TRANSPORT=smtp` in `server/.env`.

- On its first start, the MongoDB health check creates the replica set.
- The `minio-bucket` container creates the bucket and then exits. Because it exits, `docker compose up --wait` reports an error even when everything works, so check `docker compose ps` instead.
- If a port is already taken, choose another one in your shell or in a `.env` file next to `docker-compose.yml`, with `MONGO_PORT`, `REDIS_PORT`, `MINIO_API_PORT`, `MINIO_CONSOLE_PORT`, `MAILPIT_SMTP_PORT`, or `MAILPIT_UI_PORT`. Then use the same port in `server/.env`. For example, some VPN and security software on Windows holds port 1025: set `MAILPIT_SMTP_PORT=2525` and `SMTP_PORT=2525`.
- MinIO no longer publishes container images, so the file uses Chainguard's build of MinIO (`cgr.dev/chainguard/minio`). Chainguard publishes it free only under the `latest` tag.
- Without Docker, a plain local MongoDB works with the same `MONGODB_URI`, except for features that need transactions.

---

## Testing

The test and lint tools need Node.js 22 (at least 20.19). The first server test run downloads MongoDB 7.0 (about 600 MB) to `~/.cache/mongodb-binaries`, so it takes a few minutes. Later runs take about 20 seconds.

| Task | Command |
|------|---------|
| Server and client tests | `npm test` |
| Server tests | `npm run test:server` |
| Client tests | `npm run test:client` |
| Rerun tests on every change | `cd server && npm run test:watch` (or `cd client`) |
| Server test coverage | `cd server && npm run test:coverage`, report in `server/coverage/` |
| End-to-end test | `npm run test:e2e`, after `npx playwright install chromium` once |
| Lint | `npm run lint` |
| Apply lint fixes that need no judgment | `npm run lint:fix` |
| Format | `npm run format` |
| Check formatting | `npm run format:check` |

**Server tests** (`server/test/`) use Vitest and Supertest against an in-memory MongoDB replica set, so they need no database, no Docker, and no `.env`. Each test file runs in its own process with its own database. `server/test/setup.js` starts that database, sets the test environment, and clears the data after each test. Emails are collected in memory and never sent. The helpers in `server/test/support/` are:

- `createUser(role, overrides)`: an active, verified user who can log in with `TEST_PASSWORD`
- `agentFor(role)`: creates a user, logs in through the API, and keeps the session cookies. `agent.user` is that user.
- `createCustomer(...)` and `createLoan(...)` save a record directly. `buildCustomer`, `buildLoan`, `buildKycDocument`, and `buildRegistration` return valid request bodies.

Tests for known bugs are skipped, and each name starts with the item's id from `.pi/prompts/fix-security.md` or `.pi/prompts/fix-bugs.md`, for example `SEC-01: rejects a valid code when the password step was skipped`. Each one describes the fixed behavior and fails today. The phase that fixes the item removes `.skip`.

**Client tests** (`client/src/**/*.test.jsx`) use Vitest, React Testing Library, and jsdom. MSW answers API requests (`client/src/test/server.js`), and any request a test did not declare fails it.

**The end-to-end test** (`e2e/smoke.spec.mjs`) uses Playwright: each demo account logs in and sees its dashboard. It starts its own API on port 5100, with an in-memory database and the seeded demo accounts, and the client on port 5273. It needs no MongoDB and never touches your development data.

**Lint and format.** ESLint (`eslint.config.mjs`) checks the server as Node.js CommonJS code, and the client with the React, React Hooks, and jsx-a11y rules. Prettier (`.prettierrc.json`) uses 2 spaces, single quotes, semicolons, and lines up to 120 characters. Markdown files are not formatted. The existing code has 132 lint errors and 9 warnings, listed by rule in `.pi/ROADMAP.md`, so `npm run lint` fails until they are fixed.

**Continuous integration** (`.github/workflows/ci.yml`) runs on every push and pull request, with Node.js 22: lint, the server tests, the client tests, and the client build. Lint results are reported, but do not fail the build until the existing errors are fixed. To include the end-to-end test, run the workflow by hand from the Actions tab.

---

## 👥 Demo Accounts

After running `npm run seed`:

| Role | Email | Password |
|------|-------|----------|
| **Admin** | admin@loanmanagement.com | Admin@1234 |
| **Loan Officer** | officer@loanmanagement.com | Officer@1234 |
| **Manager** | manager@loanmanagement.com | Manager@1234 |
| **Customer** | customer@loanmanagement.com | Customer@1234 |

> Quick-fill buttons are provided on the login page.

---

## 📡 API Endpoints

### Authentication — `/api/auth`

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/register` | Register new user | No |
| POST | `/login` | Login | No |
| POST | `/verify-2fa` | Verify 2FA code | No |
| GET | `/verify-email/:token` | Verify email | No |
| POST | `/forgot-password` | Request password reset | No |
| PATCH | `/reset-password/:token` | Reset password | No |
| POST | `/refresh` | Refresh access token | Cookie |
| POST | `/resend-verification` | Resend verification email | No |
| GET | `/me` | Get current user | Yes |
| PATCH | `/update-profile` | Update profile | Yes |
| PATCH | `/change-password` | Change password | Yes |
| POST | `/logout` | Logout | Yes |
| POST | `/2fa/enable` | Start 2FA setup | Yes |
| POST | `/2fa/confirm` | Confirm 2FA setup | Yes |
| POST | `/2fa/disable` | Disable 2FA | Yes |

### Users (Admin) — `/api/users`

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/` | List all users | Admin |
| POST | `/` | Create user | Admin |
| GET | `/stats` | User statistics | Admin |
| GET | `/activity-logs` | Activity audit log | Admin |
| GET | `/:id` | Get user details | Admin |
| PATCH | `/:id` | Update user | Admin |
| DELETE | `/:id` | Delete user | Admin |

### Loans — `/api/loans`

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/` | List loans (filtered by role) | Yes |
| POST | `/` | Create loan application | Yes |
| GET | `/stats` | Loan statistics | Yes |
| GET | `/:id` | Get loan details | Yes |
| PATCH | `/:id` | Update loan | Yes |
| DELETE | `/:id` | Delete loan | Yes |
| PATCH | `/:id/submit` | Submit draft loan | Customer |
| PATCH | `/:id/process` | Start review | Officer/Admin |
| PATCH | `/:id/approve` | Approve loan | Manager/Admin |
| PATCH | `/:id/reject` | Reject loan | Manager/Officer/Admin |
| PATCH | `/:id/disburse` | Disburse loan | Manager/Admin |
| POST | `/:id/notes` | Add note | Yes |

### Customers (Borrowers) — `/api/customers`

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/` | List all customers | Admin/Officer/Manager |
| POST | `/` | Create customer profile | Yes |
| GET | `/stats` | Customer statistics | Admin/Officer |
| GET | `/my-profile` | Get own customer profile | Customer |
| GET | `/:id` | Get customer details | Yes |
| PATCH | `/:id` | Update customer profile | Yes |
| DELETE | `/:id` | Delete customer | Admin |
| PATCH | `/:id/kyc/submit` | Submit KYC for review | Yes |
| PATCH | `/:id/kyc/review` | Verify or reject KYC | Admin/Officer |
| POST | `/:id/documents` | Upload KYC document | Yes |
| GET | `/:id/documents/:docId` | Get document file (base64) | Yes |
| DELETE | `/:id/documents/:docId` | Delete document | Yes |
| PATCH | `/:id/documents/:docId/review` | Verify or reject document | Admin/Officer |
| PATCH | `/:id/risk-profile` | Update risk assessment | Admin/Officer/Manager |
| GET | `/:id/loan-history` | Get customer loan history | Yes |

---

## 📁 Project Structure

```
loan-management-system/
├── package.json              # Root scripts: dev, build, test, lint, format
├── docker-compose.yml        # Local MongoDB, Redis, MinIO, Mailpit
├── eslint.config.mjs         # Lint rules for server and client
├── .prettierrc.json          # Formatting rules
├── playwright.config.mjs     # End-to-end test setup
├── .github/workflows/ci.yml  # Lint, tests, and build on every push
├── e2e/                      # End-to-end tests (Playwright)
├── .gitignore
├── README.md
│
├── server/                   # Express Backend
│   ├── package.json
│   ├── app.js                # Express app: middleware and routes
│   ├── server.js             # Entry point: connects, listens, shuts down; exports the app for Vercel
│   ├── vercel.json           # Vercel serverless deployment
│   ├── vitest.config.mjs
│   ├── .env.example
│   ├── config/
│   │   ├── env.js            # Loads and validates environment settings
│   │   ├── logger.js         # Structured logs with redaction (pino)
│   │   ├── database.js       # MongoDB connection, shared per process
│   │   ├── email.js          # Nodemailer setup
│   │   └── roles.js          # RBAC roles & permissions
│   ├── controllers/
│   │   ├── authController.js     # Auth logic (register, login, 2FA, etc.)
│   │   ├── userController.js     # Admin user management
│   │   ├── loanController.js     # Loan CRUD + workflow
│   │   └── customerController.js # Customer profiles, KYC, documents, risk
│   ├── middleware/
│   │   ├── auth.js           # JWT protection, role checks
│   │   ├── validation.js     # express-validator rules
│   │   ├── rateLimiters.js   # General and login rate limits
│   │   ├── requireDatabase.js # Connects on demand; 503 when MongoDB is unreachable
│   │   └── errorHandler.js   # Global error handler
│   ├── models/
│   │   ├── User.js           # User schema (auth, 2FA, sessions)
│   │   ├── Loan.js           # Loan schema (workflow, history)
│   │   ├── Customer.js       # Customer schema (KYC, documents, risk profile)
│   │   └── ActivityLog.js    # Audit log schema
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── userRoutes.js
│   │   ├── loanRoutes.js
│   │   └── customerRoutes.js
│   ├── seeds/
│   │   └── seedAdmin.js      # Database seeder
│   ├── test/                 # Server tests (Vitest, Supertest), setup, and helpers
│   └── utils/
│       ├── apiHelpers.js     # Error class, catch async, response helpers
│       ├── tokenUtils.js     # JWT generation, verification, cookies
│       └── emailTemplates.js # HTML email templates
│
└── client/                   # React Frontend
    ├── package.json
    ├── vite.config.js
    ├── vitest.config.js
    ├── tailwind.config.js    # DaisyUI themes
    ├── postcss.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── App.jsx           # Routes
        ├── index.css         # Tailwind + custom styles
        ├── context/
        │   ├── AuthContext.jsx  # Auth state management
        │   └── ThemeContext.jsx # Theme toggle
        ├── components/
        │   ├── common/
        │   │   └── ProtectedRoute.jsx
        │   └── layout/
        │       └── DashboardLayout.jsx  # Sidebar + topbar
        ├── pages/
        │   ├── Login.jsx
        │   ├── Register.jsx
        │   ├── ForgotPassword.jsx
        │   ├── ResetPassword.jsx
        │   ├── VerifyEmail.jsx
        │   ├── Dashboard.jsx
        │   ├── LoanList.jsx
        │   ├── LoanCreate.jsx
        │   ├── LoanDetail.jsx
        │   ├── CustomerList.jsx      # Customer directory with search & filters
        │   ├── CustomerForm.jsx      # Multi-step create/edit customer profile
        │   ├── CustomerDetail.jsx    # Tabbed view: Info, KYC, Risk, Loan History
        │   ├── UserManagement.jsx
        │   ├── ActivityLogs.jsx
        │   ├── Profile.jsx
        │   ├── Security.jsx
        │   ├── Unauthorized.jsx
        │   └── NotFound.jsx
        ├── test/             # Client test setup and the fake API (MSW)
        └── utils/
            ├── api.js        # Axios instance + interceptors
            └── helpers.js    # Constants, formatters, KYC/risk labels
```

---

## 🔒 Security Features

| Feature | Implementation |
|---------|---------------|
| Password Hashing | bcrypt with 12 salt rounds |
| JWT Tokens | Short-lived access (15min) + long-lived refresh (7d) |
| HTTP-Only Cookies | Tokens stored in secure, httpOnly cookies |
| Token Rotation | Refresh tokens rotated on each use; reuse detection |
| Account Lockout | 5 failed attempts → 30 minute lock |
| Rate Limiting | 100 req/15min (general), 20 req/15min (auth) |
| CORS | Restricted to configured client origin |
| Helmet | HTTP security headers |
| Input Validation | express-validator on all inputs |
| RBAC | Role → Permission mapping enforced server-side |
| 2FA | TOTP via Speakeasy + backup codes |
| Email Verification | SHA-256 hashed tokens, 24hr expiry |
| Password Reset | SHA-256 hashed tokens, 1hr expiry |
| XSS Protection | React auto-escaping + Helmet headers |
| File Validation | MIME type + file size checks on document uploads |
| KYC Compliance | Identity verification workflow with audit trail |
| Configuration Checks | The API refuses to start with missing settings, or in production with short, identical, or placeholder JWT secrets |
| Log Redaction | Passwords, tokens, cookies, and 2FA secrets never appear in logs |

---

## 🌐 Production Deployment

### 1. Build the client

```bash
cd client
npm run build
```

### 2. Configure production environment

```env
NODE_ENV=production
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/loandb
JWT_SECRET=<random-64-char-string>
JWT_REFRESH_SECRET=<random-64-char-string>
CLIENT_URL=https://your-domain.com
COOKIE_SECURE=true
```

The API refuses to start in production if `CLIENT_URL` is missing, if `JWT_SECRET` or `JWT_REFRESH_SECRET` is shorter than 32 characters, if the two are the same, or if either is the `.env.example` placeholder. On Vercel, set these in the project's environment variables before you deploy. To generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 3. Start the server

```bash
cd server
NODE_ENV=production node server.js
```

The Express server serves both the API and the React build in production.

### 4. Recommended deployment platforms

- **Server**: Railway, Render, DigitalOcean App Platform, AWS EC2
- **Database**: MongoDB Atlas (free tier available)
- **Frontend** (optional separate host): Vercel, Netlify

### 5. Production checklist

- [ ] Change all JWT secrets to strong random values
- [ ] Configure real SMTP credentials
- [ ] Enable HTTPS
- [ ] Set `COOKIE_SECURE=true`
- [ ] Set up MongoDB Atlas with IP whitelist
- [ ] Change default admin password
- [ ] Configure proper CORS origins
- [ ] Set up monitoring/logging (PM2, Datadog, etc.)
- [ ] Enable MongoDB replica set for transactions
- [ ] Set up automated backups
- [ ] Migrate document storage from base64/MongoDB to S3 or GCS for production scale
- [ ] Configure file upload size limits at reverse proxy level (Nginx/Cloudflare)

---

## 📄 License

This project is provided for educational and development purposes.

---

Built with ❤️ using the MERN Stack + DaisyUI
