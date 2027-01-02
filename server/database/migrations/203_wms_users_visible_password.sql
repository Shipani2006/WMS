-- 203_wms_users_visible_password.sql
-- User Master shows each user's password (as the old system did), so it is also kept
-- encrypted (AES-256-GCM, key from the server's env), not as plain text.
-- password_hash stays for checking a login. NEVER edit this file after it has been applied.
ALTER TABLE wms_users ADD COLUMN password_enc VARCHAR(255) NULL AFTER password_hash;
