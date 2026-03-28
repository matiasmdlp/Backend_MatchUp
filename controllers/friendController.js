const db = require('../config/db');

const searchUsers = async (req, res) => {
  const { query } = req.query;
  const myId = req.user.id; 

  if (!query) return res.status(400).json({ error: 'Falta el parámetro de búsqueda' });

  try {
    const result = await db.query(
      `SELECT id, username, reliability_score, global_elo 
       FROM users 
       WHERE username ILIKE $1 AND id != $2 
       LIMIT 10;`,
      [`%${query}%`, myId]
    );

    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Error buscando usuarios:', error);
    res.status(500).json({ error: 'Error al buscar usuarios.' });
  }
};

const sendFriendRequest = async (req, res) => {
  const { friend_id } = req.body;
  const myId = req.user.id;

  try {
    const checkQuery = `
      SELECT * FROM friends 
      WHERE (user_id_1 = $1 AND user_id_2 = $2) 
         OR (user_id_1 = $2 AND user_id_2 = $1)
    `;
    const existing = await db.query(checkQuery, [myId, friend_id]);

    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Ya hay una solicitud pendiente o ya son amigos.' });
    }

    await db.query(
      `INSERT INTO friends (user_id_1, user_id_2, status) VALUES ($1, $2, 'Pending')`,
      [myId, friend_id]
    );

    res.status(200).json({ message: 'Solicitud de amistad enviada.' });

  } catch (error) {
    console.error('Error agregando amigo:', error);
    res.status(500).json({ error: 'Error al enviar la solicitud.' });
  }
};

const getMyFriendsAndRequests = async (req, res) => {
  const myId = req.user.id;

  try {
    // Buscar amigos (status = 'Accepted') o solicitudes que ME ENVIARON (status = 'Pending' y yo soy user_id_2)
    const query = `
      SELECT 
        f.status,
        u.id as user_id, 
        u.username, 
        u.reliability_score, 
        u.global_elo
      FROM friends f
      JOIN users u ON 
        (f.user_id_1 = u.id AND f.user_id_2 = $1) -- Si yo soy el receptor
        OR 
        (f.user_id_2 = u.id AND f.user_id_1 = $1 AND f.status = 'Accepted') -- Si yo soy el emisor y ya aceptó
    `;

    const result = await db.query(query, [myId]);

    // Separar en dos listas para facilitar el Frontend
    const pendingRequests = result.rows.filter(r => r.status === 'Pending');
    const acceptedFriends = result.rows.filter(r => r.status === 'Accepted');

    res.status(200).json({ pendingRequests, acceptedFriends });

  } catch (error) {
    console.error('Error obteniendo amigos:', error);
    res.status(500).json({ error: 'Error al cargar tu lista de amigos.' });
  }
};

// ACEPTAR SOLICITUD DE AMISTAD
const acceptFriendRequest = async (req, res) => {
  const { friend_id } = req.body;
  const myId = req.user.id;

  try {
    // Actualizamos el estado a 'Accepted' donde yo soy el receptor (user_id_2)
    const result = await db.query(
      `UPDATE friends 
       SET status = 'Accepted' 
       WHERE user_id_1 = $1 AND user_id_2 = $2 AND status = 'Pending' 
       RETURNING *`,
      [friend_id, myId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Solicitud no encontrada o ya aceptada.' });
    }

    res.status(200).json({ message: '¡Solicitud aceptada! Ahora son amigos.' });

  } catch (error) {
    console.error('Error aceptando solicitud:', error);
    res.status(500).json({ error: 'Error al aceptar la solicitud.' });
  }
};

// ELIMINAR UN AMIGO
const removeFriend = async (req, res) => {
  const { friend_id } = req.params;
  const myId = req.user.id;

  try {
    const result = await db.query(
      `DELETE FROM friends 
       WHERE (user_id_1 = $1 AND user_id_2 = $2) 
          OR (user_id_1 = $2 AND user_id_2 = $1)`,
      [myId, friend_id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'No se encontró la amistad.' });
    }

    res.status(200).json({ message: 'Amigo eliminado correctamente.' });
  } catch (error) {
    console.error('Error eliminando amigo:', error);
    res.status(500).json({ error: 'Error al eliminar al amigo.' });
  }
};

module.exports = { searchUsers, sendFriendRequest, getMyFriendsAndRequests, acceptFriendRequest, removeFriend };
