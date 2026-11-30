import { useState } from 'react';
import { X, Send } from 'lucide-react';

const CURATED_GIFS = [
  { label: 'Studying', url: 'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif' },
  { label: 'Good Luck', url: 'https://media.giphy.com/media/12XDYvMJNcmLgQ/giphy.gif' },
  { label: 'Thumbs Up', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
  { label: 'Celebration', url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif' },
  { label: 'Mind Blown', url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif' },
  { label: 'Coffee Time', url: 'https://media.giphy.com/media/3oriO04qxVReM5rJGM/giphy.gif' },
];

export function isGifMessage(content = '') {
  return content.startsWith('[gif]') && content.length > 5;
}

export function getGifUrl(content = '') {
  return content.slice(5).trim();
}

export default function GifPicker({ onSelectGif, onClose }) {
  const [customUrl, setCustomUrl] = useState('');

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    const clean = customUrl.trim();
    if (!clean) return;
    onSelectGif(clean);
    setCustomUrl('');
  };

  return (
    <div
      style={{
        position: 'absolute',
        bottom: '100%',
        left: 14,
        right: 14,
        maxWidth: 360,
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        boxShadow: 'var(--shadow-lg)',
        padding: 12,
        zIndex: 30,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 13 }}>Send a GIF</span>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Close GIF picker">
          <X size={14} />
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 6,
          marginBottom: 10,
        }}
      >
        {CURATED_GIFS.map((g) => (
          <button
            key={g.url}
            type="button"
            title={g.label}
            onClick={() => onSelectGif(g.url)}
            style={{
              padding: 0,
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
              height: 64,
              background: 'var(--bg-app)',
            }}
          >
            <img
              src={g.url}
              alt={g.label}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </button>
        ))}
      </div>

      <form onSubmit={handleCustomSubmit} style={{ display: 'flex', gap: 6 }}>
        <input
          type="url"
          className="form-input"
          style={{ padding: '6px 9px', fontSize: 12.5 }}
          placeholder="Or paste any GIF URL..."
          value={customUrl}
          onChange={(e) => setCustomUrl(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-sm">
          <Send size={13} />
        </button>
      </form>
    </div>
  );
}
