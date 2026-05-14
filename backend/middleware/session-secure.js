/**
 * SECURE SESSION MANAGEMENT - Properly implemented for production
 * 
 * This middleware demonstrates SECURE session management with protections against:
 * 1. Session Fixation - Session IDs are regenerated after login
 * 2. Session Hijacking - Session binding via IP and User-Agent
 * 3. XSS Attacks - HttpOnly and Secure flags are set
 * 4. CSRF Attacks - Token validation for state-changing operations
 */

const crypto = require('crypto');

// In-memory session store (in production, use Redis or database)
const sessions = new Map();
const sessionOwners = new Map(); // Track which user owns which session

function generateSessionId() {
  return crypto.randomBytes(32).toString('hex');
}

function getClientFingerprint(req) {
  // Create a fingerprint from User-Agent and IP
  const userAgent = req.get('user-agent') || 'unknown';
  const ipAddress = req.ip || req.connection.remoteAddress || 'unknown';
  
  return crypto
    .createHash('sha256')
    .update(`${userAgent}${ipAddress}`)
    .digest('hex');
}

/**
 * SECURE: Initialize session with regeneration capability
 * Never accepts session ID from user input (unlike vulnerable version)
 */
function createSecureSession(req, res, next) {
  try {
    // SECURE: Always generate a new session ID server-side
    const sessionId = generateSessionId();
    
    // SECURE: Store the fingerprint for later validation
    const fingerprint = getClientFingerprint(req);
    
    // SECURE: Set HttpOnly and Secure flags
    res.cookie('sessionId', sessionId, {
      httpOnly: true,      // ✓ JavaScript cannot access this
      secure: process.env.NODE_ENV === 'production', // ✓ HTTPS only in production
      sameSite: 'Strict',  // ✓ Prevents CSRF
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });
    
    // Store initial session with fingerprint
    req.sessionId = sessionId;
    req.fingerprint = fingerprint;
    
    // Mark this as a pre-auth session
    sessions.set(sessionId, {
      fingerprint: fingerprint,
      createdAt: new Date(),
      regenerated: false, // Track if this session was regenerated
      authenticated: false // Not yet authenticated
    });
    
    next();
  } catch (error) {
    res.status(500).json({ error: 'Session creation failed' });
  }
}

/**
 * SECURE: Regenerate session ID after login
 * This prevents session fixation by invalidating the pre-login session
 */
function regenerateSecureSession(req, res, sessionId) {
  try {
    // SECURE: Destroy the old session
    const oldSessionId = sessionId;
    sessions.delete(oldSessionId);
    
    // SECURE: Generate a new session ID
    const newSessionId = generateSessionId();
    const fingerprint = getClientFingerprint(req);
    
    // SECURE: Set the new session cookie
    res.cookie('sessionId', newSessionId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
    
    return {
      sessionId: newSessionId,
      fingerprint: fingerprint
    };
  } catch (error) {
    throw error;
  }
}

/**
 * SECURE: Store session with user information and binding
 */
function setSecureSession(sessionId, user, fingerprint) {
  // SECURE: Clear any previous sessions for this user to prevent fixation
  for (const [id, session] of sessions.entries()) {
    if (session.userId === user.id) {
      sessionOwners.delete(id);
      sessions.delete(id);
    }
  }
  
  // SECURE: Store session with binding information
  sessions.set(sessionId, {
    userId: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    fingerprint: fingerprint, // ✓ Tied to client
    createdAt: new Date(),
    lastActivity: new Date(),
    authenticated: true,
    regenerated: true // ✓ This session was regenerated
  });
  
  // SECURE: Track session ownership
  sessionOwners.set(sessionId, user.id);
}

/**
 * SECURE: Validate session with multiple checks
 */
function getSecureSession(sessionId, req) {
  const session = sessions.get(sessionId);
  
  if (!session) {
    return null;
  }
  
  // SECURE: Verify session binding (fingerprint must match)
  const currentFingerprint = getClientFingerprint(req);
  if (session.fingerprint !== currentFingerprint) {
    console.warn(`[SECURITY] Session hijacking attempt detected for session ${sessionId}`);
    sessions.delete(sessionId);
    return null;
  }
  
  // SECURE: Check if session was regenerated after login
  if (session.authenticated && !session.regenerated) {
    console.warn(`[SECURITY] Non-regenerated session used after login: ${sessionId}`);
    sessions.delete(sessionId);
    return null;
  }
  
  return session;
}

/**
 * SECURE: Authentication middleware with proper validation
 */
function secureSessionAuth(req, res, next) {
  const sessionId = req.cookies.sessionId;
  
  if (!sessionId) {
    return res.status(401).json({ error: 'No session' });
  }
  
  // SECURE: Validate session with all checks
  const session = getSecureSession(sessionId, req);
  
  if (!session) {
    return res.status(401).json({ error: 'Invalid or hijacked session' });
  }
  
  // Update last activity
  session.lastActivity = new Date();
  sessions.set(sessionId, session);
  
  req.user = {
    id: session.userId,
    username: session.username,
    email: session.email,
    role: session.role
  };
  req.sessionId = sessionId;
  
  next();
}

/**
 * SECURE: Login endpoint with session regeneration
 */
function secureLogin(req, res, user, oldSessionId) {
  try {
    // SECURE: Regenerate the session ID
    const { sessionId: newSessionId, fingerprint } = regenerateSecureSession(
      req,
      res,
      oldSessionId
    );
    
    // SECURE: Store session with binding
    setSecureSession(newSessionId, user, fingerprint);
    
    // SECURE: Generate CSRF token for subsequent requests
    const csrfToken = generateSessionId();
    res.cookie('csrfToken', csrfToken, {
      httpOnly: false, // ✓ Must be accessible to JavaScript for CSRF protection
      sameSite: 'Strict'
    });
    
    res.json({
      message: 'Login successful',
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role
      },
      csrfToken: csrfToken,
      _note: 'Session ID was regenerated - protected against fixation'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

/**
 * SECURE: Logout endpoint
 */
function destroySecureSession(sessionId) {
  sessionOwners.delete(sessionId);
  sessions.delete(sessionId);
}

/**
 * SECURE: CSRF Token validation middleware
 */
function validateCsrfToken(req, res, next) {
  // Only validate on state-changing requests
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Allow initial login/register requests before a CSRF token is issued
  if (req.method === 'POST' && ['/login', '/register'].includes(req.path)) {
    return next();
  }
  
  const tokenFromCookie = req.cookies.csrfToken;
  const tokenFromHeader = req.headers['x-csrf-token'];
  
  if (!tokenFromCookie || tokenFromCookie !== tokenFromHeader) {
    return res.status(403).json({ error: 'CSRF token validation failed' });
  }
  
  next();
}

/**
 * Get all sessions (for monitoring/testing - admin only)
 */
function getAllSessions() {
  return Array.from(sessions.entries()).map(([id, data]) => ({
    sessionId: id.substring(0, 16) + '...', // Mask for security
    userId: data.userId,
    username: data.username,
    authenticated: data.authenticated,
    regenerated: data.regenerated,
    createdAt: data.createdAt,
    lastActivity: data.lastActivity
  }));
}

module.exports = {
  createSecureSession,
  secureSessionAuth,
  secureLogin,
  regenerateSecureSession,
  getSecureSession,
  setSecureSession,
  destroySecureSession,
  validateCsrfToken,
  getAllSessions,
  generateSessionId,
  getClientFingerprint
};
