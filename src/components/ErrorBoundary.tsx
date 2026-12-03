import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in SAB application:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-screen bg-black flex items-center justify-center p-[18px]">
          <div className="nv-card nv-dialog max-w-md w-full p-[22px]">
            <div className="flex items-center gap-3.5">
              <span className="nv-disc">
                <AlertTriangle className="!text-[var(--amber)]" />
              </span>
              <div>
                <h1 className="nv-title !text-[15px]">Algo falló</h1>
                <p className="nv-sub">La app se detuvo al cargar los datos.</p>
              </div>
            </div>
            <p className="nv-hint pt-5">Recárgala para volver a los datos en vivo.</p>
            {this.state.error && (
              <div className="mt-4 p-3 rounded-xl bg-black/50 shadow-[inset_0_0_0_1px_rgb(var(--ice-rgb)/0.1)] text-[11px] text-left text-[var(--muted)] overflow-x-auto max-h-32">
                {this.state.error.message}
              </div>
            )}
            <button type="button" onClick={this.handleReset} className="nv-btn nv-rim nv-lit w-full mt-5">
              <RefreshCw />
              Recargar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
