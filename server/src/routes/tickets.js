import { Router } from 'express';
import mongoose from 'mongoose';
import Ticket, { PRIORITIES, STATUSES } from '../models/Ticket.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth);

// Create a ticket with idempotency protection
router.post('/', async (req, res) => {
  try {
    const idempotencyKey = (req.get('Idempotency-Key') || req.body?.idempotencyKey || '').trim();
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Idempotency-Key header or idempotencyKey is required' });
    }

    const { title, description, priority } = req.body || {};
    if (!title || !description) {
      return res.status(400).json({ error: 'Title and description are required' });
    }

    const ticket = await Ticket.create({
      userId: req.user.id,
      title,
      description,
      priority: priority || 'Medium',
      idempotencyKey,
    });

    return res.status(201).json({ ticket, duplicate: false });
  } catch (err) {
    // Handle concurrent or repeated submissions hitting the unique index
    if (err.code === 11000) {
      const idempotencyKey = (req.get('Idempotency-Key') || req.body?.idempotencyKey || '').trim();
      const existing = await Ticket.findOne({ userId: req.user.id, idempotencyKey });
      if (existing) {
        return res.status(200).json({ ticket: existing, duplicate: true });
      }
    }

    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map((e) => e.message);
      return res.status(400).json({ error: messages[0], details: messages });
    }

    return res.status(500).json({ error: 'Failed to create ticket' });
  }
});

// List tickets: users see only their own; agents see all with optional filters
router.get('/', async (req, res) => {
  try {
    const filter = {};
    if (req.user.role !== 'agent') {
      filter.userId = req.user.id;
    }

    const { status, priority } = req.query;
    if (status) {
      if (!STATUSES.includes(status)) {
        return res.status(400).json({ error: `Invalid status filter. Must be one of: ${STATUSES.join(', ')}` });
      }
      filter.status = status;
    }
    if (priority) {
      if (!PRIORITIES.includes(priority)) {
        return res.status(400).json({ error: `Invalid priority filter. Must be one of: ${PRIORITIES.join(', ')}` });
      }
      filter.priority = priority;
    }

    const tickets = await Ticket.find(filter)
      .populate('userId', 'name email')
      .sort({ createdAt: -1 });

    return res.json({ tickets });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch tickets' });
  }
});

// Update ticket status (agent only)
router.patch('/:id/status', requireRole('agent'), async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid ticket ID' });
    }

    const { status } = req.body || {};
    if (!status || !STATUSES.includes(status)) {
      return res.status(400).json({ error: `Status must be one of: ${STATUSES.join(', ')}` });
    }

    const ticket = await Ticket.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true }
    ).populate('userId', 'name email');

    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    return res.json({ ticket });
  } catch {
    return res.status(500).json({ error: 'Failed to update ticket status' });
  }
});

export default router;
