const jwt = require('jsonwebtoken');
const User = require('../models/User');

const getAppRole = (user) => {
  if (user.oidcSubject && user.role === 'admin' && !user.legacyKeycloakAdminReviewed) {
    return 'customer';
  }
  return user.role;
};

const createSession = (user) => ({
  token: jwt.sign(
    { id: user._id.toString(), authenticationMethod: 'local' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1d' },
  ),
  user: { id: user._id, name: user.name, email: user.email, role: getAppRole(user) },
});

exports.createSession = createSession;

exports.protect = async (req, res, next) => {
  const authorization = req.header('Authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
  if (!token) return res.status(401).json({ msg: 'Authentication token is required.' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (payload.authenticationMethod !== 'local' || typeof payload.id !== 'string' || !Number.isFinite(payload.exp)) {
      return res.status(401).json({ msg: 'Invalid or expired authentication token.' });
    }

    const user = await User.findById(payload.id);
    if (!user) return res.status(401).json({ msg: 'Invalid or expired authentication token.' });
    req.user = { id: user._id.toString(), email: user.email, role: getAppRole(user) };
  } catch {
    return res.status(401).json({ msg: 'Invalid or expired authentication token.' });
  }
  next();
};
