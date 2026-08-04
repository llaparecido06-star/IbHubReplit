-- v91: auto-maintain posts.comments_count via triggers + backfill existing data

-- 1. Trigger function: increment on comment insert
CREATE OR REPLACE FUNCTION _trg_increment_post_comments()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE posts SET comments_count = GREATEST(0, comments_count + 1) WHERE id = NEW.post_id;
  RETURN NEW;
END;
$$;

-- 2. Trigger function: decrement on comment delete
CREATE OR REPLACE FUNCTION _trg_decrement_post_comments()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE posts SET comments_count = GREATEST(0, comments_count - 1) WHERE id = OLD.post_id;
  RETURN OLD;
END;
$$;

-- 3. Attach triggers (drop first to avoid duplicates on re-run)
DROP TRIGGER IF EXISTS trg_comment_inserted ON comments;
CREATE TRIGGER trg_comment_inserted
  AFTER INSERT ON comments
  FOR EACH ROW EXECUTE FUNCTION _trg_increment_post_comments();

DROP TRIGGER IF EXISTS trg_comment_deleted ON comments;
CREATE TRIGGER trg_comment_deleted
  AFTER DELETE ON comments
  FOR EACH ROW EXECUTE FUNCTION _trg_decrement_post_comments();

-- 4. Backfill all existing posts so current data is correct
UPDATE posts p
SET comments_count = (
  SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id
);
