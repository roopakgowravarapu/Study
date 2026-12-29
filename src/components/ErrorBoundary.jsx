import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="empty-state"
          style={{ maxWidth: 480, margin: '48px auto', padding: '32px 24px' }}
        >
          <div className="empty-state-icon" style={{ color: 'var(--danger)' }}>
            <AlertTriangle size={24} />
          </div>
          <h2 style={{ margin: '0 0 8px', fontSize: 19 }}>Something went wrong</h2>
          <p style={{ margin: '0 0 18px', color: 'var(--text-secondary)', fontSize: 13.5 }}>
            {this.state.error?.message || 'An unexpected error occurred while rendering this page.'}
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                this.setState({ hasError: false, error: null });
              }}
            >
              <RotateCcw size={14} /> Try Again
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => window.location.reload()}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
