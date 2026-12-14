const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('node:crypto');
const rateLimit = require('express-rate-limit');
const rateLimit = require('express-rate-limit');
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
const claimRoutesLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false
});
const claimRateLimiter = rateLimit({
router.post('/file', protect, claimRoutesLimiter, upload.single('bill'), fileClaim);

router.get('/admin/all', protect, requireRole('admin'), claimRoutesLimiter, async (req, res) => {
    max: 100,
    standardHeaders: true,
    legacyHeaders: false
});

router.post('/file', claimRateLimiter, protect, upload.single('bill'), fileClaim);

router.get('/admin/all', claimRateLimiter, protect, requireRole('admin'), async (req, res) => {
    try {
        const claims = await Claim.find()
            .populate('user', 'name')
            .populate('policy'); 
            
router.put('/:id/status', protect, requireRole('admin'), claimRoutesLimiter, async (req, res) => {
        res.json(claims);
    } catch (err) {
        console.error("ADMIN FETCH ERROR:", err);
        res.status(500).json({ msg: "Error fetching claims" });
    }
});

router.put('/:id/status', claimRateLimiter, protect, requireRole('admin'), async (req, res) => {
    try {
router.get('/my-claims', protect, claimRoutesLimiter, async (req, res) => {
        await Claim.findByIdAndUpdate(req.params.id, { status });
        res.json({ msg: "Claim status updated" });
    } catch (err) {
        res.status(500).json({ msg: "Update failed" });
    }
});

router.get('/my-claims', claimRateLimiter, protect, async (req, res) => {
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
