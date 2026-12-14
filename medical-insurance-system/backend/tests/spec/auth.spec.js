const User = require('../../models/User');
const { createSession, protect } = require('../../middleware/authMiddleware');
const requireRole = require('../../middleware/roleMiddleware');

const createResponse = () => ({
  status: jasmine.createSpy('status').and.callFake(function returnResponse() {
    return this;
  }),
  json: jasmine.createSpy('json'),
});

describe('Mirai session authorization', () => {
  let previousSecret;

  beforeEach(() => {
    previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-signing-key';
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  it('uses the application role and holds back unreviewed legacy admin grants', async () => {
    const user = { _id: 'user-id', role: 'admin', oidcSubject: 'legacy-subject' };
    const { token, user: sessionUser } = createSession(user);
    spyOn(User, 'findById').and.resolveTo(user);
    const request = { header: () => 'Bearer ' + token };
    const next = jasmine.createSpy('next');

    await protect(request, createResponse(), next);

    expect(sessionUser.role).toBe('customer');
    expect(request.user.role).toBe('customer');
    expect(next).toHaveBeenCalled();
  });

  it('preserves local admin access, including reviewed legacy grants', () => {
    expect(createSession({ _id: 'local-admin', role: 'admin' }).user.role).toBe('admin');
    expect(createSession({
      _id: 'legacy-admin', role: 'admin', oidcSubject: 'legacy-subject', legacyKeycloakAdminReviewed: true,
    }).user.role).toBe('admin');
  });

  it('rejects upstream bearer tokens at API endpoints', async () => {
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ sub: 'provider-subject' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const response = createResponse();
    const next = jasmine.createSpy('next');

    await protect({ header: () => 'Bearer ' + token }, response, next);

    expect(response.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a request without a Bearer access token', async () => {
    const response = createResponse();
    const request = { header: () => undefined };
    const next = jasmine.createSpy('next');

    await protect(request, response, next);

    expect(response.status).toHaveBeenCalledWith(401);
    expect(response.json).toHaveBeenCalledWith({
      msg: 'Authentication token is required.',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('allows only the role required by a route', () => {
    const response = createResponse();
    const next = jasmine.createSpy('next');
    const middleware = requireRole('admin');

    middleware({ user: { role: 'customer' } }, response, next);

    expect(response.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });
});
