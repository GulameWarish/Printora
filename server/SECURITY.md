# Security setup

## First-time setup

Copy `.env.example` to `.env` in this directory and set private values before starting the server. Generate a JWT key with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Set `JWT_SECRET` to the generated value and choose a unique `ADMIN_PASSWORD` (at least 12 characters for production). `.env` is ignored by Git; do not commit or send these values to anyone. In local development, the server can start without `JWT_SECRET` and uses a temporary per-process key; tokens will stop working after a restart. Production requires `JWT_SECRET`.

The initial admin username/password environment values are used only when creating a brand-new database with no matching admin. They do not change credentials in an existing database. Back up the database before any credential reset or migration. Do not expose a fresh production installation until its admin credentials and other shop/agent secrets have been changed.

## Login protections in this update

- The login form no longer pre-fills or displays demo credentials.
- Login attempts are rate-limited per IP.
- Production startup rejects a missing JWT secret.
- Initial admin password can be configured through the server environment and is not seeded as `admin123` in production.
