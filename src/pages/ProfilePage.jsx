import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Upload, LogOut, Sun, Moon, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import Avatar from '../components/Avatar';
import Modal from '../components/Modal';
import VerifiedBadge from '../components/VerifiedBadge';
import { isHostUser } from '../services/hostService';
import { getMySpaces } from '../services/spacesService';
import { getFriendsAndRequests } from '../services/socialService';
import { formatDate, validateUsername } from '../utils/formatters';
import { getLocalCached, setLocalCached, dedupeRequest } from '../utils/cache';

export default function ProfilePage() {
  const {
    user,
    activeProfile,
    activeProfileId,
    isActingAsStudySpace,
    refreshActiveProfile,
    updateActiveProfileState,
    updatePassword,
    signOut,
    applyTheme,
  } = useAuth();
  const { toast } = useToast();
  const targetProfile = activeProfile;
  const targetProfileId = activeProfileId || user?.id;

  const [nickname, setNickname] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [affiliationDescription, setAffiliationDescription] = useState('');
  const [theme, setTheme] = useState('light');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [spaces, setSpaces] = useState([]);
  const [friends, setFriends] = useState([]);

  // Avatar crop/adjust state
  const [cropImageSrc, setCropImageSrc] = useState(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const previewCanvasRef = useRef(null);

  useEffect(() => {
    if (targetProfile) {
      setNickname(targetProfile.nickname || '');
      setUsername(targetProfile.username || '');
      setBio(targetProfile.bio || '');
      setAffiliationDescription(targetProfile.affiliation_description || '');
      setTheme(targetProfile.theme || 'light');
    }
  }, [targetProfile]);

  useEffect(() => {
    if (!targetProfileId) return;
    let active = true;
    const spacesKey = `my_spaces:${targetProfileId}`;
    const friendsKey = `friends_view:${targetProfileId}`;
    const cachedSpaces = getLocalCached(spacesKey);
    const cachedFriends = getLocalCached(friendsKey);
    setSpaces(cachedSpaces || []);
    setFriends(cachedFriends?.friends || []);

    Promise.all([
      dedupeRequest(spacesKey, () => getMySpaces(targetProfileId)).then((sp) => {
        if (!active) return;
        setSpaces(sp);
        setLocalCached(spacesKey, sp);
      }),
      dedupeRequest(friendsKey, () => getFriendsAndRequests(targetProfileId)).then((res) => {
        if (!active) return;
        setFriends(res.friends || []);
        setLocalCached(friendsKey, res);
      }),
    ]).catch(() => {});

    return () => {
      active = false;
    };
  }, [targetProfileId]);

  const saveProfileRow = async ({
    nextNickname,
    nextUsername,
    nextBio,
    nextTheme,
    nextAvatarUrl = null,
    updateAvatar = false,
    nextAffiliationDesc = null,
    updateAffiliationDesc = false,
  }) => {
    const { data: updatedRow, error } = await supabase.rpc('update_active_profile', {
      p_profile_id: targetProfileId,
      p_nickname: nextNickname,
      p_username: nextUsername,
      p_bio: nextBio,
      p_theme: nextTheme,
      p_avatar_url: nextAvatarUrl,
      p_update_avatar: updateAvatar,
      p_affiliation_description: nextAffiliationDesc,
      p_update_affiliation_desc: updateAffiliationDesc,
    });

    if (!error) return updatedRow;

    const msg = error.message || '';
    const missingRpc =
      error.code === 'PGRST202' ||
      msg.includes('schema cache') ||
      msg.includes('Could not find the function');

    if (!missingRpc) throw error;

    if (isActingAsStudySpace) {
      throw new Error(
        'Database migration 20261230_official_account_sync_and_permissions.sql must be run in Supabase SQL Editor first.'
      );
    }

    const patch = {
      nickname: nextNickname,
      username: nextUsername,
      bio: nextBio,
      theme: nextTheme,
    };
    if (updateAvatar) patch.avatar_url = nextAvatarUrl;
    if (updateAffiliationDesc && isHostUser(user)) {
      patch.affiliation_description = nextAffiliationDesc || null;
    }

    const { data: fallbackRow, error: fbErr } = await supabase
      .from('profiles')
      .update(patch)
      .eq('id', user.id)
      .select('*')
      .single();

    if (fbErr) throw fbErr;
    return fallbackRow;
  };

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
      if (cleanUsername !== targetProfile?.username) {
        const { data: available } = await supabase.rpc('check_username_available', {
          p_username: cleanUsername,
        });
        if (!available) {
          throw new Error('That username is already taken.');
        }
      }

      const canEditAffiliationDesc = Boolean(
        isHostUser(user) && targetProfile?.affiliated_by && targetProfile.affiliated_by !== 'none'
      );

      const updatedRow = await saveProfileRow({
        nextNickname: nickname.trim(),
        nextUsername: cleanUsername,
        nextBio: bio.trim(),
        nextTheme: theme,
        nextAvatarUrl: targetProfile?.avatar_url || null,
        updateAvatar: false,
        nextAffiliationDesc: canEditAffiliationDesc ? affiliationDescription.trim() : null,
        updateAffiliationDesc: canEditAffiliationDesc,
      });

      applyTheme(theme);
      if (updatedRow) {
        updateActiveProfileState(updatedRow);
      } else {
        await refreshActiveProfile();
      }
      toast(
        isActingAsStudySpace
          ? 'Official @studyspace profile updated!'
          : 'Profile updated! Changes synced across StudySpace.',
        'success'
      );
    } catch (err) {
      toast(err.message || 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast('Please choose a valid image file (PNG, JPG, WebP).', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('Profile picture must be under 5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCropImageSrc(reader.result);
      setCropZoom(1);
      setCropOffsetX(0);
      setCropOffsetY(0);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  useEffect(() => {
    if (!cropImageSrc || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      const size = canvas.width;
      ctx.clearRect(0, 0, size, size);
      const baseScale = Math.max(size / img.width, size / img.height);
      const scale = baseScale * cropZoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const x = (size - drawW) / 2 + cropOffsetX;
      const y = (size - drawH) / 2 + cropOffsetY;
      ctx.drawImage(img, x, y, drawW, drawH);
    };
    img.src = cropImageSrc;
  }, [cropImageSrc, cropZoom, cropOffsetX, cropOffsetY]);

  const handleSaveCroppedAvatar = async () => {
    if (!previewCanvasRef.current) return;
    setUploadingAvatar(true);
    try {
      const blob = await new Promise((resolve) =>
        previewCanvasRef.current.toBlob(resolve, 'image/png', 0.92)
      );
      if (!blob) throw new Error('Could not process image.');

      const filePrefix = isActingAsStudySpace ? 'studyspace-avatar' : 'avatar';
      const path = `${user.id}/${filePrefix}-${Date.now()}.png`;
      const { error: uploadErr } = await supabase.storage
        .from('public-media')
        .upload(path, blob, { contentType: 'image/png', upsert: true });
      if (uploadErr) throw uploadErr;

      const { data } = supabase.storage.from('public-media').getPublicUrl(path);
      const cleanUsername = (username || targetProfile?.username || '').trim().toLowerCase();
      const updatedRow = await saveProfileRow({
        nextNickname: (nickname || targetProfile?.nickname || 'User').trim(),
        nextUsername: cleanUsername,
        nextBio: (bio ?? targetProfile?.bio ?? '').trim(),
        nextTheme: theme || targetProfile?.theme || 'light',
        nextAvatarUrl: data.publicUrl,
        updateAvatar: true,
      });

      if (updatedRow) {
        updateActiveProfileState(updatedRow);
      } else {
        await refreshActiveProfile();
      }
      setCropImageSrc(null);
      toast('Profile picture updated!', 'success');
    } catch (err) {
      toast(err.message || 'Failed to upload avatar.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!window.confirm('Remove this profile picture?')) return;
    setUploadingAvatar(true);
    try {
      const cleanUsername = (username || targetProfile?.username || '').trim().toLowerCase();
      const updatedRow = await saveProfileRow({
        nextNickname: (nickname || targetProfile?.nickname || 'User').trim(),
        nextUsername: cleanUsername,
        nextBio: (bio ?? targetProfile?.bio ?? '').trim(),
        nextTheme: theme || targetProfile?.theme || 'light',
        nextAvatarUrl: null,
        updateAvatar: true,
      });
      if (updatedRow) {
        updateActiveProfileState(updatedRow);
      } else {
        await refreshActiveProfile();
      }
      toast('Profile picture removed.', 'info');
    } catch (err) {
      toast(err.message || 'Could not remove profile picture.', 'error');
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

  const createdSpaces = spaces.filter((s) => s.owner_id === targetProfileId);
  const joinedSpaces = spaces.filter((s) => s.owner_id !== targetProfileId);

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
          <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700 }}>
            {isActingAsStudySpace ? 'StudySpace Official Profile' : 'Profile & Settings'}
          </h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
            {isActingAsStudySpace
              ? `Operating Official Account (@${targetProfile?.username || 'studyspace'}) • Independent from @roopak`
              : `Member since ${formatDate(targetProfile?.created_at)} • Email: ${user?.email} (private)`}
          </p>
        </div>

        <button type="button" className="btn btn-danger-outline" onClick={signOut}>
          <LogOut size={15} /> Log Out
        </button>
      </div>

      {/* Avatar & Profile Form */}
      <div className="surface-card" style={{ padding: 24, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 22 }}>
          <Avatar src={targetProfile?.avatar_url} name={targetProfile?.nickname || targetProfile?.username} size={68} />
          <div>
            <div style={{ fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>{targetProfile?.nickname}</span>
              <VerifiedBadge
                profile={targetProfile}
                isOwner={Boolean(targetProfile?.is_platform_owner || (!isActingAsStudySpace && isHostUser(user)))}
                size={16}
              />
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>
              @{targetProfile?.username}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                <Upload size={14} />
                {uploadingAvatar ? 'Uploading...' : 'Change Profile Picture'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileSelect}
                  disabled={uploadingAvatar}
                  style={{ display: 'none' }}
                />
              </label>
              {targetProfile?.avatar_url && (
                <button
                  type="button"
                  className="btn btn-danger-outline btn-sm"
                  disabled={uploadingAvatar}
                  onClick={handleRemoveAvatar}
                >
                  <Trash2 size={14} /> Remove Picture
                </button>
              )}
            </div>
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

          {isHostUser(user) && targetProfile?.affiliated_by && targetProfile.affiliated_by !== 'none' && (
            <div className="form-group">
              <label className="form-label">Affiliation Description</label>
              <textarea
                className="form-textarea"
                placeholder="Describe this account's official affiliation..."
                value={affiliationDescription}
                onChange={(e) => setAffiliationDescription(e.target.value)}
                rows={2}
              />
              <span className="form-hint">
                Shown when users hover or click this account&apos;s affiliation badge.
              </span>
            </div>
          )}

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

      {/* Adjust / Crop Profile Picture Modal */}
      <Modal
        isOpen={Boolean(cropImageSrc)}
        onClose={() => setCropImageSrc(null)}
        title="Adjust Profile Picture"
        maxWidth={440}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <canvas
            ref={previewCanvasRef}
            width={220}
            height={220}
            style={{
              width: 220,
              height: 220,
              borderRadius: '50%',
              border: '2px solid var(--border-strong)',
              backgroundColor: 'var(--bg-app)',
            }}
          />

          <div style={{ width: '100%' }}>
            <div className="form-group" style={{ marginBottom: 10 }}>
              <label className="form-label">Zoom ({cropZoom.toFixed(1)}x)</label>
              <input
                type="range"
                min="1"
                max="2.5"
                step="0.05"
                value={cropZoom}
                onChange={(e) => setCropZoom(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
            <div className="form-group" style={{ marginBottom: 10 }}>
              <label className="form-label">Horizontal Position</label>
              <input
                type="range"
                min="-110"
                max="110"
                step="1"
                value={cropOffsetX}
                onChange={(e) => setCropOffsetX(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
            <div className="form-group" style={{ marginBottom: 6 }}>
              <label className="form-label">Vertical Position</label>
              <input
                type="range"
                min="-110"
                max="110"
                step="1"
                value={cropOffsetY}
                onChange={(e) => setCropOffsetY(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCropImageSrc(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={uploadingAvatar}
              onClick={handleSaveCroppedAvatar}
            >
              {uploadingAvatar ? 'Saving...' : 'Save Profile Picture'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
