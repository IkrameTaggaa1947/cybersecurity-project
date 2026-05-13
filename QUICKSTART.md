# Blog Platform Quickstart

## Start

```bash
docker compose up -d --build
docker compose ps
```

Expected services:

- `blog-frontend` on `http://localhost:3000`
- `blog-backend-secure` on `http://localhost:5000`
- `blog-backend-vulnerable` on `http://localhost:5001`
- `blog-mysql` on host port `3307`

## Verify

```bash
curl http://localhost:5000/api/health
curl http://localhost:5001/api/health
```

## Login

Seeded users:

```text
admin / admin123
testuser / password123
```

## SQL Injection Lab

From the sibling folder:

```bash
cd "../SQL injection"
python test_sqli.py
python attack.py --phase all --no-prompt
python explore_database.py --full --verbose
```

The SQL injection scripts target the vulnerable backend on port `5001`.

## Reset

```bash
docker compose down -v
docker compose up -d --build
```
