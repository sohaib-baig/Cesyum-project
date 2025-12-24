// web-backend/db.js - Web Backend PostgreSQL connection pool
require('dotenv').config();
const { Pool } = require('pg');
const fs = require('fs');


const pool = new Pool({
  host: process.env.PGHOST || 'cesyum-cluster-dev.cluster-clmyw0a4uq2u.eu-west-3.rds.amazonaws.com',
  port: process.env.PGPORT || 5432,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  ssl: { rejectUnauthorized: false },
  max: 20  // Larger pool for concurrent web requests
});

// Test connection
pool.on('connect', () => {
  console.log('[Web Backend] Connected to PostgreSQL database');
});

// Set the user context for RLS
async function setUserContext(client, userId) {
  try {
    // Use format instead of parameterized query for SET LOCAL
    await client.query(`SET LOCAL app.user_id = ${parseInt(userId)}`);
  } catch (error) {
    console.error('Error setting user context:', error);
    throw error;
  }
}

// Execute query with user context
async function queryWithUser(userId, text, params = []) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (userId) {
      await setUserContext(client, userId);
    }
    const result = await client.query(text, params);
    await client.query('COMMIT');
    return result.rows;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, setUserContext, queryWithUser };
