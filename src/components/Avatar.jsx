import { getInitials } from '../utils/formatters';

export default function Avatar({ src, name, size = 36 }) {
  if (src) {
    return (
      <img
        src={src}
        alt={name || 'User avatar'}
        className="avatar"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.36)),
      }}
    >
      {getInitials(name)}
    </span>
  );
}
