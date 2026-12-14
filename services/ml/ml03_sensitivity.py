"""Controlled ML-03C comparisons against the frozen ML-03B results."""

import argparse
import json
from pathlib import Path

import numpy as np

from evaluate import MVP_MODELS, MVP_PARAMETERS, evaluate_mvp, classification_metrics
from ml03 import EXAM_CATALOG, HARMONIZED, ROOT, validate_complete
from mvp_dataset import EXPANDED_DIR, MANIFEST_PATH, json_bytes, publish_once, sha256
from preference_match import PREFERENCE_MATCH
from validate_mvp_export import check_feature_catalogs

RELEASE = EXPANDED_DIR / 'explorexp-pilot-v2-4c76358bc55fc0b8'
PRIMARY = ROOT / 'artifacts/ml-03b/6e22a09c9688ffdb'
OUTPUT = ROOT / 'artifacts/ml-03cd' / RELEASE.name
SCENARIOS = {
    'label-b': (HARMONIZED, 'B', False),
    'original-catalog': ('original', 'A', False),
    'class-weighted': (HARMONIZED, 'A', True),
}
RANKING = ('ndcg_at_k', 'precision_at_k')
ROW_KEY = ('user', 'round', 'position', 'place_id', 'rating')


def read_json(path, checksum=None):
    data = path.read_bytes()
    if checksum is not None and sha256(data) != checksum:
        raise ValueError(f'Checksum mismatch for {path.name}')
    return json.loads(data)


def locked_rows(variant):
    frozen = read_json(RELEASE / 'ml-03a.json')
    manifest = read_json(RELEASE / 'manifest.json', frozen['release_manifest_sha256'])
    if manifest['datasets'] != frozen['datasets']:
        raise ValueError('ML-03A dataset manifest mismatch')
    entry = manifest['datasets'][variant]
    rows = read_json(RELEASE / entry['file'], entry['sha256'])
    summary = validate_complete(rows)
    if any(entry[key] != value for key, value in summary.items()):
        raise ValueError('Dataset validation differs from the frozen manifest')
    if variant == HARMONIZED and summary['catalog_versions'] != [EXAM_CATALOG]:
        raise ValueError('Unexpected harmonized feature catalog')
    check_feature_catalogs(rows, read_json(MANIFEST_PATH))
    return sorted(rows, key=lambda row: (row['user_id'], row['position'])), entry


def primary_results():
    metrics = read_json(PRIMARY / 'metrics.json')
    config = read_json(PRIMARY / 'config.json', metrics['config_sha256'])
    oof = read_json(PRIMARY / 'out-of-fold.json', metrics['out_of_fold_sha256'])
    if config['parameters'] != {**MVP_PARAMETERS, 'preference_match': PREFERENCE_MATCH}:
        raise ValueError('Model configurations differ from ML-03B')
    return config, metrics, oof


def write_report(directory, name, value):
    directory.mkdir(parents=True, exist_ok=True)
    publish_once(directory / name, json_bytes(value))


def assert_same_observations(reference, comparison):
    if len(reference) != len(comparison) or any(
        any(a[key] != b[key] for key in ROW_KEY) for a, b in zip(reference, comparison)
    ):
        raise ValueError('Out-of-fold observations do not match ML-03B')


def restricted_classification(oof, included):
    rows = [row for row, keep in zip(oof, included, strict=True) if keep]
    return {'observations': len(rows), 'models': {
        candidate: classification_metrics(np.array([row['label'] for row in rows]),
                                          np.array([row['classes'][candidate] for row in rows]),
                                          np.array([row['scores'][candidate] for row in rows]))
        for candidate in MVP_MODELS
    }}


def run_sensitivity(scenario):
    variant, strategy, weighted = SCENARIOS[scenario]
    primary_config, reference, reference_oof = primary_results()
    rows, entry = locked_rows(variant)
    destination = OUTPUT / scenario
    config = {
        **primary_config, 'stage': 'ML-03C', 'scenario': scenario, 'dataset_version': entry['dataset_version'],
        'dataset_sha256': entry['sha256'], 'label_strategy': strategy,
        'excluded_classification_ratings': [3] if strategy == 'B' else [],
        'class_weighting': 'balanced_within_fold' if weighted else 'none',
        'mlp_validation': 'diagnostic inner fit omitted; same fixed outer training budget as ML-03B',
        'primary_reference': reference['config_sha256'],
        'source_sha256_lf': {
            name: sha256((ROOT / name).read_bytes().replace(b'\r\n', b'\n'))
            for name in ('ml03_sensitivity.py', 'evaluate.py', 'mvp_features.py', 'mvp_dataset.py',
                         'preference_match.py', 'validate_mvp_export.py')
        },
    }
    write_report(destination, 'config.json', config)
    report = evaluate_mvp(rows, strategy, weighted=weighted, k=5, preference_match=True,
                          original_snapshots=variant == 'original', diagnostics=False)
    oof = report.pop('out_of_fold')
    assert_same_observations(reference_oof, oof)
    if len(oof) != 450 or any(value is None for row in oof for value in row['scores'].values()):
        raise ValueError('All candidates must score all 450 ratings')
    for primary, current in zip(reference['per_user'], report['per_user'], strict=True):
        if (primary['user'], primary['training_users']) != (current['user'], current['training_users']):
            raise ValueError('User folds differ from ML-03B')
    report.update(config_sha256=sha256(json_bytes(config)), reference_config_sha256=reference['config_sha256'],
                  out_of_fold_sha256=sha256(json_bytes(oof)))
    report['ranking_delta_vs_primary'] = {
        scope: {name: {metric: models[name][metric] - base[name][metric] for metric in RANKING}
                for name in models}
        for scope, models, base in [('all', report['models'], reference['models']), *(
            (f'round_{n}', models, reference['per_round'][n]) for n, models in report['per_round'].items()
        )]
    }
    if strategy == 'B':
        report['classification_common_support'] = {
            scope: {key: restricted_classification(predictions, [
                row['label'] is not None and row['round'] in rounds for row in oof
            ]) for key, predictions in [('A_on_B_rows', reference_oof), ('B', oof)]}
            for scope, rounds in {'all': (2, 3), 'round_2': (2,), 'round_3': (3,)}.items()
        }
    write_report(destination, 'out-of-fold.json', oof)
    write_report(destination, 'metrics.json', report)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('scenario', choices=SCENARIOS)
    run_sensitivity(parser.parse_args().scenario)
