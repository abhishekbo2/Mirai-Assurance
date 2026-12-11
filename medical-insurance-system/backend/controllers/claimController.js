const { unlink } = require('node:fs/promises');
const { resolve, relative } = require('node:path');
const mongoose = require('mongoose');
const Application = require('../models/Application');
const Claim = require('../models/Claim');
const Hospital = require('../models/Hospital');

exports.fileClaim = async (req, res) => {
  const rejectClaim = async (status, msg) => {
    if (req.file) {
      const claimsUploadRoot = resolve('uploads/claims');
      const candidatePath = resolve(req.file.path);
      const rel = relative(claimsUploadRoot, candidatePath);
      if (rel && !rel.startsWith('..') && !rel.startsWith('/') && !rel.startsWith('\\')) {
        await unlink(candidatePath).catch((error) => {
          if (error.code !== 'ENOENT') console.error('Claim upload cleanup failed:', error.code);
        });
      } else {
        console.error('Claim upload cleanup blocked: invalid file path');
      }
    }
    return res.status(status).json({ msg });
  };

  try {
    const { applicationId, amount, type, hospitalId } = req.body;
    if (!req.file) return res.status(400).json({ msg: 'Please upload a bill' });

    const application = mongoose.isObjectIdOrHexString(applicationId)
      && await Application.exists({ _id: { $eq: applicationId }, user: req.user.id });
    if (!application) return rejectClaim(404, 'Application not found.');

    let hospital;
    if (hospitalId) {
      if (!mongoose.isObjectIdOrHexString(hospitalId)) {
        return rejectClaim(400, 'A valid hospital is required.');
      }
      hospital = await Hospital.findOne({ _id: { $eq: hospitalId }, isActive: { $ne: false } });
      if (!hospital) return rejectClaim(403, 'This hospital is no longer available.');
    }

    const claim = new Claim({
      user: req.user.id,
      policy: application._id,
      type: type || 'Cashless',
      amount: Number(amount),
      documents: ['uploads/claims/' + req.file.filename],
      status: 'Pending',
      ...(hospital ? { hospital: hospital._id } : {}),
    });
    await claim.save();
    return res.status(201).json({ msg: 'Claim filed successfully' });
  } catch (error) {
    console.error('Claim filing failed:', error);
    return rejectClaim(500, 'Unable to file claim.');
  }
};
