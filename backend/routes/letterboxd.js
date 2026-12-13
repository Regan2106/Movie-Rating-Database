const express = require('express');
const multer = require('multer');
const { parse } = require('csv-parse/sync');
const { ensureMovie, tmdb, pool } = require('../scripts/importTmdb');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Find the TMDB id for a film name + year. Returns null if no good match.
async function matchFilm(name, year) {
  const q = encodeURIComponent(name);
  let r = await tmdb(`/search/movie?query=${q}&year=${year}&include_adult=false`);
  if (r.results.length) return r.results[0].id;

  // Retry without the year, but only accept a result within 1 year
  r = await tmdb(`/search/movie?query=${q}&include_adult=false`);
  const y = parseInt(year, 10);
  const close = r.results.find(
    (m) => m.release_date && Math.abs(parseInt(m.release_date.slice(0, 4), 10) - y) <= 1
  );
  return close ? close.id : null;
}

const readCsv = (file) =>
  parse(file.buffer, { columns: true, skip_empty_lines: true, bom: true });

router.post(
  '/letterboxd',
  upload.fields([{ name: 'ratings', maxCount: 1 }, { name: 'reviews', maxCount: 1 }]),
  async (req, res) => {
    try {
      if (!req.files || !req.files.ratings) {
        return res.status(400).json({ error: 'Please upload ratings.csv' });
      }
      const userID = parseInt(req.body.userID, 10) || 1;

      // Optional: review text, keyed by "name|year"
      const reviewText = new Map();
      if (req.files.reviews) {
        for (const row of readCsv(req.files.reviews[0])) {
          if (row.Review) reviewText.set(`${row.Name}|${row.Year}`, row.Review);
        }
      }

      const rows = readCsv(req.files.ratings[0]);
      let imported = 0;
      const unmatched = [];

      for (const row of rows) {
        const stars = parseFloat(row.Rating);
        if (!stars) continue; // skip rows with no rating

        try {
          const tmdbId = await matchFilm(row.Name, row.Year);
          if (!tmdbId) { unmatched.push(`${row.Name} (${row.Year})`); continue; }

          const movieID = await ensureMovie(tmdbId);
          const rating = Math.round(stars * 2); // 0.5-5 stars -> 1-10
          const review = reviewText.get(`${row.Name}|${row.Year}`) || null;

          await pool.query(
            `INSERT INTO rates (userID, movieID, ratings, reviews) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE ratings = VALUES(ratings), reviews = VALUES(reviews)`,
            [userID, movieID, rating, review]
          );
          imported++;
        } catch (err) {
          unmatched.push(`${row.Name} (${row.Year}) - ${err.message}`);
        }
        await sleep(100); // be polite to TMDB
      }

      res.json({ total: rows.length, imported, unmatched });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  }
);

module.exports = router;