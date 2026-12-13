
DROP DATABASE IF EXISTS MovieRatingDB;
CREATE DATABASE MovieRatingDB;
USE MovieRatingDB;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS rates;
DROP TABLE IF EXISTS stars_in;
DROP TABLE IF EXISTS movie_genres;
DROP TABLE IF EXISTS performance;
DROP TABLE IF EXISTS production;
DROP TABLE IF EXISTS plays;
DROP TABLE IF EXISTS movies;
DROP TABLE IF EXISTS actors;
DROP TABLE IF EXISTS studio;
DROP TABLE IF EXISTS directors;
DROP TABLE IF EXISTS genre;
DROP TABLE IF EXISTS user;

SET FOREIGN_KEY_CHECKS = 1;

-- ===================== TABLES =====================

CREATE TABLE user (
    userID INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(120),
    adminStatus BOOLEAN DEFAULT FALSE,
    CONSTRAINT unique_username UNIQUE(username),
    CONSTRAINT one_name_per_user UNIQUE(username, userID)
);

CREATE TABLE directors (
    directorID INT PRIMARY KEY,            -- TMDB person ID
    director_name VARCHAR(120) NOT NULL,
    director_dob DATE NULL                 -- needs a separate /person/{id} call, may be empty
);

CREATE TABLE studio (
    studioID INT PRIMARY KEY,              -- TMDB company ID
    studio_name VARCHAR(120) NOT NULL,
    studio_hq VARCHAR(120) NULL            -- from /company/{id}, often empty
);

CREATE TABLE actors (
    actorID INT PRIMARY KEY,               -- TMDB person ID
    actor_name VARCHAR(120) NOT NULL,
    actor_dob DATE NULL
);

CREATE TABLE genre (
    genreName VARCHAR(120),
    PRIMARY KEY (genreName),
    CONSTRAINT uniqueGenre UNIQUE(genreName)
);

CREATE TABLE plays (
    scriptName VARCHAR(255),
    playwrite VARCHAR(255),
    PRIMARY KEY (scriptName, playwrite),
    CONSTRAINT uniqueScript UNIQUE(scriptName, playwrite)
);

CREATE TABLE production (
    productionID INT AUTO_INCREMENT PRIMARY KEY,
    scriptTitle VARCHAR(255),
    playwrite VARCHAR(255),
    playGenre VARCHAR(120),
    company VARCHAR(255),
    openDate DATE,
    theatre VARCHAR(255) UNIQUE, 

    FOREIGN KEY (scriptTitle, playwrite) REFERENCES plays(scriptName, playwrite),
    FOREIGN KEY (playGenre) REFERENCES genre(genreName)
);

-- Studio and director are NOT NULL (and deletes are RESTRICTed) so a
-- movie can never exist without them. Genre lives in movie_genres.
CREATE TABLE movies (
    movieID INT AUTO_INCREMENT PRIMARY KEY,
    tmdbID INT UNIQUE,
    title VARCHAR(255) NOT NULL,
    releaseYear INT,
    runtime INT NULL,
    posterPath VARCHAR(255),
    overview TEXT,

    directorID INT NULL,
    studioID INT NULL,

    FOREIGN KEY (directorID) REFERENCES directors(directorID) ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (studioID) REFERENCES studio(studioID) ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT check_runtime_const CHECK (runtime > 0)
);

-- A movie can have several genres, and a genre can have many movies
CREATE TABLE movie_genres (
    movieID INT,
    genreName VARCHAR(120),
    PRIMARY KEY (movieID, genreName),
    FOREIGN KEY (movieID) REFERENCES movies(movieID) ON DELETE CASCADE,
    FOREIGN KEY (genreName) REFERENCES genre(genreName) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE performance (
    theatre VARCHAR(255),
    timeOfPerformance INT,
    dayOfPerformance DATE,

    PRIMARY KEY (theatre, timeOfPerformance, dayOfPerformance),
    CONSTRAINT doubleBooked FOREIGN KEY (theatre) REFERENCES production(theatre) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE rates (
    ratingID INT AUTO_INCREMENT PRIMARY KEY,
    userID INT,
    movieID INT,
    ratings INT,
    reviews TEXT,
    
    FOREIGN KEY (userID) REFERENCES user(userID) ON DELETE CASCADE,
    FOREIGN KEY (movieID) REFERENCES movies(movieID) ON DELETE CASCADE,
    CONSTRAINT lim_user_movie_reviews UNIQUE(userID, movieID),
    CONSTRAINT check_rating_range CHECK (ratings BETWEEN 1 AND 10)
);

CREATE TABLE stars_in (
    movieID INT,
    actorID INT,
    PRIMARY KEY (movieID, actorID),
    FOREIGN KEY (movieID) REFERENCES movies(movieID) ON DELETE CASCADE,
    FOREIGN KEY (actorID) REFERENCES actors(actorID) ON DELETE CASCADE
);

-- ===================== SUPERLATIVES =====================

CREATE OR REPLACE VIEW top10_highest_rated AS
SELECT m.movieID, m.title, m.releaseYear,
       ROUND(AVG(r.ratings), 2) AS avg_rating,
       COUNT(r.ratingID)        AS num_ratings
FROM movies m
JOIN rates r ON r.movieID = m.movieID
GROUP BY m.movieID, m.title, m.releaseYear
HAVING COUNT(r.ratingID) >= 1
ORDER BY avg_rating DESC, num_ratings DESC
LIMIT 5;

CREATE OR REPLACE VIEW top10_most_reviewed AS
SELECT m.movieID, m.title,
       COUNT(r.reviews) AS num_reviews,
       ROUND(AVG(r.ratings), 2) AS avg_rating
FROM movies m
JOIN rates r ON r.movieID = m.movieID
GROUP BY m.movieID, m.title
ORDER BY num_reviews DESC, avg_rating DESC
LIMIT 5;

CREATE OR REPLACE VIEW bottom10_lowest_rated AS
SELECT m.movieID, m.title,
       ROUND(AVG(r.ratings), 2) AS avg_rating,
       COUNT(r.ratingID) AS num_ratings
FROM movies m
JOIN rates r ON r.movieID = m.movieID
GROUP BY m.movieID, m.title
HAVING COUNT(r.ratingID) >= 1
ORDER BY avg_rating ASC
LIMIT 5;

CREATE OR REPLACE VIEW most_polarizing AS
SELECT m.title,
       ROUND(STDDEV_POP(r.ratings), 2) AS rating_spread,
       COUNT(*) AS num_ratings
FROM movies m
JOIN rates r ON r.movieID = m.movieID
GROUP BY m.movieID, m.title
HAVING COUNT(*) >= 1
ORDER BY rating_spread DESC
LIMIT 5;

CREATE OR REPLACE VIEW top_reviewers AS
SELECT u.username,
       COUNT(r.ratingID) AS reviews_written,
       ROUND(AVG(r.ratings), 2) AS avg_rating_given
FROM user u
JOIN rates r ON r.userID = u.userID
GROUP BY u.userID, u.username
ORDER BY reviews_written DESC
LIMIT 10;

CREATE OR REPLACE VIEW best_directors AS
SELECT d.directorID, d.director_name,
       ROUND(AVG(r.ratings), 2) AS avg_rating,
       COUNT(DISTINCT m.movieID) AS movies_rated
FROM directors d
JOIN movies m ON m.directorID = d.directorID
JOIN rates r  ON r.movieID = m.movieID
GROUP BY d.directorID, d.director_name
ORDER BY avg_rating DESC
LIMIT 10;

CREATE OR REPLACE VIEW best_actors AS
SELECT a.actorID, a.actor_name,
       ROUND(AVG(r.ratings), 2) AS avg_rating,
       COUNT(DISTINCT s.movieID) AS movies_rated
FROM actors a
JOIN stars_in s ON s.actorID = a.actorID
JOIN rates r    ON r.movieID = s.movieID
GROUP BY a.actorID, a.actor_name
ORDER BY avg_rating DESC
LIMIT 10;

CREATE OR REPLACE VIEW best_studios AS
SELECT s.studioID, s.studio_name,
       ROUND(AVG(r.ratings), 2) AS avg_rating,
       COUNT(*) AS num_ratings
FROM studio s
JOIN movies m ON m.studioID = s.studioID
JOIN rates r  ON r.movieID = m.movieID
GROUP BY s.studioID, s.studio_name
ORDER BY avg_rating DESC;

-- Best genre (through movie_genres, so a multi-genre movie counts in each)
CREATE OR REPLACE VIEW best_genres AS
SELECT mg.genreName AS filmGenre,
       ROUND(AVG(r.ratings), 2) AS avg_rating,
       COUNT(*) AS num_ratings
FROM movie_genres mg
JOIN rates r ON r.movieID = mg.movieID
GROUP BY mg.genreName
ORDER BY avg_rating DESC;


CREATE OR REPLACE VIEW longest_movie AS
SELECT title, runtime FROM movies
WHERE runtime = (SELECT MAX(runtime) FROM movies);

CREATE OR REPLACE VIEW shortest_movie AS
SELECT title, runtime FROM movies
WHERE runtime = (SELECT MIN(runtime) FROM movies);
