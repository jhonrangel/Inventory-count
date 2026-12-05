import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Error inesperado en la aplicación.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f4f8fc] flex items-center justify-center p-6">
          <div className="bg-white border border-blue-200 rounded-lg max-w-lg w-full p-6 space-y-4">
            <h1 className="text-lg font-semibold text-[#002B5C]">
              Se detectó un problema de conexión o permisos
            </h1>
            <p className="text-xs text-slate-600 font-mono break-all bg-slate-50 p-3 rounded border border-slate-200">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-medium text-white bg-[#003366] hover:bg-[#004488] rounded-md"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
