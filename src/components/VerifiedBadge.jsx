import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { X, ExternalLink } from 'lucide-react';
import Avatar from './Avatar';
import UserProfileModal from './UserProfileModal';
import { useAffiliatedAccount } from '../utils/badgeProfiles';

export function StudySpaceLogoIcon({ size = 14 }) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}studyspace-logo.svg`}
      alt="StudySpace"
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(3, Math.round(size * 0.24)),
        objectFit: 'cover',
        display: 'block',
        flexShrink: 0,
      }}
    />
  );
}

export function ScallopedTick({ type = 'blue', size = 16 }) {
  const fill = type === 'gold' ? '#D4A017' : type === 'blue' ? '#1D9BF0' : '#71717a';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path
        d="M12 1.5L14.6 3.5L17.8 3.2L19.1 6.2L21.9 7.8L21.2 11L22.5 14L20.3 16.4L20.4 19.6L17.3 20.6L15.4 23.2L12 22.1L8.6 23.2L6.7 20.6L3.6 19.6L3.7 16.4L1.5 14L2.8 11L2.1 7.8L4.9 6.2L6.2 3.2L9.4 3.5L12 1.5Z"
        fill={fill}
      />
      <path
        d="M8.8 12.2L11 14.4L15.5 9.6"
        stroke="#FFFFFF"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatBadgeDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export function UserBadges({
  profile = null,
  isOwner = false,
  isOfficial = false,
  isGoldVerified = false,
  username = '',
  globalVerified = false,
  spaceVerified = false,
  verifiedNote = '',
  affiliatedBy = '',
  verificationType = '',
  verificationDescription = '',
  verifiedAt = null,
  affiliationType = '',
  affiliatedAccountId = null,
  affiliationDescription = '',
  affiliatedAt = null,
  previewAffiliatedAccount = null,
  size = 16,
  interactive = true,
}) {
  const location = useLocation();
  const [activePopover, setActivePopover] = useState(null); // 'verification' | 'affiliation' | null
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0 });
  const [profileModalUserId, setProfileModalUserId] = useState(null);

  const verBtnRef = useRef(null);
  const affBtnRef = useRef(null);
  const popoverRef = useRef(null);
  const hoverTimerRef = useRef(null);

  const effUsername = String(username || profile?.username || '').trim().toLowerCase();
  const isRoopak = effUsername === 'roopak';

  // Resolve single mutually-exclusive verification type: 'none' | 'blue' | 'gold' | 'space'
  const rawVerType = verificationType || profile?.verification_type;
  let resolvedVerType = 'none';
  if (rawVerType === 'gold' || rawVerType === 'blue') {
    resolvedVerType = rawVerType;
  } else if (isGoldVerified || profile?.is_gold_verified || isOfficial || isOwner || profile?.is_platform_owner || isRoopak) {
    resolvedVerType = 'gold';
  } else if (globalVerified || profile?.is_verified) {
    resolvedVerType = 'blue';
  } else if (spaceVerified) {
    resolvedVerType = 'space';
  }

  // Resolve independent affiliation type: 'none' | 'studyspace' | 'account'
  const rawAffType = affiliationType || profile?.affiliation_type;
  const rawAffAccountId = affiliatedAccountId ?? profile?.affiliated_account_id ?? null;
  const rawAffBy = String(affiliatedBy || profile?.affiliated_by || '').trim();

  let resolvedAffType = 'none';
  if (rawAffType === 'studyspace' || rawAffType === 'account' || rawAffType === 'none') {
    resolvedAffType = rawAffType;
  } else if (rawAffAccountId) {
    resolvedAffType = 'account';
  } else if (isRoopak) {
    resolvedAffType = 'studyspace';
  } else if ((resolvedVerType === 'blue' || resolvedVerType === 'gold') && rawAffBy) {
    resolvedAffType = rawAffBy.toLowerCase() === 'studyspace' ? 'studyspace' : 'account';
  }

  const fallbackAffUsername =
    resolvedAffType === 'studyspace'
      ? 'studyspace'
      : resolvedAffType === 'account' && !rawAffAccountId && rawAffBy.toLowerCase().includes('roopak')
      ? 'roopak'
      : '';

  const fetchedAffAccount = useAffiliatedAccount(
    resolvedAffType === 'account' ? rawAffAccountId : null,
    fallbackAffUsername
  );
  const resolvedAffAccount = previewAffiliatedAccount || fetchedAffAccount;

  const effVerDesc = String(
    verificationDescription ||
      profile?.verification_description ||
      verifiedNote ||
      profile?.verified_note ||
      (isRoopak && resolvedVerType === 'gold'
        ? 'This is the official account of the founder and owner of StudySpace.'
        : resolvedVerType === 'gold'
        ? 'This account is an official VIP / organization account on StudySpace.'
        : resolvedVerType === 'blue'
        ? 'This account is verified on StudySpace.'
        : resolvedVerType === 'space'
        ? 'This member is verified in this Space.'
        : '')
  ).trim();

  const effAffDesc = String(
    affiliationDescription ||
      profile?.affiliation_description ||
      (resolvedAffType === 'studyspace'
        ? isRoopak
          ? 'This account is officially affiliated with StudySpace.'
          : 'This account is affiliated with StudySpace.'
        : resolvedAffAccount
        ? `This account is affiliated with ${resolvedAffAccount.nickname || '@' + resolvedAffAccount.username}.`
        : '')
  ).trim();

  const effVerifiedAt = verifiedAt || profile?.verified_at || null;
  const effAffiliatedAt = affiliatedAt || profile?.affiliated_at || null;

  const positionPopover = useCallback((anchorEl) => {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const popW = 290;
    const margin = 10;
    let left = rect.left + rect.width / 2 - popW / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - popW - margin));
    const showBelow = rect.bottom + 170 < window.innerHeight;
    const top = showBelow ? rect.bottom + 8 : Math.max(margin, rect.top - 165);
    setPopoverPos({ top, left });
  }, []);

  const openPopover = useCallback(
    (kind, anchorEl) => {
      if (!interactive) return;
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      positionPopover(anchorEl);
      setActivePopover(kind);
    },
    [interactive, positionPopover]
  );

  const scheduleClose = useCallback(() => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setActivePopover(null);
    }, 160);
  }, []);

  useEffect(() => {
    setActivePopover(null);
  }, [location.pathname]);

  useEffect(() => {
    if (!activePopover) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setActivePopover(null);
    };
    const onDocDown = (e) => {
      if (
        popoverRef.current?.contains(e.target) ||
        verBtnRef.current?.contains(e.target) ||
        affBtnRef.current?.contains(e.target)
      ) {
        return;
      }
      setActivePopover(null);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDocDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDocDown);
    };
  }, [activePopover]);

  if (resolvedVerType === 'none' && resolvedAffType === 'none') return null;

  const affSize = Math.max(13, Math.round(size * 0.92));

  return (
    <>
      <span className="user-badges-group">
        {resolvedVerType !== 'none' && (
          <button
            ref={verBtnRef}
            type="button"
            className="user-badge-btn"
            aria-label={
              resolvedVerType === 'gold'
                ? 'Official Account'
                : resolvedVerType === 'blue'
                ? 'Verified Account'
                : 'Space Verified'
            }
            aria-expanded={activePopover === 'verification'}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (activePopover === 'verification') setActivePopover(null);
              else openPopover('verification', verBtnRef.current);
            }}
            onMouseEnter={() => openPopover('verification', verBtnRef.current)}
            onMouseLeave={scheduleClose}
          >
            <ScallopedTick type={resolvedVerType} size={size} />
          </button>
        )}

        {resolvedAffType !== 'none' && (
          <button
            ref={affBtnRef}
            type="button"
            className="user-badge-btn"
            aria-label={
              resolvedAffType === 'studyspace'
                ? 'Affiliated with StudySpace'
                : `Affiliated with ${resolvedAffAccount?.nickname || 'account'}`
            }
            aria-expanded={activePopover === 'affiliation'}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (activePopover === 'affiliation') setActivePopover(null);
              else openPopover('affiliation', affBtnRef.current);
            }}
            onMouseEnter={() => openPopover('affiliation', affBtnRef.current)}
            onMouseLeave={scheduleClose}
          >
            {resolvedAffType === 'studyspace' ? (
              resolvedAffAccount?.avatar_url ? (
                <img
                  src={resolvedAffAccount.avatar_url}
                  alt={resolvedAffAccount.nickname || 'StudySpace'}
                  width={affSize}
                  height={affSize}
                  className="user-affiliation-avatar"
                />
              ) : (
                <StudySpaceLogoIcon size={affSize} />
              )
            ) : resolvedAffAccount?.avatar_url ? (
              <img
                src={resolvedAffAccount.avatar_url}
                alt={resolvedAffAccount.nickname || 'Affiliated account'}
                width={affSize}
                height={affSize}
                className="user-affiliation-avatar"
              />
            ) : (
              <span
                className="user-affiliation-fallback"
                style={{ width: affSize, height: affSize, fontSize: Math.max(8, Math.round(affSize * 0.56)) }}
              >
                {(resolvedAffAccount?.nickname || rawAffBy || 'A').slice(0, 1).toUpperCase()}
              </span>
            )}
          </button>
        )}
      </span>

      {activePopover &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={activePopover === 'verification' ? 'Verification details' : 'Affiliation details'}
            className="badge-popover"
            style={{ top: popoverPos.top, left: popoverPos.left }}
            onMouseEnter={() => {
              if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
            }}
            onMouseLeave={scheduleClose}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="badge-popover-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                {activePopover === 'verification' ? (
                  <ScallopedTick type={resolvedVerType} size={22} />
                ) : resolvedAffType === 'studyspace' ? (
                  resolvedAffAccount?.avatar_url ? (
                    <img
                      src={resolvedAffAccount.avatar_url}
                      alt={resolvedAffAccount.nickname || 'StudySpace'}
                      width={24}
                      height={24}
                      className="user-affiliation-avatar"
                    />
                  ) : (
                    <StudySpaceLogoIcon size={24} />
                  )
                ) : (
                  <Avatar
                    src={resolvedAffAccount?.avatar_url}
                    name={resolvedAffAccount?.nickname || rawAffBy || 'Account'}
                    size={26}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div className="badge-popover-title">
                    {activePopover === 'verification'
                      ? resolvedVerType === 'gold'
                        ? 'Official Account'
                        : resolvedVerType === 'blue'
                        ? 'Verified Account'
                        : 'Space Verified'
                      : resolvedAffType === 'studyspace'
                      ? 'Affiliated with StudySpace'
                      : `Affiliated with ${resolvedAffAccount?.nickname || rawAffBy || 'Account'}`}
                  </div>
                  {activePopover === 'verification' ? (
                    <div className="badge-popover-meta">Verified by StudySpace</div>
                  ) : resolvedAffType === 'account' && resolvedAffAccount?.username ? (
                    <div className="badge-popover-meta">@{resolvedAffAccount.username}</div>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                className="badge-popover-close"
                onClick={() => setActivePopover(null)}
                aria-label="Close popover"
              >
                <X size={14} />
              </button>
            </div>

            <p className="badge-popover-desc">
              {activePopover === 'verification'
                ? effVerDesc
                : effAffDesc || 'This account holds an official affiliation badge.'}
            </p>

            <div className="badge-popover-foot">
              {activePopover === 'verification' && effVerifiedAt && (
                <span>Verified {formatBadgeDate(effVerifiedAt)}</span>
              )}
              {activePopover === 'affiliation' && effAffiliatedAt && (
                <span>Affiliated {formatBadgeDate(effAffiliatedAt)}</span>
              )}
              {activePopover === 'affiliation' && resolvedAffType === 'account' && resolvedAffAccount?.id && (
                <button
                  type="button"
                  className="badge-popover-link"
                  onClick={() => {
                    setActivePopover(null);
                    setProfileModalUserId(resolvedAffAccount.id);
                  }}
                >
                  <span>View profile</span>
                  <ExternalLink size={12} />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      <UserProfileModal
        isOpen={Boolean(profileModalUserId)}
        onClose={() => setProfileModalUserId(null)}
        userId={profileModalUserId}
      />
    </>
  );
}

export default UserBadges;
