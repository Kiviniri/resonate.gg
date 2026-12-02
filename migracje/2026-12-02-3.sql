ALTER TABLE profiles ADD
is_public BOOLEAN;

ALTER TABLE users ADD
email_verified_at TIMESTAMP;

CREATE TABLE user_preferred_genres (
	id serial PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id),
    genre_id INT NOT NULL REFERENCES genres(id),
    UNIQUE (user_id, genre_id)
);

-- 1. Blokada dodania samego siebie jako znajomego
ALTER TABLE friendships
ADD CONSTRAINT chk_friendships_not_self
CHECK (requester_id <> addressee_id);

-- 2. Unikalny indeks na parze (A, B) niezależnie od kolejności
CREATE UNIQUE INDEX IF NOT EXISTS uq_friendships_unordered_pair
ON friendships (
    LEAST(requester_id, addressee_id),
    GREATEST(requester_id, addressee_id)
);

CREATE INDEX idx_messages_receiver_id ON messages(receiver_id);

