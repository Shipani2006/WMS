-- A database account for the running app, instead of root.
-- 1. Replace CHANGE_ME with a long password of your own (do not commit it).
-- 2. Run once as root:  mysql -u root -p < create-app-user.sql
-- 3. Put DB_USER=claritas_app and that password in server/.env.
-- It can read and write data only. Run `npm run db:migrate` as root (DB_USER/DB_PASSWORD set for that one run).
CREATE USER IF NOT EXISTS 'claritas_app'@'localhost' IDENTIFIED BY 'CHANGE_ME';
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE, SHOW VIEW, TRIGGER, LOCK TABLES ON claritas_platform.* TO 'claritas_app'@'localhost';
