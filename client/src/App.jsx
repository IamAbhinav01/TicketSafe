import { useEffect, useState } from 'react';
import { api } from './api.js';

function statusBadgeClass(status) {
  if (status === 'In Progress') return 'badge badge-progress';
  if (status === 'Closed') return 'badge badge-closed';
  return 'badge badge-open';
}

function AuthForm({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        mode === 'signup'
          ? await api.signup({ name, email, password, role })
          : await api.login({ email, password });
      localStorage.setItem('ticketsafe_token', data.token);
      onAuth(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 420, margin: '40px auto' }}>
      <h2>{mode === 'signup' ? 'Create Account' : 'Sign In to TicketSafe'}</h2>
      {error && <div className="error">{error}</div>}
      <form onSubmit={handleSubmit}>
        {mode === 'signup' && (
          <div className="form-group">
            <label>Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
        )}
        <div className="form-group">
          <label>Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="form-group">
          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {mode === 'signup' && (
          <div className="form-group">
            <label>Role</label>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="user">User (Raise & Track Tickets)</option>
              <option value="agent">Support Agent (Manage All Tickets)</option>
            </select>
          </div>
        )}
        <div className="row" style={{ marginTop: 14 }}>
          <button type="submit" disabled={loading}>
            {loading ? 'Please wait...' : mode === 'signup' ? 'Sign Up' : 'Log In'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setError('');
            }}
          >
            {mode === 'login' ? 'Need an account?' : 'Already have an account?'}
          </button>
        </div>
      </form>
    </div>
  );
}

function TicketForm({ onCreated }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submitWithKey(count = 1) {
    setError('');
    setInfo('');
    setSubmitting(true);
    const idempotencyKey = crypto.randomUUID();

    try {
      const results = await Promise.all(
        Array.from({ length: count }, () =>
          api.createTicket({ title, description, priority }, idempotencyKey)
        )
      );
      const uniqueIds = new Set(results.map((r) => r.ticket._id));
      setInfo(
        count > 1
          ? `Sent ${count} concurrent requests with key ${idempotencyKey.slice(0, 8)}... → Created ${uniqueIds.size} ticket.`
          : 'Ticket created.'
      );
      setTitle('');
      setDescription('');
      setPriority('Medium');
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card">
      <h2>Raise a Support Ticket</h2>
      {error && <div className="error">{error}</div>}
      {info && <div className="info">{info}</div>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitWithKey(1);
        }}
      >
        <div className="form-group">
          <label>Title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Short summary of the issue"
            required
          />
        </div>
        <div className="form-group">
          <label>Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the problem (at least 10 characters)"
            required
          />
        </div>
        <div className="form-group">
          <label>Priority</label>
          <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
          </select>
        </div>
        <div className="row">
          <button type="submit" disabled={submitting}>
            {submitting ? 'Submitting...' : 'Submit Ticket'}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={submitting}
            onClick={() => submitWithKey(5)}
            title="Sends 5 simultaneous requests with the same Idempotency-Key"
          >
            Test 5x Concurrent Submit
          </button>
        </div>
      </form>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tickets, setTickets] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('ticketsafe_token');
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    api
      .me()
      .then((data) => setUser(data.user))
      .catch(() => localStorage.removeItem('ticketsafe_token'))
      .finally(() => setCheckingAuth(false));
  }, []);

  async function loadTickets() {
    if (!user) return;
    setError('');
    try {
      const data = await api.getTickets({ status: statusFilter, priority: priorityFilter });
      setTickets(data.tickets);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadTickets();
  }, [user, statusFilter, priorityFilter]);

  async function handleStatusChange(ticketId, nextStatus) {
    try {
      await api.updateStatus(ticketId, nextStatus);
      loadTickets();
    } catch (err) {
      setError(err.message);
    }
  }

  function logout() {
    localStorage.removeItem('ticketsafe_token');
    setUser(null);
    setTickets([]);
  }

  if (checkingAuth) {
    return <div className="container">Loading...</div>;
  }

  if (!user) {
    return (
      <div className="container">
        <AuthForm onAuth={setUser} />
      </div>
    );
  }

  return (
    <div className="container">
      <header>
        <div>
          <h1>TicketSafe</h1>
          <div className="ticket-meta">
            Signed in as <strong>{user.name}</strong> ({user.role})
          </div>
        </div>
        <button className="secondary" onClick={logout}>
          Log Out
        </button>
      </header>

      {user.role === 'user' && <TicketForm onCreated={loadTickets} />}

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>
            {user.role === 'agent' ? 'All Support Tickets' : 'My Tickets'}
          </h2>
          {user.role === 'agent' && (
            <div className="row">
              <select
                style={{ width: 'auto' }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Closed">Closed</option>
              </select>
              <select
                style={{ width: 'auto' }}
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="">All Priorities</option>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
          )}
        </div>

        {error && <div className="error">{error}</div>}

        {tickets.length === 0 ? (
          <p className="ticket-meta">No tickets found.</p>
        ) : (
          tickets.map((t) => (
            <div className="ticket" key={t._id}>
              <div className="ticket-header">
                <div>
                  <p className="ticket-title">{t.title}</p>
                  <div className="ticket-meta">
                    {user.role === 'agent' && t.userId?.name && `By ${t.userId.name} • `}
                    Key: <code>{t.idempotencyKey}</code>
                  </div>
                </div>
                <div className="row">
                  <span className="badge badge-priority">{t.priority}</span>
                  <span className={statusBadgeClass(t.status)}>{t.status}</span>
                </div>
              </div>
              <p style={{ margin: '10px 0 0', fontSize: '0.95rem' }}>{t.description}</p>

              {user.role === 'agent' && (
                <div className="row" style={{ marginTop: 12 }}>
                  {t.status !== 'Open' && (
                    <button
                      className="secondary"
                      onClick={() => handleStatusChange(t._id, 'Open')}
                    >
                      Mark Open
                    </button>
                  )}
                  {t.status !== 'In Progress' && (
                    <button onClick={() => handleStatusChange(t._id, 'In Progress')}>
                      Move to In Progress
                    </button>
                  )}
                  {t.status !== 'Closed' && (
                    <button
                      className="secondary"
                      onClick={() => handleStatusChange(t._id, 'Closed')}
                    >
                      Close Ticket
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
