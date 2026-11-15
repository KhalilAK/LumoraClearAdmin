import { NavLink, Outlet } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { DatabaseIcon, EditIcon, LogoutIcon, LogsIcon, MoonIcon, SunIcon, UpdatesIcon } from "./Icons";
import logo from "../assets/logo.png";

const NAV_ITEMS = [
  { to: "/logs", label: "Logs", Icon: LogsIcon },
  { to: "/edit", label: "Edit", Icon: EditIcon },
  { to: "/updates", label: "Updates", Icon: UpdatesIcon },
  { to: "/database", label: "Database", Icon: DatabaseIcon },
];

// Desktop: sticky glass header with inline nav tabs.
// Mobile (≤720px): header keeps brand + theme/logout; nav moves to a fixed
// bottom tab bar so it's always one thumb-tap away.
export function Layout() {
  const { mode, toggleMode } = useTheme();
  const { logout } = useAuth();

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
            <button className="btn-logout" onClick={() => logout()} title="Log out" aria-label="Log out">
              <LogoutIcon size={16} />
              <span className="btn-logout-label">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="page-content">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Main">
        {NAV_ITEMS.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `bottom-nav-item${isActive ? " active" : ""}`}>
            <Icon size={20} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
