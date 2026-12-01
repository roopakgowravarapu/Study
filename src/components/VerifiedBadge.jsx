export default function VerifiedBadge({
  isOwner = false,
  globalVerified = false,
  spaceVerified = false,
  size = 16,
}) {
  if (!isOwner && !globalVerified && !spaceVerified) return null;

  const fill = isOwner ? '#E5A000' : globalVerified ? '#0095F6' : '#71717a';
  const title = isOwner
    ? 'StudySpace Owner'
    : globalVerified
    ? 'Verified on StudySpace'
    : 'Verified in this Space';

  return (
    <span
      title={title}
      aria-label={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        verticalAlign: 'middle',
        flexShrink: 0,
        lineHeight: 0,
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
    </span>
  );
}
