/**
 * VULNERABLE SESSION MANAGEMENT - INTENTIONALLY INSECURE FOR LAB PURPOSES
 * 
 * This middleware demonstrates SESSION FIXATION vulnerability where:
 * 1. Session IDs are NOT regenerated after login
 * 2. Session IDs can be set via URL parameters or cookies
 * 3. No validation of session ID ownership
 * 4. Attacker can force a user to use a known session ID
 */

const crypto = require('crypto');

// In-memory session store (vulnerable - no persistence)
const sessions = new Map();

function generateSessionId() {
  return crypto.randomBytes(16).toString('hex');
}

/**
 * VULNERABLE: Accepts session ID from URL parameter or creates one
 * An attacker can force a user to use a known session ID via a crafted URL
 */
function createVulnerableSession(req, res, next) {
  try {
    // VULNERABILITY: Accept session ID from URL parameter or cookie
    let sessionId = req.query.sessionId || req.cookies.sessionId;
    
    // If no session ID provided, generate one
    if (!sessionId) {
      sessionId = generateSessionId();
    }
    
    // Store the session ID in request for later use
    req.sessionId = sessionId;
    
    // Set cookie WITHOUT HttpOnly flag - vulnerable to XSS theft
    res.cookie('sessionId', sessionId, {
      httpOnly: false,  // VULNERABLE: JavaScript can steal this
      sameSite: 'Lax',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });
    
    next();
  } catch (error) {
    res.status(500).json({ error: 'Session creation failed' });
  }
}

/**
 * VULNERABLE: Retrieve session without validating regeneration
 * The session ID is never changed after login, allowing fixation attacks
 */
function getVulnerableSession(sessionId) {
  return sessions.get(sessionId);
}

/**
 * VULNERABLE: Store session data with the original sessionId
 * Does NOT regenerate a new session ID after authentication
 * This allows the attacker's known session ID to be used by the victim
 */
function setVulnerableSession(sessionId, user) {
  sessions.set(sessionId, {
    userId: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    createdAt: new Date(),
    lastActivity: new Date(),
    // VULNERABILITY: No flag to track if session was regenerated
    authenticated: true
  });
}

/**
 * VULNERABLE: Session authentication middleware
 * Does not validate or regenerate session ID on login
 */
function vulnerableSessionAuth(req, res, next) {
  const sessionId = req.cookies.sessionId;
  
  if (!sessionId) {
    return res.status(401).json({ error: 'No session' });
  }
  
  const session = getVulnerableSession(sessionId);
  
  if (!session) {
    return res.status(401).json({ error: 'Invalid session' });
  }
  
  // Update last activity
  session.lastActivity = new Date();
  sessions.set(sessionId, session);
  
  // Attach user info to request - VULNERABLE: No validation of session ownership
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
 * VULNERABLE: Login endpoint that doesn't regenerate session ID
 * An attacker can pre-set a session ID, victim logs in, attacker uses known ID
 */
function vulnerableLogin(req, res, user) {
  const sessionId = req.sessionId; // Uses the same session ID from above
  
  // VULNERABILITY: Not regenerating session ID
  // The sessionId could have been set by attacker via URL parameter
  setVulnerableSession(sessionId, user);
  
  // Return session info without security regeneration
  res.json({
    message: 'Login successful',
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role
    },
    sessionId: sessionId, // VULNERABILITY: Exposing session ID in response
    _note: 'Session ID was NOT regenerated - vulnerable to fixation'
  });
}

/**
 * Clear session (logout)
 */
function destroyVulnerableSession(sessionId) {
  sessions.delete(sessionId);
}

/**
 * Get all sessions (for monitoring/testing purposes)
 */
function getAllSessions() {
  return Array.from(sessions.entries()).map(([id, data]) => ({
    sessionId: id,
    ...data
  }));
}

module.exports = {
  createVulnerableSession,
  vulnerableSessionAuth,
  vulnerableLogin,
  getVulnerableSession,
  setVulnerableSession,
  destroyVulnerableSession,
  getAllSessions,
  generateSessionId
};
