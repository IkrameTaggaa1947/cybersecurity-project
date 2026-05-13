const express = require('express');
const cors = require('cors');
const mysql = require('mysql2');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5001;

// Middleware - IMPORTANT: must be before routes
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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

console.log('Vulnerable DB pool created - SQL injection enabled');

// Seed demo data with plain passwords for SQL injection testing
function seedVulnerableDemo() {
    const query = `
        INSERT IGNORE INTO Users (id, username, email, password, role, isActive, createdAt, updatedAt) 
        VALUES 
            (10, 'admin_plain', 'admin_plain@blog.local', 'admin123', 'admin', true, NOW(), NOW()),
            (11, 'testuser_plain', 'testuser_plain@blog.local', 'password123', 'user', true, NOW(), NOW())
    `;
    
    db.query(query, (err) => {
        if (err && err.code !== 'ER_NO_REFERENCED_ROW') {
            console.error('Seed error:', err.message);
        } else {
            console.log('✅ Vulnerable demo users created (plain passwords)');
        }
    });
}

// Call seed on startup
setTimeout(seedVulnerableDemo, 1000);

// Health check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        version: 'VULNERABLE',
        message: 'SQL Injection enabled'
    });
});

// VULNERABLE LOGIN ENDPOINT
app.post('/api/vulnerable/login', (req, res) => {
    const { username, password } = req.body;

    console.log('Login attempt:', { username, password });

    // VULNERABLE - String concatenation allows SQL injection
    const query = `SELECT * FROM Users WHERE username = '${username}' AND password = '${password}'`;

    console.log('SQL Query:', query);

    db.query(query, (err, results) => {
        if (err) {
            console.error('SQL Error:', err);
            return res.status(500).json({
                success: false,
                error: err.message,
                sql: query
            });
        }

        if (results && results.length > 0) {
            const user = results[0];
            console.log('Login success:', user.username);
            res.json({
                success: true,
                message: 'Login successful',
                user: {
                    id: user.id,
                    username: user.username,
                    email: user.email,
                    role: user.role
                },
                rows: results,
                sql: query
            });
        } else {
            console.log('Login failed: invalid credentials');
            res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }
    });
});

// SECURE LOGIN ENDPOINT (for compatibility with frontend secure mode)
app.post('/api/auth/login', (req, res) => {
    const { username, email, password } = req.body;

    console.log('Secure login attempt:', { username, email, password });

    // Use email or username
    const field = email ? 'email' : 'username';
    const value = email || username;

    const query = `SELECT * FROM Users WHERE ${field} = ?`;

    db.query(query, [value], (err, results) => {
        if (err) {
            console.error('Login error:', err);
            return res.status(500).json({
                success: false,
                error: err.message
            });
        }

        if (results && results.length > 0) {
            const user = results[0];
            // Simple password check - works with both plain and bcrypt hashes
            // For plain passwords: direct comparison
            // For hashed: this will fail, but that's ok for this lab
            if (user.password === password) {
                console.log('Login success:', user.username);
                res.json({
                    success: true,
                    message: 'Login successful',
                    user: {
                        id: user.id,
                        username: user.username,
                        email: user.email,
                        role: user.role
                    }
                });
            } else {
                console.log('Login failed: invalid credentials');
                res.status(401).json({
                    success: false,
                    error: 'Invalid credentials'
                });
            }
        } else {
            console.log('Login failed: user not found');
            res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }
    });
});

// VULNERABLE REGISTRATION ENDPOINT FOR SECOND-ORDER SQLI DEMO
// This stores arbitrary usernames so later lab steps can reuse the payload.
app.post('/api/vulnerable/register', (req, res) => {
    const { username, email, password } = req.body;

    console.log('Vulnerable registration:', { username, email });

    if (!username || !email || !password) {
        return res.status(400).json({
            success: false,
            error: 'username, email and password are required'
        });
    }

    const query = 'INSERT INTO Users (username, email, password, role, isActive, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, NOW(), NOW())';

    db.query(query, [username, email, password, 'user', true], (err, results) => {
        if (err) {
            console.error('Registration error:', err);
            return res.status(500).json({
                success: false,
                error: err.message
            });
        }

        res.status(201).json({
            success: true,
            message: 'Registration successful',
            user: {
                id: results.insertId,
                username,
                email,
                role: 'user'
            }
        });
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`\nVULNERABLE SERVER RUNNING`);
    console.log(`Port: ${PORT}`);
    console.log(`SQL injection endpoint: http://localhost:${PORT}/api/vulnerable/login`);
    console.log(`Try: username = admin' --, password = anything\n`);
});
