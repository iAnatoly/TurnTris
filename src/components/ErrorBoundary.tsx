import React from 'react';
import { clearSavedData } from '../game/settings';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : 'Unexpected runtime error';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown): void {
    console.error('TurnTris render error:', error);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleResetAndReload = (): void => {
    clearSavedData();
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fatal-fallback" role="alert">
        <div className="fatal-card">
          <div className="brand-badge" style={{ margin: '0 auto 12px' }}>
            TT
          </div>
          <h1>TurnTris ran into a problem</h1>
          <p className="hero-desc">{this.state.message}</p>
          <div className="start-actions">
            <button className="primary-btn" onClick={this.handleReload}>
              Reload Game
            </button>
            <button className="ghost-btn" onClick={this.handleResetAndReload}>
              Reset Saved Data &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
