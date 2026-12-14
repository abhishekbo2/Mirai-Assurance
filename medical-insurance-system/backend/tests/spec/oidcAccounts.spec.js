const User = require('../../models/User');
const { getOrLinkUser } = require('../../services/oidcAccounts');

describe('OIDC account ownership', () => {
  const google = { field: 'googleOidcSubject' };
  const microsoft = { field: 'microsoftOidcSubject' };
  const claims = { iss: 'https://accounts.google.com', sub: 'provider-user', email: 'User@example.com', email_verified: true };

  it('creates Google customers without using provider roles', async () => {
    spyOn(User, 'findOne').and.resolveTo(null);
    spyOn(User, 'create').and.resolveTo({});
    await getOrLinkUser('google', google, { ...claims, roles: ['admin'] });
    expect(User.create).toHaveBeenCalledWith(jasmine.objectContaining({ role: 'customer', email: 'user@example.com' }));
  });

  it('does not attach a Google identity through a matching email', async () => {
    spyOn(User, 'findOne').and.resolveTo(null);
    spyOn(User, 'create').and.rejectWith(Object.assign(new Error(), { code: 11000 }));
    spyOn(User, 'findOneAndUpdate');
    await expectAsync(getOrLinkUser('google', google, claims))
      .toBeRejectedWith(jasmine.objectContaining({ oidcCode: 'link_required' }));
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('requires a verified Google email for registration', async () => {
    spyOn(User, 'findOne').and.resolveTo(null);
    spyOn(User, 'create');
    await expectAsync(getOrLinkUser('google', google, { ...claims, email_verified: false }))
      .toBeRejectedWith(jasmine.objectContaining({ oidcCode: 'email_required' }));
    expect(User.create).not.toHaveBeenCalled();
  });

  it('requires a first-time Microsoft identity to prove access to a local account', async () => {
    spyOn(User, 'findOne').and.resolveTo(null);
    spyOn(User, 'create');
    await expectAsync(getOrLinkUser('microsoft', microsoft, claims))
      .toBeRejectedWith(jasmine.objectContaining({ oidcCode: 'link_required' }));
    expect(User.create).not.toHaveBeenCalled();
  });

  it('links the authenticated local account by user ID and fixed provider identity', async () => {
    spyOn(User, 'findOne').and.resolveTo(null);
    spyOn(User, 'findOneAndUpdate').and.resolveTo({ _id: 'local-user' });
    await getOrLinkUser('microsoft', microsoft, claims, 'local-user');
    expect(User.findOneAndUpdate).toHaveBeenCalledWith({
      _id: 'local-user', password: { $type: 'string' }, microsoftOidcSubject: { $exists: false },
    }, {
      $set: { authProvider: 'hybrid', microsoftOidcSubject: JSON.stringify([claims.iss, claims.sub]) },
    }, { new: true });
  });

  it('does not move a provider identity already attached to another Mirai account', async () => {
    spyOn(User, 'findOne').and.resolveTo({ _id: 'other-user' });
    spyOn(User, 'findOneAndUpdate');
    await expectAsync(getOrLinkUser('google', google, claims, 'local-user'))
      .toBeRejectedWith(jasmine.objectContaining({ oidcCode: 'identity_in_use' }));
    expect(User.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
