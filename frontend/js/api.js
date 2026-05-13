const SECURE_API = 'http://localhost:5000/api';
const VULNERABLE_API = 'http://localhost:5001/api';
const SESSION_FIXATION_API = 'http://localhost:5002/api';
let API_URL = SECURE_API;
let currentUser = null;
let isVulnerableMode = false;
let isSessionFixationMode = false;
let fixedSessionId = null;

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  detectSessionFixationAttack();
  loadUserFromStorage();
  updateNavigation();
  loadBackendMode();
});

// Cookie-backed session state for the intentionally CSRF-vulnerable lab.
function saveUserToStorage(user) {
  currentUser = user;
  // Also save to cookie so it persists across page loads
  if (user) {
    const userJson = encodeURIComponent(JSON.stringify(user));
    document.cookie = `currentUser=${userJson}; path=/; max-age=604800`;
  }
}

// ⚠️ DETECT SESSION FIXATION ATTACK
function detectSessionFixationAttack() {
  const params = new URLSearchParams(window.location.search);
  const sessionId = params.get('sessionId');
  
  if (sessionId) {
    console.warn('🚨 [SESSION FIXATION] Detected fixed sessionId in URL:', sessionId);
    fixedSessionId = sessionId;
    isSessionFixationMode = true;
    
    // Store in cookie for later use
    document.cookie = `sessionId=${sessionId}; path=/; max-age=86400`;
    document.cookie = `isSessionFixation=true; path=/; max-age=86400`;
    
    // Use session fixation backend
    API_URL = SESSION_FIXATION_API;
    isVulnerableMode = false;
    
    // Show warning to victim (for educational purposes)
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        showSessionFixationWarning(sessionId);
      });
    } else {
      showSessionFixationWarning(sessionId);
    }
  }
}

function showSessionFixationWarning(sessionId) {
  const notification = document.getElementById('notification');
  if (notification) {
    showNotification(
      '⚠️ DEBUG: Session Fixation Detected! SessionId: ' + sessionId.substring(0, 20) + '...',
      'warning'
    );
  }
}

function loadUserFromStorage() {
  const cookie = document.cookie
    .split('; ')
    .find((row) => row.startsWith('currentUser='));

  if (cookie) {
    try {
      currentUser = JSON.parse(decodeURIComponent(cookie.split('=')[1]));
    } catch (error) {
      currentUser = null;
    }
  }
}

// Backend mode toggle
function loadBackendMode() {
  // Si déjà en mode session fixation, ne pas modifier
  if (isSessionFixationMode) {
    console.log('🚨 [SESSION FIXATION MODE] Active - Using backend 5002');
    return;
  }
  
  const saved = localStorage.getItem('useVulnerableBackend');
  if (saved === 'true') {
    isVulnerableMode = true;
    API_URL = VULNERABLE_API;
  } else {
    isVulnerableMode = false;
    API_URL = SECURE_API;
  }
}

function setBackendMode(vulnerable) {
  // Don't allow switching if in session fixation mode
  if (isSessionFixationMode) {
    console.warn('🚨 [SESSION FIXATION] Cannot switch backends during attack');
    return;
  }
  
  isVulnerableMode = vulnerable;
  API_URL = vulnerable ? VULNERABLE_API : SECURE_API;
  localStorage.setItem('useVulnerableBackend', vulnerable ? 'true' : 'false');
}

async function logout() {
  try {
    await apiCall('/auth/logout', { method: 'POST' });
  } catch (error) {
    console.warn(error.message);
  }
  // Clear all auth-related data
  currentUser = null;
  // Clear currentUser cookie
  document.cookie = 'currentUser=; path=/; max-age=0';
  document.cookie = 'authToken=; path=/; max-age=0';
  updateNavigation();
  window.location.href = 'login.html';
}

// API Calls
async function apiCall(endpoint, options = {}) {
  let url = `${API_URL}${endpoint}`;
  
  // ⚠️ SESSION FIXATION: Add fixed sessionId to URL if in attack mode
  if (isSessionFixationMode && fixedSessionId) {
    const separator = url.includes('?') ? '&' : '?';
    url += `${separator}sessionId=${fixedSessionId}`;
  }
  
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: isVulnerableMode || isSessionFixationMode ? 'omit' : 'include'
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'API Error');
  }

  return await response.json();
}

// Register
async function register(username, email, password) {
  try {
    // Use different endpoint based on backend mode
    const endpoint = isVulnerableMode ? '/vulnerable/register' : '/auth/register';
    const data = await apiCall(endpoint, {
      method: 'POST',
      body: JSON.stringify({ username, email, password })
    });
    saveUserToStorage(data.user);
    showNotification('Registration successful!', 'success');
    window.location.href = 'home.html';
  } catch (error) {
    showNotification(error.message, 'error');
  }
}

// Login
async function login(email, password) {
  try {
    // Use different endpoint based on backend mode
    const endpoint = isVulnerableMode ? '/vulnerable/login' : '/auth/login';
    const data = await apiCall(endpoint, {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    saveUserToStorage(data.user);
    showNotification('Login successful!', 'success');
    window.location.href = 'home.html';
  } catch (error) {
    showNotification(error.message, 'error');
  }
}

// Login with username
async function loginWithUsername(username, password) {
  try {
    // Determine endpoint based on backend
    let endpoint = '/auth/login';
    
    if (isVulnerableMode && !isSessionFixationMode) {
      endpoint = '/vulnerable/login';
    } else if (isSessionFixationMode) {
      // ⚠️ SESSION FIXATION: Use auth/login endpoint (works with 5002)
      endpoint = '/auth/login';
    }
    
    const data = await apiCall(endpoint, {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    
    saveUserToStorage(data.user);
    
    // ⚠️ SESSION FIXATION: Log the attack
    if (isSessionFixationMode) {
      console.warn('🚨 [SESSION FIXATION] Login successful with fixed sessionId:', fixedSessionId);
      showNotification(
        '✅ Connecté avec sessionId fixe! (Attaque en cours...)',
        'warning'
      );
    } else {
      showNotification('Login successful!', 'success');
    }
    
    window.location.href = 'home.html';
  } catch (error) {
    showNotification(error.message, 'error');
  }
}

// Articles
async function getArticles() {
  try {
    return await apiCall('/articles');
  } catch (error) {
    showNotification(error.message, 'error');
    return [];
  }
}

// Get articles with filters
async function getArticlesFiltered(search = '', category = '', startDate = '', endDate = '') {
  try {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (category && category !== 'All') params.append('category', category);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);

    const queryString = params.toString();
    const endpoint = queryString ? `/articles?${queryString}` : '/articles';
    return await apiCall(endpoint);
  } catch (error) {
    showNotification(error.message, 'error');
    return [];
  }
}

async function getArticle(id) {
  try {
    return await apiCall(`/articles/${id}`);
  } catch (error) {
    showNotification(error.message, 'error');
    return null;
  }
}

async function createArticle(title, content, category, imageData = null) {
  try {
    const data = await apiCall('/articles', {
      method: 'POST',
      body: JSON.stringify({ title, content, category, image: imageData })
    });
    showNotification('Article created successfully!', 'success');
    return data.article;
  } catch (error) {
    showNotification(error.message, 'error');
    return null;
  }
}

async function updateArticle(id, title, content, category, imageData = null) {
  try {
    const payload = { title, content, category };
    if (imageData) payload.image = imageData;
    const data = await apiCall(`/articles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    showNotification('Article updated successfully!', 'success');
    return data.article;
  } catch (error) {
    showNotification(error.message, 'error');
    return null;
  }
}

async function deleteArticle(id) {
  try {
    await apiCall(`/articles/${id}`, { method: 'DELETE' });
    showNotification('Article deleted successfully!', 'success');
    return true;
  } catch (error) {
    showNotification(error.message, 'error');
    return false;
  }
}

// Comments
async function getComments(articleId) {
  try {
    return await apiCall(`/comments/article/${articleId}`);
  } catch (error) {
    showNotification(error.message, 'error');
    return [];
  }
}

async function createComment(content, articleId) {
  try {
    const data = await apiCall('/comments', {
      method: 'POST',
      body: JSON.stringify({ content, articleId })
    });
    showNotification('Comment added!', 'success');
    return data.comment;
  } catch (error) {
    showNotification(error.message, 'error');
    return null;
  }
}

async function deleteComment(id) {
  try {
    await apiCall(`/comments/${id}`, { method: 'DELETE' });
    showNotification('Comment deleted!', 'success');
    return true;
  } catch (error) {
    showNotification(error.message, 'error');
    return false;
  }
}

// Admin
async function getUsers() {
  try {
    return await apiCall('/admin/users');
  } catch (error) {
    showNotification(error.message, 'error');
    return [];
  }
}

async function getStats() {
  try {
    return await apiCall('/admin/stats');
  } catch (error) {
    showNotification(error.message, 'error');
    return null;
  }
}

async function deactivateUser(userId) {
  try {
    await apiCall(`/admin/users/${userId}/deactivate`, { method: 'PUT' });
    showNotification('User deactivated!', 'success');
    return true;
  } catch (error) {
    showNotification(error.message, 'error');
    return false;
  }
}

// UI Helpers
function updateNavigation() {
  const userMenu = document.getElementById('userMenu');
  if (!userMenu) return;

  if (currentUser) {
    userMenu.innerHTML = `
      <span>${currentUser.username}</span>
      ${currentUser.role === 'admin' ? '<a href="admin.html" class="nav-link">Dashboard</a>' : ''}
      <a href="create-article.html" class="nav-link">Write</a>
      <button onclick="logout()" class="btn btn-primary">Logout</button>
    `;
  } else {
    userMenu.innerHTML = `
      <a href="login.html" class="nav-link">Login</a>
      <a href="register.html" class="btn btn-primary">Sign Up</a>
    `;
  }
}

function checkAuth() {
  if (!currentUser) {
    window.location.href = 'login.html';
    return false;
  }
  return true;
}

function checkAdmin() {
  if (!currentUser || currentUser.role !== 'admin') {
    window.location.href = 'home.html';
    return false;
  }
  return true;
}

function showNotification(message, type = 'info') {
  const container = document.getElementById('notifications') || createNotificationContainer();
  const alert = document.createElement('div');
  alert.className = `alert alert-${type}`;
  alert.innerHTML = `
    <span>${message}</span>
    <button class="alert-close" onclick="this.parentElement.remove()">x</button>
  `;
  container.appendChild(alert);

  setTimeout(() => alert.remove(), 5000);
}

function createNotificationContainer() {
  const container = document.createElement('div');
  container.id = 'notifications';
  container.style.cssText = 'position: fixed; top: 80px; right: 20px; z-index: 999; width: 300px;';
  document.body.appendChild(container);
  return container;
}

function formatDate(dateString) {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function submitComment(articleId) {
  if (!currentUser) {
    window.location.href = 'login.html';
    return;
  }

  const content = document.getElementById('commentContent').value;
  if (!content.trim()) {
    showNotification('Please write a comment', 'error');
    return;
  }

  const success = await createComment(content, articleId);
  if (success) {
    document.getElementById('commentContent').value = '';
    loadComments(articleId);
  }
}

async function deactivateUserConfirm(userId, username) {
  if (confirm(`Deactivate user "${username}"?`)) {
    const success = await deactivateUser(userId);
    if (success) {
      loadDashboard();
    }
  }
}

async function viewUserActivity(userId) {
  try {
    const response = await apiCall(`/admin/users/${userId}/activity`);
    alert(`Activity for ${response.user.username}:\nArticles: ${response.articles}\nComments: ${response.comments}\nLast Login: ${response.lastLogin ? formatDate(response.lastLogin) : 'Never'}`);
  } catch (error) {
    showNotification(error.message, 'error');
  }
}
