const express = require('express');
const mysql = require('mysql2');
const crypto = require('crypto');
const router = express.Router();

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

const sessions = new Map();

function generateSessionId() {
    return crypto.randomBytes(16).toString('hex');
}

function getSessionId(req) {
    const attackerSessionId = req.query.sessionId;
    const existingCookie = req.cookies && req.cookies.sessionId;

    if (attackerSessionId) {
        return attackerSessionId;
    }

    return existingCookie || generateSessionId();
}

console.log('⚠️ VULNERABLE MySQL Pool created - SQL Injection possible');

router.post('/register', (req, res) => {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
        return res.status(400).json({
            success: false,
            error: 'Username, email and password are required'
        });
    }

    const checkQuery = `SELECT * FROM Users WHERE username='${username}' OR email='${email}'`;
    db.query(checkQuery, (err, results) => {
        if (err) {
            return res.status(500).json({
                success: false,
                error: err.message,
                sql: checkQuery
            });
        }

        if (results.length > 0) {
            return res.status(400).json({
                success: false,
                error: 'User already exists'
            });
        }

        const insertQuery = `INSERT INTO Users (username, email, password, role, isActive, createdAt, updatedAt) VALUES ('${username}', '${email}', '${password}', 'user', true, NOW(), NOW())`;
        db.query(insertQuery, (insertErr, insertResult) => {
            if (insertErr) {
                return res.status(500).json({
                    success: false,
                    error: insertErr.message,
                    sql: insertQuery
                });
            }

            res.status(201).json({
                success: true,
                user: {
                    id: insertResult.insertId,
                    username,
                    email,
                    role: 'user'
                }
            });
        });
    });
});

router.post('/login', (req, res) => {
    const { username, password } = req.body;
    const sessionId = getSessionId(req);

    if (!username || !password) {
        return res.status(400).json({
            success: false,
            error: 'Username and password are required'
        });
    }

    const query = `SELECT * FROM Users WHERE username='${username}' AND password='${password}'`;

    db.query(query, (err, results) => {
        if (err) {
            return res.status(500).json({
                success: false,
                error: err.message,
                sql: query
            });
        }

        if (results.length === 0) {
            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        const user = results[0];
        sessions.set(sessionId, {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role
        });

        res.cookie('sessionId', sessionId, {
            httpOnly: false,
            secure: false,
            sameSite: 'Lax'
        });

        res.json({
            success: true,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                role: user.role
            },
            sessionId: sessionId,
            sql: query
        });
    });
});

router.get('/me', (req, res) => {
    const sessionId = req.cookies && req.cookies.sessionId;

    if (!sessionId || !sessions.has(sessionId)) {
        return res.status(401).json({
            success: false,
            error: 'Not authenticated'
        });
    }

    const user = sessions.get(sessionId);
    res.json({
        user: {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role
        }
    });
});

module.exports = router;
