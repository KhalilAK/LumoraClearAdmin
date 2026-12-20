import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { api } from "../api/client";
import { CloseIcon, DatabaseIcon, EditIcon, HealthIcon, LogoutIcon, LogsIcon, MenuIcon, MoonIcon, SunIcon, UpdatesIcon, WebsiteIcon } from "./Icons";
import logo from "../assets/logo.png";

const NAV_ITEMS = [
  { to: "/logs", label: "Logs", Icon: LogsIcon },
  { to: "/health", label: "Health", Icon: HealthIcon },
  { to: "/edit", label: "Edit", Icon: EditIcon },
  { to: "/updates", label: "Updates", Icon: UpdatesIcon },
  { to: "/website", label: "Website", Icon: WebsiteIcon },
  { to: "/database", label: "Database", Icon: DatabaseIcon },
];

// Wide screens: sticky header with inline nav tabs.
// Small screens (≤940px): the header keeps the brand and a menu button, which
// opens the pages, theme switch and log out as one list.
export function Layout() {
  const { mode, toggleMode } = useTheme();
  const { logout } = useAuth();
  const { pathname, search } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Each page or tab opened shows up in Logs > Admin activity.
  const page = pathname.split("/")[1] ?? "";
  const tab = new URLSearchParams(search).get("tab");
  useEffect(() => {
    if (page) void api.recordVisit(page, tab);
  }, [page, tab]);

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <div className="page-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <img src={logo} alt="" className="brand-mark" />
            <span className="brand-name">
              LumoraClear <span className="brand-sub">Admin</span>
            </span>
          </div>

          <nav className="nav-tabs" aria-label="Main">
            {NAV_ITEMS.map(({ to, label, Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => `nav-tab${isActive ? " active" : ""}`}>
                <Icon size={16} />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="header-actions">
            <button className="icon-button" onClick={toggleMode} title="Toggle theme" aria-label="Toggle theme">
              {mode === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
            <button className="icon-button" onClick={() => logout()} title="Log out" aria-label="Log out">
              <LogoutIcon />
            </button>
          </div>

          <button
            ref={menuButtonRef}
            className="icon-button menu-button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="main-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
          >
            {menuOpen ? <CloseIcon size={22} /> : <MenuIcon size={22} />}
          </button>
        </div>

        {menuOpen && (
          <>
            <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
            <div className="menu-panel" id="main-menu">
              <nav aria-label="Main">
                {NAV_ITEMS.map(({ to, label, Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    className={({ isActive }) => `menu-item${isActive ? " active" : ""}`}
                    onClick={() => setMenuOpen(false)}
                  >
                    <Icon size={20} />
                    {label}
                  </NavLink>
                ))}
              </nav>
              <div className="menu-extra">
                <button className="menu-item" onClick={toggleMode}>
                  {mode === "dark" ? <SunIcon size={20} /> : <MoonIcon size={20} />}
                  {mode === "dark" ? "Light mode" : "Dark mode"}
                </button>
                <button className="menu-item" onClick={() => logout()}>
                  <LogoutIcon size={20} />
                  Log out
                </button>
              </div>
            </div>
          </>
        )}
      </header>

      <main className="page-content">
        <Outlet />
      </main>
    </div>
  );
}
