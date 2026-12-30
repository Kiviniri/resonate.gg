require('dotenv').config();
const crypto = require('crypto');
const { Pool } = require('pg');

const USERS_TO_CREATE = 100;
const GAMES_TO_LOAD = 500;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const fallbackPlatforms = [
  'PC (Microsoft Windows)',
  'PlayStation 5',
  'Xbox Series X|S',
  'Nintendo Switch'
];
const fallbackLanguages = ['English', 'Polish', 'German', 'French', 'Spanish'];
const fallbackGenres = [
  'Action',
  'Adventure',
  'RPG',
  'Shooter',
  'Simulation',
  'Strategy',
  'Puzzle'
];
const firstNames = [
  'alex', 'casey', 'jordan', 'morgan', 'riley',
  'sam', 'taylor', 'jamie', 'cameron', 'drew'
];
const bios = [
  'Always looking for a great co-op game.',
  'Usually playing something new.',
  'Here to find people for the next adventure.',
  'Big fan of relaxing games and good stories.',
  'Up for a friendly match anytime.'
];

function randomItem(items) {
  return items[crypto.randomInt(items.length)];
}

function pickRandomItems(items, minCount, maxCount) {
  const shuffled = [...items];

  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const upperBound = Math.min(maxCount, shuffled.length);
  const count = crypto.randomInt(minCount, upperBound + 1);
  return shuffled.slice(0, count);
}

function buildGenreTastes(genreIds, maxGenres = 3) {
  const tastes = [];

  function addCombinations(start, current) {
    if (current.length > 0) tastes.push([...current]);
    if (current.length === maxGenres) return;

    for (let i = start; i < genreIds.length; i += 1) {
      current.push(genreIds[i]);
      addCombinations(i + 1, current);
      current.pop();
    }
  }

  addCombinations(0, []);
  return tastes;
}

function createPasswordHash() {
  const password = crypto.randomBytes(32);
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function createBirthDate() {
  const age = crypto.randomInt(18, 46);
  const today = new Date();
  const year = today.getUTCFullYear() - age;
  const month = crypto.randomInt(12);
  const day = crypto.randomInt(1, 29);
  const birthDate = new Date(Date.UTC(year, month, day));
  if (birthDate > today) birthDate.setUTCFullYear(birthDate.getUTCFullYear() - 1);
  return birthDate.toISOString().slice(0, 10);
}

async function ensureDictionaryValues(client, table, fallbackValues, minimumCount = 1) {
  let { rows } = await client.query(`SELECT id, name FROM ${table}`);
  const existingNames = new Set(rows.map(row => row.name));

  for (const name of fallbackValues) {
    if (rows.length >= minimumCount) break;
    if (existingNames.has(name)) continue;

    await client.query(
      `INSERT INTO ${table} (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
      [name]
    );
    existingNames.add(name);
    rows = (await client.query(`SELECT id, name FROM ${table}`)).rows;
  }

  return rows.map(row => row.id);
}

async function populateProfiles() {
  let client;
  let transactionStarted = false;

  try {
    client = await pool.connect();
    await client.query('BEGIN');
    transactionStarted = true;

    const { rows: games } = await client.query(
      'SELECT id FROM games ORDER BY random() LIMIT $1',
      [GAMES_TO_LOAD]
    );
    if (games.length === 0) {
      throw new Error('Tabela games jest pusta. Zaimportuj gry przed uruchomieniem tego skryptu.');
    }

    const platformIds = await ensureDictionaryValues(
      client,
      'platforms',
      fallbackPlatforms,
      fallbackPlatforms.length
    );
    const languageIds = await ensureDictionaryValues(
      client,
      'languages',
      fallbackLanguages,
      fallbackLanguages.length
    );
    const genreIds = await ensureDictionaryValues(
      client,
      'genres',
      fallbackGenres,
      fallbackGenres.length
    );
    const tasteGenreIds = pickRandomItems(
      genreIds,
      Math.min(10, genreIds.length),
      Math.min(10, genreIds.length)
    );
    const possibleGenreTastes = buildGenreTastes(tasteGenreIds);
    if (possibleGenreTastes.length < USERS_TO_CREATE) {
      throw new Error('Za mało gatunków, aby utworzyć unikalny gust dla każdego profilu.');
    }
    const uniqueGenreTastes = pickRandomItems(
      possibleGenreTastes,
      USERS_TO_CREATE,
      USERS_TO_CREATE
    );

    for (let i = 0; i < USERS_TO_CREATE; i += 1) {
      const username = `${randomItem(firstNames)}_${crypto.randomBytes(4).toString('hex')}`;
      const email = `${username}@example.test`;
      const { rows: users } = await client.query(
        `INSERT INTO users (email, password_hash, terms_accepted_at)
         VALUES ($1, $2, TRUE)
         RETURNING id`,
        [email, createPasswordHash()]
      );
      const userId = users[0].id;

      await client.query(
        `INSERT INTO profiles (user_id, username, birth_date, bio, is_public)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          userId,
          username,
          createBirthDate(),
          randomItem(bios),
          crypto.randomInt(2) === 1
        ]
      );

      for (const platformId of pickRandomItems(platformIds, 1, 3)) {
        await client.query(
          'INSERT INTO profile_platforms (profile_id, platform_id) VALUES ($1, $2)',
          [userId, platformId]
        );
      }

      for (const languageId of pickRandomItems(languageIds, 1, 3)) {
        await client.query(
          'INSERT INTO profile_languages (profile_id, language_id) VALUES ($1, $2)',
          [userId, languageId]
        );
      }

      for (const genreId of uniqueGenreTastes[i]) {
        await client.query(
          `INSERT INTO user_preferred_genres (user_id, genre_id)
           VALUES ($1, $2)
           ON CONFLICT (user_id, genre_id) DO NOTHING`,
          [userId, genreId]
        );
      }

      for (const game of pickRandomItems(games, 1, 3)) {
        await client.query(
          `INSERT INTO user_game_library (user_id, game_id, status, rating, is_favorite)
           VALUES ($1, $2, 'completed', $3, TRUE)`,
          [userId, game.id, crypto.randomInt(7, 11)]
        );
      }

    }

    await client.query('COMMIT');
    transactionStarted = false;
    console.log(`Gotowe: utworzono ${USERS_TO_CREATE} użytkowników wraz z powiązanymi danymi.`);
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Nie udało się wycofać transakcji:', rollbackError.message);
      }
    }
    console.error('Błąd podczas populowania profili:', error.message);
    process.exitCode = 1;
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

populateProfiles();
