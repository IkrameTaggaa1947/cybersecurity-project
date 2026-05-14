#!/usr/bin/env python3
import json
import urllib.parse
import urllib.request
import http.cookiejar
import random
import time
from urllib.error import HTTPError


def unique_username(prefix):
    return f"{prefix}_{int(time.time())}_{random.randint(1000,9999)}"


class SessionClient:
    def __init__(self, base_url):
        self.base_url = base_url.rstrip('/')
        self.cookie_jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookie_jar)
        )

    def build_url(self, path, params=None):
        url = self.base_url + path
        if params:
            url += '?' + urllib.parse.urlencode(params)
        return url

    def request(self, method, path, data=None, headers=None, params=None):
        url = self.build_url(path, params)
        body = None
        request_headers = {'Accept': 'application/json'}
        if headers:
            request_headers.update(headers)

        if data is not None:
            body = json.dumps(data).encode('utf-8')
            request_headers['Content-Type'] = 'application/json'

        request = urllib.request.Request(url, data=body, headers=request_headers, method=method)
        try:
            response = self.opener.open(request)
            text = response.read().decode('utf-8')
            return response.getcode(), text
        except HTTPError as error:
            content = error.read().decode('utf-8')
            return error.code, content

    def get_cookie(self, name):
        for cookie in self.cookie_jar:
            if cookie.name == name:
                return cookie.value
        return None

    def set_cookie(self, name, value):
        parsed = urllib.parse.urlparse(self.base_url)
        cookie = http.cookiejar.Cookie(
            version=0,
            name=name,
            value=value,
            port=None,
            port_specified=False,
            domain=parsed.hostname,
            domain_specified=True,
            domain_initial_dot=False,
            path='/',
            path_specified=True,
            secure=False,
            expires=None,
            discard=True,
            comment=None,
            comment_url=None,
            rest={},
            rfc2109=False,
        )
        self.cookie_jar.set_cookie(cookie)


def parse_json(text):
    try:
        return json.loads(text)
    except Exception:
        return {'raw': text}


def assert_true(condition, message):
    if not condition:
        raise AssertionError(message)


def create_user(client, username, email, password):
    code, body = client.request('POST', '/api/auth/register', data={
        'username': username,
        'email': email,
        'password': password
    })
    data = parse_json(body)
    assert_true(code == 201, f'User registration failed: {data}')
    return data


def test_vulnerable_branch():
    print('=== Testing vulnerable branch (http://localhost:5002) ===')
    client = SessionClient('http://localhost:5002')
    attacker_session_id = 'attacker_known_id_1234'

    username = unique_username('fixation_vuln')
    email = f'{username}@example.com'
    password = 'password123'
    create_user(client, username, email, password)

    code, body = client.request(
        'POST',
        '/api/auth/login',
        params={'sessionId': attacker_session_id},
        data={'username': username, 'password': password}
    )
    data = parse_json(body)
    print(f'Login response code: {code}')
    print(f'Login response body: {data}')

    session_cookie = client.get_cookie('sessionId')
    print(f'Cookie sessionId after login: {session_cookie}')

    assert_true(code == 200, 'Vulnerable login should return HTTP 200')
    assert_true(session_cookie == attacker_session_id,
                'Vulnerable branch should preserve attacker-controlled sessionId')

    code, body = client.request('GET', '/api/auth/me')
    data = parse_json(body)
    print(f'/api/auth/me response code: {code}')
    print(f'/api/auth/me response body: {data}')
    assert_true(code == 200, 'Vulnerable branch should allow access with attacker-controlled session')

    print('✅ Vulnerable branch behavior confirmed: session fixation is exploitable.')


def test_secure_branch():
    print('\n=== Testing secure branch (http://localhost:5003) ===')
    client = SessionClient('http://localhost:5003')
    attacker_session_id = 'attacker_known_id_1234'

    username = unique_username('fixation_secure')
    email = f'{username}@example.com'
    password = 'password123'
    create_user(client, username, email, password)

    code, body = client.request(
        'POST',
        '/api/auth/login',
        params={'sessionId': attacker_session_id},
        data={'username': username, 'password': password}
    )
    data = parse_json(body)
    print(f'Login response code: {code}')
    print(f'Login response body: {data}')

    session_cookie = client.get_cookie('sessionId')
    print(f'Cookie sessionId after login: {session_cookie}')

    assert_true(code == 200, 'Secure login should return HTTP 200')
    assert_true(session_cookie is not None, 'Secure branch must set a sessionId cookie')
    assert_true(session_cookie != attacker_session_id,
                'Secure branch must not accept attacker-controlled sessionId')

    assert_true('csrfToken' in data and data['csrfToken'],
                'Secure branch should return a CSRF token after login')

    mock_client = SessionClient('http://localhost:5003')
    mock_client.set_cookie('sessionId', attacker_session_id)
    code, body = mock_client.request('GET', '/api/auth/me')
    print(f'Replay attacker session code: {code}')
    print(f'Replay attacker session body: {body}')
    assert_true(code == 401, 'Secure branch must reject requests using the attacker-controlled sessionId')

    print('✅ Secure branch behavior confirmed: session fixation is blocked.')


if __name__ == '__main__':
    try:
        test_vulnerable_branch()
        test_secure_branch()
        print('\nAll tests passed. The vulnerable branch is exploitable and the secure branch is protected.')
    except AssertionError as error:
        print(f'❌ TEST FAILED: {error}')
        raise
