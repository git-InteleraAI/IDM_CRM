import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import inteleraLogo from "../../../assets/intelera-logo.png";

interface ClientPortalHeaderProps {
  businessName: string;
  clientName?: string;
  logoUrl?: string | null;
  userEmail?: string;
  onToggleMobileMenu?: () => void;
  onSignOut?: () => void;
}

export const ClientPortalHeader: React.FC<ClientPortalHeaderProps> = ({
  businessName,
  clientName,
  logoUrl,
  userEmail,
  onToggleMobileMenu,
  onSignOut,
}) => {
  const { profile } = useAuth();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const displayName = businessName || clientName || "Client Portal";

  // Initials for avatar fallback (1-2 uppercase letters)
  const getInitials = (name: string): string => {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 0 || !parts[0]) return "C";
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  };

  const initialLetter = (profile?.full_name || displayName).trim().charAt(0).toUpperCase() || "C";

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!showProfileMenu) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowProfileMenu(false);
        triggerRef.current?.focus();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        setShowProfileMenu(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showProfileMenu]);

  return (
    <header className="sticky top-0 z-30 h-20 border-b border-slate-200/80 bg-white/95 backdrop-blur-md shadow-xs">
      <div className="flex h-full w-full items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* ================================================================= */}
        {/* LEFT SIDE: Client Logo & Business Name                            */}
        {/* ================================================================= */}
        <div className="flex items-center gap-3.5 min-w-0">
          {onToggleMobileMenu && (
            <button
              type="button"
              onClick={onToggleMobileMenu}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden cursor-pointer transition focus:outline-hidden focus:ring-2 focus:ring-slate-900"
              aria-label="Toggle navigation menu"
            >
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>
          )}

          <div className="flex items-center gap-3.5 min-w-0">
            {/* Authenticated Client Actual Business Logo (56–64px) */}
            {logoUrl && !logoLoadFailed ? (
              <img
                src={logoUrl}
                alt={displayName}
                className="h-14 sm:h-16 w-auto max-h-14 sm:max-h-16 max-w-[160px] sm:max-w-[200px] object-contain rounded-xl shrink-0"
                onError={() => setLogoLoadFailed(true)}
              />
            ) : (
              <div
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-lg font-black text-white shadow-xs"
                title={displayName}
              >
                {getInitials(displayName)}
              </div>
            )}

            {/* Client Business Name (No Active badge, no username below) */}
            <div className="min-w-0">
              <h1 className="truncate text-base sm:text-lg font-bold tracking-tight text-slate-900 max-w-[160px] sm:max-w-xs md:max-w-md lg:max-w-xl">
                {displayName}
              </h1>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* RIGHT SIDE: IntelEra AI Branding & Circular Profile Avatar       */}
        {/* ================================================================= */}
        <div className="flex items-center gap-3.5 sm:gap-5 shrink-0">
          {/* Official IntelEra AI Logo */}
          <div className="flex items-center shrink-0">
            <img
              src={inteleraLogo}
              alt="IntelEra AI"
              className="h-8 sm:h-9 md:h-10 w-auto max-w-[130px] sm:max-w-[160px] object-contain shrink-0"
            />
          </div>

          <div className="h-6 w-px bg-slate-200" aria-hidden="true" />

          {/* Circular Profile Avatar (ONLY) */}
          <div className="relative shrink-0">
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setShowProfileMenu((prev) => !prev)}
              aria-expanded={showProfileMenu}
              aria-haspopup="true"
              aria-label="Account options menu"
              className={`group relative flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-slate-900 text-xs sm:text-sm font-bold text-white shadow-xs transition-all duration-150 cursor-pointer hover:opacity-90 focus:outline-hidden focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 ${
                showProfileMenu ? "ring-2 ring-slate-900 ring-offset-2" : ""
              }`}
            >
              <span>{initialLetter}</span>
            </button>

            {/* =============================================================== */}
            {/* PROFILE DROPDOWN (Displays account details on click ONLY)       */}
            {/* =============================================================== */}
            {showProfileMenu && (
              <div
                ref={dropdownRef}
                role="menu"
                aria-orientation="vertical"
                className="absolute right-0 mt-2.5 z-50 w-64 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-xl transition-all"
              >
                {/* Account Information Header */}
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white shadow-2xs">
                    {initialLetter}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900" title={displayName}>
                      {displayName}
                    </p>
                    {userEmail && (
                      <p className="truncate text-2xs text-slate-500 mt-0.5" title={userEmail}>
                        {userEmail}
                      </p>
                    )}
                  </div>
                </div>

                {/* Action Divider */}
                <div className="border-t border-slate-100 my-1" />

                {/* Sign Out Action */}
                {onSignOut && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onSignOut();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer focus:outline-hidden focus:bg-rose-50"
                  >
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                      />
                    </svg>
                    <span>Sign Out</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
