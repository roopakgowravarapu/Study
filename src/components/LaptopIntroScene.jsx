import { useEffect, useState } from 'react';
import { BookOpen, ArrowRight } from 'lucide-react';

export default function LaptopIntroScene({ onComplete }) {
  // Phases: 'front' -> 'orbit' (shift to right) -> 'zoom' (into laptop screen) -> 'exit'
  const [phase, setPhase] = useState('front');

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('orbit'), 950);
    const t2 = setTimeout(() => setPhase('zoom'), 2250);
    const t3 = setTimeout(() => setPhase('exit'), 3450);
    const t4 = setTimeout(() => onComplete?.(), 3950);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [onComplete]);

  return (
    <div className={`intro-stage phase-${phase}`} role="presentation">
      <div className="intro-ambient" aria-hidden="true">
        <span className="auth-orb auth-orb-1" />
        <span className="auth-orb auth-orb-2" />
      </div>

      <button
        type="button"
        className="intro-skip-btn"
        onClick={() => onComplete?.()}
      >
        Skip intro
        <ArrowRight size={14} />
      </button>

      <div className="intro-caption">
        <span className="intro-caption-dot" />
        <span>
          {phase === 'front' && 'Entering StudySpace...'}
          {phase === 'orbit' && 'Focus mode ready'}
          {(phase === 'zoom' || phase === 'exit') && 'Opening your workspace'}
        </span>
      </div>

      <div className="intro-viewport">
        <div className="intro-camera">
          {/* Desk & Warm Lamp Glow */}
          <div className="scene-desk">
            <div className="scene-lamp-glow" />
            <div className="scene-notebook" />
            <div className="scene-mug" />
          </div>

          {/* Sitting Person (Side-Front Vector Character) */}
          <div className="scene-person" aria-hidden="true">
            <svg
              viewBox="0 0 260 280"
              className="scene-person-svg"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* Modern Chair Back & Seat */}
              <rect x="34" y="112" width="18" height="96" rx="9" fill="#334155" />
              <rect x="42" y="192" width="76" height="16" rx="8" fill="#1e293b" />
              <rect x="74" y="208" width="10" height="46" rx="4" fill="#475569" />
              <rect x="52" y="250" width="56" height="8" rx="4" fill="#334155" />

              {/* Legs */}
              <path
                d="M92 194 L132 196 L138 254"
                stroke="#1e293b"
                strokeWidth="22"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <ellipse cx="144" cy="258" rx="14" ry="7" fill="#0f172a" />

              {/* Torso / Sweater */}
              <path
                d="M58 124 C58 100 78 90 100 94 C118 98 124 126 118 186 L64 186 C56 164 56 142 58 124 Z"
                fill="#059669"
              />
              {/* Subtle Collar */}
              <path d="M84 94 Q98 104 108 96" stroke="#ecfdf5" strokeWidth="3" strokeLinecap="round" />

              {/* Head & Hair */}
              <circle cx="96" cy="64" r="24" fill="#f3c6a5" />
              <path
                d="M72 62 C72 42 88 34 106 38 C118 41 122 52 119 60 C110 52 92 50 76 62 Z"
                fill="#1e293b"
              />
              {/* Eye looking toward laptop */}
              <circle cx="111" cy="64" r="2.6" fill="#0f172a" />

              {/* Arm reaching toward laptop keyboard */}
              <path
                d="M92 118 L122 152 L162 154"
                stroke="#10b981"
                strokeWidth="16"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="166" cy="154" r="7" fill="#f3c6a5" />
            </svg>
          </div>

          {/* 3D Laptop */}
          <div className="scene-laptop">
            <div className="laptop-screen-frame">
              <div className="laptop-screen-bezel">
                <div className="laptop-cam-dot" />
                <div className="laptop-screen-ui">
                  <div className="laptop-mini-brand">
                    <span className="laptop-mini-icon">
                      <BookOpen size={12} />
                    </span>
                    <span>StudySpace</span>
                  </div>
                  <div className="laptop-mini-card">
                    <div className="laptop-mini-title">Welcome back</div>
                    <div className="laptop-mini-bar" />
                    <div className="laptop-mini-bar short" />
                    <div className="laptop-mini-btn">Sign In</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="laptop-base" />
          </div>
        </div>
      </div>
    </div>
  );
}
