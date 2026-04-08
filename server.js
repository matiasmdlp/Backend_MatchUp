const express = require('express');
const cors = require('cors');
require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const db = require('./config/db'); 

const app = express();

// 2. CREAMOS EL SERVIDOR HTTP Y LO ENLAZAMOS CON SOCKET.IO
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*', 
    methods: ['GET', 'POST']
  }
});

// Middlewares
app.use(cors({
  origin: ['http://localhost:3000', "https://*.tunnelmole.net", '*'], // Permitimos tu web local y cualquier app móvil
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true
}));
app.use(express.json());



// Importar rutas
const authRoutes = require('./routes/authRoutes');
const sportRoutes = require('./routes/sportRoutes');
const matchRoutes = require('./routes/matchRoutes');
const teamRoutes = require('./routes/teamRoutes');
const friendRoutes = require('./routes/friendRoutes');

// Usar rutas
app.use('/api/auth', authRoutes);
app.use('/api/sports', sportRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/friends', friendRoutes);

// 3. LÓGICA DE SOCKET.IO

io.on('connection', (socket) => {

  socket.on('join_match_room', async (matchId) => {
    socket.join(`match_${matchId}`);

    try {
      const history = await db.query(
        'SELECT id, sender_name as sender, content as text, created_at FROM match_messages WHERE match_id = $1 ORDER BY created_at ASC',
        [matchId]
      );
      socket.emit('load_message_history', history.rows);
    } catch (error) {
    }
  });

  socket.on('send_message', async (data) => {

    try {
      const savedMsg = await db.query(
        'INSERT INTO match_messages (match_id, sender_user_id, sender_name, content) VALUES ($1, $2, $3, $4) RETURNING id, created_at',
        [data.matchId, data.senderId, data.senderName, data.text]
      );

      const messageToSend = {
        id: savedMsg.rows[0].id.toString(),
        text: data.text,
        sender: data.senderName,
        created_at: savedMsg.rows[0].created_at
      };

      io.to(`match_${data.matchId}`).emit('receive_message', messageToSend);

    } catch (error) {
    }
  });

  
});

const cron = require('node-cron');


cron.schedule('*/15 * * * *', async () => {
  console.log('⏰ Ejecutando revisión automática de partidos...');
  try {
    // 1. Partidos que nadie desafió y ya pasaron -> CANCELADOS
    await db.query(`
      UPDATE matches 
      SET status = 'CANCELLED' 
      WHERE status = 'WAITING_CHALLENGER' 
      AND time_start_window < CURRENT_TIMESTAMP
    `);

    // 2. Partidos Confirmados que ya pasaron -> ESPERANDO RESULTADO
    // Damos 2 horas de margen (asumiendo que el partido dura eso) antes de pedir resultados
    await db.query(`
      UPDATE matches 
      SET status = 'PENDING_RESULT' 
      WHERE status = 'CONFIRMED' 
      AND time_start_window + INTERVAL '2 hours' < CURRENT_TIMESTAMP
    `);
    
    console.log('✅ Revisión de partidos completada.');
  } catch (error) {
    console.error('❌ Error en el Cron Job:', error);
  }
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor + Socket.io corriendo en el puerto ${PORT}`);
});

