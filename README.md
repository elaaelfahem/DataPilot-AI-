# DataPilot AI — Agent intelligent d'analyse de données

**Projet 8 · Module IA avancée · ENSTAB**  
Elaa Elfahem — Digitalisation et Analyse de Données

DataPilot AI automatise l'analyse exploratoire d'un fichier CSV à travers un workflow agentique conditionnel. Il détecte automatiquement les types des variables, évalue la qualité des données, sélectionne les outils statistiques appropriés, produit des visualisations interactives et génère des conclusions vérifiables. Le rapport JSON peut être téléchargé depuis l'interface.

## Objectifs et fonctionnalités

- Importer un CSV (virgule, point-virgule ou tabulation) ou utiliser un jeu d'exemple synthétique.
- Inspecter les dimensions, valeurs manquantes, doublons, types et valeurs distinctes.
- Calculer moyenne, médiane, écart-type d'échantillon, minimum, maximum et valeurs atypiques (règle IQR).
- Construire automatiquement les histogrammes, fréquences catégorielles, taux de complétude et nuages de points.
- Calculer le coefficient de Pearson sur les observations complètes par paire, sans l'interpréter comme une causalité.
- Choisir dynamiquement la branche numérique ou catégorielle et afficher le parcours effectué.
- Générer une interprétation déterministe fondée sur les résultats numériques, sans inventer de statistiques ni dépendre d'une API LLM externe.

## Architecture

```mermaid
flowchart TD
    A[Interface web : fichier CSV] --> B[API HTTP Python]
    B --> C[LangGraph : ingestion CSV]
    C --> D[Profilage Pandas]
    D --> E{Variables numériques ?}
    E -->|Oui| F[Outils statistiques numériques]
    E -->|Non| G[Fréquences catégorielles]
    F --> H{Au moins 2 variables numériques ?}
    H -->|Oui| I[Corrélations de Pearson]
    H -->|Non| J[Données de visualisation]
    G --> J
    I --> K[Rapport et interprétation]
    J --> K
    K --> L[Dashboard HTML / CSS / JavaScript]
    L --> M[Export JSON]
```

### Technologies

| Composant | Technologie | Rôle |
|---|---|---|
| Orchestration principale | LangGraph / Python | État partagé, nœuds spécialisés, transitions conditionnelles |
| Analyse | Pandas | Profilage, agrégations, corrélations, statistiques |
| API locale | Python (HTTP natif) ou Node.js | Validation, exécution du moteur, réponse JSON |
| Interface | HTML, CSS, JavaScript, Canvas | Tableau de bord, interactions et export |
| Démo alternative | Node.js natif | Analyse hors ligne sans installation Python ; n'exécute pas LangGraph |
| Tests | node:test, unittest, Playwright | Tests unitaires, API et scénario navigateur |
| CI | GitHub Actions | Vérification des deux moteurs et capture automatisée |

Le moteur de cours est `src/agent.py`. Les nœuds travaillent sur un `State` typé, qui contient le CSV, le DataFrame, les types de colonnes et le résultat. Les transitions `add_conditional_edges` sélectionnent les outils selon les données ; le processus n'est pas un LLM autonome, mais un agent analytique à décisions explicites et reproductibles.

### Étapes de réalisation

1. Définir le contrat CSV d'entrée et le schéma JSON de sortie.
2. Implémenter l'ingestion, le contrôle de format et le profilage.
3. Créer les outils Pandas spécialisés et le graphe conditionnel LangGraph.
4. Développer une API locale et un tableau de bord interactif commun aux deux moteurs.
5. Implémenter l'interprétation basée sur les résultats et l'export JSON.
6. Ajouter un dataset synthétique, les tests et la CI avec génération des captures.

## Installation et exécution

### Mode complet LangGraph (recommandé pour l'évaluation)

Prérequis : Python 3.12 ou 3.13 et Git. Node.js 20+ est facultatif pour le mode démo et les tests JavaScript. Si Python manque, installer depuis [python.org/downloads/windows](https://www.python.org/downloads/windows/) (sur Windows, cocher *Add Python to PATH*).

Depuis la racine du dépôt, sous Windows/PowerShell :

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

Le script `setup-windows.ps1` regroupe également l'installation dans un environnement virtuel, les tests Python et le lancement du moteur complet. Exécuter le script depuis un terminal PowerShell normal si la politique de scripts locale le permet.

Sous Linux/macOS :

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python app.py
```

Ouvrir **http://127.0.0.1:3000**, ou l'adresse imprimée dans le terminal si le port 3000 est indisponible. Pour demander directement un port libre : `python app.py --port 0`. Le moteur affiché doit être **Python · LangGraph**. Le fichier `sales_demo.csv` s'affiche automatiquement. Utiliser « Importer un CSV » pour analyser d'autres données. Arrêter le serveur avec `Ctrl+C`.

### Mode démo hors ligne (sans Python ni bibliothèque npm)

```bash
node server.mjs
```

L'interface indique **Node · Démo locale**. Ce mode partage l'interface et les types d'analyse, mais ne remplace pas le moteur LangGraph pour démontrer l'orchestration du module. Pour réinitialiser le mode sur PowerShell : `Remove-Item Env:DATAPILOT_ENGINE -ErrorAction SilentlyContinue`.

## Démonstration et résultats

### Captures de l'application en fonctionnement

**Analyse numérique et tableau de bord complet** — moteur Python · LangGraph actif, calculs sur `sales_demo.csv`.

![Dashboard DataPilot AI — analyse du jeu de ventes](docs/dashboard.jpg)

**Adaptation aux données catégorielles** — import d'un CSV textuel, sélection de la branche catégorielle et désactivation des statistiques numériques inapplicables.

![Dashboard DataPilot AI — analyse catégorielle](docs/categorical-dashboard.jpg)

### Données et rapport

Le jeu `data/sales_demo.csv` est **synthétique** : ventes, régions, canaux, unités, revenus, budget publicitaire et satisfaction. Il contient volontairement des données manquantes, un doublon et une valeur atypique.

| Indicateur | Résultat calculé par le moteur LangGraph |
|---|---:|
| Observations | 32 |
| Variables | 6 |
| Variables numériques | 4 |
| Cellules manquantes | 2 |
| Doublons supplémentaires | 1 |
| Complétude des cellules | 98,96 % |

Le rapport d'analyse effectivement calculé par LangGraph est disponible dans [docs/langgraph-demo-report.json](docs/langgraph-demo-report.json). Le [rapport du moteur de démo](docs/demo-report.json) et la [démonstration HTML autonome](docs/demo.html), qui peut être ouverte directement dans un navigateur, permettent aussi une exploration sans Python. Pour capturer l'interface réelle, après installation de Node.js et Playwright :

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
DATAPILOT_ENGINE=python PYTHON_BIN="$PWD/.venv/bin/python" npm run capture
```

Sous PowerShell, avant `npm run capture`, renseigner `$env:DATAPILOT_ENGINE = 'python'` et `$env:PYTHON_BIN = (Resolve-Path .\.venv\Scripts\python.exe).Path`. Sans ces variables, la capture utilise le moteur Node de démo.

Le scénario charge le dataset, change la distribution, importe un CSV catégoriel, vérifie un CSV invalide, revient au dataset de démonstration et enregistre `docs/dashboard.png`. Il est également configuré dans GitHub Actions : ouvrir **Actions → DataPilot validation → dernier run → Artifacts → datapilot-dashboard** pour récupérer une capture de l'exécution automatisée. Les deux captures JPEG incluses ci-dessus proviennent de la vérification réelle dans le navigateur.

## Tests

```bash
npm test
```

Tests du moteur Python (depuis la racine, après installation des dépendances) :

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'test_*.py' -v
```

**État de validation local : 16 tests réussis sur 16** ([détails](docs/test-results.txt)) : 7 tests Python/LangGraph (dont 3 tests HTTP) et 9 tests Node/API. Validation réalisée avec Python 3.13.17, LangGraph 1.3.5, Pandas 3.1.2 et Node.js 24.24.0. Vérification réelle du navigateur : affichage sur les dispositions responsive et desktop, sélection des graphiques, import d'un CSV catégoriel, rejet d'un CSV invalide, retour au jeu d'exemple et téléchargement du rapport JSON du moteur LangGraph. Le scénario Playwright automatisé est aussi configuré pour s'exécuter lors du push.

## Organisation du dépôt

```text
DataPilot-AI/
├── .github/workflows/ci.yml   # Test et capture CI
├── data/sales_demo.csv        # Dataset synthétique
├── docs/                     # Rapport et preuves de tests
├── public/                   # Interface web
├── scripts/capture-demo.mjs  # Scénario E2E et capture
├── src/agent.py              # Moteur principal LangGraph/Pandas
├── src/core.mjs              # Moteur de démonstration hors ligne
├── tests/                    # Tests Node et Python
├── app.py                    # Serveur HTTP Python / LangGraph
├── server.mjs                # Serveur HTTP
├── requirements.txt         # Dépendances Python
└── package.json              # Scripts Node
```

## Limites et améliorations

- Analyse exploratoire, non prédictive : pas de causalité, de recommandations métier autonomes ni de validation scientifique des décisions.
- Les variables numériques utilisent le point décimal ; les chaînes positives/négatives sont détectées lorsque toutes les valeurs non manquantes d'une colonne sont numériques. Les dates restent catégorielles.
- Limites : CSV UTF-8, 2 Mo, 25 000 lignes, 80 colonnes ; maximum 300 points par nuage et 12 paires de corrélation affichées.
- Les valeurs atypiques ne sont jamais supprimées automatiquement. La complétude n'est pas une mesure exhaustive de qualité.
- Évolutions : gestion de dates, séries temporelles, filtres de données, corrélation de Spearman, imputation contrôlée, questions en langage naturel via Ollama en complément (avec validation des chiffres).

**Confidentialité :** l'application écoute uniquement sur l'interface locale. Les fichiers ne sont pas stockés par le serveur ni transmis à un service externe ; le rapport contient un aperçu des données et doit être partagé avec précaution.
