const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  // Si existe DATABASE_URL (Supabase), la usa. Si no, usa las variables locales.
  connectionString: process.env.DATABASE_URL || `postgresql://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false
});

pool.on('connect', () => {
  console.log('Conectado a la base de datos PostgreSQL 🐘');
});

module.exports = { query: (text, params) => pool.query(text, params) };
/*
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: process.env.DB_PORT,
});

pool.on('connect', () => {
  console.log('Conectado a la base de datos PostgreSQL');
});

module.exports = {
  query: (text, params) => pool.query(text, params),
};
*/