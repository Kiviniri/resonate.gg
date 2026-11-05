-- ==========================================
-- Resonate.gg - Kompleksowy Schemat Bazy Danych
-- ==========================================

-- 1. Włączenie generatora UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Typy wyliczeniowe (ENUM)
CREATE TYPE game_status AS ENUM ('backlog', 'playing', 'completed', 'dropped');
CREATE TYPE friendship_status AS ENUM ('pending', 'accepted', 'blocked');

-- 3. Tabele bazowe (niezależne)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'user',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE games (
    id SERIAL PRIMARY KEY,
    external_id VARCHAR(100) UNIQUE,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    release_date DATE,
    cover_url VARCHAR(500),
    developer VARCHAR(255),
    publisher VARCHAR(255)
);

CREATE TABLE tags (
    id SERIAL PRIMARY KEY,
    name VARCHAR(50) UNIQUE NOT NULL,
    category VARCHAR(50)
);

-- 4. Tabele zależne (powiązane z bazowymi kluczami obcymi)
CREATE TABLE profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    username VARCHAR(50) UNIQUE NOT NULL,
    age INT CHECK (age >= 13),
    gender VARCHAR(20),
    languages TEXT[],
    platforms TEXT[],
    bio TEXT,
    avatar_url VARCHAR(500),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE game_tags (
    game_id INT REFERENCES games(id) ON DELETE CASCADE,
    tag_id INT REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, tag_id)
);

CREATE TABLE user_game_library (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    game_id INT REFERENCES games(id) ON DELETE CASCADE,
    status game_status DEFAULT 'backlog',
    rating SMALLINT CHECK (rating >= 1 AND rating <= 10),
    is_favorite BOOLEAN DEFAULT FALSE,
    is_bookmarked BOOLEAN DEFAULT FALSE,
    ignored_recommendation BOOLEAN DEFAULT FALSE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, game_id)
);

CREATE TABLE friendships (
    requester_id UUID REFERENCES users(id) ON DELETE CASCADE,
    addressee_id UUID REFERENCES users(id) ON DELETE CASCADE,
    status friendship_status DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (requester_id, addressee_id)
);

CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sender_id UUID REFERENCES users(id) ON DELETE CASCADE,
    receiver_id UUID REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Indeksy optymalizujące wydajność zapytań
CREATE INDEX idx_game_tags_tag ON game_tags(tag_id);
CREATE INDEX idx_user_library_user ON user_game_library(user_id);
CREATE INDEX idx_user_library_rating ON user_game_library(rating) WHERE rating IS NOT NULL;
CREATE INDEX idx_messages_chat ON messages(sender_id, receiver_id, created_at);
