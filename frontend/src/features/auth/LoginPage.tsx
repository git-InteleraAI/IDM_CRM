import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { authService } from "./auth.service";
import inteleraLogo from "../../assets/intelera-logo.png";
import adminLoginBg from "../../assets/admin-login-bg.jpg";

export default function LoginPage() {
  const navigate = useNavigate();

  const {
    user,
    profile,
    loading,
    profileLoading,
    profileError,
    login,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Forgot Password modal state
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.role === "admin") {
      navigate("/admin", { replace: true });
    } else if (profile?.role === "client") {
      navigate("/client", { replace: true });
    }
  }, [profile, navigate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setLoginError("Please enter your email address.");
      return;
    }

    if (!password) {
      setLoginError("Please enter your password.");
      return;
    }

    setSubmitting(true);

    try {
      await login(trimmedEmail, password);
    } catch (error) {
      setLoginError(
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please verify your credentials and try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setForgotError(null);

    const trimmedEmail = forgotEmail.trim();
    if (!trimmedEmail) {
      setForgotError("Please enter your registered administrator email address.");
      return;
    }

    setForgotSubmitting(true);
    try {
      await authService.resetPassword(trimmedEmail);
      setForgotSuccess(true);
    } catch (error) {
      setForgotError(
        error instanceof Error
          ? error.message
          : "Could not send reset link. Please check the email address."
      );
    } finally {
      setForgotSubmitting(false);
    }
  };

  const closeForgotModal = () => {
    setShowForgotModal(false);
    setForgotEmail("");
    setForgotSuccess(false);
    setForgotError(null);
  };

  if (loading || (user && profileLoading)) {
    return (
      <div className="flex h-svh w-full items-center justify-center bg-[#151515] px-4">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#A60000] border-t-transparent" />
          <p className="text-sm font-medium text-white/80">
            Verifying administrative session...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-svh w-full flex-col items-center justify-center overflow-hidden px-4 py-3 sm:px-6">
      {/* 1. Background Design: Full Viewport Image + Strong Blur + Dark Overlay + Subtle Depth */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        {/* Dark Fallback */}
        <div className="absolute inset-0 bg-[#151515]" />

        {/* Blurred Full-Viewport Image */}
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat scale-105 filter blur-md motion-reduce:filter-none"
          style={{ backgroundImage: `url(${adminLoginBg})` }}
        />

        {/* Dark Overlay (rgba(15, 15, 15, 0.45)) */}
        <div
          className="absolute inset-0"
          style={{ backgroundColor: "rgba(15, 15, 15, 0.45)" }}
        />

        {/* Subtle Vignette & Gradient for Depth */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/30" />

        {/* Subtle Deep Red Ambient Accent */}
        <div className="absolute -top-32 -right-32 h-80 w-80 rounded-full bg-[#A60000]/15 blur-3xl" />
      </div>

      {/* 2. Login Card Container */}
      <div className="relative z-10 flex w-full max-w-[420px] flex-col items-center">
        <div className="w-full rounded-2xl border border-[#E8E8E8] bg-[#FFFFFF] p-6 shadow-[0_16px_40px_rgba(0,0,0,0.22)] sm:p-7">
          {/* IntelEra AI Logo */}
          <div className="mb-3.5 flex justify-center">
            <img
              src={inteleraLogo}
              alt="IntelEra AI"
              className="h-8 sm:h-9 w-auto object-contain select-none"
            />
          </div>

          {/* Heading & Supporting Text */}
          <div className="text-center">
            <h1 className="text-[22px] font-bold tracking-tight text-[#252525] sm:text-[24px]">
              Welcome Back
            </h1>
            <p className="mt-1 text-[13px] text-[#737373]">
              Sign in to access your Admin Portal.
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {/* Email Address */}
            <div>
              <label
                htmlFor="email"
                className="mb-1 block text-[13px] font-semibold text-[#252525]"
              >
                Email Address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="admin@intelera.com"
                autoComplete="username"
                required
                className="h-[44px] w-full rounded-xl border border-[#E8E8E8] bg-[#F8F8F8] px-3.5 text-[14px] text-[#252525] placeholder:text-[#737373]/70 outline-none transition-all duration-150 focus:bg-[#FFFFFF] focus:border-[#A60000] focus:ring-2 focus:ring-[#A60000]/15"
              />
            </div>

            {/* Password */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="block text-[13px] font-semibold text-[#252525]"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email);
                    setShowForgotModal(true);
                  }}
                  className="text-[12px] font-medium text-[#737373] transition-colors hover:text-[#A60000]"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  className="h-[44px] w-full rounded-xl border border-[#E8E8E8] bg-[#F8F8F8] pl-3.5 pr-10 text-[14px] text-[#252525] placeholder:text-[#737373]/70 outline-none transition-all duration-150 focus:bg-[#FFFFFF] focus:border-[#A60000] focus:ring-2 focus:ring-[#A60000]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#737373] transition-colors hover:text-[#252525] focus:outline-none"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <svg
                      className="h-4.5 w-4.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"
                      />
                    </svg>
                  ) : (
                    <svg
                      className="h-4.5 w-4.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Error Message */}
            {loginError && (
              <div className="flex items-start gap-2 rounded-xl border border-[#A60000]/25 bg-[#FDF2F2] p-2.5 text-[12px] leading-relaxed text-[#A60000]">
                <svg
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A60000]"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
                <span>{loginError}</span>
              </div>
            )}

            {/* Profile Error Message */}
            {profileError && user && (
              <div className="flex items-start gap-2 rounded-xl border border-[#A60000]/25 bg-[#FDF2F2] p-2.5 text-[12px] leading-relaxed text-[#A60000]">
                <svg
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A60000]"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span>Your account profile could not be loaded: {profileError}</span>
              </div>
            )}

            {/* Primary Sign In Button */}
            <button
              type="submit"
              disabled={submitting || profileLoading}
              className="mt-1 flex h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#A60000] text-[14px] font-semibold text-white shadow-xs transition-all duration-150 hover:bg-[#850000] active:bg-[#6b0000] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>

          {/* Authorized Admin Note */}
          <div className="mt-5 border-t border-[#E8E8E8] pt-3 text-center">
            <p className="text-[11px] text-[#737373]">
              Authorized administrators only. Monitored access.
            </p>
          </div>
        </div>

        {/* Client User Portal Link */}
        <div className="mt-3 text-center">
          <p className="text-[12px] text-white/90 drop-shadow-xs">
            Client user?{" "}
            <Link
              to="/client/login"
              className="font-semibold text-white underline underline-offset-4 transition-colors hover:text-[#FFD0D0]"
            >
              Go to Client Portal Login
            </Link>
          </p>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E8E8E8] bg-[#FFFFFF] p-6 shadow-2xl">
            <div className="mb-3.5 flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#252525]">
                Reset Password
              </h2>
              <button
                type="button"
                onClick={closeForgotModal}
                className="rounded-lg p-1 text-[#737373] transition hover:bg-[#F8F8F8] hover:text-[#252525]"
                aria-label="Close dialog"
              >
                <svg
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {forgotSuccess ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-[13px] text-emerald-800">
                  <p className="font-semibold">Reset instructions sent!</p>
                  <p className="mt-1 text-emerald-700">
                    If an administrator account exists for{" "}
                    <span className="font-medium text-emerald-900">{forgotEmail}</span>,
                    you will receive a password reset link shortly.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeForgotModal}
                  className="h-[44px] w-full rounded-xl bg-[#252525] text-[14px] font-semibold text-white transition hover:bg-black"
                >
                  Return to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-3.5">
                <p className="text-[13px] leading-relaxed text-[#737373]">
                  Enter your registered administrator email address to receive password
                  reset instructions.
                </p>

                <div>
                  <label
                    htmlFor="forgot-email"
                    className="mb-1 block text-[13px] font-semibold text-[#252525]"
                  >
                    Administrator Email
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="admin@intelera.com"
                    autoComplete="email"
                    required
                    className="h-[44px] w-full rounded-xl border border-[#E8E8E8] bg-[#F8F8F8] px-3.5 text-[14px] text-[#252525] placeholder:text-[#737373]/70 outline-none transition focus:bg-[#FFFFFF] focus:border-[#A60000] focus:ring-2 focus:ring-[#A60000]/15"
                  />
                </div>

                {forgotError && (
                  <div className="rounded-xl border border-[#A60000]/25 bg-[#FDF2F2] p-2.5 text-[12px] text-[#A60000]">
                    {forgotError}
                  </div>
                )}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={closeForgotModal}
                    className="h-[44px] flex-1 rounded-xl border border-[#E8E8E8] bg-[#FFFFFF] text-[14px] font-medium text-[#252525] transition hover:bg-[#F8F8F8]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={forgotSubmitting}
                    className="h-[44px] flex-1 rounded-xl bg-[#A60000] text-[14px] font-semibold text-white transition hover:bg-[#850000] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {forgotSubmitting ? "Sending..." : "Send Reset Link"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
