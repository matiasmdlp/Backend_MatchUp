const db = require('../config/db');

// CREAR UN PARTIDO (Ajustado para recibir equipos y fechas exactas)
const createMatch = async (req, res) => {
  const { 
    sport_format_id, 
    creator_team_id, // NUEVO: ID del equipo creador
    time_start_window, 
    time_end_window, 
    latitude, 
    longitude, 
    mobility_radius_km 
  } = req.body;

  console.log(`\n🚩 [BACKEND] Hora recibida del Frontend: ${time_start_window}`);  

  try {
    if (!sport_format_id || !time_start_window || !latitude || !longitude) {
      return res.status(400).json({ error: 'Faltan datos obligatorios para crear el partido.' });
    }

    // Si envía un equipo, el tipo es TEAM, sino es USER
    const creator_type = creator_team_id ? 'TEAM' : 'USER';

    const query = `
      INSERT INTO matches (
        sport_format_id, 
        creator_type, 
        creator_user_id, 
        creator_team_id,
        time_start_window, 
        time_end_window, 
        location, 
        mobility_radius_km
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, ST_SetSRID(ST_MakePoint($7, $8), 4326), $9) 
      RETURNING id, status, time_start_window;
    `;

    const values = [
      sport_format_id,
      creator_type,
      req.user.id, 
      creator_team_id || null, // Guardamos el ID del equipo si existe
      time_start_window,
      time_end_window,
      longitude, 
      latitude,
      mobility_radius_km || 5
    ];

    const newMatch = await db.query(query, values);

    console.log(`🚩 [BACKEND] Hora guardada y devuelta por PostgreSQL:`, newMatch.rows[0].time_start_window);

    res.status(201).json({ message: '¡Partido creado exitosamente!', match: newMatch.rows[0] });

  } catch (error) {
    console.error('Error creando partido:', error);
    res.status(500).json({ error: 'Error interno al crear el partido.' });
  }
};

// OBTENER DETALLES DEL LOBBY (Ajustado para Coordenadas y Nombres de Equipos)
const getMatchDetails = async (req, res) => {
  const { matchId } = req.params;
  const myId = req.user.id; 

  try {
    const query = `
      SELECT 
        TO_CHAR(m.time_start_window, 'YYYY-MM-DD"T"HH24:MI') as time_start_window, 
        ST_Y(m.location::geometry) as latitude, ST_X(m.location::geometry) as longitude,
        s.name as sport_name, s.type as sport_type, 
        sf.name as format_name, sf.id as format_id, sf.players_per_team,
        m.creator_user_id, m.challenger_user_id,
        m.creator_team_id, m.challenger_team_id,
        m.creator_reported_winner, m.challenger_reported_winner,
        COALESCE(creator_team.name, creator_user.username) as creator_name,
        COALESCE(challenger_team.name, challenger_user.username) as challenger_name,
        
        -- ¿SOY YO EL CREADOR? (Como usuario directo o porque mi equipo creador tiene mi ID en team_members)
        (m.creator_user_id = $2 OR EXISTS (
          SELECT 1 FROM team_members tm WHERE tm.team_id = m.creator_team_id AND tm.user_id = $2
        )) as is_me_creator,

        -- ¿SOY YO EL RETADOR? (Como usuario directo o porque mi equipo retador tiene mi ID)
        (m.challenger_user_id = $2 OR EXISTS (
          SELECT 1 FROM team_members tm WHERE tm.team_id = m.challenger_team_id AND tm.user_id = $2
        )) as is_me_challenger

      FROM matches m
      JOIN sport_formats sf ON m.sport_format_id = sf.id
      JOIN sports s ON sf.sport_id = s.id
      LEFT JOIN users creator_user ON m.creator_user_id = creator_user.id
      LEFT JOIN users challenger_user ON m.challenger_user_id = challenger_user.id
      LEFT JOIN teams creator_team ON m.creator_team_id = creator_team.id
      LEFT JOIN teams challenger_team ON m.challenger_team_id = challenger_team.id
      WHERE m.id = $1;
    `;
    const result = await db.query(query, [matchId, myId]);

    if (result.rows.length === 0) return res.status(404).json({ error: 'Partido no encontrado.' });
    res.status(200).json(result.rows[0]);
  } catch (error) {
    console.error('Error cargando lobby:', error);
    res.status(500).json({ error: 'Error al cargar los detalles.' });
  }
};

// OBTENER TODOS LOS PARTIDOS DISPONIBLES (Corregido: Solo futuros y con IDs de deporte)
const getMatches = async (req, res) => {
  const myId = req.user.id;

  try {
    const query = `
      SELECT 
        m.id, 
        m.status, 
        TO_CHAR(m.time_start_window, 'YYYY-MM-DD"T"HH24:MI') as time_start_window, 
        ST_Y(m.location::geometry) as latitude, 
        ST_X(m.location::geometry) as longitude,
        s.id as sport_id, s.name as sport_name,
        sf.id as format_id, sf.name as format_name, sf.players_per_team,
        (m.creator_user_id = $1) as is_mine 
      FROM matches m
      JOIN sport_formats sf ON m.sport_format_id = sf.id
      JOIN sports s ON sf.sport_id = s.id
      WHERE m.status = 'WAITING_CHALLENGER'
      AND m.time_start_window > CURRENT_TIMESTAMP -- ⏳ MAGIA: Solo trae partidos del futuro
      ORDER BY m.time_start_window ASC;
    `;

    const result = await db.query(query, [myId]); 
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Error obteniendo partidos:', error);
    res.status(500).json({ error: 'Error del servidor al cargar los partidos en el mapa.' });
  }
};

// CANCELAR UN PARTIDO CREADO POR MÍ
const cancelMatch = async (req, res) => {
  const { matchId } = req.params;
  const myId = req.user.id;

  try {
    const match = await db.query(
      'SELECT creator_user_id, status FROM matches WHERE id = $1',
      [matchId]
    );

    if (match.rows.length === 0) {
      return res.status(404).json({ error: 'Partido no encontrado.' });
    }

    if (match.rows[0].creator_user_id !== myId) {
      return res.status(403).json({ error: 'Solo el creador puede cancelar este partido.' });
    }

    // 2. Cambiar el estado a CANCELLED en lugar de borrarlo de la base de datos 
    await db.query(
      "UPDATE matches SET status = 'CANCELLED' WHERE id = $1",
      [matchId]
    );

    res.status(200).json({ message: 'Partido cancelado exitosamente. Ya no aparecerá en el mapa.' });
  } catch (error) {
    console.error('Error cancelando partido:', error);
    res.status(500).json({ error: 'Error al cancelar el partido.' });
  }
};


// UNIRSE / DESAFIAR A UN PARTIDO
// UNIRSE / DESAFIAR A UN PARTIDO (Corregido para 1v1 en deportes de equipo)
const joinMatch = async (req, res) => {
  const { matchId } = req.params;
  const { team_id } = req.body; 
  const myId = req.user.id;

  try {
    // 1. Obtenemos información vital del partido, incluyendo el número de jugadores por lado
    const matchQuery = await db.query(
      `SELECT m.status, m.creator_user_id, s.type as sport_type, sf.players_per_team 
       FROM matches m 
       JOIN sport_formats sf ON m.sport_format_id = sf.id 
       JOIN sports s ON sf.sport_id = s.id 
       WHERE m.id = $1`,
      [matchId]
    );

    if (matchQuery.rows.length === 0) return res.status(404).json({ error: 'Partido no existe.' });
    
    const match = matchQuery.rows[0];

    if (match.creator_user_id === myId) return res.status(400).json({ error: 'No puedes unirte a tu propio partido.' });
    if (match.status !== 'WAITING_CHALLENGER') return res.status(400).json({ error: 'Este partido ya está lleno o cancelado.' });

    // NUEVA LÓGICA: ¿El formato exige equipo? (Más de 1 jugador por lado)
    const requiresTeam = match.players_per_team > 1;

    if (requiresTeam) {
      // --- LÓGICA DE EQUIPO ---
      if (!team_id) return res.status(400).json({ error: 'Debes seleccionar uno de tus equipos para desafiar en este formato.' });

      const isCaptain = await db.query(
        "SELECT is_captain FROM team_members WHERE team_id = $1 AND user_id = $2", 
        [team_id, myId]
      );
      if (isCaptain.rows.length === 0 || !isCaptain.rows[0].is_captain) {
        return res.status(403).json({ error: 'Solo el capitán del equipo puede lanzar el desafío.' });
      }

      await db.query(
        "UPDATE matches SET challenger_team_id = $1, status = 'CONFIRMED' WHERE id = $2",
        [team_id, matchId]
      );
      return res.status(200).json({ message: '¡Tu equipo ha desafiado al creador! Partido confirmado.' });

    } else if (match.sport_type === 'MASS_EVENT') {
      // --- LÓGICA DE EVENTO MASIVO (Running) ---
      await db.query(
        "INSERT INTO match_attendees (match_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [matchId, myId]
      );
      return res.status(200).json({ message: 'Te has unido al evento exitosamente.' });

    } else {
      // --- LÓGICA INDIVIDUAL (1v1) ---
      await db.query(
        "UPDATE matches SET challenger_user_id = $1, status = 'CONFIRMED' WHERE id = $2",
        [myId, matchId]
      );
      return res.status(200).json({ message: '¡Desafío Aceptado! El partido está confirmado.' });
    }

  } catch (error) {
    console.error('Error al unirse:', error);
    res.status(500).json({ error: 'Error procesando tu solicitud de unión.' });
  }
};

// OBTENER MIS PARTIDOS (Historial y Próximos)
// OBTENER MIS PARTIDOS (Historial y Próximos con Nombres de Rivales)
const getMyMatches = async (req, res) => {
  const myId = req.user.id;

  try {
    const query = `
      SELECT DISTINCT
        m.id, 
        m.status, 
        -- Pedimos la fecha original SOLO para que el ORDER BY funcione
        m.time_start_window as original_date,
        -- Y pedimos la fecha modificada para el frontend
        TO_CHAR(m.time_start_window, 'YYYY-MM-DD"T"HH24:MI') as time_start_window, 
        s.name as sport_name, 
        sf.name as format_name,
        
        (m.creator_user_id = $1 OR EXISTS (
          SELECT 1 FROM team_members tm WHERE tm.team_id = m.creator_team_id AND tm.user_id = $1
        )) as is_creator,

        COALESCE(creator_team.name, creator_user.username) as creator_name,
        COALESCE(challenger_team.name, challenger_user.username) as challenger_name

      FROM matches m
      JOIN sport_formats sf ON m.sport_format_id = sf.id
      JOIN sports s ON sf.sport_id = s.id
      
      LEFT JOIN users creator_user ON m.creator_user_id = creator_user.id
      LEFT JOIN teams creator_team ON m.creator_team_id = creator_team.id
      
      LEFT JOIN users challenger_user ON m.challenger_user_id = challenger_user.id
      LEFT JOIN teams challenger_team ON m.challenger_team_id = challenger_team.id
      
      LEFT JOIN team_members tm_creator ON m.creator_team_id = tm_creator.team_id AND tm_creator.user_id = $1
      LEFT JOIN team_members tm_challenger ON m.challenger_team_id = tm_challenger.team_id AND tm_challenger.user_id = $1
      LEFT JOIN match_attendees ma ON m.id = ma.match_id AND ma.user_id = $1
      
      WHERE 
        m.creator_user_id = $1 OR 
        m.challenger_user_id = $1 OR 
        tm_creator.user_id IS NOT NULL OR 
        tm_challenger.user_id IS NOT NULL OR
        ma.user_id IS NOT NULL
        
      -- AHORA SÍ ORDENAMOS POR LA FECHA CRUDA ORIGINAL
      ORDER BY m.time_start_window ASC;
    `;

    const result = await db.query(query, [myId]);

    // Separamos en Próximos/Activos e Historial
    const upcoming = result.rows.filter(m => 
      m.status === 'CONFIRMED' || 
      m.status === 'WAITING_CHALLENGER' || 
      m.status === 'PENDING_RESULT'
    );
    const history = result.rows.filter(m => m.status === 'FINISHED' || m.status === 'CANCELLED');

    res.status(200).json({ upcoming, history });
  } catch (error) {
    console.error('Error cargando mis partidos:', error);
    res.status(500).json({ error: 'Error al cargar tu historial de partidos.' });
  }
};

const reportResult = async (req, res) => {
  const { matchId } = req.params;
  const { reported_winner, rival_attended } = req.body; // winner = 'CREATOR', 'CHALLENGER', 'DRAW'
  const myId = req.user.id;

  try {
    const matchQuery = await db.query(
      `SELECT status, creator_user_id, challenger_user_id, creator_reported_winner, challenger_reported_winner, sport_format_id, creator_team_id, challenger_team_id
       FROM matches WHERE id = $1`, [matchId]
    );

    if (matchQuery.rows.length === 0) return res.status(404).json({ error: 'Partido no encontrado.' });
    
    const match = matchQuery.rows[0];
    if (match.status !== 'PENDING_RESULT') return res.status(400).json({ error: 'El partido no está esperando resultados aún.' });

    let isCreator = false;
    let isChallenger = false;

    if (match.creator_user_id === myId) {
      isCreator = true;
    } else if (match.creator_team_id) {
      const capQuery = await db.query('SELECT is_captain FROM team_members WHERE team_id = $1 AND user_id = $2', [match.creator_team_id, myId]);
      if (capQuery.rows.length > 0 && capQuery.rows[0].is_captain) isCreator = true;
    }

    if (match.challenger_user_id === myId) {
      isChallenger = true;
    } else if (match.challenger_team_id) {
      const capQuery = await db.query('SELECT is_captain FROM team_members WHERE team_id = $1 AND user_id = $2', [match.challenger_team_id, myId]);
      if (capQuery.rows.length > 0 && capQuery.rows[0].is_captain) isChallenger = true;
    }

    if (!isCreator && !isChallenger) return res.status(403).json({ error: 'No tienes permiso para reportar este partido.' });

    if (isCreator) {
      await db.query(
        `UPDATE matches SET creator_reported_winner = $1, creator_reported_attendance = $2 WHERE id = $3`,
        [reported_winner, rival_attended, matchId]
      );
      match.creator_reported_winner = reported_winner; // Actualizamos variable local para el paso 2
    } else {
      await db.query(
        `UPDATE matches SET challenger_reported_winner = $1, challenger_reported_attendance = $2 WHERE id = $3`,
        [reported_winner, rival_attended, matchId]
      );
      match.challenger_reported_winner = reported_winner;
    }

    if (match.creator_reported_winner && match.challenger_reported_winner) {
      if (match.creator_reported_winner === match.challenger_reported_winner) {
        
        await db.query(`UPDATE matches SET status = 'FINISHED' WHERE id = $1`, [matchId]);


        const PUNTOS_GANAR = 15;
        const PUNTOS_PERDER = -10;
        
        let creatorEloChange = reported_winner === 'CREATOR' ? PUNTOS_GANAR : (reported_winner === 'CHALLENGER' ? PUNTOS_PERDER : 0);
        let challengerEloChange = reported_winner === 'CHALLENGER' ? PUNTOS_GANAR : (reported_winner === 'CREATOR' ? PUNTOS_PERDER : 0);

        if (match.creator_team_id) {
          await db.query(`UPDATE teams SET elo_rating = elo_rating + $1 WHERE id = $2`, [creatorEloChange, match.creator_team_id]);
          await db.query(`UPDATE teams SET elo_rating = elo_rating + $1 WHERE id = $2`, [challengerEloChange, match.challenger_team_id]);
        } else {
          await db.query(`UPDATE users SET global_elo = global_elo + $1 WHERE id = $2`, [creatorEloChange, match.creator_user_id]);
          await db.query(`UPDATE users SET global_elo = global_elo + $1 WHERE id = $2`, [challengerEloChange, match.challenger_user_id]);
        }

        return res.status(200).json({ message: 'Ambos coincidieron. Partido Finalizado y ELO actualizado.' });

      } else {
        return res.status(200).json({ message: 'Tu reporte se guardó, pero no coincide con el del rival. Partido en disputa.' });
      }
    }

    res.status(200).json({ message: 'Reporte guardado. Esperando que el rival envíe el suyo...' });

  } catch (error) {
    console.error('Error reportando resultado:', error);
    res.status(500).json({ error: 'Error interno al procesar el resultado.' });
  }
};

// ABANDONAR O EXPULSAR A UN RIVAL DE UN PARTIDO CONFIRMADO (Versión Robusta)
// ABANDONAR O EXPULSAR A UN RIVAL DE UN PARTIDO CONFIRMADO (Con Logs de Diagnóstico)
const leaveOrKickMatch = async (req, res) => {
  const { matchId } = req.params;
  const myId = req.user.id;

  console.log(`🟡 [BACKEND] Usuario ${myId} intenta abandonar/expulsar en el partido ${matchId}`);

  try {
    // 1. Buscamos el partido y verificamos quién es este usuario
    const query = `
      SELECT 
        m.status,
        m.creator_user_id,
        m.challenger_user_id,
        m.creator_team_id,
        m.challenger_team_id,
        -- ¿Es el creador?
        (m.creator_user_id = $2 OR EXISTS (
          SELECT 1 FROM team_members tm WHERE tm.team_id = m.creator_team_id AND tm.user_id = $2
        )) as is_me_creator,
        -- ¿Es el retador?
        (m.challenger_user_id = $2 OR EXISTS (
          SELECT 1 FROM team_members tm WHERE tm.team_id = m.challenger_team_id AND tm.user_id = $2
        )) as is_me_challenger
      FROM matches m
      WHERE m.id = $1;
    `;
    const result = await db.query(query, [matchId, myId]);

    if (result.rows.length === 0) {
      console.log(`🔴 [BACKEND] Partido ${matchId} no encontrado.`);
      return res.status(404).json({ error: 'Partido no encontrado.' });
    }
    
    const match = result.rows[0];
    console.log(`🔵 [BACKEND] Partido encontrado. Estado: ${match.status}. ¿Es Creador? ${match.is_me_creator}. ¿Es Retador? ${match.is_me_challenger}`);

    // 2. Validaciones estrictas
    if (match.status !== 'CONFIRMED') {
      console.log(`🔴 [BACKEND] El partido no está CONFIRMED.`);
      return res.status(400).json({ error: 'Solo puedes salirte de partidos confirmados que aún no se han jugado.' });
    }

    if (!match.is_me_creator && !match.is_me_challenger) {
      console.log(`🔴 [BACKEND] Usuario ${myId} no es ni creador ni retador.`);
      return res.status(403).json({ error: 'No tienes permiso para modificar este partido.' });
    }

    // 3. Ejecutar la acción: Devolver a WAITING_CHALLENGER y borrar al retador
    await db.query(
      `UPDATE matches 
       SET status = 'WAITING_CHALLENGER', 
           challenger_user_id = NULL, 
           challenger_team_id = NULL,
           challenger_reported_winner = NULL,
           creator_reported_winner = NULL
       WHERE id = $1`,
      [matchId]
    );

    console.log(`🟢 [BACKEND] Partido devuelto a WAITING_CHALLENGER.`);

    // 4. Borramos el chat viejo para que el nuevo rival empiece de cero
    await db.query('DELETE FROM match_messages WHERE match_id = $1', [matchId]);

    res.status(200).json({ message: match.is_me_creator ? 'Rival expulsado exitosamente.' : 'Has abandonado el partido exitosamente.' });

  } catch (error) {
    console.error('🔴 [BACKEND] Error SQL al salir/expulsar:', error);
    res.status(500).json({ error: 'Error interno del servidor al procesar tu solicitud.' });
  }
};


module.exports = { createMatch, getMatches, cancelMatch, getMatchDetails, joinMatch, getMyMatches, reportResult, leaveOrKickMatch };

