const express = require('express');
const router = express.Router();
const { searchUsers, sendFriendRequest, getMyFriendsAndRequests, acceptFriendRequest, removeFriend } = require('../controllers/friendController');
const { protect } = require('../middleware/authMiddleware');

router.get('/search', protect, searchUsers);
router.post('/request', protect, sendFriendRequest);
router.get('/', protect, getMyFriendsAndRequests); 
router.put('/accept', protect, acceptFriendRequest);
router.delete('/:friend_id', protect, removeFriend);

module.exports = router;