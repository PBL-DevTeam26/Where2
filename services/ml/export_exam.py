"""Export the standalone ML-05 demonstration package from the frozen releases."""

import argparse
import re
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import numpy as np

from ml03_sensitivity import OUTPUT, PRIMARY, RELEASE, SCENARIOS, assert_same_observations, locked_rows, primary_results, read_json
from mvp_dataset import json_bytes, sha256
from mvp_features import SEEDS, mvp_training_samples
from production_model import DEFAULT_BUNDLE, load_bundle

ROOT = Path(__file__).resolve().parent
DEFAULT_OUTPUT = ROOT / 'artifacts/exam/ExploreXP_Exam_Assets.zip'
ROW_FIELDS = (
    'place_id', 'place_name', 'kind', 'place_features', 'position', 'round', 'pilot_version',
    'catalog_version', 'rating_catalog_version', 'quiz_version', 'profile_version', 'contract_version',
    'encoder_version', 'rating', 'label',
)
PROFILE_FIELDS = ('features', 'interest', 'priorities', 'vegetarianRequirement')


def anonymize_rows(rows, aliases):
    return [{
        **{field: row[field] for field in ROW_FIELDS},
        'user_id': aliases[row['user_id']],
        'preferences': row['preferences'],
        'profile_snapshot': {field: row['profile_snapshot'][field] for field in PROFILE_FIELDS},
        # The encoder verifies only that the profile predates each rating.
        'profile_as_of': '2000-01-01T00:00:00Z',
        'rated_at': '2000-01-02T00:00:00Z',
    } for row in rows]


def exam_files():
    _, stats, primary_oof = primary_results()
    _, model = load_bundle(DEFAULT_BUNDLE)
    harmonized, _ = locked_rows('harmonized-v2.3')
    aliases = {user: f'U{i:02}' for i, user in enumerate(sorted({row['user_id'] for row in harmonized}), 1)}
    files = {}
    for variant, rows in [('harmonized-v2.3', harmonized), ('original', locked_rows('original')[0])]:
        anonymized = anonymize_rows(rows, aliases)
        assert_same_observations(primary_oof, [dict(row, user=row['user_id']) for row in anonymized])
        x, y, _, places = mvp_training_samples(anonymized)
        original_x, original_y, _, original_places = mvp_training_samples(rows)
        np.testing.assert_array_equal(x, original_x)
        np.testing.assert_array_equal(y, original_y)
        np.testing.assert_array_equal(places, original_places)
        if variant == 'harmonized-v2.3' and sha256(x.astype('<f8').tobytes()) != model['encoding_sha256']:
            raise ValueError('Demonstration features differ from the final training matrix')
        files[f'data/{variant}.json'] = json_bytes(anonymized)
    frozen = read_json(RELEASE / 'ml-03a.json')
    files['data/provenance.json'] = json_bytes({
        'release': RELEASE.name, 'known_synthetic_personas': frozen['provenance']['known_synthetic_personas'],
        'unconfirmed_origin': frozen['provenance']['unconfirmed_origin'], 'response_time_filter': False,
        'user_identifier': 'exam-only code aligned with saved ML-03 reports',
        'time_fields': 'synthetic chronology markers; original timestamps excluded',
    })

    for name in ('features.py', 'mvp_features.py', 'mvp_dataset.py', 'validate_mvp_export.py',
                 'evaluate.py', 'preference_match.py', 'production_model.py', 'ml-01-manifest.json'):
        files[f'services/ml/{name}'] = (ROOT / name).read_bytes().replace(b'\r\n', b'\n')
    for name in ('features.json', 'mvp-feature-contract-v1.json', 'mvp-feature-contract-v2.json',
                 'mvp-catalog-v2.json', 'mvp-catalog-v2.3-exam-2026-12-09.json'):
        files[f'database/seeds/{name}'] = (SEEDS / name).read_bytes()
    for name in ('model.joblib', 'manifest.json'):
        files[f'model/{name}'] = (DEFAULT_BUNDLE / name).read_bytes()
    for name in ('config.json', 'metrics.json', 'out-of-fold.json'):
        files[f'reports/primary/{name}'] = (PRIMARY / name).read_bytes()
    for scenario in SCENARIOS:
        folder = OUTPUT / scenario
        metrics = read_json(folder / 'metrics.json')
        read_json(folder / 'config.json', metrics['config_sha256'])
        assert_same_observations(primary_oof, read_json(folder / 'out-of-fold.json', metrics['out_of_fold_sha256']))
        for name in ('config.json', 'metrics.json'):
            files[f'reports/sensitivity/{scenario}/{name}'] = (folder / name).read_bytes()
    for task in ('descriptive', 'importance', 'inner', 'learning', 'seeds'):
        for name in (f'{task}.json', f'{task}-config.json'):
            path = OUTPUT / 'model-analysis' / name
            if name.endswith('-config.json') and read_json(path)['primary_config_sha256'] != stats['config_sha256']:
                raise ValueError('Model analysis does not match the primary experiment')
            files[f'reports/analysis/{name}'] = path.read_bytes()
    for name in ('exam_session.py', 'exam_requirements.txt'):
        files[name] = (ROOT / name).read_bytes().replace(b'\r\n', b'\n')
    raw_ids = re.compile(b'|'.join(re.escape(user.encode('ascii')) for user in aliases))
    for name, contents in files.items():
        if raw_ids.search(contents):
            raise ValueError(f'Raw participant identifier found in {name}')
    files['checksums.json'] = json_bytes({name: sha256(contents) for name, contents in files.items()})
    return files


def export(output=DEFAULT_OUTPUT):
    files = exam_files()
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, suffix='.zip', delete=False) as temporary:
        staged = Path(temporary.name)
    try:
        with ZipFile(staged, 'w') as archive:
            for name, contents in sorted(files.items()):
                archive.writestr(ZipInfo(name), contents, compress_type=ZIP_DEFLATED, compresslevel=9)
        staged.replace(output)
    finally:
        staged.unlink(missing_ok=True)
    return output


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=DEFAULT_OUTPUT)
    print(export(parser.parse_args().output))
