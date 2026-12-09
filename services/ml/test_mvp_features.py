import json
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

import app as inference
from mvp_features import (
    CONTRACT_V2, CONTRACT_VERSION, ENCODER_VERSION, FEATURES, INPUT_NAMES, INPUT_NAMES_V2,
    mvp_training_samples, mvp_vector, mvp_vector_v2,
)


class FakeModel:
    classes_ = [0, 1]

    def predict_proba(self, rows):
        self.input = np.asarray(rows)
        return np.asarray([[0.4, 0.6] for _ in rows])


class MvpFeatureTests(unittest.TestCase):
    def setUp(self):
        self.place = {f['code']: 'unknown' for f in FEATURES if f['kind'] == 'restaurant'}
        self.place['cuisine_italian'] = 'primary'

    def test_known_masks_and_offered_semantics(self):
        code = 'plant_based'
        start = INPUT_NAMES.index(code + '.u')
        variants = {state: mvp_vector({code: -1}, dict(self.place, plant_based=state), 'restaurant')
                    for state in ('unknown', 'absent', 'offered', 'primary')}
        self.assertEqual(len({tuple(vector) for vector in variants.values()}), 4)
        np.testing.assert_array_equal(variants['unknown'][start:start+7], [-1, 1, 0, 0, 0, 0, 0])
        np.testing.assert_array_equal(variants['absent'][start:start+7], [-1, 1, 1, 0, 0, 0, 0])
        np.testing.assert_array_equal(variants['offered'][start:start+7], [-1, 1, 1, 0, 1, 0, 0])
        np.testing.assert_array_equal(variants['primary'][start:start+7], [-1, 1, 1, 1, 0, -1, 0])
        positive = mvp_vector({code: 1}, dict(self.place, plant_based='offered'), 'restaurant')
        self.assertEqual(positive[start+6], 1)
        self.assertEqual(len(positive), 86)
        self.assertNotEqual(mvp_vector({}, self.place, 'restaurant')[start+1],
                            mvp_vector({code: 0}, self.place, 'restaurant')[start+1])

    def test_inference_matches_training_encoder_and_rejects_legacy_contract(self):
        sample = {'user_id': 'user', 'place_id': 'new-place', 'contract_version': CONTRACT_VERSION,
                  'encoder_version': ENCODER_VERSION, 'label': True, 'kind': 'restaurant',
                  'profile_as_of': '2026-01-01T00:00:00Z', 'rated_at': '2026-01-01T00:00:01Z',
                  'place_features': self.place, 'preferences': {'cuisine_italian': 1}}
        x, y, users, places = mvp_training_samples([sample])
        self.assertEqual(list(y), [1])
        self.assertEqual(list(users), ['user'])
        self.assertEqual(list(places), ['new-place'])
        model = FakeModel()
        metadata = {key: sample[key] for key in ('contract_version', 'encoder_version')}
        body = {**metadata, 'preferences': sample['preferences'],
                'places': [{'id': 'new-place', 'kind': 'restaurant', 'features': self.place}]}
        with patch.object(inference, 'MODEL', model), patch.object(inference, 'META', {**metadata, 'input_features': INPUT_NAMES}):
            client = inference.app.test_client()
            self.assertEqual(client.post('/predict', json=body).status_code, 200)
            np.testing.assert_array_equal(x, model.input)
            self.assertEqual(client.post('/predict', json={**body, 'encoder_version': 'old'}).status_code, 409)
        with self.assertRaises(ValueError):
            mvp_training_samples([{**sample, 'profile_as_of': sample['rated_at']}])
        with self.assertRaises(ValueError):
            mvp_training_samples([{**sample, 'contract_version': 'legacy'}])

    def test_v2_encodes_place_statuses_and_does_not_penalize_optional_offers(self):
        code = 'cuisine_italian'
        start = INPUT_NAMES_V2.index(code + '.u')
        place = {f['code']: 'unknown' for f in CONTRACT_V2['features'] if f['kind'] == 'restaurant'}
        profile = {'features': {code: -2}, 'interest': {}, 'priorities': {},
                   'vegetarianRequirement': 'unresolved'}
        expected = {
            'unknown': [-1, 1, 0, 0, 0, 0, 0],
            'absent': [-1, 1, 1, 0, 0, 0, 0],
            'offered': [-1, 1, 1, 0, 1, 0, 0],
            'primary': [-1, 1, 1, 1, 0, -1, 0],
        }
        for state, fields in expected.items():
            with self.subTest(state=state):
                vector = mvp_vector_v2(profile, {**place, code: state}, 'restaurant')
                np.testing.assert_array_equal(vector[start:start+7], fields)
        profile['features'][code] = 2
        vector = mvp_vector_v2(profile, {**place, code: 'offered'}, 'restaurant')
        self.assertEqual(vector[start+6], 1)

    def test_all_manifest_places_fit_the_contract(self):
        path = Path(__file__).resolve().parents[2] / 'database/seeds/mvp-catalog-v1.json'
        places = json.loads(path.read_text(encoding='utf-8'))['places']
        for place in places:
            with self.subTest(place=place['name']):
                self.assertEqual(len(mvp_vector({}, place['features'], place['kind'])), 86)
