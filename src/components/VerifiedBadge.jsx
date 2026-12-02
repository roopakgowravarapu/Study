import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Shield, X } from 'lucide-react';

const HIDE_VERIFIED_BADGES = true;

export default function VerifiedBadge({
  profile = null,
  isOwner = false,
  isOfficial = false,
  isGoldVerified = false,
  username = '',
  globalVerified = false,
  spaceVerified = false,
  verifiedNote = '',
  affiliatedBy = 'StudySpace',
  size = 16,
}) {
  const [infoOpen, setInfoOpen] = useState(false);

  if (HIDE_VERIFIED_BADGES) return null;

  const effOwner = Boolean(isOwner || profile?.is_platform_owner);
  const effGold = Boolean(isGoldVerified || profile?.is_gold_verified);
  const effGlobal = Boolean(globalVerified || profile?.is_verified);
  const effUsername = username || profile?.username || '';
  const effNote = verifiedNote || profile?.verified_note || '';
  const effAffiliatedBy = (affiliatedBy && affiliatedBy !== 'StudySpace' ? affiliatedBy : profile?.affiliated_by || affiliatedBy) || 'StudySpace';

  const normalizedUser = String(effUsername).trim().toLowerCase();
  const isOfficialAccount =
    effOwner ||
    Boolean(isOfficial) ||
    effGold ||
    normalizedUser === 'studyspace' ||
    normalizedUser === 'study_space';

  useEffect(() => {
    if (!infoOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setInfoOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [infoOpen]);

  if (!isOfficialAccount && !effGlobal && !spaceVerified) return null;

  const showBothTicks = effGold && effGlobal && !effOwner;
  const fill = isOfficialAccount ? '#E5A000' : effGlobal ? '#0095F6' : '#71717a';
  const showAffiliationLogo = (effGlobal || effGold) && !effOwner;
  const affLabel = String(effAffiliatedBy || 'StudySpace').trim() || 'StudySpace';
  const isHostAffiliated = affLabel.toLowerCase() !== 'studyspace';

  const title = isOfficialAccount
    ? `${affLabel} Gold Verified`
    : effGlobal
    ? `Verified • Affiliated by ${affLabel}`
    : 'Verified in this Space';

  const heading = isOfficialAccount
    ? effOwner
      ? 'StudySpace Official Account'
      : 'Gold Verified Account'
    : effGlobal
    ? 'Verified Account'
    : 'Space Verified';

  const defaultDesc = isOfficialAccount
    ? effOwner
      ? 'This is an official StudySpace account.'
      : `This account holds a Gold Verified badge affiliated by ${affLabel}.`
    : effGlobal
    ? `This account is verified because it is affiliated with ${affLabel}.`
    : 'This member is verified in this Space.';

  const description = String(effNote).trim() || defaultDesc;
  const globalVerifiedFlag = effGlobal;
  const logoBoxSize = Math.max(12, Math.round(size * 0.88));

  const handleOpen = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setInfoOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title={title}
        aria-label={title}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          verticalAlign: 'middle',
          flexShrink: 0,
          lineHeight: 0,
          background: 'transparent',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 1.5L14.6 3.5L17.8 3.2L19.1 6.2L21.9 7.8L21.2 11L22.5 14L20.3 16.4L20.4 19.6L17.3 20.6L15.4 23.2L12 22.1L8.6 23.2L6.7 20.6L3.6 19.6L3.7 16.4L1.5 14L2.8 11L2.1 7.8L4.9 6.2L6.2 3.2L9.4 3.5L12 1.5Z"
            fill={fill}
          />
          <path
            d="M8.8 12.2L11 14.4L15.5 9.6"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {showBothTicks && (
          <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M12 1.5L14.6 3.5L17.8 3.2L19.1 6.2L21.9 7.8L21.2 11L22.5 14L20.3 16.4L20.4 19.6L17.3 20.6L15.4 23.2L12 22.1L8.6 23.2L6.7 20.6L3.6 19.6L3.7 16.4L1.5 14L2.8 11L2.1 7.8L4.9 6.2L6.2 3.2L9.4 3.5L12 1.5Z"
              fill="#0095F6"
            />
            <path
              d="M8.8 12.2L11 14.4L15.5 9.6"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}

        {showAffiliationLogo && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: logoBoxSize,
              height: logoBoxSize,
              borderRadius: Math.max(3, Math.round(logoBoxSize * 0.25)),
              backgroundColor: isOfficialAccount ? '#E5A000' : 'var(--accent, #2563eb)',
              color: '#ffffff',
              boxShadow: '0 0 0 1px rgba(0,0,0,0.08)',
            }}
          >
            {isHostAffiliated ? (
              <Shield size={Math.max(8, Math.round(logoBoxSize * 0.68))} />
            ) : (
              <BookOpen size={Math.max(8, Math.round(logoBoxSize * 0.68))} />
            )}
          </span>
        )}
      </button>

      {infoOpen &&
        createPortal(
          <div
            onClick={(e) => {
              e.stopPropagation();
              setInfoOpen(false);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              backgroundColor: 'rgba(15, 23, 42, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: 360,
                backgroundColor: 'var(--bg-surface, #ffffff)',
                color: 'var(--text-primary, #0f172a)',
                border: '1px solid var(--border, #e2e8f0)',
                borderRadius: 14,
                padding: 20,
                boxShadow: '0 20px 40px rgba(0, 0, 0, 0.2)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      backgroundColor: isOfficialAccount
                        ? '#E5A000'
                        : globalVerifiedFlag
                        ? 'var(--accent, #2563eb)'
                        : '#71717a',
                      color: '#ffffff',
                    }}
                  >
                    {isHostAffiliated ? <Shield size={18} /> : <BookOpen size={18} />}
                  </span>
                  <div>
                    <strong style={{ fontSize: 15, display: 'block' }}>{heading}</strong>
                    {(globalVerifiedFlag || isOfficialAccount) && (
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Affiliated by {affLabel}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInfoOpen(false)}
                  aria-label="Close"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted, #64748b)',
                    cursor: 'pointer',
                    padding: 4,
                  }}
                >
                  <X size={16} />
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                {description}
              </p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
