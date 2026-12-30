// import_igdb_games.js
require('dotenv').config();
const axios = require('axios');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const TWITCH_CLIENT_ID = process.env.IGDB_CLIENT_ID || 'TWOJ_CLIENT_ID';
const TWITCH_CLIENT_SECRET = process.env.IGDB_CLIENT_SECRET || 'TWOJ_CLIENT_SECRET';

// Zamknięta taksonomia tagów dla rekomendacji
const ALLOWED_TAGS = [
  'fps', 'rpg', 'roguelike', 'roguelite', 'multiplayer',
  'cozy', 'indie', 'strategy', 'simulation', 'sports'
];

function normalizeTag(tagName) {
  const lower = tagName.toLowerCase();
  for (const allowed of ALLOWED_TAGS) {
    if (lower.includes(allowed)) {
      return allowed;
    }
  }
  return null;
}

async function getTwitchAccessToken() {
  const response = await axios.post('https://id.twitch.tv/oauth2/token', null, {
    params: {
      client_id: TWITCH_CLIENT_ID,
      client_secret: TWITCH_CLIENT_SECRET,
      grant_type: 'client_credentials'
    }
  });
  return response.data.access_token;
}

async function upsertDict(client, sql, params) {
  const { rows } = await client.query(sql, params);
  return rows[0].id;
}

const linkers = {
  platforms: async (client, gameId, name) => {
    const id = await upsertDict(
      client,
      'INSERT INTO platforms (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
      [name]
    );
    await client.query(
      'INSERT INTO game_platforms (game_id, platform_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [gameId, id]
    );
  },
  genres: async (client, gameId, name) => {
    const id = await upsertDict(
      client,
      'INSERT INTO genres (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
      [name]
    );
    await client.query(
      'INSERT INTO game_genres (game_id, genre_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [gameId, id]
    );
  },
  languages: async (client, gameId, name) => {
    const id = await upsertDict(
      client,
      'INSERT INTO languages (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
      [name]
    );
    await client.query(
      'INSERT INTO game_languages (game_id, language_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [gameId, id]
    );
  },
  tags: async (client, gameId, name) => {
    const id = await upsertDict(
      client,
      `INSERT INTO tags (name, category) VALUES ($1, 'genre')
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [name]
    );
    await client.query(
      'INSERT INTO game_tags (game_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [gameId, id]
    );
  }
};

async function linkGameRelation(client, relationKey, gameId, names) {
  const link = linkers[relationKey];
  if (!link) throw new Error(`Nieznana relacja: ${relationKey}`);

  for (const name of new Set((names || []).filter(Boolean))) {
    await link(client, gameId, name);
  }
}

async function importGamesFromIGDB() {
  const client = await pool.connect();

  try {
    console.log('🔑 Uzyskiwanie tokena dostępu do IGDB...');
    const accessToken = await getTwitchAccessToken();

    console.log('🎮 Pobieranie gier z IGDB API...');
    const igdbQuery = `
      fields name, summary, first_release_date, cover.url, total_rating, total_rating_count,
             platforms.name, genres.name, themes.name, language_supports.language.name;
      sort total_rating desc;
      limit 500;
    `;

    const response = await axios.post('https://api.igdb.com/v4/games', igdbQuery, {
      headers: {
        'Client-ID': TWITCH_CLIENT_ID,
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/json'
      }
    });

    const games = response.data;
    console.log(`📦 Pobrano ${games.length} gier. Rozpoczynam zapis do bazy...`);

    await client.query('BEGIN');

    for (const game of games) {
      const externalId = game.id.toString();
      const title = game.name;
      const description = game.summary || null;
      const totalRating = game.total_rating || 0;
      const totalRatingCount = game.total_rating_count || 0;
      const releaseDate = game.first_release_date
        ? new Date(game.first_release_date * 1000).toISOString().split('T')[0]
        : null;

      let coverUrl = null;
      if (game.cover && game.cover.url) {
        coverUrl = 'https:' + game.cover.url.replace('t_thumb', 't_720p');
      }

      const gameRes = await client.query(
        `INSERT INTO games (external_id, title, description, release_date, cover_url, total_rating, total_rating_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (external_id) DO UPDATE
         SET title = EXCLUDED.title,
             description = EXCLUDED.description,
             release_date = EXCLUDED.release_date,
             cover_url = EXCLUDED.cover_url,
             total_rating = EXCLUDED.total_rating,
             total_rating_count = EXCLUDED.total_rating_count
         RETURNING id`,
        [externalId, title, description, releaseDate, coverUrl, totalRating, totalRatingCount]
      );

      const gameId = gameRes.rows[0].id;

      // 1. Platformy -> platforms + game_platforms
      const platformNames = (game.platforms || []).map(p => p.name);
      await linkGameRelation(
        client,
        "platforms",
        gameId,
        platformNames
      );

      // 2. Gatunki -> genres + game_genres
      const genreNames = (game.genres || []).map(g => g.name);
      await linkGameRelation(
        client,
        "genres",
        gameId,
        genreNames
      );

      // 3. Języki -> languages + game_languages
      const languageNames = (game.language_supports || [])
        .map(ls => ls.language && ls.language.name);
      await linkGameRelation(
        client,
        "languages",
        gameId,
        languageNames
      );

      // 4. Znormalizowane tagi do rekomendacji -> tags + game_tags
      const rawTagSources = [...(game.genres || []), ...(game.themes || [])];
      const normalizedTags = new Set();

      for (const item of rawTagSources) {
        if (!item || !item.name) continue;
        const normalized = normalizeTag(item.name);
        if (normalized) {
          normalizedTags.add(normalized);
        }
      }

      await linkGameRelation(
        client,
        "tags",
        gameId,
        Array.from(normalizedTags),
      );
    }

    await client.query('COMMIT');
    console.log('✅ Sukces! Dane gier oraz relacje (platformy, gatunki, języki, tagi) zostały zaktualizowane.');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Błąd podczas synchronizacji z IGDB:', error.response?.data || error.message);
  } finally {
    client.release();
    await pool.end();
  }
}

importGamesFromIGDB();