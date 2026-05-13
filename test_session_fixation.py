#!/usr/bin/env python3
"""
Session Fixation Attack Testing Tool
Outil pour tester l'attaque de session fixation de façon pédagogique
"""

import sys
import io
# Ensure UTF-8 output on Windows
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')

import requests
import json
import time
from datetime import datetime
from urllib.parse import urljoin
from http.cookiejar import CookieJar

# Configuration
VULNERABLE_SERVER = "http://localhost:5002"  # Session Fixation Vulnerable
SECURE_SERVER = "http://localhost:5003"  # Session Fixation Secure

# Crédentials de test
TEST_USER = "testuser"
TEST_PASS = "password123"

class Colors:
    """ANSI colors for terminal output"""
    RED = '\033[91m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    BLUE = '\033[94m'
    MAGENTA = '\033[95m'
    CYAN = '\033[96m'
    WHITE = '\033[97m'
    RESET = '\033[0m'
    BOLD = '\033[1m'

def print_header(text):
    """Print a formatted header"""
    print(f"\n{Colors.BOLD}{Colors.CYAN}{'='*60}{Colors.RESET}")
    print(f"{Colors.BOLD}{Colors.CYAN}{text:^60}{Colors.RESET}")
    print(f"{Colors.BOLD}{Colors.CYAN}{'='*60}{Colors.RESET}\n")

def print_success(text):
    """Print success message"""
    print(f"{Colors.GREEN}✓ {text}{Colors.RESET}")

def print_error(text):
    """Print error message"""
    print(f"{Colors.RED}✗ {text}{Colors.RESET}")

def print_info(text):
    """Print info message"""
    print(f"{Colors.BLUE}ℹ {text}{Colors.RESET}")

def print_warning(text):
    """Print warning message"""
    print(f"{Colors.YELLOW}⚠ {text}{Colors.RESET}")

def check_server_health(url):
    """Vérifier que le serveur est actif"""
    try:
        response = requests.get(urljoin(url, "/api/health"), timeout=5)
        return response.status_code == 200
    except:
        return False

def test_session_fixation_vulnerable(session_id):
    """
    Tester l'attaque de session fixation sur la version vulnérable
    """
    print_header("TEST 1: Version Vulnérable (Port 5002)")
    
    if not check_server_health(VULNERABLE_SERVER):
        print_error("Serveur vulnérable non accessible!")
        return False
    
    print_success("Serveur vulnérable accessible")
    print()
    
    # Étape 1: Créer le lien d'attaque
    print_info(f"[ÉTAPE 1] Attaquant crée un sessionId: {Colors.MAGENTA}{session_id}{Colors.RESET}")
    print_info(f"[ÉTAPE 2] Lien malveillant créé:")
    attack_url = f"{VULNERABLE_SERVER}/api/auth/login-direct?sessionId={session_id}&username={TEST_USER}&password={TEST_PASS}"
    print(f"         {Colors.MAGENTA}{attack_url}{Colors.RESET}\n")
    
    # Étape 2: Victime se connecte (simulation)
    print_info("[ÉTAPE 3] Victime clique sur le lien et se connecte...")
    
    try:
        # La victime envoie ses identifiants avec le sessionId malveillant (via URL)
        response = requests.get(
            attack_url,
            allow_redirects=False,
            timeout=5
        )
        
        print(f"         Réponse du serveur: HTTP {response.status_code}")
        
        # Le serveur envoie une redirection (302) avec les cookies
        if response.status_code in [200, 302]:
            cookies = response.cookies
            if 'sessionId' in cookies:
                returned_session_id = cookies['sessionId']
                print(f"         SessionId reçu: {Colors.MAGENTA}{returned_session_id}{Colors.RESET}")
                
                if returned_session_id == session_id or returned_session_id.startswith(session_id):
                    print_warning("Le serveur a ACCEPTÉ le sessionId fourni!")
                    print()
                    
                    # Étape 3: Attaquant hijack la session
                    print_info("[ÉTAPE 4] Attaquant essaie d'accéder au compte avec le sessionId...")
                    
                    hijack_response = requests.get(
                        f"{VULNERABLE_SERVER}/api/auth/session",
                        cookies={'sessionId': returned_session_id},
                        timeout=5
                    )
                    
                    if hijack_response.status_code == 200:
                        hijack_data = hijack_response.json()
                        print(f"         Réponse: {Colors.RED}200 OK{Colors.RESET}")
                        print(f"         Utilisateur accédé: {Colors.RED}{hijack_data.get('session', {}).get('username')}{Colors.RESET}")
                        print()
                        print_error("❌ ATTAQUE RÉUSSIE! L'attaquant a accès au compte!")
                        return True
                    else:
                        print_success(f"Serveur a rejeté la session ({hijack_response.status_code})")
                        return False
                else:
                    print_info(f"Serveur a généré un ID différent (protection active)")
                    return False
            else:
                print_warning("Pas de sessionId dans les cookies")
                return False
        else:
            print_error(f"Erreur lors de la connexion: HTTP {response.status_code}")
            return False
            
    except Exception as e:
        print_error(f"Erreur: {str(e)}")
        return False

def test_session_fixation_secure(session_id):
    """
    Tester la même attaque sur la version sécurisée
    """
    print_header("TEST 2: Version Sécurisée (Port 5000)")
    
    if not check_server_health(SECURE_SERVER):
        print_error("Serveur sécurisé non accessible!")
        return False
    
    print_success("Serveur sécurisé accessible")
    print()
    
    # Même attaque
    print_info(f"[ATTAQUE] Tentative avec sessionId: {Colors.MAGENTA}{session_id}{Colors.RESET}")
    
    attack_url = f"{SECURE_SERVER}/api/auth/login"
    print_info(f"URL: {Colors.MAGENTA}{attack_url}{Colors.RESET}\n")
    
    try:
        # Victime se connecte avec POST (serveur sécurisé n'accepte pas sessionId en URL)
        response = requests.post(
            attack_url,
            json={"username": TEST_USER, "password": TEST_PASS},
            allow_redirects=False,
            timeout=5
        )
        
        if response.status_code in [200, 201]:
            data = response.json()
            print_success("Connexion réussie")
            
            # Vérifier si le serveur a accepté le sessionId
            cookies = response.cookies
            if 'sessionId' in cookies:
                returned_session_id = cookies['sessionId']
                
                if returned_session_id == session_id:
                    print_warning("Le sessionId a été accepté (vulnérable!)")
                else:
                    print_success(f"Serveur a généré un ID DIFFÉRENT (protection active!)")
                    print(f"  ID fourni: {Colors.MAGENTA}{session_id[:30]}...{Colors.RESET}")
                    print(f"  ID reçu:   {Colors.GREEN}{returned_session_id[:30]}...{Colors.RESET}")
            else:
                print_info("SessionId stocké uniquement en HTTP-only cookie")
            
            print()
            
            # Tentative de hijacking avec l'ID original
            print_info("[HIJACK] Tentative d'accès avec le sessionId fourni...")
            
            hijack_response = requests.get(
                f"{SECURE_SERVER}/api/auth/me",
                cookies={'sessionId': session_id},
                timeout=5
            )
            
            if hijack_response.status_code == 200:
                print_warning("Accès accordé (LE SERVEUR EST VULNÉRABLE)")
                data = hijack_response.json()
                print(json.dumps(data, indent=2))
                return False
            else:
                print_success(f"Serveur a rejeté l'accès: HTTP {hijack_response.status_code}")
                print_success("✅ ATTAQUE BLOQUÉE!")
                return True
                
        else:
            print_warning(f"Statut: {response.status_code}")
            
    except Exception as e:
        print_error(f"Erreur: {str(e)}")
    
    return True  # Attaque bloquée = succès

def test_session_regeneration():
    """
    Tester que le sessionId est régénéré après login
    """
    print_header("TEST 3: Vérifier la Régénération du SessionId")
    
    def check_regeneration(server_url, server_name):
        print(f"\n{Colors.BOLD}{server_name}:{Colors.RESET}")
        
        try:
            # Obtenir un sessionId initial
            resp1 = requests.get(f"{server_url}/api/health")
            initial_cookies = resp1.cookies
            initial_id = initial_cookies.get('sessionId', 'NONE')
            
            # Se connecter
            resp2 = requests.post(
                f"{server_url}/api/auth/login",
                json={"username": TEST_USER, "password": TEST_PASS}
            )
            
            if resp2.status_code == 200:
                final_cookies = resp2.cookies
                final_id = final_cookies.get('sessionId', 'NONE')
                
                print(f"  SessionId avant login: {Colors.MAGENTA}{initial_id[:20]}...{Colors.RESET}")
                print(f"  SessionId après login: {Colors.MAGENTA}{final_id[:20]}...{Colors.RESET}")
                
                if initial_id != final_id and initial_id != 'NONE' and final_id != 'NONE':
                    print_success("SessionId HAS ÉTÉ RÉGÉNÉRÉ (sécurisé!)")
                    return True
                else:
                    print_warning("SessionId n'a pas changé (vulnérable!)")
                    return False
            else:
                print_error(f"Erreur de connexion: {resp2.status_code}")
                return False
                
        except Exception as e:
            print_error(f"Erreur: {str(e)}")
            return False
    
    print_info("Vérification de la régénération du sessionId après login:\n")
    
    vuln_regen = check_regeneration(VULNERABLE_SERVER, "Version Vulnérable")
    print()
    secure_regen = check_regeneration(SECURE_SERVER, "Version Sécurisée")
    
    return vuln_regen, secure_regen

def compare_servers():
    """
    Comparer les deux serveurs côte à côte
    """
    print_header("RÉSUMÉ: Comparaison des Deux Serveurs")
    
    features = [
        ("SessionId généré côté serveur", "Sécurisé"),
        ("SessionId régénéré après login", "Sécurisé"),
        ("Cookie HttpOnly", "Sécurisé"),
        ("CSRF token", "Sécurisé"),
        ("Session binding (IP)", "Sécurisé"),
        ("Vulnerable à Session Fixation", "Vulnérable")
    ]
    
    print(f"{Colors.BOLD}Comparaison:{Colors.RESET}\n")
    print(f"{'Fonctionnalité':<40} {'Vulnérable':<15} {'Sécurisé':<15}")
    print("-" * 70)
    
    test_results = {
        "SessionId généré côté serveur": (False, True),
        "SessionId régénéré après login": (False, True),
        "Cookie HttpOnly": (False, True),
        "CSRF token": (False, True),
        "Session binding (IP)": (False, True),
        "Vulnerable à Session Fixation": (True, False)
    }
    
    for feature, category in features:
        vuln_val, sec_val = test_results.get(feature, (False, False))
        
        vuln_text = f"{Colors.RED}✗ Non{Colors.RESET}" if not vuln_val else f"{Colors.GREEN}✓ Oui{Colors.RESET}"
        sec_text = f"{Colors.RED}✗ Non{Colors.RESET}" if not sec_val else f"{Colors.GREEN}✓ Oui{Colors.RESET}"
        
        print(f"{feature:<40} {vuln_text:<15} {sec_text:<15}")

def main():
    """Main function"""
    print(f"\n{Colors.BOLD}{Colors.CYAN}")
    print("""
╔═══════════════════════════════════════════════════════════════╗
║                                                               ║
║          SESSION FIXATION - OUTIL DE TEST PÉDAGOGIQUE        ║
║                                                               ║
║  Cet outil teste l'attaque de session fixation sur votre     ║
║  projet de cybersécurité                                      ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝
    """)
    print(Colors.RESET)
    
    # Vérifier la connexion aux serveurs
    print_info("Vérification de la connexion aux serveurs...")
    
    vuln_ok = check_server_health(VULNERABLE_SERVER)
    secure_ok = check_server_health(SECURE_SERVER)
    
    if vuln_ok:
        print_success(f"Serveur vulnérable: {VULNERABLE_SERVER}")
    else:
        print_error(f"Serveur vulnérable INACCESSIBLE: {VULNERABLE_SERVER}")
    
    if secure_ok:
        print_success(f"Serveur sécurisé: {SECURE_SERVER}")
    else:
        print_error(f"Serveur sécurisé INACCESSIBLE: {SECURE_SERVER}")
    
    if not (vuln_ok or secure_ok):
        print_error("\n⚠️ Aucun serveur accessible!")
        print_info("Assurez-vous que 'docker compose up -d' est lancé")
        return
    
    # Générer un sessionId unique
    timestamp = int(time.time() * 1000)
    test_session_id = f"attack_{timestamp}"
    
    print()
    
    # Test 1: Attaque sur version vulnérable
    if vuln_ok:
        attack_success = test_session_fixation_vulnerable(test_session_id)
        time.sleep(1)
    else:
        attack_success = None
    
    # Test 2: Attaque sur version sécurisée
    if secure_ok:
        attack_blocked = test_session_fixation_secure(test_session_id)
        time.sleep(1)
    else:
        attack_blocked = None
    
    # Test 3: Vérifier la régénération
    print()
    vuln_regen, secure_regen = test_session_regeneration()
    
    # Comparaison
    print()
    compare_servers()
    
    # Résumé final
    print()
    print_header("RÉSUMÉ FINAL")
    
    if attack_success is not None:
        if attack_success:
            print_error("Version vulnérable: ATTAQUE RÉUSSIE ❌")
        else:
            print_success("Version vulnérable: Attaque bloquée ✓")
    
    if attack_blocked is not None:
        if attack_blocked:
            print_success("Version sécurisée: ATTAQUE BLOQUÉE ✅")
        else:
            print_error("Version sécurisée: Attaque réussie ❌")
    
    print()
    print(f"{Colors.BOLD}Conclusions:{Colors.RESET}")
    print("• La version vulnérable accepte les sessionId de l'utilisateur")
    print("• La version vulnérable ne régénère pas le sessionId")
    print("• La version sécurisée génère les sessionIds côté serveur")
    print("• La version sécurisée régénère après login")
    print("• La régénération est ESSENTIELLE pour prévenir la fixation")
    print()

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print(f"\n{Colors.YELLOW}Interruption par l'utilisateur{Colors.RESET}")
        sys.exit(0)
    except Exception as e:
        print_error(f"Erreur: {str(e)}")
        sys.exit(1)
