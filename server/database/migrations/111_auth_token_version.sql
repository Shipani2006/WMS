-- 111_auth_token_version.sql
-- Sign out / password change bump this number; a token carrying an older number is refused (exact, unlike a timestamp).
ALTER TABLE users ADD COLUMN token_version INT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE wms_users ADD COLUMN token_version INT UNSIGNED NOT NULL DEFAULT 0;
