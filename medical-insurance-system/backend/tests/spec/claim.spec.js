const express = require('express');
const { createSession } = require('../../middleware/authMiddleware');
const mongoose = require('mongoose');
const { readdir, unlink } = require('node:fs/promises');
const path = require('node:path');
const claimRoutes = require('../../routes/claimRoutes');
const { getProfile } = require('../../controllers/authController');
const Application = require('../../models/Application');
const Claim = require('../../models/Claim');
const User = require('../../models/User');

describe('Claim ownership', () => {
  const userId = new mongoose.Types.ObjectId().toString();
  const applicationId = new mongoose.Types.ObjectId().toString();
  const uploads = path.resolve(__dirname, '../../uploads/claims');
  let server;
  let baseUrl;
  let previousSecret;

  beforeAll(async () => {
    const app = express();
    app.use('/api/claims', claimRoutes);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    baseUrl = 'http://127.0.0.1:' + server.address().port;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    const user = Promise.resolve({ _id: userId, role: 'customer' });
    const userQuery = Object.assign(user, { select: () => user });
    spyOn(User, 'findById').and.returnValue(userQuery);
    previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const uploadClaim = () => {
    const body = new FormData();
    body.set('applicationId', applicationId);
    body.set('amount', '100');
    body.set('bill', new Blob(['bill']), 'test-bill.pdf');
    const { token } = createSession({ _id: userId, role: 'customer' });
    return fetch(baseUrl + '/api/claims/file', { method: 'POST', body, headers: { Authorization: 'Bearer ' + token } });
  };

  it('denies a claim on an application the customer does not own and removes the staged upload', async () => {
    const originalFiles = await readdir(uploads);
    spyOn(Application, 'exists').and.resolveTo(null);
    spyOn(Claim.prototype, 'save').and.resolveTo();

    const response = await uploadClaim();
    await response.json();

    expect(response.status).toBe(404);
    expect(Application.exists).toHaveBeenCalledWith({ _id: { $eq: applicationId }, user: userId });
    expect(Claim.prototype.save).not.toHaveBeenCalled();
    expect(await readdir(uploads)).toEqual(originalFiles);
  });

  it('allows a claim on an application the customer owns', async () => {
    let savedClaim;
    spyOn(Application, 'exists').and.resolveTo({ _id: applicationId });
    spyOn(Claim.prototype, 'save').and.callFake(async function saveClaim() {
      savedClaim = this;
    });

    try {
      const response = await uploadClaim();
      await response.json();
      expect(response.status).toBe(201);
      expect(savedClaim.user.toString()).toBe(userId);
      expect(savedClaim.policy.toString()).toBe(applicationId);
    } finally {
      if (savedClaim) await unlink(path.join(uploads, path.basename(savedClaim.documents[0])));
    }
  });

  it('applies ownership and a field allowlist when populating legacy claim references', async () => {
    const applications = jasmine.createSpyObj('applications', ['populate', 'sort']);
    applications.populate.and.returnValue(applications);
    applications.sort.and.resolveTo([]);
    spyOn(Application, 'find').and.returnValue(applications);
    const claims = jasmine.createSpyObj('claims', ['populate', 'sort']);
    claims.populate.and.returnValue(claims);
    claims.sort.and.resolveTo([{ policy: null }]);
    spyOn(Claim, 'find').and.returnValue(claims);
    const res = jasmine.createSpyObj('response', ['json']);

    await getProfile({ user: { id: userId } }, res);

    expect(Claim.find).toHaveBeenCalledWith({ user: userId });
    expect(claims.populate).toHaveBeenCalledWith({
      path: 'policy', match: { user: userId }, select: 'plan status paymentStatus',
    });
    expect(res.json).toHaveBeenCalledWith(jasmine.objectContaining({ claims: [{ policy: null }] }));
  });
});
