/**
 * VULNERABLE SESSION FIXATION SERVER
 * Port: 5002
 * 
 * This server demonstrates session fixation vulnerability:
 * 1. Accepts sessionId from URL parameter
 * 2. Does not regenerate after login
 * 3. Allows attacker to hijack sessions
 */

const express = require('express');
const cors = require('cors');
const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const app = express();
const PORT = 5002;

// Import vulnerable session middleware
const {
    vulnerableSessionMiddleware,
    vulnerableLogin,
    vulnerableLogout,
    getSession,
    getAllSessions
} = require('./middleware/session-vulnerable');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(require('cookie-parser')());

// Apply vulnerable session middleware to all routes
app.use(vulnerableSessionMiddleware);

// MySQL connection pool
const db = mysql.createPool({
    host: process.env.DB_HOST || 'mysql',
    user: process.env.DB_USER || 'blog_user',
    password: process.env.DB_PASSWORD || 'blog_password',
    database: process.env.DB_NAME || 'blog_platform',
    multipleStatements: true,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

console.log(`
╔════════════════════════════════════════════════╗
║  🚨 SESSION FIXATION VULNERABLE SERVER        ║
║  Port: ${PORT}                                   ║
║  Vulnerabilities Enabled:                     ║
║  ❌ Accepts sessionId from URL parameter      ║
║  ❌ Does NOT regenerate after login           ║
║  ❌ Sessions persist across requests          ║
╚════════════════════════════════════════════════╝
`);

// Health check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        version: 'SESSION_FIXATION_VULNERABLE',
        port: PORT,
        currentSessionId: req.sessionId,
        vulnerabilities: [
            'Accepts sessionId from URL parameter',
            'Does not regenerate session after login',
            'No session binding',
            'No HttpOnly flag'
        ]
    });
});

// VULNERABLE LOGIN - With session fixation
app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;

    console.log(`\n[LOGIN] Attempt for user: ${username}`);
    console.log(`[SESSION] Current sessionId: ${req.sessionId}`);

    // Query database - get user by username only
    const query = `SELECT * FROM Users WHERE username = ?`;

    db.query(query, [username], (err, results) => {
        if (err) {
            console.error('[ERROR]', err);
            return res.status(500).json({
                success: false,
                error: err.message
            });
        }

        if (results && results.length > 0) {
            const user = results[0];
            
            // Compare password with bcrypt
            bcrypt.compare(password, user.password, (err, isMatch) => {
                if (err) {
                    console.error('[BCRYPT ERROR]', err);
                    return res.status(500).json({
                        success: false,
                        error: 'Server error'
                    });
                }

                if (isMatch) {
                    console.log(`[LOGIN SUCCESS] User: ${user.username}`);

                    // ❌ VULNERABLE: Call vulnerable login
                    // This DOES NOT regenerate the session ID
                    const sessionId = vulnerableLogin(req.sessionId, user);

                    console.log(`[SESSION FIXATION] ⚠️ Same sessionId used: ${sessionId}`);

                    return res.json({
                        success: true,
                        message: 'Login successful',
                        sessionId: sessionId,
                        user: {
                            id: user.id,
                            username: user.username,
                            email: user.email,
                            role: user.role
                        }
                    });
                } else {
                    console.log('[LOGIN FAILED] Invalid password');
                    return res.status(401).json({
                        success: false,
                        error: 'Invalid credentials'
                    });
                }
            });
        } else {
            console.log('[LOGIN FAILED] User not found');
            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }
    });
});

// LOGOUT
app.post('/api/auth/logout', (req, res) => {
    const sessionId = req.sessionId;
    console.log(`[LOGOUT] SessionId: ${sessionId}`);
    
    vulnerableLogout(sessionId);

    res.json({
        success: true,
        message: 'Logged out'
    });
});

// GET CURRENT SESSION
app.get('/api/auth/session', (req, res) => {
    const session = getSession(req.sessionId);
    
    if (!session || !session.userId) {
        return res.status(401).json({
            authenticated: false,
            error: 'Not authenticated'
        });
    }

    res.json({
        authenticated: true,
        sessionId: req.sessionId,
        session: {
            userId: session.userId,
            username: session.username,
            email: session.email,
            role: session.role,
            loginTime: session.loginTime
        }
    });
});

// DEMO: GET endpoint to test session fixation attack
// This shows how attacker can check if the fixed sessionId is valid
// ENHANCED: Can also accept username/password as params for direct testing
app.get('/api/auth/login-attack', (req, res) => {
    const { username, password } = req.query;
    console.log(`\n[ATTACK TEST] GET request with sessionId: ${req.sessionId}`);
    
    const session = getSession(req.sessionId);
    
    // Case 1: Session already authenticated (victim logged in)
    if (session && session.userId) {
        console.log(`[ATTACK SUCCESS] Session already hijacked: ${req.sessionId}`);
        
        // Set cookies for attacker browser
        const userJson = encodeURIComponent(JSON.stringify({
            id: session.userId,
            username: session.username,
            email: session.email,
            role: session.role
        }));
        
        res.cookie('currentUser', userJson, {
            maxAge: 604800,
            path: '/',
            sameSite: 'lax'
        });
        
        res.cookie('sessionId', req.sessionId, {
            maxAge: 604800,
            path: '/',
            sameSite: 'lax'
        });
        
        console.log(`[ATTACK SUCCESS] 🚨 Attacker hijacked session: ${req.sessionId}`);
        
        // Redirect to attacker page showing successful hijack
        return res.redirect(`http://localhost:3000/home.html?hijacked=${session.username}`);
    }

    // Case 2: Session not authenticated, but credentials provided
    if (username && password) {
        console.log(`[ATTACK TEST] No existing session, authenticating with provided credentials: ${username}`);
        
        // Query database
        const query = `SELECT * FROM Users WHERE username = ?`;
        
        db.query(query, [username], (err, results) => {
            if (err) {
                console.error('[ERROR]', err);
                return res.status(500).json({
                    success: false,
                    error: err.message
                });
            }

            if (results && results.length > 0) {
                const user = results[0];
                
                // Compare password with bcrypt
                bcrypt.compare(password, user.password, (err, isMatch) => {
                    if (err) {
                        console.error('[BCRYPT ERROR]', err);
                        return res.status(500).json({
                            success: false,
                            error: 'Server error'
                        });
                    }

                    if (isMatch) {
                        console.log(`[ATTACK SUCCESS] Credentials valid: ${user.username}`);
                        
                        // Create vulnerable session
                        const sessionId = vulnerableLogin(req.sessionId, user);
                        
                        // Set cookies
                        const userJson = encodeURIComponent(JSON.stringify({
                            id: user.id,
                            username: user.username,
                            email: user.email,
                            role: user.role
                        }));
                        
                        res.cookie('currentUser', userJson, {
                            maxAge: 604800,
                            path: '/',
                            sameSite: 'lax'
                        });
                        
                        res.cookie('sessionId', sessionId, {
                            maxAge: 604800,
                            path: '/',
                            sameSite: 'lax'
                        });
                        
                        console.log(`[SESSION FIXATION] ⚠️ Session hijacked with credentials: ${sessionId}`);
                        
                        return res.redirect(`http://localhost:3000/home.html?hijacked=${user.username}&method=credentials`);
                    } else {
                        console.log('[ATTACK FAILED] Invalid password');
                        return res.status(401).json({
                            success: false,
                            error: 'Invalid credentials'
                        });
                    }
                });
            } else {
                console.log('[ATTACK FAILED] User not found');
                return res.status(401).json({
                    success: false,
                    error: 'Invalid credentials'
                });
            }
        });
        return; // Important: Don't continue to the next case
    }

    // Case 3: No session and no credentials - redirect to login with sessionId
    console.log(`[ATTACK] No session/credentials. Redirecting to login with fixed sessionId.`);
    res.redirect(`http://localhost:3000/login.html?sessionId=${req.sessionId}&attack=true`);
});

// DIRECT LOGIN - For testing session fixation without waiting for victim
// Usage: http://localhost:5002/api/auth/login-direct?sessionId=test_123&username=testuser123&password=password123
app.get('/api/auth/login-direct', (req, res) => {
    const { username, password } = req.query;
    
    if (!username || !password) {
        return res.status(400).json({
            error: 'Missing username or password',
            usage: '/api/auth/login-direct?sessionId=YOUR_ID&username=USER&password=PASS'
        });
    }

    console.log(`\n[DIRECT LOGIN] Attempt for user: ${username} with sessionId: ${req.sessionId}`);

    // Query database - get user by username only
    const query = `SELECT * FROM Users WHERE username = ?`;

    db.query(query, [username], (err, results) => {
        if (err) {
            console.error('[ERROR]', err);
            return res.status(500).json({
                success: false,
                error: err.message
            });
        }

        if (results && results.length > 0) {
            const user = results[0];
            
            // Compare password with bcrypt
            bcrypt.compare(password, user.password, (err, isMatch) => {
                if (err) {
                    console.error('[BCRYPT ERROR]', err);
                    return res.status(500).json({
                        success: false,
                        error: 'Server error'
                    });
                }

                if (isMatch) {
                    console.log(`[DIRECT LOGIN SUCCESS] User: ${user.username}`);

                    // Create vulnerable session (does not regenerate ID)
                    const sessionId = vulnerableLogin(req.sessionId, user);

                    // Set cookies for browser
                    const userJson = encodeURIComponent(JSON.stringify({
                        id: user.id,
                        username: user.username,
                        email: user.email,
                        role: user.role
                    }));
                    
                    res.cookie('currentUser', userJson, {
                        maxAge: 604800,
                        path: '/',
                        sameSite: 'lax'
                    });
                    
                    res.cookie('sessionId', sessionId, {
                        maxAge: 604800,
                        path: '/',
                        sameSite: 'lax'
                    });
                    
                    console.log(`[SESSION FIXATION] ⚠️ Session fixed: ${sessionId}`);
                    
                    // Redirect to home
                    return res.redirect(`http://localhost:3000/home.html?user=${user.username}&sessionId=${sessionId}`);
                } else {
                    console.log('[DIRECT LOGIN FAILED] Invalid password');
                    return res.status(401).json({
                        success: false,
                        error: 'Invalid credentials'
                    });
                }
            });
        } else {
            console.log('[DIRECT LOGIN FAILED] User not found');
            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }
    });
});

// VULNERABLE: Debug endpoint - Show all sessions
app.get('/api/debug/sessions', (req, res) => {
    console.log('[DEBUG] All sessions requested');
    const allSessions = getAllSessions();
    
    res.json({
        warning: '⚠️ This endpoint should NOT exist in production!',
        totalSessions: Object.keys(allSessions).length,
        sessions: allSessions
    });
});

// Test attack URL generator
app.get('/api/debug/attack-url', (req, res) => {
    const attackId = 'ATTACKER_KNOWN_ID_' + Math.random().toString(36).substr(2, 9).toUpperCase();
    
    res.json({
        info: 'This generates an attack URL for session fixation',
        attackSessionId: attackId,
        attackUrl: `http://localhost:3000/login.html?sessionId=${attackId}`,
        steps: [
            '1. Copy the attackUrl',
            '2. Send to victim (email, chat, etc)',
            '3. Victim clicks and logs in',
            '4. Victim is using sessionId: ' + attackId,
            '5. Attacker can use same sessionId to hijack account'
        ]
    });
});

// ARTICLES - Require authentication
app.get('/api/articles', (req, res) => {
    const session = getSession(req.sessionId);

    if (!session || !session.userId) {
        return res.status(401).json({
            authenticated: false,
            error: 'Unauthorized'
        });
    }

    console.log(`[ARTICLES] Accessed by user: ${session.username} with sessionId: ${req.sessionId}`);

    const query = 'SELECT * FROM Articles LIMIT 10';
    db.query(query, (err, results) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json({
            success: true,
            articles: results,
            accessedBy: session.username,
            sessionId: req.sessionId
        });
    });
});

// SEED: Create demo users with bcrypt-hashed passwords for session fixation testing
function seedSessionDemoData() {
    const demoUsers = [
        { username: 'testuser123', password: 'password123', email: 'testuser123@example.com', role: 'user' },
        { username: 'admin_session', password: 'admin_pass', email: 'admin@example.com', role: 'admin' },
        { username: 'victim', password: 'victim_pass', email: 'victim@example.com', role: 'user' }
    ];

    const checkUserQuery = `SELECT id FROM Users WHERE username = ?`;
    const insertUserQuery = `INSERT INTO Users (username, password, email, role) VALUES (?, ?, ?, ?)`;

    demoUsers.forEach(user => {
        // Hash password with bcrypt (10 rounds)
        bcrypt.hash(user.password, 10, (err, hashedPassword) => {
            if (err) {
                console.error(`[SEED ERROR] Hashing password for ${user.username}:`, err);
                return;
            }

            db.query(checkUserQuery, [user.username], (err, results) => {
                if (err) {
                    console.error(`[SEED ERROR] Check user ${user.username}:`, err);
                    return;
                }

                if (!results || results.length === 0) {
                    db.query(insertUserQuery, [user.username, hashedPassword, user.email, user.role], (err, result) => {
                        if (err) {
                            console.error(`[SEED ERROR] Create user ${user.username}:`, err);
                        } else {
                            console.log(`[SEED] ✅ Created user: ${user.username} (with bcrypt hash)`);
                        }
                    });
                } else {
                    // Update existing user with hashed password
                    const updateQuery = `UPDATE Users SET password = ?, email = ?, role = ? WHERE username = ?`;
                    db.query(updateQuery, [hashedPassword, user.email, user.role, user.username], (err) => {
                        if (err) {
                            console.error(`[SEED ERROR] Update user ${user.username}:`, err);
                        } else {
                            console.log(`[SEED] ✅ Updated user: ${user.username} (with bcrypt hash)`);
                        }
                    });
                }
            });
        });
    });
}

// Start server
app.listen(PORT, () => {
    console.log(`\n✨ Server running on http://localhost:${PORT}`);
    
    // Seed demo data
    setTimeout(() => seedSessionDemoData(), 500);
    
    console.log(`\n📝 Demo Users (plaintext passwords for testing):`);
    console.log(`   Username: testuser123 | Password: password123`);
    console.log(`   Username: admin_session | Password: admin_pass`);
    console.log(`   Username: victim | Password: victim_pass`);
});

module.exports = app;
