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
  return tagName.trim().toLowerCase();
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
  themes: async (client, gameId, name) => {
    const id = await upsertDict(
      client,
      'INSERT INTO themes (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
      [name]
    );
    await client.query(
      'INSERT INTO game_themes (game_id, theme_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [gameId, id]
    );
  },
  keywords: async (client, gameId, name) => {
    const id = await upsertDict(
      client,
      'INSERT INTO keywords (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
      [name]
    );
    await client.query(
      'INSERT INTO game_keywords (game_id, keyword_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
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
  tags: async (client, gameId, name, category = 'genre') => {
    const id = await upsertDict(
      client,
      `INSERT INTO tags (name, category) VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
      [name, category]
    );
    await client.query(
      'INSERT INTO game_tags (game_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [gameId, id]
    );
  }
};

async function linkGameRelation(client, relationKey, gameId, names, extraArg) {
  const link = linkers[relationKey];
  if (!link) throw new Error(`Nieznana relacja: ${relationKey}`);

  for (const name of new Set((names || []).map(n => (typeof n === 'string' ? n.trim() : n)).filter(Boolean))) {
    await link(client, gameId, name, extraArg);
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
             platforms.name, genres.name, themes.name, keywords.name, language_supports.language.name;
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

      // 1. Platformy
      await linkGameRelation(client, 'platforms', gameId, (game.platforms || []).map(p => p.name));

      // 2. Gatunki
      const genreNames = (game.genres || []).map(g => g.name);
      await linkGameRelation(client, 'genres', gameId, genreNames);

      // 3. Motywy (themes)
      const themeNames = (game.themes || []).map(t => t.name);
      await linkGameRelation(client, 'themes', gameId, themeNames);

      // 4. Słowa kluczowe (keywords)
      const keywordNames = (game.keywords || []).map(k => k.name);
      await linkGameRelation(client, 'keywords', gameId, keywordNames);

      // 5. Języki
      const languageNames = (game.language_supports || [])
        .map(ls => ls.language && ls.language.name);
      await linkGameRelation(client, 'languages', gameId, languageNames);

      // 6. Znormalizowane tagi do rekomendacji (ograniczone do ALLOWED_TAGS, jeśli chcesz filtrować)
      const rawTagSources = [
        ...(game.genres || []).map(x => ({ name: x?.name, category: 'genre' })),
        ...(game.themes || []).map(x => ({ name: x?.name, category: 'theme' })),
        ...(game.keywords || []).map(x => ({ name: x?.name, category: 'keyword' }))
      ];

      const tagsByName = new Map();
      for (const item of rawTagSources) {
        if (!item?.name) continue;
        const normalized = normalizeTag(item.name);
        if (!ALLOWED_TAGS.includes(normalized)) continue; // usuń tę linię, jeśli chcesz zapisywać wszystkie
        if (!tagsByName.has(normalized)) {
          tagsByName.set(normalized, item.category);
        }
      }

      for (const [tagName, category] of tagsByName.entries()) {
        await linkGameRelation(client, 'tags', gameId, [tagName], category);
      }
    }

    await client.query('COMMIT');
    console.log('✅ Sukces! Dane gier oraz relacje (platformy, gatunki, motywy, słowa kluczowe, języki, tagi) zostały zaktualizowane.');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Błąd podczas synchronizacji z IGDB:', error.response?.data || error.message);
  } finally {
    client.release();
    await pool.end();
  }
}

importGamesFromIGDB();