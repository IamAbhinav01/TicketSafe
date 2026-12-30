import 'dotenv/config';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Ticket from '../src/models/Ticket.js';

before(async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ticketsafe_test';
  await mongoose.connect(uri);
  await Ticket.syncIndexes();
});

after(async () => {
  await mongoose.disconnect();
});

beforeEach(async () => {
  await User.deleteMany({});
  await Ticket.deleteMany({});
});

async function signupUser(overrides = {}) {
  const payload = {
    name: 'Alice User',
    email: `alice-${Math.random().toString(36).slice(2)}@example.com`,
    password: 'password123',
    role: 'user',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/signup').send(payload);
  assert.equal(res.status, 201);
  return res.body;
}

describe('TicketSafe API', () => {
  it('creates exactly one ticket for 5 identical concurrent requests with the same Idempotency-Key', async () => {
    const { token } = await signupUser();
    const idempotencyKey = 'req-concurrent-12345';
    const payload = {
      title: 'Cannot access billing page',
      description: 'Every time I click Billing, the page spins forever.',
      priority: 'High',
    };

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post('/api/tickets')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', idempotencyKey)
          .send(payload)
      )
    );

    const statuses = responses.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 201).length, 1);
    assert.equal(statuses.filter((s) => s === 200).length, 4);

    const ticketIds = new Set(responses.map((r) => r.body.ticket._id));
    assert.equal(ticketIds.size, 1);

    const count = await Ticket.countDocuments({});
    assert.equal(count, 1);
  });

  it('allows users to see only their own tickets', async () => {
    const userA = await signupUser({ name: 'User A', email: 'a@example.com' });
    const userB = await signupUser({ name: 'User B', email: 'b@example.com' });

    await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${userA.token}`)
      .set('Idempotency-Key', 'key-a-1')
      .send({ title: 'User A issue', description: 'Detailed description for user A.', priority: 'Low' });

    await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${userB.token}`)
      .set('Idempotency-Key', 'key-b-1')
      .send({ title: 'User B issue', description: 'Detailed description for user B.', priority: 'High' });

    const resA = await request(app)
      .get('/api/tickets')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(resA.status, 200);
    assert.equal(resA.body.tickets.length, 1);
    assert.equal(resA.body.tickets[0].title, 'User A issue');

    const resB = await request(app)
      .get('/api/tickets')
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(resB.status, 200);
    assert.equal(resB.body.tickets.length, 1);
    assert.equal(resB.body.tickets[0].title, 'User B issue');
  });

  it('rejects invalid input with clear error messages', async () => {
    const { token } = await signupUser();

    const missingKey = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Valid title', description: 'Valid description text here.' });
    assert.equal(missingKey.status, 400);
    assert.match(missingKey.body.error, /Idempotency-Key/i);

    const shortDesc = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'key-invalid-1')
      .send({ title: 'Valid title', description: 'Too short', priority: 'Medium' });
    assert.equal(shortDesc.status, 400);
    assert.match(shortDesc.body.error, /at least 10 characters/i);

    const badPriority = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'key-invalid-2')
      .send({ title: 'Valid title', description: 'Valid description text here.', priority: 'Urgent' });
    assert.equal(badPriority.status, 400);
    assert.match(badPriority.body.error, /Priority must be one of/i);
  });

  it('lets agents view all tickets, filter them, and move Open -> In Progress -> Closed', async () => {
    const user = await signupUser({ name: 'Customer', email: 'cust@example.com' });
    const agent = await signupUser({ name: 'Support Agent', email: 'agent@example.com', role: 'agent' });

    const createRes = await request(app)
      .post('/api/tickets')
      .set('Authorization', `Bearer ${user.token}`)
      .set('Idempotency-Key', 'key-agent-flow')
      .send({ title: 'Login fails', description: 'Getting 500 error on login.', priority: 'High' });
    const ticketId = createRes.body.ticket._id;

    // User cannot update status
    const userPatch = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ status: 'In Progress' });
    assert.equal(userPatch.status, 403);

    // Agent moves Open -> In Progress -> Closed
    const inProgress = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'In Progress' });
    assert.equal(inProgress.status, 200);
    assert.equal(inProgress.body.ticket.status, 'In Progress');

    const closed = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'Closed' });
    assert.equal(closed.status, 200);
    assert.equal(closed.body.ticket.status, 'Closed');

    // Agent filters by status=Closed
    const filtered = await request(app)
      .get('/api/tickets?status=Closed&priority=High')
      .set('Authorization', `Bearer ${agent.token}`);
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.tickets.length, 1);
    assert.equal(filtered.body.tickets[0]._id, ticketId);
  });
});
