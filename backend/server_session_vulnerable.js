const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');
const dotenv = require('dotenv');
const { Sequelize } = require('sequelize');

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT_VULNERABLE || 5002;

const sequelize = new Sequelize(
    process.env.DB_NAME || 'blog_platform',
    process.env.DB_USER || 'blog_user',
    process.env.DB_PASSWORD || 'blog_password',
    {
        host: process.env.DB_HOST || 'mysql',
        port: process.env.DB_PORT || 3306,
        dialect: 'mysql',
        logging: process.env.DB_LOGGING === 'true' ? console.log : false
    }
);

const User = require('./models/User')(sequelize);
const Article = require('./models/Article')(sequelize);
const Comment = require('./models/Comment')(sequelize);

User.hasMany(Article, { foreignKey: 'authorId' });
Article.belongsTo(User, { foreignKey: 'authorId' });
User.hasMany(Comment, { foreignKey: 'authorId' });
Comment.belongsTo(User, { foreignKey: 'authorId' });
Article.hasMany(Comment, { foreignKey: 'articleId' });
Comment.belongsTo(Article, { foreignKey: 'articleId' });

global.db = { sequelize, User, Article, Comment };

app.use(cors({
    origin: true,
    credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// VULNERABLE ROUTES - Uses session management with fixation vulnerability
app.use('/api/auth', require('./routes/auth-vulnerable'));
app.use('/api/articles', require('./routes/articles'));
app.use('/api/comments', require('./routes/comments'));

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        version: 'vulnerable-session-fixation',
        database: 'mysql',
        warning: 'This server demonstrates SESSION FIXATION vulnerability',
        vulnerability_info: {
            name: 'Session Fixation',
            description: 'Session IDs are not regenerated after login, allowing attackers to hijack sessions',
            cve: 'CWE-384',
            impact: 'An attacker can force a victim to use a known session ID and hijack their account',
            test_url: 'GET /api/auth/login?sessionId=<attacker-known-id>'
        }
    });
});

app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
});

async function seedDemoData() {
    await User.findOrCreate({
        where: { username: 'admin' },
        defaults: {
            username: 'admin',
            email: 'admin@blog.local',
            password: 'admin123',
            role: 'admin',
            isActive: true
        }
    });

    await User.findOrCreate({
        where: { username: 'testuser' },
        defaults: {
            username: 'testuser',
            email: 'testuser@blog.local',
            password: 'password123',
            role: 'user',
            isActive: true
        }
    });
}

async function connectWithRetry(retries = 12, delay = 5000) {
    for (let attempt = 1; attempt <= retries; attempt += 1) {
        try {
            await sequelize.authenticate();
            console.log('MySQL connected');
            await sequelize.sync();
            await seedDemoData();
            console.log('Database synced and demo users ready');
            return;
        } catch (error) {
            console.error(`Database connection attempt ${attempt}/${retries} failed: ${error.message}`);
            if (attempt === retries) {
                throw error;
            }
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
    }
}

connectWithRetry()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`\n⚠️  VULNERABLE SESSION FIXATION SERVER RUNNING`);
            console.log(`Port: ${PORT}`);
            console.log(`Vulnerability: Session IDs are NOT regenerated after login`);
            console.log(`Attack: POST /api/auth/login?sessionId=attacker_known_id\n`);
        });
    })
    .catch((error) => {
        console.error('Could not start vulnerable session server:', error);
        process.exit(1);
    });
