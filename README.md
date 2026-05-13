# Blog Platform Lab

This app is a local cybersecurity lab with:

- A normal frontend on `http://localhost:3000`
- A secure Express/MySQL API on `http://localhost:5000/api`
- An intentionally vulnerable SQL injection API on `http://localhost:5001/api/vulnerable`
- A MySQL database exposed on host port `3307`

The secure API is for normal signup, login, articles, comments, and comparison. The vulnerable API is only for authorized local SQL injection testing.

## Start

From this directory:

```bash
docker compose up -d --build
docker compose ps
```

Or from the parent `blog-platform` directory, use its `docker-compose.yml`.

## Health Checks

```bash
curl http://localhost:5000/api/health
curl http://localhost:5001/api/health
curl http://localhost:3000/index.html
```

## Test Users

Seeded by the secure backend:

```text
admin / admin123
testuser / password123
```

## Main Endpoints

Secure API:

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/articles`
- `POST /api/articles`
- `GET /api/comments/article/:articleId`

Vulnerable API:

- `POST /api/vulnerable/login`
- `POST /api/vulnerable/register`
- `GET /api/health`

## SQL Injection Testing

Use the sibling `SQL injection` folder:

```bash
cd "../SQL injection"
python test_sqli.py
python attack.py --phase 2 --no-prompt
python explore_database.py --full --verbose
```

## Reset

```bash
docker compose down -v
docker compose up -d --build
```

This clears MySQL data and reseeds demo users.
