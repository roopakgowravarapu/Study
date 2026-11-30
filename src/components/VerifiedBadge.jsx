import { BadgeCheck } from 'lucide-react';

export default function VerifiedBadge({ globalVerified = false, spaceVerified = false, size = 15 }) {
  if (!globalVerified && !spaceVerified) return null;

  const title = globalVerified
    ? 'Verified on StudySpace'
    : 'Verified in this Space';

  return (
    <span
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        verticalAlign: 'middle',
        color: globalVerified ? '#2563eb' : '#059669',
        flexShrink: 0,
      }}
    >
      <BadgeCheck size={size} />
    </span>
  );
}
