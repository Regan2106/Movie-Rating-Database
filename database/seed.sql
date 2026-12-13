USE MovieRatingDB;

-- Genres: these are TMDB's genre names, so imported movies match up
INSERT INTO genre (genreName) VALUES
('Action'), ('Adventure'), ('Animation'), ('Comedy'), ('Crime'),
('Documentary'), ('Drama'), ('Family'), ('Fantasy'), ('History'),
('Horror'), ('Music'), ('Mystery'), ('Romance'), ('Science Fiction'),
('TV Movie'), ('Thriller'), ('War'), ('Western');

-- Your account (change the username to whatever you like)
INSERT INTO user (username, adminStatus) VALUES
('regan', TRUE);