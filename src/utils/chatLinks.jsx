export function extractSpaceJoinCode(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  try {
    const hashJoin = urlStr.match(/#\/join\/([A-Za-z0-9_-]+)/i);
    if (hashJoin?.[1]) return hashJoin[1].toUpperCase();

    const pathJoin = urlStr.match(/\/join\/([A-Za-z0-9_-]+)/i);
    if (pathJoin?.[1]) return pathJoin[1].toUpperCase();

    const queryJoin = urlStr.match(/[?&]join=([A-Za-z0-9_-]+)/i);
    if (queryJoin?.[1]) return queryJoin[1].toUpperCase();
  } catch {
    return null;
  }
  return null;
}

export function openJoinSpaceWithCode(code) {
  if (!code) return;
  window.dispatchEvent(new CustomEvent('studyspace:open-join', { detail: String(code).toUpperCase() }));
}

export function renderChatText(content, { highlightMentions = false } = {}) {
  if (!content) return content;
  const regex = highlightMentions
    ? /(https?:\/\/[^\s]+|@[a-zA-Z0-9_]+)/g
    : /(https?:\/\/[^\s]+)/g;

  const parts = String(content).split(regex);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (/^https?:\/\//i.test(part)) {
      const joinCode = extractSpaceJoinCode(part);
      if (joinCode) {
        return (
          <a
            key={idx}
            href={part}
            onClick={(e) => {
              e.preventDefault();
              openJoinSpaceWithCode(joinCode);
            }}
            style={{
              color: 'var(--accent)',
              textDecoration: 'underline',
              fontWeight: 600,
              wordBreak: 'break-all',
            }}
          >
            {part}
          </a>
        );
      }
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noreferrer"
          style={{
            color: 'var(--accent)',
            textDecoration: 'underline',
            wordBreak: 'break-all',
          }}
        >
          {part}
        </a>
      );
    }

    if (highlightMentions && part.startsWith('@') && part.length > 1) {
      return (
        <span key={idx} style={{ color: 'var(--accent)', fontWeight: 600 }}>
          {part}
        </span>
      );
    }

    return part;
  });
}
