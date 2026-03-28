const express = require('express');
const router = express.Router();
const { createTeam, getMyTeams, getTeamDetails, getEligibleFriends, addMemberToTeam, removeMemberFromTeam, deleteTeam  } = require('../controllers/teamController');const { protect } = require('../middleware/authMiddleware');

router.post('/', protect, createTeam);
router.get('/', protect, getMyTeams);
router.get('/:teamId/members', protect, getTeamDetails);
router.get('/:teamId/eligible-friends', protect, getEligibleFriends);
router.post('/:teamId/add-member', protect, addMemberToTeam);
router.delete('/:teamId/members/:userIdToRemove', protect, removeMemberFromTeam);
router.delete('/:teamId', protect, deleteTeam); 

module.exports = router;