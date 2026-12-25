import React from 'react';
import { clearSavedData } from '../game/settings';
import { TorxScrew } from './TorxScrew';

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
    console.error('Torxtris render error:', error);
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
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <TorxScrew size={40} glowAccent />
          </div>
          <h1>Torxtris ran into a problem</h1>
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
