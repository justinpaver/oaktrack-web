'use client';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { PointRequest, Profile } from '@/lib/db';
import InstallButton from './install-button';

type SessionUser = {
  userId: number;
  username: string;
  displayName: string;
  picture: string | null;
};

type AdminRequest = PointRequest & {
  tracked: boolean;
  currentPoints: number;
  resultingPoints: number;
};

type SessionResponse = {
  user: SessionUser | null;
  oauthConfigured: boolean;
};

const ranks = [
  { name: 'Crew Member', points: 100 },
  { name: 'Senior Crew Member', points: 500 },
  { name: 'Team Leader', points: 1000 },
  { name: 'Assistant Manager', points: 2000 },
];

const statusLabel: Record<PointRequest['status'], string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
};

function rankFor(points: number) {
  return ranks.filter((rank) => points >= rank.points).at(-1)?.name || 'Not yet ranked';
}

function next(points: number) {
  return ranks.find((rank) => points < rank.points) || null;
}

function estimate(profile: Profile) {
  const nextRank = next(profile.points);
  if (!nextRank) return 'Highest configured rank reached';
  const remain = nextRank.points - profile.points;
  if (profile.history.length < 2) return 'Not enough tracking history yet';
  const first = profile.history[0];
  const last = profile.history.at(-1)!;
  const hours = (last.at - first.at) / 3600000;
  if (hours < 0.5 || last.points <= first.points) return 'Not enough tracking history yet';
  const rate = (last.points - first.points) / hours;
  const days = remain / (rate * 24);
  if (!Number.isFinite(days) || days < 0) return 'Unavailable';
  return days < 1 ? `About ${Math.max(1, Math.round(days * 24))} hour(s)` : `About ${Math.ceil(days)} day(s)`;
}

function requestText(request: PointRequest) {
  return request.mode === 'add'
    ? `Add ${request.points.toLocaleString()} points`
    : `Set total to ${request.points.toLocaleString()} points`;
}

function authErrorMessage(code: string) {
  switch (code) {
    case 'not_configured':
      return 'Roblox verification is not configured yet. Add the Roblox OAuth environment variables to enable it.';
    case 'invalid_state':
      return 'Roblox verification expired. Please try again.';
    case 'token_exchange_failed':
    case 'oauth_failed':
      return 'Roblox verification failed. Please try again.';
    case 'profile_unavailable':
      return 'Could not load your Roblox profile. Please try again.';
    case 'invalid_profile':
      return 'Roblox did not return a valid profile. Please try again.';
    default:
      return `Roblox verification failed: ${code}`;
  }
}

export default function Home() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [username, setUsername] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');

  const [token, setToken] = useState('');
  const [admin, setAdmin] = useState(false);
  const [adminUser, setAdminUser] = useState('');
  const [points, setPoints] = useState('');
  const [mode, setMode] = useState<'set' | 'add'>('set');
  const [message, setMessage] = useState('');

  const [session, setSession] = useState<SessionUser | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [oauthConfigured, setOauthConfigured] = useState(true);
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');
  const [requestMode, setRequestMode] = useState<'set' | 'add'>('set');
  const [requestPoints, setRequestPoints] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [requestMessage, setRequestMessage] = useState('');
  const [requestError, setRequestError] = useState('');
  const [myRequests, setMyRequests] = useState<PointRequest[]>([]);

  const [pendingRequests, setPendingRequests] = useState<AdminRequest[]>([]);
  const [adminRequestsMessage, setAdminRequestsMessage] = useState('');

  async function loadProfiles() {
    const response = await fetch('/api/profiles', { cache: 'no-store' });
    if (!response.ok) return;
    const list = (await response.json()) as Profile[];
    setProfiles(list);
    setProfile((current) => (current ? list.find((item) => item.userId === current.userId) ?? null : null));
  }

  async function loadMyRequests() {
    const response = await fetch('/api/requests', { cache: 'no-store' });
    if (response.ok) setMyRequests((await response.json()) as PointRequest[]);
  }

  async function loadSession() {
    try {
      const response = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as SessionResponse;
      setSession(data.user);
      setOauthConfigured(data.oauthConfigured);
      if (data.user) await loadMyRequests();
      else setMyRequests([]);
    } finally {
      setSessionReady(true);
    }
  }

  async function loadPendingRequests() {
    const response = await fetch('/api/admin/requests', {
      headers: { 'x-admin-token': token },
      cache: 'no-store',
    });
    if (response.status === 401) {
      setAdmin(false);
      setPendingRequests([]);
      setAdminRequestsMessage('Admin session expired. Unlock again.');
      return;
    }
    if (response.ok) setPendingRequests((await response.json()) as AdminRequest[]);
  }

  useEffect(() => {
    loadProfiles();
    loadSession();

    const params = new URLSearchParams(window.location.search);
    const auth = params.get('auth');
    const authFailure = params.get('auth_error');
    if (auth === 'success') setAuthMessage('Roblox account verified. You can now submit your points.');
    if (authFailure) setAuthError(authErrorMessage(authFailure));
    if (auth || authFailure) window.history.replaceState(null, '', window.location.pathname);
    // Runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setProfile(null);
    const response = await fetch(`/api/roblox?username=${encodeURIComponent(username)}`);
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || 'Lookup failed');
      return;
    }
    const found = profiles.find((item) => item.userId === data.id);
    if (!found) {
      setError('This Roblox user is not currently tracked.');
      return;
    }
    setProfile(found);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    const response = await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      body: JSON.stringify({ username: adminUser, points: Number(points), mode }),
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error || 'Could not save');
      return;
    }
    setMessage(`${data.username} saved (${data.points.toLocaleString()} points).`);
    setAdminUser('');
    setPoints('');
    await loadProfiles();
    if (admin) await loadPendingRequests();
  }

  async function unlockAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    const response = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    if (response.ok) {
      setAdmin(true);
      setMessage('Admin mode enabled for this session.');
      await loadPendingRequests();
    } else {
      setMessage('Incorrect admin token.');
    }
  }

  function lockAdmin() {
    setAdmin(false);
    setPendingRequests([]);
    setAdminRequestsMessage('');
    setToken('');
  }

  async function reviewRequest(id: string, action: 'approve' | 'reject') {
    setAdminRequestsMessage('');
    const response = await fetch('/api/admin/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      body: JSON.stringify({ id, action }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setAdminRequestsMessage(data.error || 'Could not review request.');
      return;
    }
    await Promise.all([loadPendingRequests(), loadProfiles()]);
    setAdminRequestsMessage(action === 'approve' ? 'Request approved.' : 'Request rejected.');
  }

  async function approveAll() {
    if (!pendingRequests.length) return;
    setAdminRequestsMessage('');
    const response = await fetch('/api/admin/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      body: JSON.stringify({ action: 'approve-all' }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setAdminRequestsMessage(data.error || 'Could not approve requests.');
      return;
    }
    await Promise.all([loadPendingRequests(), loadProfiles()]);
    const count = Number(data.approved) || 0;
    setAdminRequestsMessage(`${count} request${count === 1 ? '' : 's'} approved.`);
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequestMessage('');
    setRequestError('');
    const response = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: requestMode, points: Number(requestPoints), note: requestNote }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        setSession(null);
        setMyRequests([]);
        setRequestError('Your Roblox session expired. Verify again to submit points.');
      } else {
        setRequestError(data.error || 'Could not submit your request.');
      }
      return;
    }
    setRequestMessage(
      data.updated
        ? 'Your pending request was updated. An admin will review it.'
        : 'Request submitted. An admin will review it before it changes the leaderboard.',
    );
    setRequestPoints('');
    setRequestNote('');
    await loadMyRequests();
  }

  async function logout() {
    await fetch('/api/auth/session', { method: 'DELETE' });
    setSession(null);
    setMyRequests([]);
    setRequestMessage('');
    setRequestError('');
    setAuthMessage('Signed out.');
  }

  const sorted = useMemo(() => profiles.slice().sort((a, b) => b.points - a.points), [profiles]);
  const myProfile = session ? profiles.find((item) => item.userId === session.userId) : undefined;
  const nextRank = profile ? next(profile.points) : null;

  return (
    <main>
      <header>
        <div className="header-row">
          <div>
            <h1>Oaktrack</h1>
            <p>Promotion progress and staff points</p>
          </div>
          <InstallButton />
        </div>
      </header>

      <section>
        <h2>Promotion estimator</h2>
        <form onSubmit={lookup}>
          <label>Roblox username</label>
          <div className="row">
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Enter Roblox username"
              required
            />
            <button>Check progress</button>
          </div>
        </form>
        {error && <p className="error">{error}</p>}
        {profile && (
          <div className="result">
            <h3>{profile.username}</h3>
            <p>
              Points: <strong>{profile.points.toLocaleString()}</strong>
            </p>
            <p>
              Current rank: <strong>{rankFor(profile.points)}</strong>
            </p>
            {nextRank ? (
              <>
                <p>
                  Next rank: <strong>{nextRank.name}</strong>
                </p>
                <p>
                  Points needed: <strong>{(nextRank.points - profile.points).toLocaleString()}</strong>
                </p>
                <p>
                  Estimated time: <strong>{estimate(profile)}</strong>
                </p>
              </>
            ) : (
              <p>Highest configured rank reached.</p>
            )}
            <small>Estimates are based on recorded point snapshots, not logged Roblox activity.</small>
          </div>
        )}
      </section>

      <section>
        <h2>Leaderboard</h2>
        {sorted.length === 0 ? (
          <p>No profiles tracked yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Username</th>
                <th>Rank</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((item, index) => (
                <tr key={item.userId}>
                  <td>{index + 1}</td>
                  <td>{item.username}</td>
                  <td>{rankFor(item.points)}</td>
                  <td>{item.points.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>Your points</h2>
        <p>
          Verify your Roblox account to add yourself to the system or update your points. Every change is reviewed by an
          administrator before it appears on the leaderboard.
        </p>
        {authMessage && <p>{authMessage}</p>}
        {authError && <p className="error">{authError}</p>}

        {!sessionReady ? (
          <p>Checking Roblox sign-in...</p>
        ) : session ? (
          <>
            <div className="identity">
              {session.picture && <img className="avatar" src={session.picture} alt="" width={28} height={28} />}
              <span>
                Verified as <strong>{session.username}</strong>
              </span>
              <button type="button" className="secondary" onClick={logout}>
                Sign out
              </button>
            </div>
            <p>
              Current tracked points:{' '}
              <strong>{myProfile ? myProfile.points.toLocaleString() : 'Not tracked yet'}</strong>
            </p>
            <form onSubmit={submitRequest}>
              <div className="row">
                <label>
                  Operation
                  <select value={requestMode} onChange={(event) => setRequestMode(event.target.value as 'set' | 'add')}>
                    <option value="set">Set my total</option>
                    <option value="add">Add points</option>
                  </select>
                </label>
              </div>
              <label>Points</label>
              <input
                type="number"
                min={requestMode === 'add' ? 1 : 0}
                step="1"
                value={requestPoints}
                onChange={(event) => setRequestPoints(event.target.value)}
                required
              />
              <label>Note for the admin (optional)</label>
              <input
                value={requestNote}
                onChange={(event) => setRequestNote(event.target.value)}
                maxLength={280}
                placeholder="Example: Friday event shift"
              />
              <button type="submit">Submit for approval</button>
            </form>
            {requestError && <p className="error">{requestError}</p>}
            {requestMessage && <p>{requestMessage}</p>}
            {myRequests.length > 0 && (
              <div className="result">
                <h3>Your recent requests</h3>
                <ul className="requests-list">
                  {myRequests.map((request) => (
                    <li key={request.id}>
                      <span>{requestText(request)}</span>
                      <span className={`status status-${request.status}`}>{statusLabel[request.status]}</span>
                      <small>
                        {new Date(request.submittedAt).toLocaleString()}
                        {request.status === 'approved' && request.appliedPoints !== undefined
                          ? ` - points are now ${request.appliedPoints.toLocaleString()}`
                          : ''}
                      </small>
                      {request.note && <small>Note: {request.note}</small>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            {oauthConfigured ? (
              <a className="button-link" href="/api/auth/roblox">
                Verify with Roblox
              </a>
            ) : (
              <p className="error">Roblox verification is not configured yet. Add the Roblox OAuth environment variables to enable it.</p>
            )}
          </>
        )}
      </section>

      <section>
        <h2>Admin</h2>
        {!admin ? (
          <form onSubmit={unlockAdmin}>
            <label>Admin token</label>
            <div className="row">
              <input type="password" value={token} onChange={(event) => setToken(event.target.value)} required />
              <button>Unlock</button>
            </div>
          </form>
        ) : (
          <>
            <form onSubmit={save}>
              <div className="row">
                <label>
                  Operation
                  <select value={mode} onChange={(event) => setMode(event.target.value as 'set' | 'add')}>
                    <option value="set">Set total</option>
                    <option value="add">Add points</option>
                  </select>
                </label>
              </div>
              <label>Roblox username</label>
              <input value={adminUser} onChange={(event) => setAdminUser(event.target.value)} required />
              <label>Points</label>
              <input
                type="number"
                min="0"
                step="1"
                value={points}
                onChange={(event) => setPoints(event.target.value)}
                required
              />
              <button type="submit">Save points</button>
              <button type="button" className="secondary" onClick={lockAdmin}>
                Lock admin
              </button>
            </form>

            <div className="admin-requests">
              <div className="section-head">
                <h3>Pending point requests</h3>
                <div className="section-actions">
                  <button type="button" onClick={() => loadPendingRequests()}>
                    Refresh
                  </button>
                  <button type="button" onClick={approveAll} disabled={!pendingRequests.length}>
                    Approve all ({pendingRequests.length})
                  </button>
                </div>
              </div>
              {adminRequestsMessage && <p>{adminRequestsMessage}</p>}
              {pendingRequests.length === 0 ? (
                <p>No pending requests.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Request</th>
                        <th>Current</th>
                        <th>After approval</th>
                        <th>Submitted</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingRequests.map((request) => (
                        <tr key={request.id}>
                          <td>
                            <span className="request-user">
                              {request.picture && <img className="avatar" src={request.picture} alt="" width={24} height={24} />}
                              {request.username}
                            </span>
                            {!request.tracked && <small className="new-profile">New profile</small>}
                          </td>
                          <td>{requestText(request)}</td>
                          <td>{request.tracked ? request.currentPoints.toLocaleString() : 'Not tracked'}</td>
                          <td>{request.resultingPoints.toLocaleString()}</td>
                          <td>{new Date(request.submittedAt).toLocaleString()}</td>
                          <td>
                            <div className="actions">
                              <button type="button" onClick={() => reviewRequest(request.id, 'approve')}>
                                Approve
                              </button>
                              <button type="button" onClick={() => reviewRequest(request.id, 'reject')}>
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
        {message && <p>{message}</p>}
      </section>

      <footer>Oaktrack - Points are maintained manually by an administrator.</footer>
    </main>
  );
}
