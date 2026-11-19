import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import LogoutButton from "../features/auth/LogoutButton";
import { ADMIN_NAVIGATION_ITEMS } from "./adminNavigation";
import inteleraLogo from "../assets/intelera-logo.png";

export default function AdminLayout() {
  const { profile } = useAuth();

  return (
    <div className="flex min-h-screen bg-[#F3EFE8]">
      {/* Sidebar - Light Theme (#FFFFFF) with Warm Border (#E7E2DA) */}
      <aside className="flex w-64 flex-col bg-[#FFFFFF] shrink-0 border-r border-[#E7E2DA]">
        {/* Branding with Official IntelEra AI Logo clearly in the top-right area */}
        <div className="h-20 px-6 flex items-center justify-end border-b border-[#E7E2DA]">
          <img
            src={inteleraLogo}
            alt="IntelEra AI"
            className="h-18 w-auto max-w-[150px] object-contain shrink-0"
          />
        </div>

        {/* Navigation */}
        <div className="px-4 py-6">
          <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-[#77716A]">
            Main Menu
          </p>

          <nav className="space-y-1">
            {ADMIN_NAVIGATION_ITEMS.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium tracking-normal transition-colors duration-150 ${
                    isActive
                      ? "bg-[#B5090B] text-white shadow-xs font-semibold"
                      : "text-[#292929] hover:bg-[#F3EFE8] hover:text-[#292929]"
                  }`
                }
              >
                <span className="text-base leading-none">
                  {item.icon}
                </span>

                <span>{item.name}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Admin Profile & Logout at bottom */}
        <div className="mt-auto border-t border-[#E7E2DA] p-4 bg-[#FFFFFF]">
          <div className="flex items-center gap-3 mb-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F3EFE8] text-xs font-bold text-[#B5090B] border border-[#E7E2DA]">
              {(profile?.full_name || "A").charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#292929]">
                {profile?.full_name || "Administrator"}
              </p>
              <p className="text-xs text-[#77716A]">
                Admin Console
              </p>
            </div>
          </div>

          <LogoutButton className="w-full justify-center text-xs py-2 rounded-lg border border-[#E7E2DA] bg-white text-[#292929] hover:bg-[#F3EFE8] transition font-medium cursor-pointer" />
        </div>
      </aside>

      {/* Main Content Area - Clean, focused directly on page content */}
      <main className="min-w-0 flex-1 flex flex-col bg-[#F3EFE8] overflow-y-auto">
        <div className="p-6 lg:p-8 flex-1">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
