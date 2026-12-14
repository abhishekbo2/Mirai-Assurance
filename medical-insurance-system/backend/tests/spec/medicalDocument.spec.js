const express = require('express');
const { createSession } = require('../../middleware/authMiddleware');
const mongoose = require('mongoose');
const { mkdir, writeFile, unlink } = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const documentRoutes = require('../../routes/medicalDocumentRoutes');
const Application = require('../../models/Application');
const Claim = require('../../models/Claim');
const User = require('../../models/User');

describe('Medical document downloads', () => {
  const id = new mongoose.Types.ObjectId().toString();
  const owner = new mongoose.Types.ObjectId().toString();
  const other = new mongoose.Types.ObjectId().toString();
  const filename = 'download-spec-' + randomUUID() + '.pdf';
  const uploads = path.resolve(__dirname, '../../uploads');
  const directories = ['medical-clearance', 'claims'];
  let server;
  let baseUrl;
  let previousSecret;

  beforeAll(async () => {
    for (const directory of directories) {
      await mkdir(path.join(uploads, directory), { recursive: true });
      await writeFile(path.join(uploads, directory, filename), 'private-document');
    }
    const app = express();
    app.use('/api/documents', documentRoutes);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    baseUrl = 'http://127.0.0.1:' + server.address().port + '/api/documents';
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const directory of directories) await unlink(path.join(uploads, directory, filename));
  });

  beforeEach(() => {
    previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-secret';
    spyOn(User, 'findById').and.callFake(async (id) => ({ _id: id, role: id === 'admin' ? 'admin' : 'customer' }));
    spyOn(Application, 'findOne').and.callFake((filter) => ({
      select: async () => !filter.user || filter.user === owner
        ? { medicalClearanceDocument: '/uploads/medical-clearance/' + filename }
        : null,
    }));
    spyOn(Claim, 'findOne').and.callFake((filter) => ({
      select: async () => !filter.user || filter.user === owner ? { documents: ['uploads/claims/' + filename] } : null,
    }));
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const request = (route, userId) => {
    const headers = {};
    if (userId) {
      const { token } = createSession({ _id: userId, role: userId === 'admin' ? 'admin' : 'customer' });
      headers.Authorization = 'Bearer ' + token;
    }
    return fetch(baseUrl + route, { headers });
  };

  for (const [kind, route, model] of [
    ['clearance', '/applications/' + id + '/clearance', Application],
    ['claim bill', '/claims/' + id + '/bills/0', Claim],
  ]) {
    it('requires authentication for a ' + kind, async () => {
      const response = await request(route);
      expect(response.status).toBe(401);
      expect(model.findOne).not.toHaveBeenCalled();
    });

    it('denies a different customer access to a ' + kind, async () => {
      const response = await request(route, other);
      expect(response.status).toBe(404);
      expect(model.findOne).toHaveBeenCalledWith({ _id: id, user: other });
    });

    it('serves a ' + kind + ' to its owner and an admin as a private attachment', async () => {
      for (const userId of [owner, 'admin']) {
        const response = await request(route, userId);
        expect(response.status).toBe(200);
        expect(response.headers.get('content-disposition')).toMatch(/^attachment;/);
        expect(response.headers.get('cache-control')).toContain('no-store');
        expect(response.headers.get('x-content-type-options')).toBe('nosniff');
        expect(await response.text()).toBe('private-document');
      }
      expect(model.findOne).toHaveBeenCalledWith({ _id: id, user: owner });
      expect(model.findOne).toHaveBeenCalledWith({ _id: id });
    });
  }

  it('rejects a stored reference outside the expected upload directory', async () => {
    Claim.findOne.and.returnValue({
      select: async () => ({ documents: ['uploads/claims/../medical-clearance/' + filename] }),
    });
    expect((await request('/claims/' + id + '/bills/0', owner)).status).toBe(404);
  });
});
