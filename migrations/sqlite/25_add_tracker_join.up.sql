ALTER TABLE trackers
ADD COLUMN join_method TEXT CHECK (
  join_method IN (
    'invite',
    'recruitment',
    'interview',
    'open_signup',
    'other'
  )
);

ALTER TABLE trackers
ADD COLUMN joined_from TEXT;

ALTER TABLE trackers
ADD COLUMN join_note TEXT;
