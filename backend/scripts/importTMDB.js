require('dotenv').config();
const mysql = require('mysql2/promise');

const PAGES = 5; // 20 movies per page, so 5 pages = 100 movies

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  allowPublicKeyRetrieval: true,
});

const headers = {
  Authorization: `Bearer ${process.env.TMDB_TOKEN}`,
  accept: 'application/json',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tmdb(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`https://api.themoviedb.org/3${path}`, { headers });
    if (res.status === 429) { // rate limited: wait and retry
      await sleep(2000);
      continue;
    }
    if (!res.ok) throw new Error(`TMDB ${res.status} for ${path}`);
    return res.json();
  }
  throw new Error(`TMDB rate limit hit too many times for ${path}`);
}

// Add a director or actor if we don't have them yet.
// Only calls TMDB for the birthday when the person is new.
async function ensurePerson(table, idCol, nameCol, dobCol, id, name) {
  const [found] = await pool.query(`SELECT 1 FROM ${table} WHERE ${idCol} = ?`, [id]);
  if (found.length) return;
  let dob = null;
  try {
    const p = await tmdb(`/person/${id}`);
    dob = p.birthday || null;
  } catch (e) { /* no birthday is fine, the column allows NULL */ }
  await pool.query(
    `INSERT IGNORE INTO ${table} (${idCol}, ${nameCol}, ${dobCol}) VALUES (?, ?, ?)`,
    [id, name, dob]
  );
}

async function ensureStudio(company) {
  const [found] = await pool.query('SELECT 1 FROM studio WHERE studioID = ?', [company.id]);
  if (found.length) return;
  let hq = null;
  try {
    const c = await tmdb(`/company/${company.id}`);
    hq = c.headquarters || null;
  } catch (e) { /* HQ is optional */ }
  await pool.query(
    'INSERT IGNORE INTO studio (studioID, studio_name, studio_hq) VALUES (?, ?, ?)',
    [company.id, company.name, hq]
  );
}

// Makes sure one movie (and its director, studio, genres, cast) is in the DB.
// Returns our own movieID. The Letterboxd import can reuse this later.
async function ensureMovie(tmdbId) {
  const [existing] = await pool.query('SELECT movieID FROM movies WHERE tmdbID = ?', [tmdbId]);
  if (existing.length) return existing[0].movieID;

  const d = await tmdb(`/movie/${tmdbId}?append_to_response=credits`);

  const director = d.credits.crew.find((c) => c.job === 'Director');
  const company = d.production_companies[0];
  const cast = d.credits.cast.slice(0, 5);

  if (director) {
    await ensurePerson('directors', 'directorID', 'director_name', 'director_dob', director.id, director.name);
  }
  if (company) await ensureStudio(company);

  const [result] = await pool.query(
    `INSERT INTO movies
       (tmdbID, title, releaseYear, runtime, posterPath, overview, directorID, studioID)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      d.id,
      d.title,
      d.release_date ? parseInt(d.release_date.slice(0, 4), 10) : null,
      d.runtime || null, // TMDB uses 0 for unknown, our CHECK needs NULL
      d.poster_path,
      d.overview,
      director ? director.id : null,
      company ? company.id : null,
    ]
  );
  const movieID = result.insertId;

  for (const g of d.genres) {
    await pool.query('INSERT IGNORE INTO genre (genreName) VALUES (?)', [g.name]);
    await pool.query('INSERT IGNORE INTO movie_genres (movieID, genreName) VALUES (?, ?)', [movieID, g.name]);
  }

  for (const a of cast) {
    await ensurePerson('actors', 'actorID', 'actor_name', 'actor_dob', a.id, a.name);
    await pool.query('INSERT IGNORE INTO stars_in (movieID, actorID) VALUES (?, ?)', [movieID, a.id]);
  }

  return movieID;
}

async function main() {
  if (!process.env.TMDB_TOKEN) {
    console.error('TMDB_TOKEN is missing from backend/.env');
    process.exit(1);
  }

  let done = 0, failed = 0;
  for (let page = 1; page <= PAGES; page++) {
    const list = await tmdb(`/movie/top_rated?page=${page}`);
    for (const m of list.results) {
      try {
        await ensureMovie(m.id);
        done++;
        console.log(`[${done}] ${m.title}`);
      } catch (err) {
        failed++;
        console.error(`FAILED: ${m.title} - ${err.message}`);
      }
      await sleep(100); // be polite to the API
    }
  }
  console.log(`\nDone. ${done} imported or already present, ${failed} failed.`);
  await pool.end();
}

// Only run main() when this file is run directly, not when imported
if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { ensureMovie, tmdb, pool };