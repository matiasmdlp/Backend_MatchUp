const db = require('../config/db');

// CREAR UN EQUIPO NUEVO
const createTeam = async (req, res) => {
  const { name, sport_format_id } = req.body;
  const captain_id = req.user.id; // El creador automáticamente es el capitán

  try {
    if (!name || !sport_format_id) {
      return res.status(400).json({ error: 'Faltan datos para crear el equipo' });
    }

    // 1. Insertar el equipo (Comienza con ELO 1200 por defecto)
    const teamResult = await db.query(
      'INSERT INTO teams (name, captain_id, sport_format_id) VALUES ($1, $2, $3) RETURNING id, name',
      [name, captain_id, sport_format_id]
    );

    const newTeamId = teamResult.rows[0].id;

    // 2. Añadir al creador como miembro y capitán en la tabla team_members
    await db.query(
      'INSERT INTO team_members (team_id, user_id, is_captain) VALUES ($1, $2, $3)',
      [newTeamId, captain_id, true]
    );

    res.status(201).json({
      message: '¡Equipo creado exitosamente!',
      team: teamResult.rows[0]
    });

  } catch (error) {
    console.error('Error creando equipo:', error);
    res.status(500).json({ error: 'Error interno al crear el equipo.' });
  }
};

// OBTENER MIS EQUIPOS
const getMyTeams = async (req, res) => {
  const userId = req.user.id;

  try {
    // Buscamos los equipos donde el usuario es miembro
    const query = `
      SELECT 
        t.id, 
        t.name, 
        t.elo_rating, 
        tm.is_captain,
        s.name as sport_name, 
        sf.name as format_name,
        sf.players_per_team,
        (SELECT COUNT(*) FROM team_members WHERE team_id = t.id) as current_members
      FROM teams t
      JOIN team_members tm ON t.id = tm.team_id
      JOIN sport_formats sf ON t.sport_format_id = sf.id
      JOIN sports s ON sf.sport_id = s.id
      WHERE tm.user_id = $1
      ORDER BY t.created_at DESC;
    `;

    const result = await db.query(query, [userId]);
    res.status(200).json(result.rows);

  } catch (error) {
    console.error('Error obteniendo equipos:', error);
    res.status(500).json({ error: 'Error al cargar tus equipos.' });
  }
};

// OBTENER DETALLES DEL EQUIPO (Miembros actuales)
const getTeamDetails = async (req, res) => {
  const { teamId } = req.params;

  try {
    const query = `
      SELECT 
        u.id as user_id, 
        u.username, 
        u.reliability_score, 
        tm.is_captain 
      FROM team_members tm
      JOIN users u ON tm.user_id = u.id
      WHERE tm.team_id = $1
      ORDER BY tm.is_captain DESC, u.username ASC;
    `;
    const result = await db.query(query, [teamId]);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Error cargando miembros del equipo:', error);
    res.status(500).json({ error: 'Error al cargar el equipo.' });
  }
};

// OBTENER AMIGOS ELEGIBLES PARA INVITAR AL EQUIPO
const getEligibleFriends = async (req, res) => {
  const myId = req.user.id;
  const { teamId } = req.params;

  try {
    // Busca mis amigos (status Accepted) que NO estén ya en este team_id
    const query = `
      SELECT u.id as user_id, u.username, u.reliability_score 
      FROM friends f
      JOIN users u ON 
        (f.user_id_1 = u.id AND f.user_id_2 = $1) OR 
        (f.user_id_2 = u.id AND f.user_id_1 = $1)
      WHERE f.status = 'Accepted' 
      AND u.id NOT IN (
        SELECT user_id FROM team_members WHERE team_id = $2
      );
    `;
    const result = await db.query(query, [myId, teamId]);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Error buscando amigos elegibles:', error);
    res.status(500).json({ error: 'Error al cargar amigos elegibles.' });
  }
};

// AÑADIR UN AMIGO AL EQUIPO
const addMemberToTeam = async (req, res) => {
  const { teamId } = req.params;
  const { friend_id } = req.body;
  const myId = req.user.id;

  try {
    // 1. Verificar si yo soy el capitán de ese equipo (Solo el capitán puede meter gente)
    const checkCaptain = await db.query(
      'SELECT is_captain FROM team_members WHERE team_id = $1 AND user_id = $2', 
      [teamId, myId]
    );

    if (checkCaptain.rows.length === 0 || !checkCaptain.rows[0].is_captain) {
      return res.status(403).json({ error: 'Solo el capitán puede añadir jugadores.' });
    }

    // 2. Insertar al amigo en el equipo
    await db.query(
      'INSERT INTO team_members (team_id, user_id, is_captain) VALUES ($1, $2, false)',
      [teamId, friend_id]
    );

    res.status(200).json({ message: 'Jugador añadido al equipo exitosamente.' });
  } catch (error) {
    console.error('Error añadiendo jugador:', error);
    res.status(500).json({ error: 'Error al añadir al jugador. Quizás ya está en el equipo.' });
  }
};

const removeMemberFromTeam = async (req, res) => {
  const { teamId, userIdToRemove } = req.params;
  const myId = req.user.id;

  try {
    // 1. Verificar si yo soy el que se quiere salir, o si soy el capitán expulsando a otro
    const myRole = await db.query('SELECT is_captain FROM team_members WHERE team_id = $1 AND user_id = $2', [teamId, myId]);
    
    if (myRole.rows.length === 0) {
      return res.status(403).json({ error: 'No perteneces a este equipo.' });
    }

    const isMe = (myId === parseInt(userIdToRemove));
    const isCaptain = myRole.rows[0].is_captain;

    if (!isMe && !isCaptain) {
      return res.status(403).json({ error: 'Solo el capitán puede expulsar jugadores.' });
    }

    // 2. Si el capitán intenta salirse, debe nombrar a otro o borrar el equipo (Por ahora bloqueamos que el cap se salga)
    if (isMe && isCaptain) {
      return res.status(400).json({ error: 'Eres el capitán. No puedes abandonar el equipo, debes disolverlo o nombrar a otro capitán (Próximamente).' });
    }

    // 3. Eliminar al jugador
    await db.query('DELETE FROM team_members WHERE team_id = $1 AND user_id = $2', [teamId, userIdToRemove]);

    res.status(200).json({ message: isMe ? 'Has abandonado el equipo.' : 'Jugador expulsado del equipo.' });
  } catch (error) {
    console.error('Error gestionando plantilla:', error);
    res.status(500).json({ error: 'Error al modificar la plantilla.' });
  }
};

// ELIMINAR/DISOLVER UN EQUIPO
const deleteTeam = async (req, res) => {
  const { teamId } = req.params;
  const myId = req.user.id;

  try {
    // 1. Verificar si soy el capitán de este equipo
    const checkCaptain = await db.query(
      'SELECT is_captain FROM team_members WHERE team_id = $1 AND user_id = $2',
      [teamId, myId]
    );

    if (checkCaptain.rows.length === 0 || !checkCaptain.rows[0].is_captain) {
      return res.status(403).json({ error: 'Solo el capitán puede disolver el equipo.' });
    }

    // 2. Eliminar el equipo (Al tener ON DELETE CASCADE en la BD, se borrarán los miembros automáticamente, pero por si acaso lo hacemos manual si no lo configuramos así)
    await db.query('DELETE FROM team_members WHERE team_id = $1', [teamId]);
    await db.query('DELETE FROM teams WHERE id = $1', [teamId]);

    res.status(200).json({ message: 'Equipo disuelto exitosamente.' });
  } catch (error) {
    console.error('Error disolviendo equipo:', error);
    res.status(500).json({ error: 'Error al intentar disolver el equipo.' });
  }
};

// EXPORTARLA JUNTO A LAS DEMÁS:
module.exports = { createTeam, getMyTeams, getTeamDetails, getEligibleFriends, addMemberToTeam, removeMemberFromTeam, deleteTeam };
