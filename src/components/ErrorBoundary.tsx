import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let parsedMessage = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        parsedMessage = `${parsed.operationType ?? 'Operation'} on ${parsed.path ?? 'Firestore'}: ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      errorMessage: parsedMessage,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('GuardianX ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-8 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="mt-5 font-display text-xl font-bold text-slate-900">
              Connection or Permission Issue
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              GuardianX Family encountered an error while syncing with your Firebase backend. Please try reloading or signing back in.
            </p>
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3.5 font-mono text-xs text-slate-700 break-words">
              {this.state.errorMessage || 'Unexpected application error'}
            </div>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 transition-colors"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
