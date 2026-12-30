# TicketSafe — Support Ticket System with Duplicate-Submission Protection

TicketSafe is a MERN-stack support ticket application designed to solve a common reliability problem in web applications: **duplicate ticket creation caused by double-clicks or network retries**. By enforcing idempotency keys with a unique compound index in MongoDB, repeated or concurrent submissions for the same action create **exactly one** ticket.

---

## Features

- **Idempotent Ticket Creation**: Every ticket submission includes a client-generated `Idempotency-Key` (UUID). MongoDB enforces uniqueness on `(userId, idempotencyKey)`, and the server catches duplicate key errors (`E11000`) to return the existing ticket instead of creating a duplicate.
- **Role-Based Access Control**:
  - **Users** can sign up, log in, raise tickets (title, description, priority), and view **only their own** tickets.
  - **Support Agents** can view **all** tickets, filter by `status` and `priority`, and transition tickets through `Open` → `In Progress` → `Closed`.
- **Input Validation & Clear Errors**: Validates required fields, string lengths, enum values (`Low`/`Medium`/`High`, `Open`/`In Progress`/`Closed`), and `Idempotency-Key` presence, returning structured `400`/`401`/`403`/`404` JSON responses.
- **Concurrent Submit Demo**: Includes a **"Test 5x Concurrent Submit"** button in the UI to demonstrate 5 simultaneous requests with the same key producing 1 ticket.

---

## Technologies Used

- **Frontend**: React 19, Vite 6, plain CSS (`client/`)
- **Backend**: Node.js, Express 4, Mongoose 8, JSON Web Tokens (`jsonwebtoken`), `bcryptjs` (`server/`)
- **Database**: MongoDB / MongoDB Atlas
- **Testing**: Node.js built-in test runner (`node:test`) + `supertest`

---

## Application Architecture

```text
TicketSafe/
├── client/                  # React + Vite frontend
│   ├── src/
│   │   ├── api.js           # Fetch wrapper with JWT & Idempotency-Key header
│   │   ├── App.jsx          # AuthForm, TicketForm (5x concurrent test), User/Agent Dashboards
│   │   └── styles.css       # Lightweight styling
│   └── vite.config.js       # Proxies /api/* to http://localhost:5000
└── server/                  # Express + Mongoose backend
    ├── src/
    │   ├── models/
    │   │   ├── User.js      # User schema (bcrypt password hashing, role: user | agent)
    │   │   └── Ticket.js    # Ticket schema + unique index { userId: 1, idempotencyKey: 1 }
    │   ├── middleware/
    │   │   └── auth.js      # requireAuth (JWT) & requireRole('agent')
    │   ├── routes/
    │   │   ├── auth.js      # POST /api/auth/signup, /login, GET /api/auth/me
    │   │   └── tickets.js   # POST /api/tickets, GET /api/tickets, PATCH /api/tickets/:id/status
    │   ├── app.js           # Express app configuration
    │   └── index.js         # MongoDB connection & server startup
    └── tests/
        └── tickets.test.js  # Integration tests for idempotency, isolation, validation, agent flow
```

### How Duplicate-Submission Protection Works
1. The client generates a UUID (`crypto.randomUUID()`) for a submission attempt and sends it in the `Idempotency-Key` header.
2. `POST /api/tickets` attempts `Ticket.create({ userId, title, description, priority, idempotencyKey })`.
3. If multiple identical requests arrive concurrently, MongoDB's unique compound index `{ userId: 1, idempotencyKey: 1 }` allows only the first insert to succeed (`201 Created`) and rejects the rest with error code `11000`.
4. The server catches `11000`, fetches the existing ticket for `(userId, idempotencyKey)`, and returns `200 OK` with `{ ticket, duplicate: true }`.

---

## Installation & Execution

### Prerequisites
- Node.js (v18+ recommended)
- A MongoDB Atlas cluster (or local MongoDB instance)

### 1. Backend Setup
```powershell
cd server
npm install
```
Create `server/.env` (see `server/.env.example`):
```env
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/ticketsafe?retryWrites=true&w=majority
JWT_SECRET=your-secret-key
```
Start the backend:
```powershell
npm run dev
```

### 2. Frontend Setup
```powershell
cd client
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Demonstration

- **User Flow**: Sign up as a `user`, fill out the ticket form, and click **Test 5x Concurrent Submit**. The UI sends 5 simultaneous `POST /api/tickets` requests with the same `Idempotency-Key` and confirms that only **1** ticket is created.
- **Agent Flow**: Sign up as an `agent`, filter tickets by status/priority, and move tickets from `Open` → `In Progress` → `Closed`.

---

## Testing & Known Limitations

### Running Tests
Ensure `MONGODB_URI` is set in `server/.env` (pointing to a test database), then run:
```powershell
cd server
npm test
```
The test suite (`server/tests/tickets.test.js`) verifies:
1. 5 concurrent identical requests with the same `Idempotency-Key` produce exactly 1 ticket.
2. Users can only view their own tickets.
3. Invalid inputs (missing key, short description, invalid priority) are rejected with clear `400` messages.
4. Agents can view all tickets, filter them, and update status `Open` → `In Progress` → `Closed`.

### Known Limitations
- **Out of scope**: Email notifications, file attachments, and live chat are intentionally excluded.
- **Idempotency key lifetime**: Keys are stored permanently on the ticket document; reusing the same key for a different ticket payload will return the original ticket.

---

## Code0 Usage Experience

During development, the **Code0** VS Code extension was used as an AI coding assistant across the following activities:

1. **Designing the MongoDB Idempotency Index (`server/src/models/Ticket.js`)**
   - *How Code0 helped*: Suggested using a compound unique index `{ userId: 1, idempotencyKey: 1 }` rather than a global `idempotencyKey` index so keys are scoped per user.
   - *Independently verified*: Checked that `Ticket.syncIndexes()` builds the index and that concurrent inserts trigger MongoDB error code `11000`.
   - *Outcome*: Database-level protection against race conditions without requiring external locking/Redis.

2. **Handling Concurrent Duplicate Key Errors (`server/src/routes/tickets.js`)**
   - *How Code0 helped*: Drafted the `try/catch` block in `POST /api/tickets` to intercept `err.code === 11000` and return the existing ticket with `200 OK`.
   - *Independently verified*: Tested with `Promise.all` sending 5 simultaneous requests and confirmed 1 returned `201` and 4 returned `200` with the same `_id`.
   - *Outcome*: Retries and double-clicks are transparent to the client.

3. **Implementing Role-Based JWT Middleware (`server/src/middleware/auth.js`)**
   - *How Code0 helped*: Generated `requireAuth` and `requireRole(...roles)` middleware skeletons with clean `401` and `403` error responses.
   - *Independently verified*: Verified that a `user` token receives `403 Forbidden` when calling `PATCH /api/tickets/:id/status`, while an `agent` token succeeds.
   - *Outcome*: Clean separation between customer and agent permissions.

4. **Building the 5x Concurrent Submit Test (`client/src/App.jsx` & `server/tests/tickets.test.js`)**
   - *How Code0 helped*: Helped structure the `Promise.all` concurrent submission helper in `TicketForm` and the matching integration test in `tickets.test.js`.
   - *Independently verified*: Confirmed the frontend production build (`npm run build`) compiles cleanly with Vite.
   - *Outcome*: Easy, repeatable way to demonstrate idempotency both in automated tests and in the browser UI.
