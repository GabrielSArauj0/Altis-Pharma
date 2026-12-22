-- Identidade do Firebase associada à conta local do portal.
ALTER TABLE usuario ADD COLUMN firebase_uid text UNIQUE;
