# Blog Platform - Session Fixation Lab

A comprehensive educational lab demonstrating **Session Fixation** vulnerability and its remediation.

This project contains **2 Git branches** with different implementations:
- `feature/session-fixation-vulnerable` - Intentionally vulnerable version
- `feature/session-fixation-secure` - Secure hardened version

---

## 🎯 Objective

Learn about **Session Fixation** attacks by:
1. **Understanding** how the vulnerability works
2. **Exploring** vulnerable code in the first branch
3. **Testing** the attack against vulnerable server
4. **Comparing** with secure implementation
5. **Implementing** fixes in your own code

---

## 📋 Quick Navigation

### Clone & Setup
```bash
cd blog-platform
git clone .  # Already initialized

# List branches
git branch -a

# List commits
git log --oneline --graph --all
```

### Switch Between Branches
```bash
# See vulnerable version
git checkout feature/session-fixation-vulnerable

# See secure version
git checkout feature/session-fixation-secure

# See original
git checkout master
```

---

## 🔴 Vulnerable Version

### Branch: `feature/session-fixation-vulnerable`

**Purpose:** Learn how session fixation attacks work

#### What's Vulnerable?
- Session IDs can be set via URL parameters
- Session IDs are NOT regenerated after login
- Cookies don't have HttpOnly flag
- No CSRF protection
- No session binding
- Debug endpoint exposes all sessions

#### Files to Study
| File | Purpose |
|------|---------|
| `backend/middleware/session-vulnerable.js` | Vulnerable session middleware with security issues |
| `backend/routes/auth-vulnerable.js` | Authentication endpoints without proper session regeneration |
| `backend/server_session_vulnerable.js` | Vulnerable server on port 5002 |
| `VULNERABILITY_GUIDE_FIXATION_VULNERABLE.md` | Detailed vulnerability documentation |

#### Start Vulnerable Server
```bash
cd backend
npm install
npm run start:session-vulnerable

# Server runs on http://localhost:5002
```

#### Test the Attack
```bash
# See all vulnerability documentation
cat ../VULNERABILITY_GUIDE_FIXATION_VULNERABLE.md

# Or run automated attack
python3 test_session_fixation.py
```

#### Key Vulnerable Code
```javascript
// ❌ VULNERABLE: Accept sessionId from URL parameter
let sessionId = req.query.sessionId || req.cookies.sessionId;

// ❌ VULNERABLE: Not regenerating session after login
function vulnerableLogin(req, res, user) {
  const sessionId = req.sessionId;  // Same ID, no regeneration
  setVulnerableSession(sessionId, user);
}

// ❌ VULNERABLE: HttpOnly flag not set
res.cookie('sessionId', sessionId, {
  httpOnly: false,  // JavaScript can steal this!
});
```

---

## 🟢 Secure Version

### Branch: `feature/session-fixation-secure`

**Purpose:** Learn how to protect against session fixation

#### What's Secure?
- Session IDs are generated server-side only
- Session IDs are regenerated after login
- Cookies have HttpOnly, Secure, and SameSite flags
- CSRF token validation implemented
- Session binding via IP + User-Agent
- Hijacking detection and prevention

#### Files to Study
| File | Purpose |
|------|---------|
| `backend/middleware/session-secure.js` | Secure session middleware with all protections |
| `backend/routes/auth-secure.js` | Authentication with proper session handling |
| `backend/server_session_secure.js` | Secure server on port 5003 |
| `VULNERABILITY_GUIDE_FIXATION_SECURE.md` | Detailed security documentation |

#### Start Secure Server
```bash
cd backend
npm install
npm run start:session-secure

# Server runs on http://localhost:5003
```

#### Key Security Measures
```javascript
// ✅ SECURE: Always generate server-side
const sessionId = generateSessionId();

// ✅ SECURE: Regenerate after login
function regenerateSecureSession(req, res, oldSessionId) {
  sessions.delete(oldSessionId);  // Destroy old
  const newSessionId = generateSessionId();  // Create new
  // ...
}

// ✅ SECURE: HttpOnly, Secure, SameSite flags
res.cookie('sessionId', sessionId, {
  httpOnly: true,
  secure: true,
  sameSite: 'Strict'
});

// ✅ SECURE: Bind to IP + User-Agent
function getClientFingerprint(req) {
  const userAgent = req.get('user-agent');
  const ipAddress = req.ip;
  return crypto.createHash('sha256')
    .update(`${userAgent}${ipAddress}`)
    .digest('hex');
}

// ✅ SECURE: Validate fingerprint on every request
if (session.fingerprint !== currentFingerprint) {
  sessions.delete(sessionId);
  return null; // Hijacking detected!
}
```

---

## 🔍 Comparison Guide

See the file `COMPARISON_GUIDE.md` for:
- Side-by-side code comparison
- Attack scenario walkthroughs
- Testing commands for both versions
- Learning checklist

**Quick Summary:**

| Feature | Vulnerable | Secure |
|---------|-----------|--------|
| Session Regeneration | ❌ | ✅ |
| Session Binding | ❌ | ✅ |
| HttpOnly Flag | ❌ | ✅ |
| CSRF Protection | ❌ | ✅ |
| User-Controlled IDs | ✅ | ❌ |

---

## 🧪 Testing Guide

### Test Both Servers Side-by-Side

```bash
# Terminal 1: Vulnerable server
cd backend && npm run start:session-vulnerable

# Terminal 2: Secure server
cd backend && npm run start:session-secure

# Terminal 3: Run tests
cd ..
python3 test_session_fixation_comparison.py
```

### Test 1: Session ID Control

**Vulnerable (Port 5002):**
```bash
curl http://localhost:5002/api/auth/login?sessionId=ATTACKER_KNOWS_THIS \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"password123"}' \
  -i | grep sessionId

# Shows: sessionId=ATTACKER_KNOWS_THIS
# ❌ Attacker can control the session ID!
```

**Secure (Port 5003):**
```bash
curl http://localhost:5003/api/auth/login?sessionId=ATTACKER_KNOWS_THIS \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"username":"testuser","password":"password123"}' \
  -i | grep sessionId

# Shows: sessionId=<random_server_generated_id>
# ✅ Attacker cannot control the session ID!
```

### Test 2: Session Regeneration

**Vulnerable (Port 5002):**
```bash
# Register to get pre-auth session
curl http://localhost:5002/api/auth/register \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"username":"user1","email":"user1@test.com","password":"pass123"}' \
  -c cookies_before.txt

SESSION_BEFORE=$(grep sessionId cookies_before.txt | awk '{print $7}')

# Login with same session
curl http://localhost:5002/api/auth/login \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"username":"user1","password":"pass123"}' \
  -b cookies_before.txt \
  -c cookies_after.txt

SESSION_AFTER=$(grep sessionId cookies_after.txt | awk '{print $7}')

echo "Before login: $SESSION_BEFORE"
echo "After login: $SESSION_AFTER"
# Output: Same session ID
# ❌ Session not regenerated!
```

**Secure (Port 5003):**
```bash
# Same test on secure server
# ...
echo "Before login: $SESSION_BEFORE"
echo "After login: $SESSION_AFTER"
# Output: Different session IDs
# ✅ Session regenerated!
```

### Test 3: CSRF Protection

**Vulnerable (Port 5002):**
```bash
# Logout without CSRF token (succeeds)
curl http://localhost:5002/api/auth/logout \
  -X POST \
  -H "Cookie: sessionId=..." \
  -i | grep "HTTP"

# HTTP 200 OK
# ❌ No CSRF protection!
```

**Secure (Port 5003):**
```bash
# Logout without CSRF token (fails)
curl http://localhost:5003/api/auth/logout \
  -X POST \
  -H "Cookie: sessionId=..." \
  -i | grep "HTTP"

# HTTP 403 Forbidden - CSRF validation failed
# ✅ CSRF protection working!

# Logout with CSRF token (succeeds)
curl http://localhost:5003/api/auth/logout \
  -X POST \
  -H "Cookie: sessionId=...; csrfToken=..." \
  -H "x-csrf-token: <same-token>" \
  -i | grep "HTTP"

# HTTP 200 OK
# ✅ Valid request accepted!
```

---

## 📚 Learning Path

### Level 1: Understand the Vulnerability
1. Read: `VULNERABILITY_GUIDE_FIXATION_VULNERABLE.md`
2. Study: The vulnerable code structure
3. Run: The attack proof-of-concept
4. Understand: Why session fixation is dangerous

### Level 2: Compare Implementations
1. Read: `COMPARISON_GUIDE.md`
2. Compare: Code side-by-side
3. Test: Attack scenarios on both servers
4. Document: The differences you find

### Level 3: Learn the Fixes
1. Read: `VULNERABILITY_GUIDE_FIXATION_SECURE.md`
2. Study: Security patterns and best practices
3. Understand: Why each protection matters
4. Implement: Fixes in your own projects

### Level 4: Hands-On Practice
1. Modify the vulnerable code to add fixes
2. Test your modifications
3. Compare your code to the secure version
4. Create your own test suite

---

## 🚀 Quick Start

### Option A: Study Vulnerable First
```bash
# Explore vulnerability
git checkout feature/session-fixation-vulnerable
cat VULNERABILITY_GUIDE_FIXATION_VULNERABLE.md
cat backend/middleware/session-vulnerable.js

# Start vulnerable server
cd backend && npm run start:session-vulnerable

# In another terminal, test it
python3 test_session_fixation.py
```

### Option B: Study Secure First
```bash
# Explore secure implementation
git checkout feature/session-fixation-secure
cat VULNERABILITY_GUIDE_FIXATION_SECURE.md
cat backend/middleware/session-secure.js

# Start secure server
cd backend && npm run start:session-secure

# Try to test it (attacks should fail)
python3 test_session_fixation.py  # Will fail to exploit
```

### Option C: Compare Both
```bash
# Terminal 1
git checkout feature/session-fixation-vulnerable
cd backend && npm run start:session-vulnerable

# Terminal 2
git checkout feature/session-fixation-secure
cd backend && npm run start:session-secure

# Terminal 3
# Run comparison tests
python3 test_session_comparison.py
```

---

## 📖 Documentation Files

| File | Contents |
|------|----------|
| `VULNERABILITY_GUIDE_FIXATION_VULNERABLE.md` | Details of the vulnerability, attack steps, testing guide |
| `VULNERABILITY_GUIDE_FIXATION_SECURE.md` | Security measures, remediation details, best practices |
| `COMPARISON_GUIDE.md` | Side-by-side code comparison, attack scenarios, learning checklist |
| `README.md` | Original project README |
| `QUICKSTART.md` | Quick start guide (non-session-fixation related) |

---

## 🛡️ Key Security Concepts

### Session Fixation Attack Flow
```
Attacker selects sessionId = "known_id"
        ↓
Attacker crafts URL: /login?sessionId=known_id
        ↓
Victim clicks the link
        ↓
[VULNERABLE] Server uses same sessionId
[SECURE]     Server generates new sessionId
        ↓
[VULNERABLE] Attacker uses known_id to hijack ❌
[SECURE]     Attacker's known_id is invalid ✅
```

### Defense Layers (Secure Version)

```
Layer 1: Server-side Session ID Generation
         └─ Attacker cannot control ID
         
Layer 2: Session Regeneration After Login
         └─ Old ID destroyed, new ID created
         
Layer 3: Session Binding (IP + User-Agent)
         └─ Hijacking attempt detected
         
Layer 4: HttpOnly Cookie Flag
         └─ XSS cannot steal the cookie
         
Layer 5: CSRF Token Validation
         └─ Forged requests rejected
         
Layer 6: Transport Security (HTTPS)
         └─ Man-in-the-middle attack prevented
```

---

## 🔗 External References

- [OWASP: Session Fixation](https://owasp.org/www-community/attacks/Session_fixation)
- [CWE-384: Session Fixation](https://cwe.mitre.org/data/definitions/384.html)
- [OWASP Top 10 - A07:2021](https://owasp.org/Top10/A07_2021-Identification_and_Authentication_Failures/)
- [Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

---

## ⚠️ Disclaimer

**This is an educational lab.** The vulnerable code is intentionally insecure and should NEVER be used in production. Always apply security best practices from the secure implementation.

---

## 📞 Support

Need help understanding the vulnerability or the fix? Check:
1. The comparison guide (`COMPARISON_GUIDE.md`)
2. The specific vulnerability documentation
3. The code comments (marked with ✅ or ❌)
4. The external references section

---

**Happy learning! Now you understand Session Fixation and how to prevent it. 🎓**
