import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, UserPlus, Check, X, UserMinus, Users, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import { useRealtimeTables } from '../utils/realtime';
import { getLocalCached, setLocalCached } from '../utils/cache';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import UserProfileModal from '../components/UserProfileModal';
import {
  searchUsersByUsername,
  getFriendsAndRequests,
  sendFriendRequest,
  acceptFriendRequest,
  rejectOrCancelFriendRequest,
  removeFriend,
} from '../services/socialService';

export default function FriendsPage() {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [friends, setFriends] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [profileModalUserId, setProfileModalUserId] = useState(null);

  const loadFriends = useCallback(async (silent = false) => {
    if (!user) return;
    const cacheKey = `friends_view:${user.id}`;
    if (!silent) {
      const cached = getLocalCached(cacheKey);
      if (cached) {
        setFriends(cached.friends || []);
        setIncoming(cached.incoming || []);
        setOutgoing(cached.outgoing || []);
        setLoading(false);
      } else {
        setLoading(true);
      }
    }
    try {
      const data = await getFriendsAndRequests(user.id);
      setFriends(data.friends);
      setIncoming(data.incoming);
      setOutgoing(data.outgoing);
      setLocalCached(cacheKey, data);
    } catch (err) {
      if (!silent && !getLocalCached(cacheKey)) {
        toast(err.message || 'Failed to load friends.', 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    loadFriends(false);
  }, [loadFriends]);

  const silentRefreshFriends = useCallback(() => {
    loadFriends(true);
  }, [loadFriends]);

  useRealtimeTables(
    `friends-page-${user?.id || 'anon'}`,
    [
      { table: 'friend_requests', event: '*', filter: user?.id ? `receiver_id=eq.${user.id}` : undefined },
      { table: 'friend_requests', event: '*', filter: user?.id ? `sender_id=eq.${user.id}` : undefined },
      { table: 'friendships', event: '*', filter: user?.id ? `user_one_id=eq.${user.id}` : undefined },
      { table: 'friendships', event: '*', filter: user?.id ? `user_two_id=eq.${user.id}` : undefined },
      { table: 'profiles', event: 'UPDATE' },
    ],
    silentRefreshFriends,
    Boolean(supabase && user?.id)
  );

  // Live search recommendations as the user types
  useEffect(() => {
    if (!user) return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchUsersByUsername(q, user.id);
        setSearchResults(results);
      } catch {
        // Ignore transient search error while typing
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, user]);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const results = await searchUsersByUsername(searchQuery, user.id);
      setSearchResults(results);
    } catch (err) {
      toast(err.message || 'Search failed.', 'error');
    } finally {
      setSearching(false);
    }
  };

  const friendIds = new Set(friends.map((f) => f.id));
  const outgoingMap = new Map(outgoing.map((r) => [r.receiver_id, r]));
  const incomingMap = new Map(incoming.map((r) => [r.sender_id, r]));

  const handleSendRequest = async (targetUser) => {
    try {
      await sendFriendRequest({
        senderId: user.id,
        receiverId: targetUser.id,
        senderNickname: profile?.nickname || profile?.username,
      });
      toast(`Friend request sent to ${targetUser.nickname}.`, 'success');
      loadFriends();
    } catch (err) {
      toast(err.message || 'Could not send request.', 'error');
    }
  };

  const handleAccept = async (reqId) => {
    try {
      await acceptFriendRequest(reqId);
      toast('Friend request accepted!', 'success');
      loadFriends();
    } catch (err) {
      toast(err.message || 'Failed to accept request.', 'error');
    }
  };

  const handleRejectOrCancel = async (reqId) => {
    try {
      await rejectOrCancelFriendRequest(reqId);
      toast('Request removed.', 'info');
      loadFriends();
    } catch (err) {
      toast(err.message || 'Failed to update request.', 'error');
    }
  };

  const handleRemoveFriend = async (friend) => {
    if (!window.confirm(`Remove ${friend.nickname} from your friends?`)) return;
    try {
      await removeFriend(friend.id);
      toast(`Removed ${friend.nickname} from friends.`, 'info');
      loadFriends();
    } catch (err) {
      toast(err.message || 'Failed to remove friend.', 'error');
    }
  };

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700 }}>Friends</h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
          Connect with classmates by username. Note: Friends can share Space IDs, while subject
          access is always controlled by Space sharing permissions.
        </p>
      </div>

      {/* Find Students */}
      <div className="surface-card" style={{ padding: 20, marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600 }}>Find Students</h2>
        <form onSubmit={handleSearch} style={{ display: 'flex', gap: 8, maxWidth: 480 }}>
          <div style={{ position: 'relative', flex: 1 }}>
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
              style={{ paddingLeft: 34 }}
              placeholder="Search by username or nickname..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={searching}>
            {searching ? 'Searching...' : 'Search'}
          </button>
        </form>

        {searchResults.length > 0 && (
          <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {searchResults.map((u) => {
              const isFriend = friendIds.has(u.id);
              const sentReq = outgoingMap.get(u.id);
              const receivedReq = incomingMap.get(u.id);

              return (
                <div
                  key={u.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar src={u.avatar_url} name={u.nickname} size={36} />
                    <div>
                      <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span>{u.nickname}</span>
                        <VerifiedBadge
                          isOwner={u.is_platform_owner}
                          globalVerified={u.is_verified}
                          size={14}
                        />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{u.username}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/chat/${u.id}`)}
                    >
                      <MessageSquare size={14} /> Message
                    </button>
                    {isFriend ? (
                      <span className="badge badge-success">Friends</span>
                    ) : sentReq ? (
                      <span className="badge">Request Sent</span>
                    ) : receivedReq ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleAccept(receivedReq.id)}
                      >
                        <Check size={14} /> Accept Request
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleSendRequest(u)}
                      >
                        <UserPlus size={14} /> Add Friend
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <div className="surface-card" style={{ padding: 20, marginBottom: 24 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600 }}>
            Incoming Requests ({incoming.length})
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {incoming.map((req) => (
              <div
                key={req.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Avatar src={req.sender?.avatar_url} name={req.sender?.nickname} size={38} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{req.sender?.nickname}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      @{req.sender?.username}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleAccept(req.id)}
                  >
                    <Check size={14} /> Accept Request
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleRejectOrCancel(req.id)}
                  >
                    <X size={14} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends List */}
      <div className="surface-card" style={{ padding: 20 }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 600 }}>
          My Friends ({friends.length})
        </h2>

        {loading ? (
          <div style={{ color: 'var(--text-muted)' }}>Loading friends...</div>
        ) : friends.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--text-secondary)' }}>
            <Users size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
            <p style={{ margin: 0 }}>You haven&apos;t added any friends yet. Search by username above.</p>
          </div>
        ) : (
          <div className="member-grid">
            {friends.map((friend) => (
              <div key={friend.id} className="member-card">
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
                  onClick={() => setProfileModalUserId(friend.id)}
                  title="View friend profile, joined date, and friends"
                >
                  <Avatar src={friend.avatar_url} name={friend.nickname} size={44} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span>{friend.nickname}</span>
                      <VerifiedBadge
                        isOwner={friend.is_platform_owner}
                        globalVerified={friend.is_verified}
                        size={14}
                      />
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      @{friend.username}
                    </div>
                  </div>
                  <span className="badge badge-success">Friends</span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => navigate(`/chat/${friend.id}`)}
                  >
                    <MessageSquare size={14} /> Open Chat
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    title="Remove friend"
                    onClick={() => handleRemoveFriend(friend)}
                  >
                    <UserMinus size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {outgoing.length > 0 && (
          <div style={{ marginTop: 22 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--text-secondary)' }}>
              Sent Requests ({outgoing.length})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {outgoing.map((req) => (
                <div
                  key={req.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div>
                    <strong>{req.receiver?.nickname}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                      @{req.receiver?.username}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="badge">Request Sent</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleRejectOrCancel(req.id)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <UserProfileModal
        isOpen={Boolean(profileModalUserId)}
        onClose={() => setProfileModalUserId(null)}
        userId={profileModalUserId}
      />
    </div>
  );
}
