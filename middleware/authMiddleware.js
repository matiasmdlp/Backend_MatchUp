const jwt = require('jsonwebtoken');
require('dotenv').config();

const protect = (req, res, next) => {
  let token;

  // Verificamos si la petición trae la cabecera "Authorization: Bearer <token>"
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      
      // Desencriptamos el token usando la palabra secreta
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      
      // Guardamos el ID del usuario en la petición (req.user) para usarlo en el controlador
      req.user = { id: decoded.id };
      
      next(); // Pasamos al controlador
    } catch (error) {
      console.error(error);
      res.status(401).json({ error: 'No autorizado, token fallido' });
    }
  }

  if (!token) {
    res.status(401).json({ error: 'No autorizado, no hay token' });
  }
};

module.exports = { protect };