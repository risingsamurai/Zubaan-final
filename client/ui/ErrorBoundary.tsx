import React, { Component, type ReactNode } from 'react';
import { Icon } from './Icon';
import { voiceBus } from '../voice/bus.js';
import { tx } from '@zubaan/shared';

interface ErrorBoundaryProps {
  screen?: string;
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    this.setState({ errorInfo });
    console.error(`[ErrorBoundary:${this.props.screen || 'App'}] Render failure:`, error, errorInfo);
    try {
      voiceBus.emit('voice.error', {
        error: `Render Error (${this.props.screen || 'unknown'}): ${error.message}`,
        stack: error.stack,
        componentStack: errorInfo.componentStack,
      });
    } catch { }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (this.state.hasError) {
      const screenName = this.props.screen || 'screen';
      const errorCode = this.state.error?.name || 'ERR_RENDER_FAILED';
      const errorMessage = this.state.error?.message || 'Unknown render error';

      return (
        <div
          role="alert"
          className="my-6 p-6 rounded-xl bg-[#1f1515] border border-red-500/40 text-red-200 max-w-2xl mx-auto shadow-2xl"
          data-voice="error-boundary"
        >
          <div className="flex items-center gap-3 mb-3">
            <span className="text-amber-300"><Icon name="alert" size={22} /></span>
            <div>
              <h2 className="text-lg font-bold text-white">{tx("Yeh screen load nahi hui")}</h2>
              <span className="text-xs font-mono text-red-400">
                {tx("Code:")}{' '}{errorCode} • Screen: {screenName}
              </span>
            </div>
          </div>

          <p className="text-xs font-mono bg-[#140c0c] p-3 rounded text-red-300 border border-red-900/50 mb-4 overflow-x-auto whitespace-pre-wrap">
            {errorMessage}
          </p>

          <div className="flex items-center gap-3">
            <button
              onClick={this.handleRetry}
              data-voice="error-retry"
              className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition shadow"
            >
              {tx("Phir koshish karein")}
            </button>
            <span className="text-xs text-gray-400">
              {tx("Bolo: \"phir koshish karo\" ya button dabayein")}
            </span>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
