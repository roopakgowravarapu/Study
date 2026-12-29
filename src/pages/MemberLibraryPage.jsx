import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { ChevronRight, ArrowLeft, Search, BookOpen, Lock } from 'lucide-react';
import { supabase } from '../supabase/client';
import { getSpaceDetails, getMemberSharedSubjectsInSpace } from '../services/spacesService';
import { getBannerUrl } from '../utils/banners';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import BookLoader from '../components/BookLoader';
import { useAuth } from '../context/AuthContext';
import { useRealtimeTables } from '../utils/realtime';

export default function MemberLibraryPage() {
  const { spaceId, memberId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [space, setSpace] = useState(null);
  const [memberProfile, setMemberProfile] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLibrary = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const [sp, profRes, sharedSubjects] = await Promise.all([
        getSpaceDetails(spaceId),
        supabase.from('profiles').select('*').eq('id', memberId).single(),
        getMemberSharedSubjectsInSpace(spaceId, memberId),
      ]);
      if (profRes.error) throw profRes.error;
      setSpace(sp);
      setMemberProfile(profRes.data);
      setSubjects(sharedSubjects);
    } catch (err) {
      if (!silent) setError(err.message || 'Could not load member resource library.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [spaceId, memberId]);

  useEffect(() => {
    loadLibrary(false);
  }, [loadLibrary]);

  const silentRefreshLibrary = useCallback(() => {
    loadLibrary(true);
  }, [loadLibrary]);

  useRealtimeTables(
    `member-lib-${spaceId}-${memberId}`,
    [
      { table: 'subject_space_shares', event: '*', filter: `space_id=eq.${spaceId}` },
      { table: 'subjects', event: '*', filter: `owner_id=eq.${memberId}` },
      { table: 'profiles', event: 'UPDATE', filter: `id=eq.${memberId}` },
    ],
    silentRefreshLibrary,
    Boolean(supabase && spaceId && memberId)
  );

  const filtered = subjects.filter((s) =>
    s.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  if (loading) {
    return <BookLoader size="page" label="Loading library..." fullHeight />;
  }

  if (error || !space || !memberProfile) {
    return (
      <div className="empty-state">
        <h2>Library Unavailable</h2>
        <p style={{ color: 'var(--text-secondary)' }}>{error || 'Could not load library.'}</p>
        <Link to="/dashboard" className="btn btn-primary">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const isMe = user?.id === memberProfile.id;

  return (
    <div>
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to="/dashboard" className="breadcrumb-item">
          Dashboard
        </Link>
        <ChevronRight size={14} />
        <Link to={`/space/${space.id}`} className="breadcrumb-item">
          {space.name}
        </Link>
        <ChevronRight size={14} />
        <span className="breadcrumb-item current">{memberProfile.nickname}</span>
      </nav>

      {/* Member Header */}
      <div
        className="surface-card"
        style={{
          padding: '20px 24px',
          marginBottom: 24,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Avatar src={memberProfile.avatar_url} name={memberProfile.nickname} size={52} />
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>{memberProfile.nickname}&apos;s Resources</span>
              <VerifiedBadge profile={memberProfile} size={18} />
            </h1>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
              @{memberProfile.username} • Shared in <strong>{space.name}</strong>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link to={`/space/${space.id}`} className="btn btn-secondary btn-sm">
            <ArrowLeft size={14} /> Back to Space
          </Link>
        </div>
      </div>

      {/* Search */}
      <div className="explorer-toolbar">
        <div style={{ position: 'relative', width: 320, maxWidth: '100%' }}>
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
            placeholder={`Search ${memberProfile.nickname}'s shared subjects...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Lock size={22} />
          </div>
          <h3 style={{ margin: '0 0 6px' }}>No Shared Subjects Yet</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {isMe
              ? 'You have not shared any of your subjects with this Space yet. Open any subject on your Dashboard and click Share.'
              : `${memberProfile.nickname} has not shared any subjects with ${space.name} yet.`}
          </p>
        </div>
      ) : (
        <div className="workspace-grid">
          {filtered.map((subject, idx) => (
            <article key={subject.id} className="classroom-card">
              <div
                className="classroom-card-banner"
                style={{ backgroundImage: `url("${getBannerUrl(subject.banner_url, idx)}")` }}
                onClick={() =>
                  navigate(`/space/${space.id}/member/${memberProfile.id}/subject/${subject.id}`)
                }
              >
                <div className="classroom-card-banner-top">
                  <span className="card-type-badge">
                    <BookOpen size={11} /> Shared Subject
                  </span>
                </div>
                <div className="classroom-card-banner-bottom">
                  <h3 className="classroom-card-title">{subject.name}</h3>
                  <p className="classroom-card-subtitle">By {memberProfile.nickname}</p>
                </div>
              </div>

              <div className="classroom-card-body">
                <p className="classroom-card-desc">
                  {subject.description || 'Browse folders, PDFs, notes, and links.'}
                </p>
              </div>

              <div className="classroom-card-footer">
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {isMe ? 'Your shared subject' : 'Read-only access'}
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    navigate(
                      `/space/${space.id}/member/${memberProfile.id}/subject/${subject.id}`
                    )
                  }
                >
                  Open Subject
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
