const express = require('express');
const { Op } = require('sequelize');
const { User } = global.db;
const {
    createSecureSession,
    secureSessionAuth,
    secureLogin,
    destroySecureSession,
    validateCsrfToken,
    getAllSessions
} = require('../middleware/session-secure');

const router = express.Router();

// Middleware to ensure session is initialized
router.use(createSecureSession);

// Validate CSRF tokens for state-changing operations
router.use(validateCsrfToken);

// Register
router.post('/register', async (req, res) => {
    try {
        const { username, email, password } = req.body;

        if (!username || !email || !password) {
            return res.status(400).json({ error: 'All fields required' });
        }

        const existingUser = await User.findOne({
            where: {
                [Op.or]: [{ email }, { username }]
            }
        });
        if (existingUser) {
            return res.status(400).json({ error: 'User already exists' });
        }

        const user = await User.create({ username, email, password });

        res.status(201).json({
            message: 'User registered successfully',
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                role: user.role
            },
            _note: 'This endpoint uses secure session management'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * SECURE LOGIN
 * Demonstrates proper session management with all security measures:
 * 1. Session ID regeneration after login
 * 2. Session binding via IP and User-Agent
 * 3. CSRF token generation
 * 4. No attacker-controlled session IDs
 */
router.post('/login', async (req, res) => {
    try {
        const { email, username, password } = req.body;

        if (!password || (!email && !username)) {
            return res.status(400).json({ error: 'Username/Email and password required' });
        }

        const user = await User.findOne({
            where: email ? { email } : { username }
        });

        if (!user) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        user.lastLogin = new Date();
        await user.save();

        // SECURE: Use secure login that regenerates the session ID
        const oldSessionId = req.sessionId;
        secureLogin(req, res, user, oldSessionId);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get current user from session
router.get('/me', secureSessionAuth, async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id, {
            attributes: { exclude: ['password'] }
        });

        if (!user) {
            return res.status(401).json({ error: 'Not authenticated' });
        }

        res.json({ user });
    } catch (error) {
        res.status(401).json({ error: 'Not authenticated' });
    }
});

// Logout
router.post('/logout', secureSessionAuth, (req, res) => {
    destroySecureSession(req.sessionId);
    res.clearCookie('sessionId');
    res.clearCookie('csrfToken');
    res.json({ message: 'Logged out' });
});

/**
 * SECURE: Session monitoring endpoint (admin only)
 * Shows how many sessions are active with security indicators
 */
router.get('/debug/sessions', secureSessionAuth, (req, res) => {
    // Only allow admins to view this
    if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const allSessions = getAllSessions();
    res.json({
        _note: 'DEBUG ENDPOINT - Shows anonymized session data',
        _security: 'Session IDs are masked, fingerprints are validated on each request',
        sessions: allSessions,
        count: allSessions.length
    });
});

module.exports = router;
