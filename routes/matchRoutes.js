const express = require('express');
const router = express.Router();
const { createMatch, getMatches, cancelMatch, getMatchDetails, joinMatch, getMyMatches, reportResult, leaveOrKickMatch} = require('../controllers/matchController');
const { protect } = require('../middleware/authMiddleware');

// Ruta protegida para crear un partido
router.post('/', protect, createMatch);
router.get('/', protect, getMatches);
router.delete('/:matchId', protect, cancelMatch);
router.get('/my-matches', protect, getMyMatches);
router.get('/:matchId', protect, getMatchDetails); 
router.post('/:matchId/join', protect, joinMatch);
router.post('/:matchId/report', protect, reportResult);
router.post('/:matchId/leave', protect, leaveOrKickMatch);

module.exports = router;