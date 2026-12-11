const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('node:crypto');
const Claim = require('../models/Claim');
const { fileClaim } = require('../controllers/claimController');
const { protect } = require('../middleware/authMiddleware');
const requireRole = require('../middleware/roleMiddleware');

const uploadDir = path.resolve(__dirname, '../uploads/claims');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        cb(null, randomUUID() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120));
    }
});

const upload = multer({ storage });

router.post('/file', protect, upload.single('bill'), fileClaim);

router.get('/admin/all', protect, requireRole('admin'), async (req, res) => {
    try {
        const claims = await Claim.find()
            .populate('user', 'name')
            .populate('policy'); 
            
        console.log("Admin Claims Found:", claims.length);
        res.json(claims);
    } catch (err) {
        console.error("ADMIN FETCH ERROR:", err);
        res.status(500).json({ msg: "Error fetching claims" });
    }
});

router.put('/:id/status', protect, requireRole('admin'), async (req, res) => {
    try {
        const { status } = req.body;
        await Claim.findByIdAndUpdate(req.params.id, { status });
        res.json({ msg: "Claim status updated" });
    } catch (err) {
        res.status(500).json({ msg: "Update failed" });
    }
});

router.get('/my-claims', protect, async (req, res) => {
    try {
        const claims = await Claim.find({ user: req.user.id })
            .sort({ createdAt: -1 }); 
            
        res.json(claims);
    } catch (err) {
        console.error("MY-CLAIMS FETCH ERROR:", err);
        res.status(500).json({ msg: "Error fetching your claims" });
    }
});

module.exports = router;
