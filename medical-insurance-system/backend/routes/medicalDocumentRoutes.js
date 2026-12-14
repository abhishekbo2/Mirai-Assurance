const express = require('express');
const mongoose = require('mongoose');
const path = require('node:path');
const rateLimit = require('express-rate-limit');
const Application = require('../models/Application');
const Claim = require('../models/Claim');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();
const uploadsRoot = path.resolve(__dirname, '../uploads');

function downloadDocument(res, next, storedPath, directory) {
  const prefix = 'uploads/' + directory + '/';
  const relative = typeof storedPath === 'string'
    ? storedPath.replaceAll('\\', '/').replace(/^\//, '')
    : '';
  const filename = relative.slice(prefix.length);
  if (!relative.startsWith(prefix) || !filename || /^(?:\.|\.\.)$|[/:\x00-\x1f\x7f]/.test(filename)) {
    return res.status(404).json({ msg: 'Document not found.' });
  }

  res.download(filename, filename, {
    root: path.join(uploadsRoot, directory),
    dotfiles: 'deny',
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    },
  }, (error) => {
    if (error && res.headersSent) return next(error);
    if (error?.status === 404 || error?.status === 403) {
      return res.status(404).json({ msg: 'Document not found.' });
    }
    if (error) next(error);
  });
}

function documentRoute(Model, select, directory, getStoredPath) {
  return async (req, res, next) => {
    try {
      if (!mongoose.isObjectIdOrHexString(req.params.id)) {
        return res.status(404).json({ msg: 'Document not found.' });
      }

      const filter = { _id: req.params.id };
      if (req.user.role !== 'admin') filter.user = req.user.id;
      const record = await Model.findOne(filter).select(select);
      return downloadDocument(res, next, record && getStoredPath(record, req.params), directory);
    } catch (error) {
      return next(error);
    }
  };
}

const documentDownloadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(documentDownloadLimiter);
router.use(protect);
router.get('/applications/:id/clearance', documentRoute(
  Application, 'medicalClearanceDocument', 'medical-clearance', (application) => application.medicalClearanceDocument,
));
router.get('/claims/:id/bills/:index', documentRoute(
  Claim, 'documents', 'claims', (claim, { index }) => /^\d+$/.test(index) ? claim.documents[Number(index)] : null,
));

module.exports = router;
