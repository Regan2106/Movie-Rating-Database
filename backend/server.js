require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');

const app = express();
app.use(cors());
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  allowPublicKeyRetrieval: true,

});

// List all movies with their genres
app.get('/api/movies', async (req, res) => {
  const [rows] = await pool.query(`
    SELECT m.movieID, m.title, m.releaseYear, m.runtime, m.posterPath,
       GROUP_CONCAT(mg.genreName) AS genres
    FROM movies m
    LEFT JOIN movie_genres mg ON mg.movieID = m.movieID
    GROUP BY m.movieID`);
  res.json(rows);
});

// Your existing view, exposed as an endpoint
app.get('/api/top-rated', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM top10_highest_rated');
  res.json(rows);
});

// Add a rating
app.post('/api/ratings', async (req, res) => {
  const { userID, movieID, ratings, reviews } = req.body;
  // ALWAYS use ? placeholders, never paste values into the SQL string
  await pool.query(
    'INSERT INTO rates (userID, movieID, ratings, reviews) VALUES (?, ?, ?, ?)',
    [userID, movieID, ratings, reviews]
  );
  res.status(201).json({ ok: true });
});

app.get('/', (req, res) => {
  res.send('Movie API is running. Try /api/movies');
});

app.use('/api/import', require('./routes/letterboxd'));

app.listen(3000, () => console.log('API on http://localhost:3000'));