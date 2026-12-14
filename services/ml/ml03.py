"""Freeze the completed pilot and run its preregistered primary evaluation."""

import argparse
import json
import platform
from collections import Counter
from importlib.metadata import version
from pathlib import Path

from evaluate import MVP_PARAMETERS, SEED, evaluate_mvp
from mvp_dataset import (
    DERIVED, EXPANDED_DIR, MANIFEST_PATH, ORIGINAL, OUTPUT_DIR, PILOT_ROUNDS,
    json_bytes, publish_once, sha256,
)
from preference_match import PREFERENCE_MATCH
from validate_mvp_export import check_feature_catalogs, publish_expanded, validate_export, validate_release

ROOT = Path(__file__).resolve().parent
HARMONIZED = 'harmonized-v2.3'
EXAM_CATALOG = PILOT_ROUNDS['explorexp-pilot-v2.3-round-3'][1]
EXPECTED = {'users': 30, 'rows': 450, 'places': 50, 'input_fields': 122,
            'ratings': {'1': 2, '2': 56, '3': 182, '4': 173, '5': 37}}
PROVENANCE = {'known_test_persona': 28, 'original_persona_unknown': 2}


def validate_complete(rows):
    summary = validate_export(rows)
    if any(summary.get(key) != value for key, value in EXPECTED.items()):
        raise ValueError('Dataset differs from the completed pilot counts or rating distribution')
    if set(Counter(row['user_id'] for row in rows).values()) != {15}:
        raise ValueError('Expected 15 ratings per participant')
    if Counter(row['round'] for row in rows) != {2: 150, 3: 300}:
        raise ValueError('Unexpected cohort sizes')
    if len({(row['user_id'], row['place_id']) for row in rows}) != 450:
        raise ValueError('Expected distinct rated places within each participant')
    return summary


def check_provenance(data, rows):
    participants = json.loads(data)['participants']
    if Counter(person['identity_status'] for person in participants) != PROVENANCE:
        raise ValueError('Unexpected participant provenance')
    if len({person['user_id'] for person in participants}) != len(participants):
        raise ValueError('Duplicate provenance participant')
    exported = {(row['user_id'], row['position']): row for row in rows}
    for person in participants:
        for rating in person['ratings']:
            row = exported.pop((person['user_id'], rating['position']))
            if any(row[key] != rating[key] for key in
                   ('place_id', 'place_name', 'kind', 'rating', 'rated_at', 'place_features')):
                raise ValueError('Pilot provenance rating differs from the API export')
            if any(row[key] != person[key] for key in ('pilot_version', 'catalog_version', 'profile_snapshot')):
                raise ValueError('Pilot provenance profile differs from the API export')
    if exported:
        raise ValueError('Some API ratings are missing from the pilot provenance export')


def freeze(source, provenance, references):
    data = source.read_bytes()
    rows = json.loads(data)
    validate_complete(rows)
    for row in rows:
        if row['catalog_version'] != PILOT_ROUNDS[row['pilot_version']][1]:
            raise ValueError('ML-03A requires the original API snapshots')
    provenance_data = provenance.read_bytes()
    check_provenance(provenance_data, rows)

    previous = {}
    for name in (ORIGINAL, DERIVED):
        prior = (OUTPUT_DIR / f'{name}.json').read_bytes()
        previous[name] = validate_release(prior, references, name)
        if name == ORIGINAL and [row for row in rows if row['round'] == 2] != json.loads(prior):
            raise ValueError('Round 2 differs from the pinned original ML-01 release')

    expanded = publish_expanded(data, references, EXPANDED_DIR)
    directory = Path(expanded.pop('directory'))
    report = {
        **expanded,
        'stage': 'ML-03A',
        'source': 'API ml:export -- --mvp-v2-all',
        'release_manifest_sha256': sha256((directory / 'manifest.json').read_bytes()),
        'provenance': {'source': provenance.name, 'sha256': sha256(provenance_data),
                       'known_synthetic_personas': PROVENANCE['known_test_persona'],
                       'unconfirmed_origin': PROVENANCE['original_persona_unknown']},
        'response_time_filter': False,
        'previous_datasets_verified': {name: result['sha256'] for name, result in previous.items()},
    }
    publish_once(directory / 'ml-03a.json', json_bytes(report))
    return directory / 'ml-03a.json'


def run_primary(directory, references):
    manifest_data = (directory / 'manifest.json').read_bytes()
    frozen_data = (directory / 'ml-03a.json').read_bytes()
    frozen = json.loads(frozen_data)
    manifest = json.loads(manifest_data)
    if (frozen['stage'] != 'ML-03A' or frozen['release_manifest_sha256'] != sha256(manifest_data)
            or frozen['datasets'] != manifest['datasets']):
        raise ValueError('Release manifest differs from the ML-03A freeze')
    release = manifest['datasets'][HARMONIZED]
    data = (directory / release['file']).read_bytes()
    if release['sha256'] != sha256(data):
        raise ValueError('Harmonized file checksum differs from the ML-03A freeze')
    rows = json.loads(data)
    summary = validate_complete(rows)
    if summary['catalog_versions'] != [EXAM_CATALOG] or any(release[key] != value for key, value in summary.items()):
        raise ValueError('Harmonized data validation differs from the release manifest')
    check_feature_catalogs(rows, references)

    config = {
        'stage': 'ML-03B', 'dataset_version': release['dataset_version'], 'dataset_sha256': release['sha256'],
        'freeze_sha256': sha256(frozen_data),
        'label_strategy': 'A', 'positive_ratings': [4, 5], 'class_weighting': 'none',
        'seed': SEED, 'evaluation': 'leave_one_user_out', 'folds': 30,
        'primary_metric': 'ndcg_at_5', 'ranking_k': 5, 'ranking_pool': 'held-out user rated places',
        'ndcg_gain': '2^(original rating - 1) - 1', 'ranking_ties': 'expected metric over equal-score orders',
        'classification_threshold': 0.5, 'threshold_tie_class': 0,
        'early_stopping': False, 'scaler': 'training-only StandardScaler for Logistic Regression and Keras MLP',
        'mlp_validation': 'separate diagnostic fit on a deterministic inner user split of each outer training fold',
        'parameters': {**MVP_PARAMETERS, 'preference_match': PREFERENCE_MATCH},
        'python': platform.python_version(),
        'versions': {name: version(name) for name in ('numpy', 'scipy', 'scikit-learn', 'tensorflow', 'keras', 'xgboost')},
        'source_sha256_lf': {
            name: sha256((ROOT / name).read_bytes().replace(b'\r\n', b'\n'))
            for name in ('ml03.py', 'evaluate.py', 'preference_match.py', 'mvp_features.py', 'mvp_dataset.py',
                         'validate_mvp_export.py')
        },
    }
    locked = json_bytes(config)
    output = ROOT / 'artifacts/ml-03b' / sha256(locked)[:16]
    output.mkdir(parents=True, exist_ok=True)
    publish_once(output / 'config.json', locked)
    print(f'ML-03B protocol locked in {output}', flush=True)

    report = evaluate_mvp(rows, strategy='A', weighted=False, k=5, preference_match=True)
    predictions = report.pop('out_of_fold')
    if (len(report['per_user']) != 30 or len(predictions) != 450
            or any(score is None for row in predictions for score in row['scores'].values())):
        raise ValueError('ML-03B must score all 450 ratings with every candidate in 30 folds')
    report['dataset'].update(dataset_version=release['dataset_version'], sha256=release['sha256'])
    prediction_bytes = json_bytes(predictions)
    report.update(config_sha256=sha256(locked), out_of_fold_sha256=sha256(prediction_bytes))
    publish_once(output / 'out-of-fold.json', prediction_bytes)
    publish_once(output / 'metrics.json', json_bytes(report))
    return output / 'metrics.json'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    freeze_command = commands.add_parser('freeze')
    freeze_command.add_argument('source', type=Path)
    freeze_command.add_argument('--provenance', type=Path, required=True)
    primary = commands.add_parser('primary')
    primary.add_argument('release', type=Path)
    args = parser.parse_args()
    references = json.loads(MANIFEST_PATH.read_bytes())
    try:
        report_path = (freeze(args.source, args.provenance, references) if args.command == 'freeze'
                       else run_primary(args.release, references))
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f'{error}\n')
    print(report_path)
