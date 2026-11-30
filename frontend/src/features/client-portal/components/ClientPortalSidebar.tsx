import React from "react";
import type { ClientPortalNavTab } from "../utils/clientNavigation.ts";

export type { ClientPortalNavTab };

export interface NavItemConfig {
  id: string;
  tabKey?: ClientPortalNavTab;
  label: string;
  isFunctional: boolean;
  icon: (active: boolean) => React.ReactNode;
}

interface ClientPortalSidebarProps {
  activeTab: ClientPortalNavTab;
  onSelectTab: (tab: ClientPortalNavTab) => void;
  onSelectComingSoon: (featureName: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  clientName?: string;
  businessName?: string;
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: "dashboard",
    tabKey: "dashboard",
    label: "Dashboard",
    isFunctional: true,
    icon: (active) => (
      <svg
        className={`h-4 w-4 ${active ? "text-white" : "text-slate-500 group-hover:text-slate-900"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
        />
      </svg>
    ),
  },
  {
    id: "activity",
    tabKey: "activity",
    label: "Activity",
    isFunctional: true,
    icon: (active) => (
      <svg
        className={`h-4 w-4 ${active ? "text-white" : "text-slate-500 group-hover:text-slate-900"}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
    ),
  },
  {
    id: "invoices",
    label: "Invoices",
    isFunctional: false,
    icon: () => (
      <svg
        className="h-4 w-4 text-slate-400"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
        />
      </svg>
    ),
  },
];

export const ClientPortalSidebar: React.FC<ClientPortalSidebarProps> = ({
  activeTab,
  onSelectTab,
  onSelectComingSoon,
  isOpenMobile,
  onCloseMobile,
  clientName,
  businessName,
}) => {
  const displayName = businessName || clientName || "Client Account";
  const initial = displayName.trim().charAt(0).toUpperCase() || "C";

  const renderNavList = () => (
    <nav className="flex-1 space-y-1 p-3">
      {NAV_ITEMS.map((item) => {
        const isActive = item.isFunctional && activeTab === item.tabKey;

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              if (item.isFunctional && item.tabKey) {
                onSelectTab(item.tabKey);
                onCloseMobile();
              } else {
                onSelectComingSoon(item.label);
              }
            }}
            className={`group relative flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-xs font-semibold transition-all duration-150 cursor-pointer ${
              isActive
                ? "bg-slate-900 text-white shadow-xs"
                : item.isFunctional
                ? "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                : "text-slate-400 hover:bg-slate-50 hover:text-slate-500"
            }`}
          >
            {/* Active Accent Indicator */}
            {isActive && (
              <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-md bg-rose-500" />
            )}

            <div className="flex items-center gap-3">
              {item.icon(isActive)}
              <span className="truncate">{item.label}</span>
            </div>

            {!item.isFunctional && (
              <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-3xs font-semibold uppercase tracking-wider text-slate-400 group-hover:border-slate-300 group-hover:text-slate-500">
                Soon
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const renderCompactAccountFooter = () => (
    <div className="border-t border-slate-100 p-3 bg-slate-50/50">
      <div className="flex items-center gap-2.5 p-1 min-w-0">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white font-bold text-xs shadow-2xs"
          title={displayName}
        >
          {initial}
        </div>
        <div className="min-w-0">
          <p
            className="truncate text-xs font-bold text-slate-900"
            title={displayName}
          >
            {displayName}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar (Fixed w-64, no heading, no arrow) */}
      <aside
        data-lenis-prevent
        className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white lg:flex sticky top-20 h-[calc(100vh-5rem)] overflow-y-auto z-20"
      >
        <div className="flex flex-col flex-1 pt-3">
          {renderNavList()}
        </div>

        {renderCompactAccountFooter()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />

          {/* Slide-over panel */}
          <div className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col justify-between bg-white shadow-2xl border-r border-slate-200">
            <div>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
                <span className="text-xs font-bold text-slate-900">
                  Menu
                </span>
                <button
                  type="button"
                  onClick={onCloseMobile}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                  aria-label="Close menu"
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
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>

              <div className="overflow-y-auto pt-2">{renderNavList()}</div>
            </div>

            {renderCompactAccountFooter()}
          </div>
        </div>
      )}
    </>
  );
};
