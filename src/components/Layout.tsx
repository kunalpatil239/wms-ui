import { BarChart3, Bot, Grid3x3, LogOut, Users, Warehouse } from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router";

import { useAuth } from "../features/auth/AuthContext";

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  if (!user) {
    return null;
  }

  const navItems = [
    { to: "/", label: "Warehouse Map", icon: Grid3x3, show: true },
    { to: "/shuttle", label: "Shuttle Status", icon: Bot, show: true },
    {
      to: "/dashboard",
      label: "Auditor Dashboard",
      icon: BarChart3,
      show: user.role === "admin" || user.role === "auditor",
    },
    {
      to: "/users",
      label: "Users",
      icon: Users,
      show: user.role === "admin",
    },
  ].filter((item) => item.show);

  async function handleLogout() {
    await logout();
    void navigate("/login", { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Warehouse className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-base font-bold text-slate-900">WMS Control</span>
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700">
                {user.role}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-700" data-testid="current-username">
              {user.username}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        <nav aria-label="Main navigation" className="border-t border-slate-100 bg-slate-50/70">
          <div className="mx-auto flex max-w-6xl flex-wrap gap-1 px-4 py-2">
            {navItems.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-slate-900 text-white"
                      : "text-slate-700 hover:bg-slate-200/70 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none">
        <Outlet />
      </main>
    </div>
  );
}
