import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Shield,
  Users,
  Compass,
  Ban,
  Edit3,
  Trash2,
  Unlock,
  Search,
  ExternalLink,
  BadgeCheck,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Avatar from '../components/Avatar';
import Modal from '../components/Modal';
import VerifiedBadge from '../components/VerifiedBadge';
import {
  isHostUser,
  getHostDashboardData,
  hostRenameUser,
  hostDeleteUser,
  hostBlockUserFromSpace,
  hostUnblockUserFromSpace,
  hostDeleteSpace,
  hostSetUserVerified,
  hostSetSpaceMemberVerified,
  getMaintenanceMode,
  hostSetMaintenanceMode,
  hostSetUserBadge,
  getRegistrationsEnabled,
  hostSetRegistrationsEnabled,
} from '../services/hostService';
import { formatDate } from '../utils/formatters';

export default function HostPanelPage() {
  const { user, onlineUserIds, onlineUsersMap, onlineCount } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState('users'); // 'users' | 'spaces' | 'blocked'
  const [data, setData] = useState({ users: [], spaces: [], blocked: [] });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [renamingUser, setRenamingUser] = useState(null);
  const [newNickname, setNewNickname] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [saving, setSaving] = useState(false);
  const [maintenanceOn, setMaintenanceOn] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [togglingMaintenance, setTogglingMaintenance] = useState(false);
  const [registrationsOn, setRegistrationsOn] = useState(true);
  const [togglingRegistrations, setTogglingRegistrations] = useState(false);

  const [badgeUser, setBadgeUser] = useState(null);
  const [badgeGlobal, setBadgeGlobal] = useState(false);
  const [badgeGold, setBadgeGold] = useState(false);
  const [badgeAffiliatedBy, setBadgeAffiliatedBy] = useState('StudySpace');
  const [badgeNote, setBadgeNote] = useState('');

  const isHost = isHostUser(user);

  const loadData = useCallback(async () => {
    if (!isHost) return;
    setLoading(true);
    try {
      const [res, maint, regEnabled] = await Promise.all([
        getHostDashboardData(),
        getMaintenanceMode().catch(() => ({ enabled: false })),
        getRegistrationsEnabled().catch(() => true),
      ]);
      setData(res || { users: [], spaces: [], blocked: [] });
      setMaintenanceOn(Boolean(maint?.enabled));
      setRegistrationsOn(regEnabled !== false);
      setMaintenanceMsg(
        maint?.message || 'The server is currently under maintenance. Please check back shortly.'
      );
    } catch (err) {
      toast(err.message || 'Failed to load Host data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isHost, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!isHost) {
    return (
      <div className="empty-state">
        <h2>Access Denied</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          Host Mode is restricted to the platform Host.
        </p>
        <Link to="/dashboard" className="btn btn-primary">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const handleToggleRegistrations = async () => {
    const next = !registrationsOn;
    setTogglingRegistrations(true);
    try {
      await hostSetRegistrationsEnabled(next);
      setRegistrationsOn(next);
      toast(
        next
          ? 'New user registrations are now ON.'
          : 'New user registrations turned OFF.',
        next ? 'success' : 'info'
      );
    } catch (err) {
      toast(err.message || 'Could not update registration setting.', 'error');
    } finally {
      setTogglingRegistrations(false);
    }
  };

  const handleToggleMaintenance = async (overrideEnabled = null) => {
    const next = overrideEnabled === null ? !maintenanceOn : overrideEnabled;
    setTogglingMaintenance(true);
    try {
      await hostSetMaintenanceMode(next, maintenanceMsg);
      setMaintenanceOn(next);
      toast(
        next
          ? 'Maintenance Mode enabled. Users now see your maintenance message.'
          : 'Maintenance Mode disabled. Site is live for everyone.',
        next ? 'info' : 'success'
      );
    } catch (err) {
      toast(err.message || 'Could not update maintenance mode.', 'error');
    } finally {
      setTogglingMaintenance(false);
    }
  };

  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!renamingUser) return;
    setSaving(true);
    try {
      await hostRenameUser(renamingUser.id, newNickname, newUsername);
      toast('User renamed.', 'success');
      setRenamingUser(null);
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to rename user.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async (u) => {
    if (
      !window.confirm(
        `Permanently delete user "${u.nickname}" (@${u.username}) and all their Spaces, subjects, and uploads?`
      )
    ) {
      return;
    }
    try {
      await hostDeleteUser(u.id);
      toast(`Deleted user ${u.nickname}.`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to delete user.', 'error');
    }
  };

  const handleBlockFromSpace = async (space, member) => {
    if (
      !window.confirm(
        `Block "${member.nickname}" (@${member.username}) from "${space.name}"? They will be removed and prevented from re-joining.`
      )
    ) {
      return;
    }
    try {
      await hostBlockUserFromSpace(space.id, member.user_id);
      toast(`Blocked ${member.nickname} from ${space.name}.`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to block user.', 'error');
    }
  };

  const handleUnblock = async (item) => {
    try {
      await hostUnblockUserFromSpace(item.space_id, item.user_id);
      toast(`Unblocked ${item.nickname} from ${item.space_name}.`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to unblock user.', 'error');
    }
  };

  const handleDeleteSpace = async (space) => {
    if (!window.confirm(`Permanently delete Space "${space.name}"?`)) return;
    try {
      await hostDeleteSpace(space.id);
      toast(`Deleted Space "${space.name}".`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to delete Space.', 'error');
    }
  };

  const handleToggleGlobalVerify = async (u) => {
    try {
      const next = !u.is_verified;
      await hostSetUserVerified(u.id, next);
      toast(
        next ? `${u.nickname} is now Verified globally.` : `Removed global verification from ${u.nickname}.`,
        'success'
      );
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to update verification.', 'error');
    }
  };

  const handleToggleSpaceVerify = async (space, member) => {
    try {
      const next = !member.is_verified;
      await hostSetSpaceMemberVerified(space.id, member.user_id, next);
      toast(
        next
          ? `${member.nickname} is now Verified in ${space.name}.`
          : `Removed Space verification from ${member.nickname}.`,
        'success'
      );
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to update Space verification.', 'error');
    }
  };

  const q = search.trim().toLowerCase();
  const filteredUsers = (data.users || []).filter(
    (u) =>
      !q ||
      u.nickname?.toLowerCase().includes(q) ||
      u.username?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q)
  );

  const filteredSpaces = (data.spaces || []).filter(
    (s) =>
      !q ||
      s.name?.toLowerCase().includes(q) ||
      s.space_code?.toLowerCase().includes(q) ||
      s.owner_nickname?.toLowerCase().includes(q)
  );

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={22} color="var(--accent)" />
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>Host Mode</h1>
          </div>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Full platform control: manage users, rename or delete accounts, and block/unblock
            members in Spaces.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${registrationsOn ? 'btn-primary' : 'btn-danger'}`}
            onClick={handleToggleRegistrations}
            disabled={togglingRegistrations}
          >
            {togglingRegistrations
              ? 'Updating...'
              : registrationsOn
              ? 'Registrations: ON'
              : 'Registrations: OFF'}
          </button>
          <input
            type="text"
            className="form-input"
            style={{ width: 280, maxWidth: '100%', paddingTop: 7, paddingBottom: 7 }}
            placeholder="e.g. Back online at 5:30 PM IST..."
            value={maintenanceMsg}
            onChange={(e) => setMaintenanceMsg(e.target.value)}
            aria-label="Maintenance message"
          />
          {maintenanceOn && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleToggleMaintenance(true)}
              disabled={togglingMaintenance}
            >
              Update Text
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${maintenanceOn ? 'btn-danger' : 'btn-secondary'}`}
            onClick={() => handleToggleMaintenance()}
            disabled={togglingMaintenance}
          >
            <Wrench size={14} />
            {togglingMaintenance
              ? 'Updating...'
              : maintenanceOn
              ? 'Maintenance Mode: ON (Click to Turn Off)'
              : 'Maintenance Mode: OFF'}
          </button>

          <div style={{ position: 'relative', width: 240, maxWidth: '100%' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="search"
              className="form-input"
              style={{ paddingLeft: 34, paddingTop: 7, paddingBottom: 7 }}
              placeholder="Filter users or Spaces..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {onlineCount > 0 && (
        <div
          className="surface-card"
          style={{
            padding: '14px 18px',
            marginBottom: 18,
            borderColor: 'rgba(22, 163, 74, 0.35)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: '#15803d' }}>
            Live Active Users ({onlineCount})
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {onlineUserIds.map((uid) => {
              const u = (data.users || []).find((item) => item.id === uid);
              const act = onlineUsersMap?.[uid] || {};
              const pct = act.scroll_pct ?? 0;
              return (
                <div
                  key={uid}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--bg-app)',
                    minWidth: 210,
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ fontWeight: 600 }}>
                    {u ? `${u.nickname} (@${u.username})` : uid}
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                    On <strong>{act.page_label || 'StudySpace'}</strong>{' '}
                    {act.path && <span style={{ color: 'var(--text-muted)' }}>({act.path})</span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 999,
                        backgroundColor: 'var(--border)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          backgroundColor: '#16a34a',
                          transition: 'width 0.2s ease',
                        }}
                      />
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>
                      {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'users' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('users')}
        >
          <Users size={15} /> Users ({data.users?.length || 0}) • {onlineCount} Active Now
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'spaces' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('spaces')}
        >
          <Compass size={15} /> Spaces &amp; Members ({data.spaces?.length || 0})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'blocked' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('blocked')}
        >
          <Ban size={15} /> Blocked from Spaces ({data.blocked?.length || 0})
        </button>
      </div>

      {loading ? (
        <div style={{ color: 'var(--text-secondary)' }}>Loading Host Mode...</div>
      ) : tab === 'users' ? (
        <div className="resource-table-wrap">
          <table className="resource-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Username</th>
                <th>Email</th>
                <th>Joined</th>
                <th style={{ textAlign: 'right' }}>Host Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const isSelf = u.id === user.id;
                const isOnline = onlineUserIds.includes(u.id);
                const activity = onlineUsersMap?.[u.id];
                return (
                  <tr key={u.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Avatar src={u.avatar_url} name={u.nickname} size={32} />
                        <div>
                          <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <span>{u.nickname}</span>
                            <VerifiedBadge
                              globalVerified={u.is_verified}
                              isGoldVerified={u.is_gold_verified}
                              username={u.username}
                              verifiedNote={u.verified_note}
                              affiliatedBy={u.affiliated_by}
                            />
                            {isSelf && <span className="badge badge-accent">Host</span>}
                            {isOnline && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  backgroundColor: 'rgba(22, 163, 74, 0.14)',
                                  color: '#15803d',
                                  fontSize: 11,
                                  fontWeight: 600,
                                }}
                              >
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    backgroundColor: '#16a34a',
                                  }}
                                />
                                Active
                              </span>
                            )}
                          </div>
                          {isOnline && activity && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                              On <strong>{activity.page_label || 'StudySpace'}</strong>{' '}
                              <span style={{ color: 'var(--text-muted)' }}>({activity.path})</span> • Scroll{' '}
                              <strong>{activity.scroll_pct ?? 0}%</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>@{u.username}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{u.email}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{formatDate(u.created_at)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            u.is_gold_verified || u.is_verified ? 'btn-primary' : 'btn-secondary'
                          }`}
                          onClick={() => {
                            setBadgeUser(u);
                            setBadgeGlobal(Boolean(u.is_verified));
                            setBadgeGold(Boolean(u.is_gold_verified));
                            setBadgeAffiliatedBy(u.affiliated_by || 'StudySpace');
                            setBadgeNote(u.verified_note || '');
                          }}
                        >
                          <BadgeCheck size={13} />{' '}
                          {u.is_gold_verified
                            ? 'Gold Badge'
                            : u.is_verified
                            ? 'Verified'
                            : 'Badge / Affiliate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setRenamingUser(u);
                            setNewNickname(u.nickname || '');
                            setNewUsername(u.username || '');
                          }}
                        >
                          <Edit3 size={13} /> Rename
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            onClick={() => handleDeleteUser(u)}
                          >
                            <Trash2 size={13} /> Delete User
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : tab === 'spaces' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filteredSpaces.map((sp) => (
            <div key={sp.id} className="surface-card" style={{ padding: 18 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>
                    {sp.name}{' '}
                    <span className="badge" style={{ marginLeft: 6 }}>
                      {sp.space_code}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Owner: {sp.owner_nickname || 'Unknown'} • {sp.members?.length || 0} members
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <Link to={`/space/${sp.id}`} className="btn btn-secondary btn-sm">
                    <ExternalLink size={13} /> Open Space
                  </Link>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => handleDeleteSpace(sp)}
                  >
                    <Trash2 size={13} /> Delete Space
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(sp.members || []).map((m) => (
                  <div
                    key={m.user_id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong>{m.nickname}</strong>
                      <VerifiedBadge
                        globalVerified={m.global_verified}
                        spaceVerified={m.is_verified}
                      />
                      <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                        @{m.username}
                      </span>
                      {m.role === 'owner' && <span className="badge badge-accent">Owner</span>}
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${m.is_verified ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => handleToggleSpaceVerify(sp, m)}
                      >
                        <BadgeCheck size={13} /> {m.is_verified ? 'Space Verified' : 'Verify in Space'}
                      </button>
                      {m.user_id !== user.id && (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => handleBlockFromSpace(sp, m)}
                        >
                          <Ban size={13} /> Block from Space
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="surface-card" style={{ padding: 20 }}>
          {data.blocked?.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              No users are currently blocked from any Space.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.blocked.map((b) => (
                <div
                  key={b.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div>
                    <strong>{b.nickname}</strong> (@{b.username}) — blocked from{' '}
                    <strong>{b.space_name}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleUnblock(b)}
                  >
                    <Unlock size={13} /> Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={Boolean(renamingUser)}
        onClose={() => setRenamingUser(null)}
        title={`Rename ${renamingUser?.nickname || 'User'}`}
      >
        <form onSubmit={handleRenameSubmit}>
          <div className="form-group">
            <label className="form-label">Nickname</label>
            <input
              type="text"
              className="form-input"
              value={newNickname}
              onChange={(e) => setNewNickname(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Username</label>
            <input
              type="text"
              className="form-input"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRenamingUser(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(badgeUser)}
        onClose={() => setBadgeUser(null)}
        title={`Badge & Affiliation — ${badgeUser?.nickname || ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!badgeUser) return;
            setSaving(true);
            try {
              await hostSetUserBadge({
                userId: badgeUser.id,
                globalVerified: badgeGlobal,
                goldVerified: badgeGold,
                verifiedNote: badgeNote,
                affiliatedBy: badgeAffiliatedBy,
              });
              toast(`Updated badge for ${badgeUser.nickname}.`, 'success');
              setBadgeUser(null);
              loadData();
            } catch (err) {
              toast(err.message || 'Failed to update badge.', 'error');
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={badgeGlobal}
                onChange={(e) => setBadgeGlobal(e.target.checked)}
              />
              <span>Blue Global Verified Tick</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={badgeGold}
                onChange={(e) => setBadgeGold(e.target.checked)}
              />
              <span style={{ color: '#b45309', fontWeight: 600 }}>Gold Official / VIP Tick</span>
            </label>
          </div>

          <div className="form-group">
            <label className="form-label">Affiliated By</label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${
                  badgeAffiliatedBy === 'StudySpace' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setBadgeAffiliatedBy('StudySpace')}
              >
                StudySpace
              </button>
              <button
                type="button"
                className={`btn btn-sm ${
                  badgeAffiliatedBy !== 'StudySpace' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setBadgeAffiliatedBy('Roopak (Host)')}
              >
                Me (Roopak / Host)
              </button>
            </div>
            <input
              type="text"
              className="form-input"
              placeholder="StudySpace or your name..."
              value={badgeAffiliatedBy}
              onChange={(e) => setBadgeAffiliatedBy(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Custom Affiliation Text</label>
            <textarea
              className="form-textarea"
              rows={2}
              placeholder="e.g. This account is affiliated by Roopak / StudySpace."
              value={badgeNote}
              onChange={(e) => setBadgeNote(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setBadgeUser(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Badge'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
