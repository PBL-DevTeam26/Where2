"""Validate MVP exports and freeze the two ML-01 dataset releases."""
import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

from mvp_dataset import (
    DERIVED, EXPANDED_DIR, MANIFEST_PATH, ORIGINAL, OUTPUT_DIR, PILOT_ROUNDS, binary_labels, check_catalog_links, check_dataset_checksum,
    derive_catalog_rows, json_bytes, load_catalog, publish_once, read_reference, sha256,
)
from mvp_features import CONTRACT_V2, INPUT_NAMES, INPUT_NAMES_V2, mvp_training_samples, mvp_vector, mvp_vector_v2


def validate_export(rows):
    if not isinstance(rows, list):
        raise ValueError('Expected a JSON array of MVP feedback')
    if not rows:
        return {'rows': 0, 'input_fields': len(INPUT_NAMES), 'status': 'empty'}

    inputs, labels, users, places = mvp_training_samples(rows)
    v2 = rows[0]['contract_version'] == CONTRACT_V2['version']
    input_names = INPUT_NAMES_V2 if v2 else INPUT_NAMES
    if len({(row['pilot_version'], row['round'], row['user_id'], row['place_id']) for row in rows}) != len(rows):
        raise ValueError('Duplicate participant–place label within a round')
    if inputs.shape != (len(rows), len(input_names)):
        raise ValueError('Unexpected MVP input shape')
    if not np.array_equal(inputs, np.stack([
        mvp_vector_v2(row['profile_snapshot'], row['place_features'], row['kind']) if v2
        else mvp_vector(row['preferences'], row['place_features'], row['kind']) for row in rows
    ])):
        raise ValueError('Training and inference vectors differ')
    renamed = [dict(row, user_id='user-' + row['user_id'], place_id='place-' + row['place_id'],
                    place_name='renamed place') for row in rows]
    if not np.array_equal(inputs, mvp_training_samples(renamed)[0]):
        raise ValueError('Grouping identifiers leaked into model inputs')
    summary = {'rows': len(rows), 'input_fields': len(input_names), 'users': len(set(users)),
               'places': len(set(places)), 'status': 'valid'}
    if v2:
        for field in ('quiz_version', 'profile_version'):
            if not rows[0].get(field) or any(row.get(field) != rows[0][field] for row in rows):
                raise ValueError(f'Expected one explicit {field} in the V2 export')
            summary[field] = rows[0][field]
        profiles, positions = {}, set()
        cohorts = Counter()
        feature_catalogs = set()
        for row in rows:
            pilot_version = row['pilot_version']
            round_number, rating_catalog = PILOT_ROUNDS[pilot_version]
            feature_catalog = row['catalog_version']
            if row['round'] != round_number or row.get('rating_catalog_version', rating_catalog) != rating_catalog:
                raise ValueError('Pilot round and rating catalog disagree')
            if feature_catalog not in (rating_catalog, PILOT_ROUNDS['explorexp-pilot-v2.3-round-3'][1]):
                raise ValueError('Unexpected feature catalog for pilot round')
            user, position = row['user_id'], row['position']
            profile = (pilot_version, row['profile_as_of'], row['profile_snapshot'])
            if profiles.setdefault(user, profile) != profile:
                raise ValueError('Participant has multiple pilot rounds or frozen profiles')
            if type(position) is not int or not 1 <= position <= 15 or (user, position) in positions:
                raise ValueError('Invalid or duplicate participant position')
            positions.add((user, position))
            cohorts[pilot_version] += 1
            feature_catalogs.add(feature_catalog)
        if len(cohorts) == len(feature_catalogs) == 1:
            summary.update(pilot_version=rows[0]['pilot_version'], round=rows[0]['round'],
                           catalog_version=rows[0]['catalog_version'])
        else:
            summary.update(cohorts=dict(sorted(cohorts.items())), catalog_versions=sorted(feature_catalogs))
        strategies = {}
        for strategy in ('A', 'B'):
            _, targets = binary_labels(labels, strategy)
            strategies[strategy] = {'observations': len(targets), 'negative': int((targets == 0).sum()),
                                    'positive': int((targets == 1).sum())}
        return {**summary, 'contract_version': rows[0]['contract_version'], 'encoder_version': rows[0]['encoder_version'],
                'ratings': {str(rating): int((labels == rating).sum()) for rating in range(1, 6)},
                'class_counts': strategies, 'encoding_sha256': sha256(inputs.astype('<f8').tobytes())}
    return {**summary, 'positive': int(labels.sum()), 'negative': int(len(labels) - labels.sum())}


def validate_release(data, manifest, version):
    check_dataset_checksum(data, manifest, version)
    if read_reference(manifest['feature_contract']) != CONTRACT_V2:
        raise ValueError('Pinned feature contract differs from the active encoder contract')
    release = manifest['datasets'][version]
    catalog_version = release['catalog_version']
    catalog = load_catalog(manifest, catalog_version)
    rows = json.loads(data)
    result = validate_export(rows)
    expected = {**manifest['expected'], 'catalog_version': catalog_version,
                'contract_version': manifest['contract_version'], 'encoder_version': manifest['encoder_version'],
                'encoding_sha256': release['encoding_sha256']}
    if any(result.get(key) != value for key, value in expected.items()):
        raise ValueError(f'Dataset validation differs from the manifest for {version}')
    check_catalog_links(rows, catalog)
    return {**result, 'dataset_version': version, 'rating_catalog_version': manifest['rating_catalog_version'],
            'derived_from': release.get('derived_from'),
            'sha256': release['sha256'], 'catalog_sha256_lf': manifest['catalogs'][catalog_version]['sha256'],
            'contract_sha256_lf': manifest['feature_contract']['sha256']}


def freeze_foundation(data, manifest, directory):
    original = validate_release(data, manifest, ORIGINAL)
    exam_version = manifest['datasets'][DERIVED]['catalog_version']
    derived_rows = derive_catalog_rows(json.loads(data), load_catalog(manifest, original['catalog_version']),
                                       load_catalog(manifest, exam_version))
    derived_data = json_bytes(derived_rows)
    derived = validate_release(derived_data, manifest, DERIVED)
    files = {directory / f'{ORIGINAL}.json': data, directory / f'{DERIVED}.json': derived_data}
    for path, contents in files.items():
        if path.exists() and path.read_bytes() != contents:
            raise ValueError(f'Refusing to overwrite {path}')
    directory.mkdir(parents=True, exist_ok=True)
    for path, contents in files.items():
        publish_once(path, contents)
    return [original, derived]


def check_feature_catalogs(rows, manifest):
    for version in sorted({row['catalog_version'] for row in rows}):
        subset = [row for row in rows if row['catalog_version'] == version]
        check_catalog_links(subset, load_catalog(manifest, version), require_full=False)


def publish_expanded(data, manifest, directory):
    source = json.loads(data)
    if not source or source[0]['contract_version'] != CONTRACT_V2['version']:
        raise ValueError('Expected a non-empty ordinal V2 export')
    validate_export(source)
    exam_version = PILOT_ROUNDS['explorexp-pilot-v2.3-round-3'][1]
    exam = load_catalog(manifest, exam_version)
    if read_reference(manifest['feature_contract']) != CONTRACT_V2:
        raise ValueError('Pinned feature contract differs from the active encoder contract')
    original, harmonized = [], []
    for pilot_version, (_, catalog_version) in PILOT_ROUNDS.items():
        cohort = [dict(row, rating_catalog_version=catalog_version) for row in source
                  if row['pilot_version'] == pilot_version]
        catalog = load_catalog(manifest, catalog_version)
        original.extend(cohort)
        harmonized.extend(derive_catalog_rows(cohort, catalog, exam, require_full=False))

    source_sha = sha256(data)
    destination = directory / f'explorexp-pilot-v2-{source_sha[:16]}'
    reports = {}
    files = {}
    for variant, rows in [('original', original), ('harmonized-v2.3', harmonized)]:
        rows.sort(key=lambda row: (row['pilot_version'], row['user_id'], row['position']))
        check_feature_catalogs(rows, manifest)
        contents = json_bytes(rows)
        filename = f'{variant}.json'
        files[filename] = contents
        reports[variant] = {**validate_export(rows), 'dataset_version': f'{destination.name}-{variant}',
                            'file': filename, 'sha256': sha256(contents)}
    info = {'source_sha256': source_sha, 'datasets': reports, 'catalogs': manifest['catalogs'],
            'feature_contract': manifest['feature_contract']}
    files['manifest.json'] = json_bytes(info)
    destination.mkdir(parents=True, exist_ok=True)
    for filename, contents in files.items():
        path = destination / filename
        if path.exists() and path.read_bytes() != contents:
            raise ValueError(f'Refusing to overwrite {path}')
    for filename, contents in files.items():
        publish_once(destination / filename, contents)
    return {'directory': str(destination), **info}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export', type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--freeze', action='store_true', help='publish both pinned releases under data/ml-01')
    mode.add_argument('--publish-expanded', action='store_true', help='publish a new release with both catalog variants')
    mode.add_argument('--dataset-version', choices=(ORIGINAL, DERIVED), help='verify a file against its pinned release')
    args = parser.parse_args()
    try:
        data = args.export.read_bytes()
        if args.freeze or args.dataset_version or args.publish_expanded:
            manifest = json.loads(MANIFEST_PATH.read_bytes())
            if args.freeze:
                result = freeze_foundation(data, manifest, OUTPUT_DIR)
            elif args.publish_expanded:
                result = publish_expanded(data, manifest, EXPANDED_DIR)
            else:
                result = validate_release(data, manifest, args.dataset_version)
        else:
            result = {**validate_export(json.loads(data)), 'sha256': sha256(data)}
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.exit(1, f'{error}\n')
    print(json.dumps(result))
