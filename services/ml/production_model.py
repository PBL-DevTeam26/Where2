"""Train, publish and load the selected ML-04 serving bundle."""

import io
import json
import os
from importlib.metadata import version
from pathlib import Path

import joblib
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler

from mvp_dataset import MANIFEST_PATH, json_bytes, load_catalog, publish_once, read_reference, sha256
from mvp_features import CONTRACT_V2, INPUT_NAMES_V2, mvp_vector_v2

ROOT = Path(__file__).resolve().parent
MODEL_VERSION = 'explorexp-lr-v2.3-4c76358bc55fc0b8-v1'
DEFAULT_BUNDLE = ROOT / 'artifacts/production' / MODEL_VERSION
CATALOG_VERSION = 'mvp-catalog-v2.3-exam-2026-12-09'
DATASET_VERSION = 'explorexp-pilot-v2-4c76358bc55fc0b8-harmonized-v2.3'
RUNTIME_LIBRARIES = ('scikit-learn', 'joblib', 'numpy', 'scipy', 'threadpoolctl')


def inference_inputs(profile, places):
    if not isinstance(profile, dict) or not all(isinstance(profile.get(key), dict)
                                                 for key in ('features', 'interest', 'priorities')):
        raise ValueError('Invalid V2 profile')
    return np.stack([mvp_vector_v2(profile, place['features'], place['kind']) for place in places])


def score_batch(model, profile, places):
    return model.predict_proba(inference_inputs(profile, places))[:, 1]


def load_bundle(directory):
    metadata = json.loads((directory / 'manifest.json').read_bytes())
    references = json.loads(MANIFEST_PATH.read_bytes())
    required = {
        'format': 'explorexp-mvp-sklearn-v1', 'catalog_version': CATALOG_VERSION,
        'contract_version': CONTRACT_V2['version'], 'encoder_version': CONTRACT_V2['encoder'],
        'encoder_contract': CONTRACT_V2, 'input_features': INPUT_NAMES_V2,
        'catalog_sha256_lf': references['catalogs'][CATALOG_VERSION]['sha256'],
        'feature_contract_sha256_lf': references['feature_contract']['sha256'],
        'runtime_versions': {name: version(name) for name in RUNTIME_LIBRARIES},
    }
    if any(metadata.get(key) != value for key, value in required.items()) or not metadata.get('model_version'):
        raise ValueError('Incompatible serving bundle metadata or runtime')
    load_catalog(references, CATALOG_VERSION)
    if read_reference(references['feature_contract']) != CONTRACT_V2:
        raise ValueError('Feature contract differs from the active encoder')
    model_bytes = (directory / 'model.joblib').read_bytes()
    if sha256(model_bytes) != metadata['model_sha256']:
        raise ValueError('Model checksum mismatch')
    model = joblib.load(io.BytesIO(model_bytes))
    if (not isinstance(model, Pipeline) or list(model.named_steps) != ['standardscaler', 'logisticregression']
            or not isinstance(model[0], StandardScaler) or not isinstance(model[1], LogisticRegression)
            or model.n_features_in_ != len(INPUT_NAMES_V2) or list(model.classes_) != [0, 1]
            or any(model[1].get_params()[name] != value for name, value in metadata['classifier_parameters'].items())):
        raise ValueError('Incompatible serialized model pipeline')
    return model, metadata


def train_selected(directory=DEFAULT_BUNDLE):
    from ml03_sensitivity import locked_rows, primary_results
    from mvp_dataset import binary_labels
    from mvp_features import mvp_training_samples

    primary_config, _, _ = primary_results()
    rows, entry = locked_rows('harmonized-v2.3')
    if entry['dataset_version'] != DATASET_VERSION or entry['sha256'] != primary_config['dataset_sha256']:
        raise ValueError('Dataset differs from the selected ML-03B training basis')
    x, ratings, users, places = mvp_training_samples(rows)
    _, y = binary_labels(ratings, 'A')
    params = primary_config['parameters']['logistic']
    model = make_pipeline(StandardScaler(), LogisticRegression(**params))
    model.fit(x, y)
    model_file = io.BytesIO()
    joblib.dump(model, model_file, compress=3)
    model_bytes = model_file.getvalue()
    references = json.loads(MANIFEST_PATH.read_bytes())
    metadata = {
        'model_version': MODEL_VERSION, 'format': 'explorexp-mvp-sklearn-v1',
        'model_sha256': sha256(model_bytes), 'dataset_version': DATASET_VERSION, 'dataset_sha256': entry['sha256'],
        'encoding_sha256': sha256(x.astype('<f8').tobytes()), 'training_row_order': ['user_id', 'position'],
        'release_encoding_sha256': entry['encoding_sha256'], 'catalog_version': CATALOG_VERSION,
        'catalog_sha256_lf': references['catalogs'][CATALOG_VERSION]['sha256'],
        'contract_version': CONTRACT_V2['version'], 'encoder_version': CONTRACT_V2['encoder'],
        'encoder_contract': CONTRACT_V2, 'feature_contract_sha256_lf': references['feature_contract']['sha256'],
        'input_features': INPUT_NAMES_V2, 'preprocessing': 'StandardScaler',
        'classifier': 'LogisticRegression', 'classifier_parameters': params, 'class_weighting': 'none',
        'labels': {'strategy': 'A', 'negative': [1, 2, 3], 'positive': [4, 5]},
        'training_counts': {'rows': len(y), 'profiles': len(set(users)), 'places': len(set(places)),
                            'input_fields': x.shape[1], 'positive': int(y.sum()), 'negative': int((y == 0).sum())},
        'score_semantics': 'uncalibrated ranking score', 'selection_config_sha256': sha256(json_bytes(primary_config)),
        'runtime_versions': {name: version(name) for name in RUNTIME_LIBRARIES},
    }
    # Verify both the inference encoding and serialization on the full training matrix.
    for row, expected in zip(rows, x, strict=True):
        np.testing.assert_array_equal(inference_inputs(row['profile_snapshot'], [
            {'features': row['place_features'], 'kind': row['kind']}
        ])[0], expected)
    restored = joblib.load(io.BytesIO(model_bytes))
    np.testing.assert_array_equal(model.predict_proba(x), restored.predict_proba(x))
    directory.mkdir(parents=True, exist_ok=True)
    publish_once(directory / 'model.joblib', model_bytes)
    publish_once(directory / 'manifest.json', json_bytes(metadata))
    load_bundle(directory)
    return directory


def configured_bundle():
    return Path(os.environ.get('MVP_MODEL_DIR', DEFAULT_BUNDLE))


if __name__ == '__main__':
    print(train_selected())
