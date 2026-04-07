const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
require('dotenv').config();

const register = async (req, res) => {
  const { username, email, password } = req.body;

  try {
    const userExists = await db.query(
      'SELECT * FROM users WHERE email = $1 OR username = $2',
      [email, username]
    );

    if (userExists.rows.length > 0) {
      return res.status(400).json({ error: 'El usuario o email ya está en uso' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const newUser = await db.query(
      'INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING id, username, email, reliability_score, global_elo',
      [username, email, passwordHash]
    );

    const token = jwt.sign({ id: newUser.rows[0].id }, process.env.JWT_SECRET, {
      expiresIn: '30d', 
    });

    res.status(201).json({
      message: 'Usuario creado exitosamente',
      user: newUser.rows[0],
      token,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error en el servidor' });
  }
};

const login = async (req, res) => {
  const { email, password } = req.body;

  console.log(`\n🟡 [BACKEND] Intento de login recibido para: ${email}`);

  try {
    const user = await db.query('SELECT * FROM users WHERE email = $1', [email]);

    if (user.rows.length === 0) {
      
      console.log(`🔴 [BACKEND] Error: El correo ${email} no existe en la BD.`);

      return res.status(400).json({ error: 'Credenciales inválidas' });
    }

    const validPassword = await bcrypt.compare(password, user.rows[0].password_hash);

    if (!validPassword) {

      console.log(`🔴 [BACKEND] Error: Contraseña incorrecta para ${email}.`); // <-- RADAR 3

      return res.status(400).json({ error: 'Credenciales inválidas' });
    }

    console.log(`🟢 [BACKEND] Login exitoso para ${email}. Generando Token...`);

    const token = jwt.sign({ id: user.rows[0].id }, process.env.JWT_SECRET, {
      expiresIn: '30d',
    });

    res.status(200).json({
      message: 'Login exitoso',
      user: {
        id: user.rows[0].id,
        username: user.rows[0].username,
        email: user.rows[0].email,
        reliability_score: user.rows[0].reliability_score,
        global_elo: user.rows[0].global_elo,
      },
      token,
    });
  } catch (error) {

    console.error(`🔴 [BACKEND] Error del servidor en el login:`, error);
    
    console.error(error);
    res.status(500).json({ error: 'Error en el servidor' });
  }
};

module.exports = { register, login };