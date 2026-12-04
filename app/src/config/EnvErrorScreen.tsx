export function EnvErrorScreen({ message }: { message: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-app px-6">
      <div className="w-full max-w-md rounded-card border border-border bg-surface p-8 text-center shadow-sh-2">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-100 text-danger-600">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          </svg>
        </div>
        <h1 className="text-h1 text-text">Error de configuración</h1>
        <p className="mt-2 text-body text-text-muted">
          La aplicación no pudo iniciarse porque falta o es inválida una variable de entorno.
        </p>
        <pre className="mt-4 overflow-auto rounded-control bg-ink-50 p-3 text-left text-body-sm text-ink-700">
          {message}
        </pre>
        <p className="mt-4 text-body-sm text-text-muted">
          Revisá el archivo <code className="font-mono">.env</code> de este negocio y volvé a
          intentar.
        </p>
      </div>
    </div>
  )
}
