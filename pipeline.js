// import_igdb_games.js
require('dotenv').config();
const axios = require('axios');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false } // Wymagane dla Neon PostgreSQL
});

// Dane dostępowe do IGDB (Twitch Developer API)
const TWITCH_CLIENT_ID = process.env.IGDB_CLIENT_ID || 'TWOJ_CLIENT_ID';
const TWITCH_CLIENT_SECRET = process.env.IGDB_CLIENT_SECRET || 'TWOJ_CLIENT_SECRET';

// Nasza zamknięta taksonomia tagów dla Resonate.gg
const ALLOWED_TAGS = ['fps', 'rpg', 'roguelike', 'roguelite', 'multiplayer', 'cozy', 'indie', 'strategy', 'simulation', 'sports'];

function normalizeTag(genreName) {
  const lower = genreName.toLowerCase();
  for (const allowed of ALLOWED_TAGS) {
    if (lower.includes(allowed)) {
      return allowed;
    }
  }
  return null;
}

// 1. Pobieranie tokena dostępu z Twitcha (wymagane przez IGDB)
async function getTwitchAccessToken() {
  try {
    const response = await axios.post(`https://id.twitch.tv/oauth2/token`, null, {
      params: {
        client_id: TWITCH_CLIENT_ID,
        client_secret: TWITCH_CLIENT_SECRET,
        grant_type: 'client_credentials'
      }
    });
    return response.data.access_token;
  } catch (error) {
    console.error('❌ Błąd autoryzacji z Twitch/IGDB:', error.response?.data || error.message);
    throw error;
  }
}

// 2. Główna funkcja importująca
async function importGamesFromIGDB() {
  const client = await pool.connect();

  try {
    console.log('🔑 Uzyskiwanie tokena dostępu do IGDB...');
    const accessToken = await getTwitchAccessToken();

    console.log('🎮 Pobieranie gier z IGDB API...');
    // Zapytanie w języku APICalypse (używanym przez IGDB) - pobieramy np. 50 popularnych gier
    const igdbQuery = `
      fields name, summary, first_release_date, cover.url, genres.name, themes.name;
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
    console.log(`📦 Pobrano ${games.length} gier z IGDB. Rozpoczynam zapis do bazy (upsert)...`);

    await client.query('BEGIN');

    for (const game of games) {
      const externalId = game.id.toString();
      const title = game.name;
      const description = game.summary || null;
      
      // Konwersja daty z timestampu UNIX na format SQL (YYYY-MM-DD)
      const releaseDate = game.first_release_date 
        ? new Date(game.first_release_date * 1000).toISOString().split('T')[0] 
        : null;

      // IGDB zwraca URL okładki w formacie np. "//images.igdb.com/.../t_thumb.jpg" - zamieniamy na wyższą rozdzielczość
      let coverUrl = null;
      if (game.cover && game.cover.url) {
        coverUrl = 'https:' + game.cover.url.replace('t_thumb', 't_720p');
      }

      // Upsert gry (zapis lub aktualizacja istniejącej po external_id)
      const gameInsertRes = await client.query(
        `INSERT INTO games (external_id, title, description, release_date, cover_url)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (external_id) DO UPDATE 
         SET title = EXCLUDED.title,
             description = EXCLUDED.description,
             release_date = EXCLUDED.release_date,
             cover_url = EXCLUDED.cover_url
         RETURNING id`,
        [externalId, title, description, releaseDate, coverUrl]
      );

      const gameId = gameInsertRes.rows[0].id;

      // Przetwarzanie gatunków (genres) i motywów (themes) z IGDB
      const rawGenres = [...(game.genres || []), ...(game.themes || [])];

      for (const rawGenre of rawGenres) {
        const normalized = normalizeTag(rawGenre.name);
        if (!normalized) continue; // Odrzucamy tagi spoza naszej taksonomii

        // Sprawdzamy czy tag istnieje w naszej bazie
        let tagRes = await client.query(`SELECT id FROM tags WHERE name = $1`, [normalized]);
        let tagId;

        if (tagRes.rows.length === 0) {
          const newTagRes = await client.query(
            `INSERT INTO tags (name, category) VALUES ($1, 'genre') RETURNING id`,
            [normalized]
          );
          tagId = newTagRes.rows[0].id;
        } else {
          tagId = tagRes.rows[0].id;
        }

        // Przypisanie tagu do gry (ignorujemy duplikaty)
        await client.query(
          `INSERT INTO game_tags (game_id, tag_id) VALUES ($1, $2)
           ON CONFLICT (game_id, tag_id) DO NOTHING`,
          [gameId, tagId]
        );
      }
    }

    await client.query('COMMIT');
    console.log('✅ Sukces! Wszystkie gry zostały pomyślnie zsynchronizowane z bazą w Neon.');

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Błąd podczas synchronizacji z IGDB:', error.response?.data || error.message);
  } finally {
    client.release();
    await pool.end();
  }
}

importGamesFromIGDB();