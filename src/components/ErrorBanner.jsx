export default function ErrorBanner({ message, onDismiss, className = "" }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className={`p-3 rounded-lg bg-error-container text-on-error-container text-sm flex items-center gap-2 ${className}`}
    >
      <span className="material-symbols-outlined text-base shrink-0">error</span>
      <span className="flex-1">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="font-label text-xs font-semibold underline cursor-pointer shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}
