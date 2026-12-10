import { useState } from "react";
import { supabase } from "../supabase";

export default function ResetPasswordScreen({ onComplete }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      onComplete();
    } catch (err) {
      setError(err.message || "Could not update password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md animate-page-enter">
        <div className="text-center mb-8">
          <img
            src="/favicon.svg"
            alt="StudBud"
            className="w-14 h-14 rounded-xl mx-auto mb-3 shadow-sm"
          />
          <h1 className="font-serif text-3xl text-primary font-bold">
            Set New Password
          </h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">
            Choose a new password for your StudBud account.
          </p>
        </div>

        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-md p-6 sm:p-8">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-start gap-2">
              <span className="material-symbols-outlined text-sm shrink-0 mt-0.5">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label
                htmlFor="recovery-password"
                className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
              >
                New password
              </label>
              <input
                id="recovery-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-4 py-2.5 rounded-lg text-sm focus:border-secondary focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="recovery-confirm"
                className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
              >
                Confirm new password
              </label>
              <input
                id="recovery-confirm"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-4 py-2.5 rounded-lg text-sm focus:border-secondary focus:outline-none transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-6 rounded-lg font-label text-xs uppercase tracking-wider font-semibold bg-primary text-on-primary hover:bg-primary-container transition-colors shadow-sm disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
            >
              {loading ? "Updating password…" : "Update Password"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
