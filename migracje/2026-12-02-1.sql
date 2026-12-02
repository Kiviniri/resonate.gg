-- Tabele słownikowe (unikalne wartości)
CREATE TABLE IF NOT EXISTS platforms (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS genres (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS languages (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL
);

-- Tabele pośrednie (relacje wiele-do-wielu z tabelą games)
CREATE TABLE IF NOT EXISTS game_platforms (
    game_id INT REFERENCES games(id) ON DELETE CASCADE,
    platform_id INT REFERENCES platforms(id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, platform_id)
);

CREATE TABLE IF NOT EXISTS game_genres (
    game_id INT REFERENCES games(id) ON DELETE CASCADE,
    genre_id INT REFERENCES genres(id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, genre_id)
);

CREATE TABLE IF NOT EXISTS game_languages (
    game_id INT REFERENCES games(id) ON DELETE CASCADE,
    language_id INT REFERENCES languages(id) ON DELETE CASCADE,
    PRIMARY KEY (game_id, language_id)
);

-- Indeksy przyspieszające filtrowanie i rekomendacje
CREATE INDEX IF NOT EXISTS idx_game_platforms_platform ON game_platforms(platform_id);
CREATE INDEX IF NOT EXISTS idx_game_genres_genre ON game_genres(genre_id);
CREATE INDEX IF NOT EXISTS idx_game_languages_language ON game_languages(language_id);