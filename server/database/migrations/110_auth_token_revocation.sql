-- 110_auth_token_revocation.sql
-- Sign out / password change cancel every token issued before this moment.
ALTER TABLE users ADD COLUMN tokens_valid_after DATETIME NULL;
ALTER TABLE wms_users ADD COLUMN tokens_valid_after DATETIME NULL;
