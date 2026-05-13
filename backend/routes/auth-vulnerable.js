const express = require('express');
const { Op } = require('sequelize');
const { User } = global.db;
const {
    createVulnerableSession,
    vulnerableSessionAuth,
    vulnerableLogin,
    destroyVulnerableSession,
    getAllSessions
} = require('../middleware/session-vulnerable');

const router = express.Router();

// Middleware to ensure session is initialized
router.use(createVulnerableSession);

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

        // VULNERABLE: Use session instead of JWT
        // And NOT regenerating the session ID
        res.status(201).json({
            message: 'User registered successfully',
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                role: user.role
            },
            _warning: 'This endpoint uses vulnerable session management'
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * VULNERABLE LOGIN
 * Demonstrates Session Fixation vulnerability:
 * 1. Attacker pre-sets a session ID via URL parameter (e.g., ?sessionId=attacker_known_id)
 * 2. Victim clicks the link and logs in
 * 3. Session ID is NOT regenerated after login
 * 4. Attacker uses the same session ID to hijack the session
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

        // VULNERABLE: Pass to vulnerable login that doesn't regenerate session ID
        vulnerableLogin(req, res, user);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get current user from session
router.get('/me', vulnerableSessionAuth, async (req, res) => {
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
router.post('/logout', vulnerableSessionAuth, (req, res) => {
    destroyVulnerableSession(req.sessionId);
    res.clearCookie('sessionId');
    res.json({ message: 'Logged out' });
});

/**
 * VULNERABILITY TESTING ENDPOINT
 * Allows viewing all sessions in the system
 * In real scenario, attacker could use tools to spy on sessions
 */
router.get('/debug/sessions', (req, res) => {
    const allSessions = getAllSessions();
    res.json({
        _warning: 'DEBUG ENDPOINT - Shows all sessions in system',
        _vulnerability: 'An attacker can see all active sessions',
        sessions: allSessions,
        count: allSessions.length
    });
});

module.exports = router;
