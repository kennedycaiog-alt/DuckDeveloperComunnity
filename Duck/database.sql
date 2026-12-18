CREATE SEQUENCE IF NOT EXISTS seq_users_id START 1;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY DEFAULT nextval('seq_users_id'),
  username VARCHAR UNIQUE NOT NULL,
  display_name VARCHAR NOT NULL,
  email VARCHAR UNIQUE,
  avatar VARCHAR NOT NULL DEFAULT '🕹️',
  role VARCHAR NOT NULL DEFAULT 'Membro',
  bio VARCHAR DEFAULT '',
  password_hash VARCHAR NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE SEQUENCE IF NOT EXISTS seq_posts_id START 1;
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY DEFAULT nextval('seq_posts_id'),
  user_id INTEGER NOT NULL,
  category VARCHAR NOT NULL,
  era VARCHAR NOT NULL,
  content VARCHAR NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS post_likes (
  user_id INTEGER NOT NULL,
  post_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (post_id) REFERENCES posts(id)
);