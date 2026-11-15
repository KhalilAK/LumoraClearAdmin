import { Skeleton } from "./Skeleton";

// Shown while the initial session check (GET /api/auth/me) is in flight —
// mirrors Login.tsx's actual field layout so it doesn't jump/reflow once the
// real form (or a redirect) takes over. No logo/spinner here on purpose —
// just the shapes, per the site's usual skeleton pattern.
export function LoginSkeleton() {
  return (
    <div className="login-shell">
      <div className="card login-card">
        <div className="login-header">
          <Skeleton height={56} width={56} style={{ borderRadius: 16 }} />
          <Skeleton height={24} width="55%" />
          <Skeleton height={14} width="65%" />
        </div>

        <div className="form-field">
          <Skeleton height={12} width="20%" />
          <Skeleton height={44} />
        </div>

        <div className="form-field">
          <Skeleton height={12} width="30%" />
          <Skeleton height={44} />
        </div>

        <Skeleton height={46} />
      </div>
    </div>
  );
}
