import { Skeleton } from "./Skeleton";

// Shown while the initial session check (GET /api/auth/me) is in flight —
// mirrors Login.tsx's actual field layout so it doesn't jump/reflow once the
// real form (or a redirect) takes over. No logo/spinner here on purpose —
// just the shapes, per the site's usual skeleton pattern.
export function LoginSkeleton() {
  return (
    <div className="login-shell">
      <div className="login-form">
        <div className="login-header">
          <Skeleton height={48} width={48} style={{ borderRadius: 12, marginBottom: 20 }} />
          <Skeleton height={34} width="35%" />
          <Skeleton height={20} width="50%" style={{ marginTop: 6 }} />
        </div>

        <div className="form-field">
          <Skeleton height={15} width="20%" style={{ marginBottom: 12 }} />
          <Skeleton height={46} />
        </div>

        <div className="form-field">
          <Skeleton height={15} width="30%" style={{ marginBottom: 12 }} />
          <Skeleton height={46} />
        </div>

        <Skeleton height={46} style={{ marginTop: 4 }} />
      </div>
    </div>
  );
}
