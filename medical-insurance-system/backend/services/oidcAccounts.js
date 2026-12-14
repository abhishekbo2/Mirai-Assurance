const User = require('../models/User');

function accountError(code) {
  return Object.assign(new Error(code), { oidcCode: code });
}

exports.getOrLinkUser = async (provider, settings, claims, linkUser) => {
  const identity = { [settings.field]: JSON.stringify([claims.iss, claims.sub]) };
  const existing = await User.findOne(identity);
  if (linkUser) {
    if (existing) {
      if (String(existing._id) !== String(linkUser)) throw accountError('identity_in_use');
      return existing;
    }
    try {
      const linked = await User.findOneAndUpdate(
        { _id: linkUser, password: { $type: 'string' }, [settings.field]: { $exists: false } },
        { $set: { ...identity, authProvider: 'hybrid' } },
        { new: true },
      );
      if (linked) return linked;
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    throw accountError('identity_in_use');
  }

  if (existing) return existing;
  // Microsoft does not vouch for the email claim. Require explicit linking for first use.
  if (provider === 'microsoft') throw accountError('link_required');

  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (claims.email_verified !== true || !/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254) {
    throw accountError('email_required');
  }
  try {
    return await User.create({
      ...identity,
      name: typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim().slice(0, 120) : email,
      email,
      authProvider: 'oidc',
      role: 'customer',
    });
  } catch (error) {
    // Email is unique, but possession of a provider email never links an existing account.
    if (error.code === 11000) throw accountError('link_required');
    throw error;
  }
};
