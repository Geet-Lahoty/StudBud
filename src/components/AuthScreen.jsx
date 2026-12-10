/**
 * AuthScreen – Email & password authentication via Supabase.
 * Shown when there is no active session.
 */
import { useState } from "react";
import { supabase } from "../supabase";

export default function AuthScreen() {
  const [mode, setMode] = useState("signin"); // "signin" | "signup" | "forgot"
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const isSignUp = mode === "signup";
  const isForgot = mode === "forgot";

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError(null);
    setMessage(null);
    setConfirmPassword("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter a valid email address.");
      return;
    }

    if (isSignUp) {
      if (password.length < 6) {
        setError("Password must be at least 6 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setLoading(true);
    try {
      if (isForgot) {
        const { error: err } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          { redirectTo: window.location.origin }
        );
        if (err) throw err;
        setMessage(
          "If an account exists for that email, a password reset link has been sent."
        );
      } else if (isSignUp) {
        const { error: err, data } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
          },
        });
        if (err) throw err;

        // Supabase returns a user with empty identities when email already exists and confirm-email is on
        if (data?.user?.identities && data.user.identities.length === 0) {
          setError(
            "An account with this email already exists. Switch to Sign In instead."
          );
          return;
        }

        if (data?.session) {
          setMessage("Account created and signed in!");
        } else {
          setMessage(
            "Account created! Check your inbox to confirm your email before signing in (or disable 'Confirm email' in Supabase Auth → Providers → Email)."
          );
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (err) throw err;
      }
    } catch (err) {
      const msg = err.message || "";
      const lower = msg.toLowerCase();
      if (lower.includes("email not confirmed")) {
        setError(
          "Your email is not confirmed yet. Check your inbox for the confirmation link, or disable 'Confirm email' in Supabase Dashboard → Auth → Providers → Email."
        );
      } else if (lower.includes("invalid login credentials")) {
        setError(
          "Invalid email or password. If you recently signed up, make sure your account is confirmed in Supabase."
        );
      } else if (lower.includes("rate limit")) {
        setError(
          "Supabase email rate limit reached. Disable 'Confirm email' in Supabase Dashboard → Auth → Providers → Email for instant sign-ups."
        );
      } else {
        setError(msg || "Authentication failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md animate-page-enter">
        {/* Brand */}
        <div className="text-center mb-8">
          <img
            src="/favicon.svg"
            alt="StudBud"
            className="w-14 h-14 rounded-xl mx-auto mb-3 shadow-sm"
          />
          <h1 className="font-serif text-3xl text-primary font-bold">
            StudBud
          </h1>
          <p className="font-body text-sm text-on-surface-variant mt-1">
            {isForgot ? (
              "Enter your email and we'll send a password reset link."
            ) : isSignUp ? (
              "Create your account to build AI-powered study plans."
            ) : (
              <>
                Exam prep, powered by AI.
                <br />
                Sign in to continue.
              </>
            )}
          </p>
        </div>

        {/* Card */}
        <div
          className={`bg-surface-container-lowest rounded-xl border shadow-md p-6 sm:p-8 transition-colors duration-200 ${
            isSignUp ? "border-secondary/35" : "border-outline-variant"
          }`}
        >
          {/* Mode Toggle with sliding pill */}
          {!isForgot && (
            <div className="relative grid grid-cols-2 rounded-lg bg-surface-container-low p-1 mb-6 border border-outline-variant/60">
              <span
                aria-hidden="true"
                className={`absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-md shadow-xs transition-all duration-200 ease-out ${
                  isSignUp
                    ? "translate-x-full bg-secondary"
                    : "translate-x-0 bg-primary"
                }`}
              />
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className={`relative z-10 py-1.5 font-label text-xs font-semibold rounded-md transition-colors duration-200 cursor-pointer ${
                  !isSignUp
                    ? "text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className={`relative z-10 py-1.5 font-label text-xs font-semibold rounded-md transition-colors duration-200 cursor-pointer ${
                  isSignUp
                    ? "text-on-secondary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          <div key={mode} className="animate-card-enter">
          {/* Distinct Header per Mode */}
          <div className="flex items-start gap-3 mb-5">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                isSignUp
                  ? "bg-secondary-fixed text-on-secondary-fixed"
                  : "bg-primary-fixed text-on-primary-fixed"
              }`}
            >
              <span className="material-symbols-outlined text-xl">
                {isForgot ? "lock_reset" : isSignUp ? "person_add" : "login"}
              </span>
            </div>
            <div>
              <h2 className="font-serif text-lg text-primary font-semibold leading-tight">
                {isForgot
                  ? "Reset your password"
                  : isSignUp
                  ? "Create an account"
                  : "Welcome back"}
              </h2>
              <p className="font-body text-xs text-on-surface-variant mt-0.5">
                {isForgot
                  ? "We'll email you a secure link to choose a new password."
                  : isSignUp
                  ? "Fill in your details below to get started with StudBud."
                  : "Enter your credentials to access your study board."}
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-start gap-2 animate-card-enter">
              <span className="material-symbols-outlined text-sm shrink-0 mt-0.5">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          {message && (
            <div className="mb-4 p-3 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-xs flex items-start gap-2 animate-card-enter">
              <span className="material-symbols-outlined text-sm shrink-0 mt-0.5">
                check_circle
              </span>
              <span>{message}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {isSignUp && (
              <div>
                <label
                  htmlFor="signup-name"
                  className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
                >
                  Full name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-4 py-2.5 rounded-lg text-sm focus:border-secondary focus:outline-none transition-colors"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
              >
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-4 py-2.5 rounded-lg text-sm focus:border-secondary focus:outline-none transition-colors"
              />
            </div>

            {!isForgot && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold"
                  >
                    Password
                  </label>
                  {!isSignUp && (
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="font-label text-[11px] text-secondary hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  minLength={isSignUp ? 6 : undefined}
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-surface-container-low border border-outline-variant text-on-surface px-4 py-2.5 rounded-lg text-sm focus:border-secondary focus:outline-none transition-colors"
                />
                {isSignUp && (
                  <p className="font-label text-[11px] text-on-surface-variant mt-1">
                    Must be at least 6 characters.
                  </p>
                )}
              </div>
            )}

            {isSignUp && (
              <div>
                <label
                  htmlFor="signup-confirm-password"
                  className="block font-label text-xs uppercase tracking-wider text-on-surface font-semibold mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="signup-confirm-password"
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
            )}

            <button
              type="submit"
              disabled={loading}
              className={`w-full py-3 px-6 rounded-lg font-label text-xs uppercase tracking-wider font-semibold transition-colors shadow-sm disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2 ${
                isSignUp
                  ? "bg-secondary text-on-secondary hover:bg-secondary/90"
                  : "bg-primary text-on-primary hover:bg-primary-container"
              }`}
            >
              {loading ? (
                <>
                  <span className="material-symbols-outlined text-base animate-spin">
                    progress_activity
                  </span>
                  {isForgot
                    ? "Sending reset link…"
                    : isSignUp
                    ? "Creating account…"
                    : "Signing in…"}
                </>
              ) : (
                <>
                  {isForgot
                    ? "Send Reset Link"
                    : isSignUp
                    ? "Create Account"
                    : "Sign In"}
                  <span className="material-symbols-outlined text-sm">
                    arrow_forward
                  </span>
                </>
              )}
            </button>

            <div className="text-center mt-1">
              <button
                type="button"
                onClick={() =>
                  switchMode(isForgot ? "signin" : isSignUp ? "signin" : "signup")
                }
                className="font-label text-xs text-secondary hover:underline cursor-pointer"
              >
                {isForgot
                  ? "Back to Sign In"
                  : isSignUp
                  ? "Already have an account? Sign in"
                  : "Need an account? Create one"}
              </button>
            </div>
          </form>
          </div>
        </div>
      </div>
    </div>
  );
}
