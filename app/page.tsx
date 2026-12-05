'use client';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { PointRequest, Profile } from '@/lib/db';
import { ADMIN_GROUP_NAME, ADMIN_MIN_RANK, ADMIN_MIN_RANK_NAME } from '@/lib/admin-config';
import type { GamepassOwnership } from '@/lib/gamepass';
import { dateInputValue, estimatePromotion, formatEstimate, nextRank, rankFor } from '@/lib/progress';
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
  isAdmin: boolean;
  adminCheckFailed?: boolean;
  gamepassOwnership?: GamepassOwnership | null;
};

const statusLabel: Record<PointRequest['status'], string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
};

function requestText(request: PointRequest) {
  return request.mode === 'add'
    ? `Add ${request.points.toLocaleString()} points`
    : `Set total to ${request.points.toLocaleString()} points`;
}

function authErrorMessage(code: string) {
  switch (code) {
    case 'not_configured':
      return 'Roblox verification is not configured yet. Add the Roblox OAuth variables and SESSION_SECRET to enable it.';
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

function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return count === 1 ? singular : pluralForm;
}

function PromotionDetails({ profile }: { profile: Profile }) {
  const target = nextRank(profile.points);
  const estimate = estimatePromotion(profile);

  return (
    <>
      <p>
        Points: <strong>{profile.points.toLocaleString()}</strong>
      </p>
      <p>
        Current rank: <strong>{rankFor(profile.points).name}</strong>
      </p>
      {target ? (
        <>
          <p>
            Next rank: <strong>{target.name}</strong>
          </p>
          <p>
            Points needed: <strong>{(target.points - profile.points).toLocaleString()}</strong>
          </p>
          <p>
            Estimated time: <strong>{formatEstimate(estimate)}</strong>
          </p>
          {estimate.status === 'ready' && (
            <small>
              Based on {estimate.updates} recorded {plural(estimate.updates, 'point update')}. Recent updates are
              weighted more heavily, and 2x points on Saturdays are included
              {estimate.gamepass
                ? ' along with your permanent 2x gamepass (the two do not stack)'
                : ''}
              .
            </small>
          )}
        </>
      ) : (
        <p>Highest configured rank reached.</p>
      )}
    </>
  );
}

export default function Home() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profilesReady, setProfilesReady] = useState(false);
  const [username, setUsername] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');

  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCheckFailed, setAdminCheckFailed] = useState(false);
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

  const [gamepassOwnership, setGamepassOwnership] = useState<GamepassOwnership | null>(null);
  const [gamepassChecked, setGamepassChecked] = useState(false);
  const [gamepassDate, setGamepassDate] = useState(() => dateInputValue(Date.now()));
  const [multiplierMessage, setMultiplierMessage] = useState('');
  const [multiplierError, setMultiplierError] = useState('');
  const [savingMultiplier, setSavingMultiplier] = useState(false);

  const [pendingRequests, setPendingRequests] = useState<AdminRequest[]>([]);
  const [adminRequestsMessage, setAdminRequestsMessage] = useState('');

  async function loadProfiles() {
    try {
      const response = await fetch('/api/profiles', { cache: 'no-store' });
      if (!response.ok) return;
      const list = (await response.json()) as Profile[];
      setProfiles(list);
      setProfile((current) => (current ? list.find((item) => item.userId === current.userId) ?? null : null));
    } catch {
      // Leave the last known leaderboard in place when the network is unavailable.
    } finally {
      setProfilesReady(true);
    }
  }

  async function loadMyRequests() {
    try {
      const response = await fetch('/api/requests', { cache: 'no-store' });
      if (response.ok) setMyRequests((await response.json()) as PointRequest[]);
    } catch {
      // Keep the requests already shown if the network is unavailable.
    }
  }

  async function loadPendingRequests() {
    let response: Response;
    try {
      response = await fetch('/api/admin/requests', { cache: 'no-store' });
    } catch {
      setAdminRequestsMessage('Could not reach the server. Try again in a moment.');
      return;
    }
    if (response.status === 401 || response.status === 403) {
      setIsAdmin(false);
      setPendingRequests([]);
      if (response.status === 401) {
        setSession(null);
        setMyRequests([]);
      }
      setAdminRequestsMessage(
        response.status === 401
          ? 'Your Roblox session expired. Verify again to review requests.'
          : 'Admin access required.',
      );
      return;
    }
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      setAdminRequestsMessage(data.error || 'Could not load pending requests.');
      return;
    }
    setPendingRequests((await response.json()) as AdminRequest[]);
  }

  async function loadSession() {
    try {
      const response = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as SessionResponse;
      setSession(data.user);
      setOauthConfigured(data.oauthConfigured);
      setIsAdmin(data.isAdmin);
      setAdminCheckFailed(Boolean(data.adminCheckFailed));
      setGamepassOwnership(data.gamepassOwnership ?? null);
      if (data.user) {
        await loadMyRequests();
        if (data.isAdmin) await loadPendingRequests();
        else setPendingRequests([]);
      } else {
        setMyRequests([]);
        setPendingRequests([]);
      }
    } catch {
      // The sign-in state is unknown if the session endpoint cannot be reached.
    } finally {
      setSessionReady(true);
    }
  }

  useEffect(() => {
    loadProfiles();
    loadSession();

    const params = new URLSearchParams(window.location.search);
    const auth = params.get('auth');
    const authFailure = params.get('auth_error');
    if (auth === 'success') setAuthMessage('Roblox account verified. Your promotion estimate and point tools are now available.');
    if (authFailure) setAuthError(authErrorMessage(authFailure));
    if (auth || authFailure) window.history.replaceState(null, '', window.location.pathname);
    // Runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const myProfile = session ? profiles.find((item) => item.userId === session.userId) : undefined;

  useEffect(() => {
    const saved = Boolean(myProfile?.gamepassSince);
    const verifiedOwns = gamepassOwnership === 'owns';
    const verifiedDoesNotOwn = gamepassOwnership === 'does-not-own';
    // A public Roblox inventory is authoritative. If it says the gamepass is not
    // owned, stop showing the saved setting (saving clears it).
    setGamepassChecked(verifiedOwns || (saved && !verifiedDoesNotOwn));
    setGamepassDate(
      myProfile?.gamepassSince ? dateInputValue(myProfile.gamepassSince) : dateInputValue(Date.now()),
    );
  }, [myProfile?.userId, myProfile?.gamepassSince, gamepassOwnership]);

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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: adminUser, points: Number(points), mode }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        setIsAdmin(false);
        if (response.status === 401) {
          setSession(null);
          setMyRequests([]);
        }
      }
      setMessage(data.error || 'Could not save');
      return;
    }
    setMessage(`${data.username} saved (${data.points.toLocaleString()} points).`);
    setAdminUser('');
    setPoints('');
    await loadProfiles();
    if (isAdmin) await loadPendingRequests();
  }

  async function refreshAdminAccess() {
    setMessage('');
    setAdminRequestsMessage('');
    await loadSession();
  }

  async function reviewRequest(id: string, action: 'approve' | 'reject') {
    setAdminRequestsMessage('');
    const response = await fetch('/api/admin/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        setIsAdmin(false);
        setPendingRequests([]);
        if (response.status === 401) {
          setSession(null);
          setMyRequests([]);
        }
      }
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve-all' }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        setIsAdmin(false);
        setPendingRequests([]);
        if (response.status === 401) {
          setSession(null);
          setMyRequests([]);
        }
      }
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
        setIsAdmin(false);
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

  async function saveMultiplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMultiplierMessage('');
    setMultiplierError('');
    setSavingMultiplier(true);
    try {
      const response = await fetch('/api/profiles/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gamepass: gamepassChecked,
          since: gamepassChecked ? gamepassDate : null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) {
          setSession(null);
          setIsAdmin(false);
          setMyRequests([]);
          setMultiplierError('Your Roblox session expired. Verify again to update your multiplier.');
        } else {
          setMultiplierError(data.error || 'Could not save your multiplier.');
        }
        return;
      }
      setMultiplierMessage('Multiplier settings saved. Your estimate has been updated.');
      await loadProfiles();
    } finally {
      setSavingMultiplier(false);
    }
  }

  async function logout() {
    await fetch('/api/auth/session', { method: 'DELETE' });
    setSession(null);
    setIsAdmin(false);
    setAdminCheckFailed(false);
    setGamepassOwnership(null);
    setMyRequests([]);
    setPendingRequests([]);
    setRequestMessage('');
    setRequestError('');
    setAuthMessage('Signed out.');
    setMessage('');
    setAdminUser('');
    setPoints('');
    setAdminRequestsMessage('');
    setMultiplierMessage('');
    setMultiplierError('');
  }

  const sorted = useMemo(() => profiles.slice().sort((a, b) => b.points - a.points), [profiles]);
  const today = dateInputValue(Date.now());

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
            <PromotionDetails profile={profile} />
          </div>
        )}
        <p>
          <small>
            Estimates use recorded point additions, weight recent activity more heavily, and include 2x Saturdays and
            the permanent 2x Points gamepass. They are not guarantees.
          </small>
        </p>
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
                  <td>{rankFor(item.points).name}</td>
                  <td>{item.points.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>Your points &amp; estimate</h2>
        <p>
          Verify your Roblox account to add yourself to the system, update your points, and see your own promotion
          estimate. Every change is reviewed by an administrator before it appears on the leaderboard.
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

            {!profilesReady ? (
              <p>Loading your promotion estimate...</p>
            ) : myProfile ? (
              <>
                <div className="result">
                  <h3>Your promotion estimate</h3>
                  <PromotionDetails profile={myProfile} />
                </div>

                <div className="result">
                  <h3>Point multiplier</h3>
                  <p>
                    <small>
                      2x Point Saturdays are applied automatically. The permanent 2x Points gamepass also gives 2x
                      points, and the two do not stack. Set the date you got the gamepass so your estimate uses the
                      right rate.
                    </small>
                  </p>
                  {gamepassOwnership === 'owns' ? (
                    <p>
                      <small>Roblox verified that this account owns the permanent 2x Points gamepass.</small>
                    </p>
                  ) : gamepassOwnership === 'does-not-own' ? (
                    <p>
                      <small>
                        Roblox does not show the permanent 2x Points gamepass on this account. If you just bought it,
                        check again in a moment.
                        {myProfile.gamepassSince
                          ? ' Your saved setting is turned off above; save to remove it from your estimate.'
                          : ''}
                      </small>
                    </p>
                  ) : gamepassOwnership === 'unknown' ? (
                    <p>
                      <small>
                        Roblox could not check the gamepass because your inventory is private or unavailable. You can
                        still set it manually.
                      </small>
                    </p>
                  ) : null}
                  <form onSubmit={saveMultiplier}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={gamepassChecked}
                        disabled={gamepassOwnership === 'owns' || gamepassOwnership === 'does-not-own'}
                        onChange={(event) => {
                          setGamepassChecked(event.target.checked);
                          setMultiplierMessage('');
                          setMultiplierError('');
                        }}
                      />
                      <span>
                        {gamepassOwnership === 'owns'
                          ? 'Permanent 2x Points gamepass (verified)'
                          : gamepassOwnership === 'does-not-own'
                            ? 'Permanent 2x Points gamepass (not detected)'
                            : 'I have the permanent 2x Points gamepass'}
                      </span>
                    </label>
                    {gamepassChecked && (
                      <>
                        <label htmlFor="gamepass-since">Gamepass active since</label>
                        <input
                          id="gamepass-since"
                          type="date"
                          value={gamepassDate}
                          max={today}
                          onChange={(event) => {
                            setGamepassDate(event.target.value);
                            setMultiplierMessage('');
                            setMultiplierError('');
                          }}
                          required
                        />
                        {gamepassOwnership === 'owns' && !myProfile.gamepassSince && (
                          <p>
                            <small>Choose the date you got the gamepass, then save to update your estimate.</small>
                          </p>
                        )}
                      </>
                    )}
                    <button type="submit" disabled={savingMultiplier}>
                      {savingMultiplier ? 'Saving...' : 'Save multiplier'}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => loadSession()}
                      disabled={savingMultiplier}
                    >
                      Check Roblox again
                    </button>
                    {multiplierError && <p className="error">{multiplierError}</p>}
                    {multiplierMessage && <p>{multiplierMessage}</p>}
                  </form>
                </div>
              </>
            ) : (
              <p>
                <small>
                  Your multiplier can be set once your points are tracked. Submit a point request below to get started.
                </small>
              </p>
            )}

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
              <p className="error">Roblox verification is not configured yet. Add the Roblox OAuth variables and SESSION_SECRET to enable it.</p>
            )}
          </>
        )}
      </section>

      <section>
        <h2>Admin</h2>
        {!sessionReady ? (
          <p>Checking Roblox sign-in...</p>
        ) : !session ? (
          <>
            <p>
              Admin access is verified through Roblox. Sign in with an account that is {ADMIN_MIN_RANK_NAME} (rank{' '}
              {ADMIN_MIN_RANK}) or above in {ADMIN_GROUP_NAME}.
            </p>
            {oauthConfigured ? (
              <a className="button-link" href="/api/auth/roblox">
                Verify with Roblox
              </a>
            ) : (
              <p className="error">Roblox verification is not configured yet.</p>
            )}
          </>
        ) : !isAdmin ? (
          <>
            <div className="identity">
              {session.picture && <img className="avatar" src={session.picture} alt="" width={28} height={28} />}
              <span>
                Signed in as <strong>{session.username}</strong>
              </span>
              <button type="button" className="secondary" onClick={refreshAdminAccess}>
                Check access again
              </button>
            </div>
            <p>
              {adminCheckFailed
                ? 'Roblox could not confirm your group rank right now. Try again in a moment.'
                : `Admin access requires ${ADMIN_MIN_RANK_NAME} (rank ${ADMIN_MIN_RANK}) or above in ${ADMIN_GROUP_NAME}.`}
            </p>
          </>
        ) : (
          <>
            <div className="identity">
              {session.picture && <img className="avatar" src={session.picture} alt="" width={28} height={28} />}
              <span>
                Signed in as <strong>{session.username}</strong> - admin access confirmed.
              </span>
            </div>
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
