export default function BookLoader({
  size = 'section',
  label = '',
  fullHeight = false,
  className = '',
}) {
  const px = size === 'page' ? 92 : size === 'inline' ? 28 : 52;
  const isInline = size === 'inline';

  return (
    <div
      className={`book-loader-wrap ${fullHeight ? 'book-loader-full' : ''} ${
        isInline ? 'book-loader-inline' : ''
      } ${className}`}
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
    >
      <div
        className="book-loader-stage"
        style={{ width: px, height: Math.round(px * 0.76) }}
        aria-hidden="true"
      >
        {/* Hand-sketched open book base */}
        <svg
          viewBox="0 0 120 90"
          className="book-loader-svg"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Subtle desk shadow */}
          <path
            d="M14 78 Q60 83 106 78"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Book cover outer sketch */}
          <path
            d="M10 22 C26 17, 46 18, 60 25 C74 18, 94 17, 110 22 L112 72 C95 68, 75 69, 60 75 C45 69, 25 68, 8 72 Z"
            className="book-cover-stroke"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Left static page */}
          <path
            d="M14 23 C28 19, 46 20, 59 26 L59 71 C45 66, 28 65, 13 69 Z"
            className="book-page-fill"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Right static page */}
          <path
            d="M106 23 C92 19, 74 20, 61 26 L61 71 C75 66, 92 65, 107 69 Z"
            className="book-page-fill"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Spine crease */}
          <path
            d="M60 25 Q59.5 48 60 74"
            className="book-spine-stroke"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Handwritten curved lines on left page */}
          <path d="M21 32 Q34 30 49 33" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M20 40 Q36 38 51 41" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M21 48 Q33 46 47 49" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M20 56 Q37 54 49 57" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />

          {/* Handwritten curved lines on right page */}
          <path d="M70 33 Q84 31 98 32" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M69 41 Q86 39 99 40" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M71 49 Q83 47 96 48" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M70 57 Q85 55 98 56" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
        </svg>

        {/* Continuously flipping right-to-left sketched pages */}
        <svg viewBox="0 0 120 90" className="book-flip-page flip-1" fill="none">
          <path
            d="M60 26 C74 20, 92 19, 106 23 L107 69 C92 65, 75 66, 60 71 Z"
            className="book-page-fill"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M70 34 Q84 32 97 33" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M69 43 Q85 41 98 42" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M71 52 Q83 50 94 51" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
        </svg>

        <svg viewBox="0 0 120 90" className="book-flip-page flip-2" fill="none">
          <path
            d="M60 26 C74 20, 92 19, 106 23 L107 69 C92 65, 75 66, 60 71 Z"
            className="book-page-fill"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M70 35 Q83 33 95 34" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M69 44 Q86 42 98 43" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M71 53 Q82 51 93 52" className="book-ink-line" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>

      {label && !isInline && <span className="book-loader-label">{label}</span>}
    </div>
  );
}
