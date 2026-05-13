/**
 * VULNERABLE SESSION MIDDLEWARE
 * Demonstrates Session Fixation vulnerability
 * 
 * Vulnerabilities:
 * 1. Accepts sessionId from URL parameter (?sessionId=value)
 * 2. Does NOT regenerate session after login
 * 3. Session ID persists even after authentication
 * 4. No session binding (IP, User-Agent)
 */

const sessions = {};

// Session storage
function setSession(sessionId, data) {
    sessions[sessionId] = {
        ...data,
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
    console.log(`[SESSION FIXATION] Session set: ${sessionId}`, data);
}

function getSession(sessionId) {
    const session = sessions[sessionId];
    if (session) {
        session.updatedAt = Date.now();
    }
    return session;
}

function deleteSession(sessionId) {
    delete sessions[sessionId];
    console.log(`[SESSION FIXATION] Session deleted: ${sessionId}`);
}

// VULNERABLE: Regenerate but accept the SAME ID
function regenerateSession(sessionId) {
    // ❌ VULNERABLE: Not actually regenerating!
    // In a real attack, attacker provides sessionId via URL
    // and it never changes even after login
    return sessionId;
}

// Middleware
function vulnerableSessionMiddleware(req, res, next) {
    // ❌ VULNERABILITY 1: Accept sessionId from URL parameter
    let sessionId = req.query.sessionId || req.cookies.sessionId;

    if (!sessionId) {
        // Generate a new one if none provided
        sessionId = 'SESSION_' + Math.random().toString(36).substr(2, 9).toUpperCase();
        console.log(`[SESSION FIXATION] New session generated: ${sessionId}`);
    } else {
        console.log(`[SESSION FIXATION] ⚠️ Session ID from URL parameter: ${sessionId}`);
    }

    // Store in cookie
    res.cookie('sessionId', sessionId, {
        maxAge: 24 * 60 * 60 * 1000,
        httpOnly: false, // ❌ VULNERABLE: Not HttpOnly
        secure: false,
        sameSite: 'lax'
    });

    // Attach to request
    req.sessionId = sessionId;
    req.session = getSession(sessionId) || {};

    next();
}

// Attach user to session (VULNERABLE: Same ID after login)
function vulnerableLogin(sessionId, user) {
    // ❌ VULNERABILITY 2: NOT regenerating session after login
    // The sessionId stays the same!
    console.log(`[SESSION FIXATION] ⚠️ Login with SAME session: ${sessionId}`);
    
    setSession(sessionId, {
        userId: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        loginTime: Date.now()
    });

    return sessionId; // SAME ID, no regeneration!
}

// Logout
function vulnerableLogout(sessionId) {
    deleteSession(sessionId);
}

// Get all sessions (DEBUG)
function getAllSessions() {
    return sessions;
}

module.exports = {
    vulnerableSessionMiddleware,
    vulnerableLogin,
    vulnerableLogout,
    setSession,
    getSession,
    deleteSession,
    regenerateSession,
    getAllSessions
};
