import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Upload, LogOut, Sun, Moon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import { getMySpaces } from '../services/spacesService';
import { getFriendsAndRequests } from '../services/socialService';
import { formatDate, validateUsername } from '../utils/formatters';

export default function ProfilePage() {
  const { user, profile, refreshProfile, updatePassword, signOut, applyTheme } = useAuth();
  const { toast } = useToast();

  const [nickname, setNickname] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [theme, setTheme] = useState('light');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [spaces, setSpaces] = useState([]);
  const [friends, setFriends] = useState([]);

  useEffect(() => {
    if (profile) {
      setNickname(profile.nickname || '');
      setUsername(profile.username || '');
      setBio(profile.bio || '');
      setTheme(profile.theme || 'light');
    }
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    getMySpaces(user.id).then(setSpaces).catch(() => {});
    getFriendsAndRequests(user.id)
      .then((res) => setFriends(res.friends))
      .catch(() => {});
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!nickname.trim()) {
      toast('Nickname cannot be empty.', 'error');
      return;
    }
    if (!validateUsername(username)) {
      toast('Username must be 3–30 characters (letters, numbers, underscores).', 'error');
      return;
    }

    setSavingProfile(true);
    try {
      const cleanUsername = username.trim().toLowerCase();
      if (cleanUsername !== profile?.username) {
        const { data: available } = await supabase.rpc('check_username_available', {
          p_username: cleanUsername,
        });
        if (!available) {
          throw new Error('That username is already taken.');
        }
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          nickname: nickname.trim(),
          username: cleanUsername,
          bio: bio.trim(),
          theme,
        })
        .eq('id', user.id);

      if (error) throw error;
      applyTheme(theme);
      await refreshProfile();
      toast('Profile updated! Your nickname has updated across all Spaces.', 'success');
    } catch (err) {
      toast(err.message || 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please choose an image file.', 'error');
      return;
    }

    setUploadingAvatar(true);
    try {
      const ext = file.name.split('.').pop();
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('public-media')
        .upload(path, file, { upsert: true });
      if (uploadErr) throw uploadErr;

      const { data } = supabase.storage.from('public-media').getPublicUrl(path);
      const { error: dbErr } = await supabase
        .from('profiles')
        .update({ avatar_url: data.publicUrl })
        .eq('id', user.id);
      if (dbErr) throw dbErr;

      await refreshProfile();
      toast('Profile picture updated!', 'success');
    } catch (err) {
      toast(err.message || 'Failed to upload avatar.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast('Password must be at least 6 characters.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      toast('Password updated successfully.', 'success');
    } catch (err) {
      toast(err.message || 'Could not update password.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const createdSpaces = spaces.filter((s) => s.owner_id === user?.id);
  const joinedSpaces = spaces.filter((s) => s.owner_id !== user?.id);

  return (
    <div style={{ maxWidth: 860 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 24,
        }}
      >
        <div>
          <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700 }}>Profile &amp; Settings</h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Member since {formatDate(profile?.created_at)} • Email: {user?.email} (private)
          </p>
        </div>

        <button type="button" className="btn btn-danger-outline" onClick={signOut}>
          <LogOut size={15} /> Log Out
        </button>
      </div>

      {/* Avatar & Profile Form */}
      <div className="surface-card" style={{ padding: 24, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 22 }}>
          <Avatar src={profile?.avatar_url} name={profile?.nickname || profile?.username} size={68} />
          <div>
            <div style={{ fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>{profile?.nickname}</span>
              <VerifiedBadge globalVerified={profile?.is_verified} size={16} />
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>
              @{profile?.username}
            </div>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
              {uploadingAvatar ? 'Uploading...' : 'Change Profile Picture'}
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                disabled={uploadingAvatar}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>

        <form onSubmit={handleSaveProfile}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            <div className="form-group">
              <label className="form-label">Display Nickname</label>
              <input
                type="text"
                className="form-input"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                required
              />
              <span className="form-hint">
                Automatically updates across all Spaces, member lists, and uploads.
              </span>
            </div>

            <div className="form-group">
              <label className="form-label">Username</label>
              <input
                type="text"
                className="form-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Bio (Optional)</label>
            <textarea
              className="form-textarea"
              placeholder="Computer Science student preparing for semester exams..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Appearance Theme</label>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setTheme('light');
                  applyTheme('light');
                }}
              >
                <Sun size={14} /> Light Theme
              </button>
              <button
                type="button"
                className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setTheme('dark');
                  applyTheme('dark');
                }}
              >
                <Moon size={14} /> Dark Theme
              </button>
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={savingProfile}>
            {savingProfile ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </form>
      </div>

      {/* Change Password */}
      <div className="surface-card" style={{ padding: 24, marginBottom: 20 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600 }}>Security</h2>
        <form onSubmit={handlePasswordChange} style={{ display: 'flex', gap: 10, maxWidth: 420 }}>
          <input
            type="password"
            className="form-input"
            placeholder="New password (min 6 characters)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-secondary" disabled={savingPassword}>
            {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {/* Created Spaces, Joined Spaces, Friends */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
          gap: 16,
        }}
      >
        <div className="surface-card" style={{ padding: 18 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>
            Created Spaces ({createdSpaces.length})
          </h3>
          {createdSpaces.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>None yet.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
              {createdSpaces.map((s) => (
                <li key={s.id} style={{ marginBottom: 4 }}>
                  <Link to={`/space/${s.id}`} style={{ color: 'var(--accent)' }}>
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="surface-card" style={{ padding: 18 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>
            Joined Spaces ({joinedSpaces.length})
          </h3>
          {joinedSpaces.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>None yet.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
              {joinedSpaces.map((s) => (
                <li key={s.id} style={{ marginBottom: 4 }}>
                  <Link to={`/space/${s.id}`} style={{ color: 'var(--accent)' }}>
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="surface-card" style={{ padding: 18 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Friends ({friends.length})</h3>
          {friends.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              No friends yet. <Link to="/friends" style={{ color: 'var(--accent)' }}>Find students</Link>
            </p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
              {friends.map((f) => (
                <li key={f.id} style={{ marginBottom: 4 }}>
                  {f.nickname} <span style={{ color: 'var(--text-muted)' }}>@{f.username}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
