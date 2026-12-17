import json
import shutil
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np

import app as service
from ml03 import check_provenance
from ml03_sensitivity import RELEASE, locked_rows, primary_results, read_json
from mvp_dataset import PILOT_ROUNDS, json_bytes, sha256
from mvp_features import CONTRACT_V2, mvp_training_samples
from production_model import DEFAULT_BUNDLE, inference_inputs, load_bundle, score_batch

PROFILE = {'features': {'cuisine_italian': 2}, 'interest': {'restaurant': 4},
           'priorities': {}, 'vegetarianRequirement': 'unresolved'}
FEATURES = {f['code']: 'primary' if f['code'] == 'cuisine_italian' else 'unknown'
            for f in CONTRACT_V2['features'] if f['kind'] == 'restaurant'}
PLACES = [{'id': 'test-1', 'features': FEATURES, 'kind': 'restaurant'},
          {'id': 'test-2', 'features': dict(FEATURES, cuisine_italian='offered'), 'kind': 'restaurant'}]


class ProductionEncoderTests(unittest.TestCase):
    def test_batch_inference_equals_training_encoder_in_input_order(self):
        rows = [dict(place, user_id='test', place_id=place['id'], place_features=place['features'],
                     preferences=PROFILE['features'], profile_snapshot=PROFILE,
                     profile_as_of='2026-12-01T10:00:00Z', rated_at='2026-12-01T10:01:00Z',
                     label=4, rating=4, contract_version=CONTRACT_V2['version'], encoder_version=CONTRACT_V2['encoder'])
                for place in PLACES]
        np.testing.assert_array_equal(inference_inputs(PROFILE, PLACES), mvp_training_samples(rows)[0])

    def test_rejects_bad_encoder_version_even_when_model_absent(self):
        with patch.object(service, 'MVP_MODEL', None):
            payload = {'profile': PROFILE, 'places': PLACES, 'contract_version': CONTRACT_V2['version'],
                       'encoder_version': 'unsupported'}
            self.assertEqual(service.app.test_client().post('/predict', json=payload).status_code, 409)

    def test_serving_does_not_accept_legacy_prediction_payloads(self):
        response = service.app.test_client().post('/predict', json={'preferences': {}, 'places': []})
        self.assertEqual(response.status_code, 409)


class ProductionBundleTests(unittest.TestCase):
    def setUp(self):
        self.model, self.metadata = load_bundle(DEFAULT_BUNDLE)
        self.payload = {'profile': PROFILE, 'places': PLACES, 'contract_version': CONTRACT_V2['version'],
                        'encoder_version': CONTRACT_V2['encoder'],
                        'catalog_version': PILOT_ROUNDS['explorexp-pilot-v2.3-round-3'][1]}

    def test_loaded_bundle_and_http_batch_scores_are_identical(self):
        scores = score_batch(self.model, PROFILE, PLACES)
        model, metadata = load_bundle(DEFAULT_BUNDLE)
        np.testing.assert_array_equal(scores, score_batch(model, PROFILE, PLACES))
        with patch.multiple(service, MVP_MODEL=model, MVP_META=metadata):
            response = service.app.test_client().post('/predict', json=self.payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['model_version'], self.metadata['model_version'])
        self.assertEqual([row['id'] for row in response.json['scores']], [p['id'] for p in PLACES])
        np.testing.assert_array_equal(scores, [row['score'] for row in response.json['scores']])

    def test_published_evidence_matches_the_serving_bundle(self):
        original, _ = locked_rows('original')
        harmonized, entry = locked_rows('harmonized-v2.3')
        frozen = read_json(RELEASE / 'ml-03a.json')
        source_bytes = (RELEASE.parent.parent / 'feedback-ml-03-source.json').read_bytes()
        self.assertEqual(sha256(source_bytes), frozen['source_sha256'])
        source_rows = sorted(json.loads(source_bytes), key=lambda row: (row['user_id'], row['position']))
        for raw, frozen_row in zip(source_rows, original, strict=True):
            self.assertEqual(dict(raw, rating_catalog_version=raw['catalog_version']), frozen_row)
        provenance = frozen['provenance']
        provenance_bytes = (RELEASE / provenance['source']).read_bytes()
        self.assertEqual(sha256(provenance_bytes), provenance['sha256'])
        check_provenance(provenance_bytes, original)
        self.assertTrue((RELEASE / 'testpersoner-og-profiler.md').read_text(encoding='utf-8').strip())

        matrix, _, _, _ = mvp_training_samples(harmonized)
        primary_config, _, _ = primary_results()
        self.assertEqual(matrix.shape, (450, 122))
        self.assertEqual(sha256(matrix.astype('<f8').tobytes()), self.metadata['encoding_sha256'])
        self.assertEqual(self.metadata['dataset_version'], entry['dataset_version'])
        self.assertEqual(self.metadata['dataset_sha256'], entry['sha256'])
        self.assertEqual(self.metadata['release_encoding_sha256'], entry['encoding_sha256'])
        self.assertEqual(sha256(json_bytes(primary_config)), self.metadata['selection_config_sha256'])
        self.assertEqual(self.model[0].n_features_in_, 122)
        for row, expected in zip(harmonized, matrix, strict=True):
            place = {'features': row['place_features'], 'kind': row['kind']}
            np.testing.assert_array_equal(inference_inputs(row['profile_snapshot'], [place])[0], expected)

    def test_rejects_bad_catalog_malformed_profiles_and_duplicate_places(self):
        cases = [
            ({'catalog_version': 'mvp-catalog-v2'}, 409),
            ({'profile': dict(PROFILE, interest=[])}, 400),
            ({'places': [PLACES[0], PLACES[0]]}, 400),
        ]
        with patch.multiple(service, MVP_MODEL=self.model, MVP_META=self.metadata):
            for fields, status in cases:
                with self.subTest(fields=fields):
                    response = service.app.test_client().post('/predict', json={**self.payload, **fields})
                    self.assertEqual(response.status_code, status)
        with patch.object(service, 'MVP_MODEL', None):
            self.assertEqual(service.app.test_client().post('/predict', json=self.payload).status_code, 503)

    def test_rejects_artifact_with_changed_input_order_or_checksum(self):
        with TemporaryDirectory() as temp:
            path = Path(temp)
            shutil.copyfile(DEFAULT_BUNDLE / 'model.joblib', path / 'model.joblib')
            for changed in ({'input_features': list(reversed(self.metadata['input_features']))},
                            {'format': 'unsupported'}, {'model_sha256': 'wrong'}):
                with self.subTest(changed=changed):
                    metadata = {**self.metadata, **changed}
                    (path / 'manifest.json').write_bytes(json_bytes(metadata))
                    with self.assertRaises(ValueError):
                        load_bundle(path)
