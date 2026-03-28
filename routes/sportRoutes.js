const express = require('express');
const router = express.Router();
const { getSports } = require('../controllers/sportController');

// Ruta: GET /api/sports
router.get('/', getSports);

module.exports = router;