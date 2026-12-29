import { createContext, useContext, useState, useCallback, useRef, useMemo } from 'react';
import { X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const activeKeysRef = useRef(new Set());

  const removeToast = useCallback((id, key) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
    if (key) activeKeysRef.current.delete(key);
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismiss = useCallback(
    (id, key) => {
      if (key) activeKeysRef.current.delete(key);
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, exiting: true } : t))
      );
      setTimeout(() => removeToast(id, key), 140);
    },
    [removeToast]
  );

  const addToast = useCallback(
    (message, type = 'info') => {
      const cleanMsg = String(message || '').trim();
      if (!cleanMsg) return;
      const dedupeKey = `${type}:${cleanMsg}`;
      if (activeKeysRef.current.has(dedupeKey)) return;

      activeKeysRef.current.add(dedupeKey);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setToasts((prev) => [...prev.slice(-3), { id, key: dedupeKey, message: cleanMsg, type, exiting: false }]);

      const timer = setTimeout(() => dismiss(id, dedupeKey), 4000);
      timersRef.current.set(id, timer);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ toast: addToast }), [addToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite" role="region" aria-label="Notifications">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.type} ${t.exiting ? 'toast-exit' : ''}`}
            role="status"
          >
            <span>{t.message}</span>
            <button
              type="button"
              className="btn-icon"
              onClick={() => dismiss(t.id, t.key)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
