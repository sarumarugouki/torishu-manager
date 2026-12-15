DROP TRIGGER last_owner_update;
DROP TRIGGER last_owner_delete;
CREATE TRIGGER last_owner_update BEFORE UPDATE ON store_members WHEN OLD.role='owner' AND OLD.active=1 AND (NEW.role<>'owner' OR NEW.active=0) AND NOT EXISTS(SELECT 1 FROM store_members m JOIN app_users u ON u.id=m.user_id WHERE m.store_id=OLD.store_id AND m.user_id<>OLD.user_id AND m.role='owner' AND m.active=1 AND u.active=1) BEGIN SELECT RAISE(ABORT,'LAST_OWNER'); END;
CREATE TRIGGER last_owner_delete BEFORE DELETE ON store_members WHEN OLD.role='owner' AND OLD.active=1 AND NOT EXISTS(SELECT 1 FROM store_members m JOIN app_users u ON u.id=m.user_id WHERE m.store_id=OLD.store_id AND m.user_id<>OLD.user_id AND m.role='owner' AND m.active=1 AND u.active=1) BEGIN SELECT RAISE(ABORT,'LAST_OWNER'); END;
