import { BookOpen, FolderKanban, Users, Sparkles } from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: FolderKanban,
    title: 'Subjects & Smart Folders',
    desc: 'Organize lecture PDFs, notes, and past papers in a clean hierarchy.',
    tone: 'blue',
  },
  {
    icon: Users,
    title: 'Collaborative Spaces',
    desc: 'Share libraries, co-study with classmates, and chat in real time.',
    tone: 'emerald',
  },
  {
    icon: Sparkles,
    title: 'Google Classroom Sync',
    desc: 'Import your courses and study materials in a single click.',
    tone: 'amber',
  },
];

export default function AuthShell({ children }) {
  return (
    <div className="auth-page">
      <div className="auth-ambient" aria-hidden="true">
        <span className="auth-orb auth-orb-1" />
        <span className="auth-orb auth-orb-2" />
        <span className="auth-orb auth-orb-3" />
      </div>

      <div className="auth-split">
        <aside className="auth-showcase">
          <div className="auth-pill">
            <span className="auth-pill-dot" />
            <span>StudySpace Workspace</span>
          </div>

          <div className="auth-brand-row">
            <div className="brand-mark brand-mark-lg">
              <BookOpen size={22} />
            </div>
            <div>
              <div className="auth-brand-name">StudySpace</div>
              <div className="auth-brand-sub">Collaborative Exam &amp; Resource Studio</div>
            </div>
          </div>

          <h2 className="auth-hero-title">
            Your study life,
            <span> organized like a studio.</span>
          </h2>
          <p className="auth-hero-copy">
            Keep every subject, shared Space, and Google Classroom resource in one calm,
            fast workspace built for focused exam prep.
          </p>

          <div className="auth-feature-list">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="auth-feature-item">
                  <div className={`auth-feature-icon tone-${item.tone}`}>
                    <Icon size={17} />
                  </div>
                  <div>
                    <div className="auth-feature-title">{item.title}</div>
                    <div className="auth-feature-desc">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        <main className="auth-card-wrap">{children}</main>
      </div>
    </div>
  );
}
