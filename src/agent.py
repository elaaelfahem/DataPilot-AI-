"""Primary course implementation: LangGraph state machine and Pandas tools."""
from __future__ import annotations
import csv
import io
import json
import math
import re
import sys
from typing import TypedDict, Any
import pandas as pd
from langgraph.graph import StateGraph, START, END


class State(TypedDict, total=False):
    csv: str
    filename: str
    frame: Any
    numeric: list[str]
    categorical: list[str]
    result: dict


def rounded(value, digits=2):
    return round(float(value), digits)


def ingestion(state: State) -> dict:
    raw = state['csv']
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError('Le fichier CSV est vide.')
    if len(raw.encode('utf-8')) > 2_000_000:
        raise ValueError('Taille maximale : 2 Mo.')
    raw = raw.removeprefix('\ufeff')
    candidates = []
    for delimiter in [',', ';', '\t']:
        try:
            records = [[v.strip() for v in row] for row in csv.reader(io.StringIO(raw), delimiter=delimiter, strict=True)]
            records = [row for row in records if any(row)]
            if not records:
                continue
            width = len(records[0])
            score = width * 100 + sum(len(row) == width for row in records) / len(records) if width > 1 else 0
            candidates.append((score, records))
        except csv.Error:
            continue
    if not candidates:
        raise ValueError('CSV invalide.')
    _, records = max(candidates, key=lambda item: item[0])
    if len(records) < 2:
        raise ValueError('Le CSV doit contenir un en-tête et au moins une ligne.')
    header, *rows = records
    if len(header) > 80 or len(rows) > 25_000:
        raise ValueError('Limite : 80 colonnes et 25 000 lignes.')
    if not all(header) or len(set(header)) != len(header):
        raise ValueError('Les noms de colonnes doivent être non vides et uniques.')
    if any(len(row) != len(header) for row in rows):
        raise ValueError('Nombre de champs différent de l’en-tête.')
    frame = pd.DataFrame(rows, columns=header)
    frame = frame.replace(r'(?i)^\s*(?:na|n/a|null|nan)?\s*$', pd.NA, regex=True)
    result = {'filename': state.get('filename', 'dataset.csv'), 'engine': 'python-langgraph', 'workflow': ['Ingestion'], 'preview': {'header': header, 'rows': rows[:8]}}
    return {'frame': frame, 'result': result}


def profile(state: State) -> dict:
    df = state['frame']; result = dict(state['result'])
    numeric, categorical, columns = [], [], []
    for name in df:
        col = df[name].dropna()
        converted = pd.to_numeric(col, errors='coerce')
        is_numeric = bool(len(col) and converted.notna().all() and all(math.isfinite(float(v)) for v in converted))
        (numeric if is_numeric else categorical).append(name)
        columns.append({'name': name, 'type': 'numeric' if is_numeric else 'categorical', 'missing': int(df[name].isna().sum()), 'unique': int(col.nunique())})
    rows, width = df.shape
    missing = int(df.isna().sum().sum())
    result.update(columns=columns, summary={'rows': rows, 'columns': width, 'numeric': len(numeric), 'missing': missing, 'duplicates': int(df.duplicated().sum()), 'quality': rounded(100 * (1 - missing / (rows * width)))})
    result['workflow'] = [*result['workflow'], 'Profilage']
    return {'numeric': numeric, 'categorical': categorical, 'result': result}


def category_tools(state: State) -> list:
    return [{'name': name, 'counts': [{'label': str(label), 'value': int(value)} for label, value in state['frame'][name].value_counts().head(10).items()]} for name in state['categorical']]


def numeric_analysis(state: State) -> dict:
    result = dict(state['result']); stats, distributions = [], []
    for name in state['numeric']:
        s = pd.to_numeric(state['frame'][name].dropna()).astype(float)
        q1, q3 = s.quantile([.25, .75]); iqr = q3 - q1
        outliers = int(((s < q1 - 1.5 * iqr) | (s > q3 + 1.5 * iqr)).sum())
        stats.append({'name': name, 'count': len(s), 'mean': rounded(s.mean()), 'median': rounded(s.median()), 'min': float(s.min()), 'max': float(s.max()), 'std': rounded(s.std()) if len(s)>1 else 0, 'outliers': outliers})
        low, high = float(s.min()), float(s.max())
        if low == high:
            bins = [{'label': str(low), 'value': len(s)}]
        else:
            step = (high - low) / 8
            bins = [{'label': f'{low+i*step:.1f}–{low+(i+1)*step:.1f}', 'value': 0} for i in range(8)]
            for value in s:
                bins[min(7, int((value-low)/step))]['value'] += 1
        distributions.append({'name': name, 'bins': bins})
    result.update(statistics=stats, distributions=distributions, categoryStats=category_tools(state))
    result['workflow'] = [*result['workflow'], 'Analyse numérique']
    return {'result': result}


def category_analysis(state: State) -> dict:
    result = dict(state['result'])
    result.update(statistics=[], distributions=[], categoryStats=category_tools(state))
    result['workflow'] = [*result['workflow'], 'Analyse catégorielle']
    return {'result': result}


def correlations(state: State) -> dict:
    result = dict(state['result']); pairs = []
    for i, x in enumerate(state['numeric']):
        for y in state['numeric'][i+1:]:
            sample = state['frame'][[x, y]].apply(pd.to_numeric, errors='coerce').dropna()
            if len(sample)<3 or sample[x].nunique()<2 or sample[y].nunique()<2:
                continue
            r = sample[x].corr(sample[y])
            if math.isfinite(r):
                pairs.append({'x': x, 'y': y, 'r': rounded(r, 3), 'n': len(sample), 'points': sample.head(300).astype(float).values.tolist()})
    pairs.sort(key=lambda p: abs(p['r']), reverse=True)
    result['correlations'] = pairs[:12]
    result['workflow'] = [*result['workflow'], 'Corrélations' if pairs else 'Visualisation']
    return {'result': result}


def visualization(state: State) -> dict:
    result = dict(state['result']); result['correlations'] = []
    result['workflow'] = [*result['workflow'], 'Visualisation']
    return {'result': result}


def report(state: State) -> dict:
    result = dict(state['result']); s = result['summary']
    insights = [
        {'title': 'Qualité des données', 'text': f"{s['missing']} cellule(s) manquante(s). Vérifiez les colonnes concernées avant toute modélisation." if s['missing'] else 'Aucune valeur manquante détectée.'},
        {'title': 'Doublons', 'text': f"{s['duplicates']} ligne(s) identique(s) supplémentaire(s). Vérifiez leur légitimité avant suppression." if s['duplicates'] else 'Aucune ligne dupliquée détectée.'},
    ]
    if result['statistics']:
        col = max(result['statistics'], key=lambda item: item['outliers'])
        insights.append({'title': 'Valeurs atypiques', 'text': f"{col['name']} présente {col['outliers']} valeur(s) atypique(s) selon la règle IQR (1,5 × IQR)." if col['outliers'] else 'Aucune valeur atypique détectée selon la règle IQR.'})
    if result['correlations']:
        c = result['correlations'][0]
        insights.append({'title': 'Relation statistique', 'text': f"Relation la plus marquée : {c['x']} / {c['y']} (r = {c['r']}, n = {c['n']}). Une corrélation ne prouve pas une causalité."})
    if result['categoryStats'] and result['categoryStats'][0]['counts']:
        c = result['categoryStats'][0]; top = c['counts'][0]
        insights.append({'title': 'Catégorie dominante', 'text': f"{top['label']} apparaît {top['value']} fois dans {c['name']} (valeurs non manquantes)."})
    if not state['numeric']:
        insights.append({'title': 'Analyse catégorielle', 'text': 'Aucune colonne numérique : le parcours privilégie la fréquence des catégories et la qualité.'})
    result['insights'] = insights; result['workflow'] = [*result['workflow'], 'Rapport']
    return {'result': result}


def build_graph():
    graph = StateGraph(State)
    for name, fn in [('ingestion', ingestion), ('profile', profile), ('numeric', numeric_analysis), ('categorical', category_analysis), ('correlations', correlations), ('visualization', visualization), ('report', report)]:
        graph.add_node(name, fn)
    graph.add_edge(START, 'ingestion'); graph.add_edge('ingestion', 'profile')
    graph.add_conditional_edges('profile', lambda s: 'numeric' if s['numeric'] else 'categorical', {'numeric': 'numeric', 'categorical': 'categorical'})
    graph.add_conditional_edges('numeric', lambda s: 'correlations' if len(s['numeric']) >= 2 else 'visualization', {'correlations': 'correlations', 'visualization': 'visualization'})
    graph.add_edge('categorical', 'visualization')
    graph.add_edge('correlations', 'report'); graph.add_edge('visualization', 'report'); graph.add_edge('report', END)
    return graph.compile()


def analyze(csv_text: str, filename: str = 'dataset.csv') -> dict:
    return build_graph().invoke({'csv': csv_text, 'filename': filename})['result']


if __name__ == '__main__':
    try:
        payload = json.loads(sys.stdin.buffer.read().decode('utf-8'))
        print(json.dumps(analyze(payload['csv'], payload.get('filename', 'dataset.csv')), ensure_ascii=True, allow_nan=False))
    except Exception as exc:
        print(json.dumps({'error': str(exc)}, ensure_ascii=True)); sys.exit(1)
