const db = require('../config/db');

const getSports = async (req, res) => {
  try {
    const query = `
      SELECT 
        s.id, 
        s.name, 
        s.type, 
        s.icon_url,
        json_agg(
          json_build_object(
            'id', sf.id, 
            'name', sf.name, 
            'players_per_team', sf.players_per_team, 
            'max_total_players', sf.max_total_players
          )
        ) as formats
      FROM sports s
      JOIN sport_formats sf ON s.id = sf.sport_id
      GROUP BY s.id
      ORDER BY s.name ASC;
    `;
    
    const result = await db.query(query);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Error obteniendo deportes:', error);
    res.status(500).json({ error: 'Error del servidor al obtener deportes' });
  }
};

module.exports = { getSports };