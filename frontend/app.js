const API = 'http://localhost:3000/api';
const POSTER_BASE = 'https://image.tmdb.org/t/p/w342';

let allMovies = [];
let activeGenre = 'All';

// Prevents odd characters in data from breaking the page
function esc(text) {
  const div = document.createElement('div');
  div.textContent = text ?? '';
  return div.innerHTML;
}

async function loadTopRated() {
  const box = document.getElementById('top');
  try {
    const res = await fetch(API + '/top-rated');
    const rows = await res.json();
    if (!rows.length) {
      box.innerHTML = '<div class="message">No ratings yet.</div>';
      return;
    }
    box.innerHTML = rows.map((m, i) => `
      <div class="top-item">
        <div class="rank">${i + 1}</div>
        <div class="top-title">${esc(m.title)}<small>${esc(m.releaseYear)}</small></div>
        <div><span class="score">★ ${esc(m.avg_rating)}</span><span class="votes">${esc(m.num_ratings)} ratings</span></div>
      </div>
    `).join('');
  } catch (err) {
    box.innerHTML = '<div class="message error">Could not load top rated.</div>';
  }
}

async function loadMovies() {
  const grid = document.getElementById('grid');
  try {
    const res = await fetch(API + '/movies');
    allMovies = await res.json();
    buildFilters();
    render();
  } catch (err) {
    grid.innerHTML = `<div class="message error">
      Could not reach the backend. Is <code>node server.js</code> running?
    </div>`;
  }
}

function genresOf(movie) {
  return movie.genres ? movie.genres.split(',') : [];
}

function buildFilters() {
  const set = new Set();
  allMovies.forEach(m => genresOf(m).forEach(g => set.add(g)));
  const names = ['All', ...[...set].sort()];

  const box = document.getElementById('filters');
  box.innerHTML = names.map(g =>
    `<button class="filter-btn ${g === activeGenre ? 'active' : ''}" data-genre="${esc(g)}">${esc(g)}</button>`
  ).join('');

  box.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      activeGenre = btn.dataset.genre;
      buildFilters();
      render();
    });
  });
}

function render() {
  const term = document.getElementById('search').value.toLowerCase();
  const grid = document.getElementById('grid');

  const shown = allMovies.filter(m =>
    m.title.toLowerCase().includes(term) &&
    (activeGenre === 'All' || genresOf(m).includes(activeGenre))
  );

  if (!shown.length) {
    grid.innerHTML = '<div class="message">No movies match.</div>';
    return;
  }

  grid.innerHTML = shown.map(m => `
    <div class="card">
      ${m.posterPath
        ? `<img class="poster" loading="lazy" src="${POSTER_BASE}${esc(m.posterPath)}" alt="Poster for ${esc(m.title)}">`
        : `<div class="poster"></div>`}
      <h3>${esc(m.title)}</h3>
      <div class="meta">${esc(m.releaseYear)}${m.runtime ? ' · ' + esc(m.runtime) + ' min' : ''}</div>
      <div class="badges">
        ${genresOf(m).map(g => `<span class="badge">${esc(g)}</span>`).join('')}
      </div>
    </div>
  `).join('');
}

document.getElementById('search').addEventListener('input', render);

// Letterboxd import
document.getElementById('importBtn').addEventListener('click', async () => {
  const out = document.getElementById('importResult');
  const ratings = document.getElementById('ratingsFile').files[0];
  const reviews = document.getElementById('reviewsFile').files[0];
  if (!ratings) { out.textContent = 'Choose your ratings.csv first.'; return; }

  const form = new FormData();
  form.append('userID', 1);
  form.append('ratings', ratings);
  if (reviews) form.append('reviews', reviews);

  out.textContent = 'Importing... large libraries can take several minutes. Keep this tab open.';
  try {
    const res = await fetch(API + '/import/letterboxd', { method: 'POST', body: form });
    const data = await res.json();
    if (data.error) { out.textContent = 'Error: ' + data.error; return; }
    out.innerHTML = `Imported ${esc(data.imported)} of ${esc(data.total)} films.` +
      (data.unmatched.length
        ? `<br>Could not import:<br>${data.unmatched.map(esc).join('<br>')}`
        : '');
    loadTopRated();
    loadMovies();
  } catch (e) {
    out.textContent = 'Could not reach the backend.';
  }
});

loadTopRated();
loadMovies();