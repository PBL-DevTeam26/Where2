import copy
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np

from evaluate import MVP_MODELS, evaluate_mvp, ranking_metrics
from mvp_dataset import (
    DERIVED, MANIFEST_PATH, ORIGINAL, binary_labels, binary_training_samples, derive_catalog_rows,
    json_bytes, load_catalog, sha256,
)
from mvp_features import SEEDS, mvp_training_samples
from validate_mvp_export import freeze_foundation, publish_expanded, validate_export, validate_release


class MvpDatasetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads(MANIFEST_PATH.read_bytes())
        cls.pilot = load_catalog(cls.manifest, cls.manifest['rating_catalog_version'])
        cls.exam = load_catalog(cls.manifest, cls.manifest['datasets'][DERIVED]['catalog_version'])
        slots = json.loads((SEEDS / 'mvp-pilot-v2.json').read_bytes())['assignments']
        places = {place['placeId']: place for place in cls.pilot['places']}
        ratings = iter([1] * 2 + [2] * 30 + [3] * 59 + [4] * 42 + [5] * 17)
        cls.rows = []
        for user, ids in slots.items():
            preferences = {'cuisine_italian': 2, 'art_modern': 0}
            profile = {'features': preferences, 'interest': {'restaurant': 2}, 'priorities': {},
                       'vegetarianRequirement': 'unresolved'}
            for position, place_id in enumerate(ids, 1):
                place = places[place_id]
                rating = next(ratings)
                cls.rows.append({
                    'user_id': f'fixture-{user}', 'place_id': place_id, 'place_name': place['name'],
                    'kind': place['kind'], 'position': position, 'rating': rating, 'label': rating,
                    'place_features': {key: value for key, value in place['features'].items()
                                       if key != 'cuisine_asian'},
                    'preferences': preferences, 'profile_snapshot': profile,
                    'profile_as_of': '2026-12-07T10:00:00Z', 'rated_at': '2026-12-07T11:00:00Z',
                    'pilot_version': 'explorexp-pilot-2026-12-07-v2', 'round': 2,
                    'catalog_version': cls.pilot['version'], 'quiz_version': 'mvp-quiz-v2',
                    'profile_version': 'mvp-quiz-profile-v2', 'contract_version': cls.manifest['contract_version'],
                    'encoder_version': cls.manifest['encoder_version'],
                })

    def test_strategies_filter_only_binary_training(self):
        np.testing.assert_array_equal(binary_labels([1, 2, 3, 4, 5], 'A')[1], [0, 0, 0, 1, 1])
        keep, targets = binary_labels([1, 2, 3, 4, 5], 'B')
        np.testing.assert_array_equal(keep, [True, True, False, True, True])
        np.testing.assert_array_equal(targets, [0, 0, 1, 1])
        with self.assertRaises(ValueError):
            binary_labels([0, 3], 'A')
        before = json_bytes(self.rows)
        inputs, ratings, users, places = mvp_training_samples(self.rows)
        for strategy, size, negatives in [('A', 150, 91), ('B', 91, 32)]:
            mask = ratings != 3 if strategy == 'B' else np.ones(150, dtype=bool)
            x, y, u, p = binary_training_samples(self.rows, strategy)
            self.assertEqual((x.shape, int((y == 0).sum()), int(y.sum())), ((size, 122), negatives, 59))
            for actual, expected in zip((x, u, p), (inputs[mask], users[mask], places[mask])):
                np.testing.assert_array_equal(actual, expected)
        self.assertEqual(json_bytes(self.rows), before)

    def test_bridge_preserves_every_value_except_feature_snapshot_and_catalog_version(self):
        derived = derive_catalog_rows(self.rows, self.pilot, self.exam)
        exam = {place['placeId']: place for place in self.exam['places']}
        self.assertEqual(len({row['place_id'] for row in derived}), 50)
        for before, after in zip(self.rows, derived, strict=True):
            self.assertEqual(after, dict(before, catalog_version=self.exam['version'],
                                         place_features=exam[before['place_id']]['features']))
        self.assertEqual(validate_export(derived)['class_counts'], validate_export(self.rows)['class_counts'])

    def test_rejects_duplicate_missing_or_misidentified_catalog_places(self):
        for change, message in [('duplicate', 'unique place IDs'), ('missing', 'same 50 place IDs'),
                                ('identity', 'Catalog identity mismatch')]:
            with self.subTest(change=change):
                exam = copy.deepcopy(self.exam)
                if change == 'duplicate':
                    exam['places'][0] = exam['places'][1]
                elif change == 'missing':
                    exam['places'][0]['placeId'] = 'another-id'
                else:
                    exam['places'][0]['name'] = 'another-place'
                with self.assertRaisesRegex(ValueError, message):
                    derive_catalog_rows(self.rows, self.pilot, exam)
        row = dict(self.rows[0], place_name='changed name')
        with self.assertRaisesRegex(ValueError, 'Catalog snapshot mismatch'):
            derive_catalog_rows([row, *self.rows[1:]], self.pilot, self.exam)

    def test_feature_encoding_is_stable_across_json_key_order(self):
        derived = derive_catalog_rows(self.rows, self.pilot, self.exam)
        expected = mvp_training_samples(derived)[0]
        reordered = json.loads(json_bytes(derived))
        actual = mvp_training_samples(reordered)[0]
        np.testing.assert_array_equal(actual, expected)
        self.assertEqual(validate_export(reordered)['encoding_sha256'], validate_export(derived)['encoding_sha256'])

    def test_frozen_bytes_and_reference_checksums(self):
        raw = json.dumps(self.rows).encode('utf-8')
        derived = derive_catalog_rows(self.rows, self.pilot, self.exam)
        manifest = copy.deepcopy(self.manifest)
        for version, data, rows in [(ORIGINAL, raw, self.rows), (DERIVED, json_bytes(derived), derived)]:
            manifest['datasets'][version].update(sha256=sha256(data),
                                                  encoding_sha256=validate_export(rows)['encoding_sha256'])
        with self.assertRaisesRegex(ValueError, 'Dataset checksum mismatch'):
            validate_release(raw + b' ', manifest, ORIGINAL)
        with self.assertRaisesRegex(ValueError, 'Dataset checksum mismatch'):
            validate_release(raw, manifest, DERIVED)
        with TemporaryDirectory() as temp:
            directory = Path(temp)
            first = freeze_foundation(raw, manifest, directory)
            self.assertEqual(first, freeze_foundation(raw, manifest, directory))
            self.assertEqual((directory / f'{ORIGINAL}.json').read_bytes(), raw)
            path = directory / f'{DERIVED}.json'
            self.assertEqual(path.read_bytes(), json_bytes(derived))
            path.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Refusing to overwrite'):
                freeze_foundation(raw, manifest, directory)
            self.assertEqual(path.read_bytes(), b'changed')
        manifest['feature_contract']['sha256'] = 'wrong'
        with self.assertRaisesRegex(ValueError, 'Reference checksum mismatch'):
            validate_release(raw, manifest, ORIGINAL)

    def test_expanded_release_preserves_provenance_and_publishes_partial_collection(self):
        exam = {place['placeId']: place for place in self.exam['places']}
        slots = json.loads((SEEDS / 'mvp-pilot-v2.3-assignments.json').read_bytes())
        followup = []
        for user, places in slots.items():
            for position, place_id in enumerate(places, 1):
                place = exam[place_id]
                followup.append(dict(self.rows[position - 1], user_id=user, position=position, place_id=place_id,
                                     place_name=place['name'], kind=place['kind'], place_features=place['features'],
                                     catalog_version=self.exam['version'], round=3,
                                     pilot_version='explorexp-pilot-v2.3-round-3'))
        with TemporaryDirectory() as temp:
            directory = Path(temp)
            partial = publish_expanded(json_bytes([*self.rows, followup[0]]), self.manifest, directory)
            self.assertEqual(partial['datasets']['original']['rows'], 151)
            original_source = json_bytes([*self.rows, *followup])
            report = publish_expanded(original_source, self.manifest, directory)
            self.assertEqual(report, publish_expanded(original_source, self.manifest, directory))
            self.assertNotEqual(partial['directory'], report['directory'])
            released = Path(report['directory'])
            original = json.loads((released / 'original.json').read_bytes())
            harmonic = json.loads((released / 'harmonized-v2.3.json').read_bytes())
            self.assertEqual((len(original), len({row['user_id'] for row in original})), (450, 30))
            for before, after in zip(original, harmonic, strict=True):
                place = exam[before['place_id']]
                self.assertEqual(before['rating_catalog_version'], before['catalog_version'])
                self.assertEqual(after, dict(before, catalog_version=self.exam['version'], place_features=place['features']))
            self.assertEqual((released / 'manifest.json').is_file(), True)
            self.assertEqual(report['datasets']['original']['class_counts'], report['datasets']['harmonized-v2.3']['class_counts'])

    def test_leave_one_user_out_keeps_neutral_ratings_for_ranking_only(self):
        rows = [dict(row, rating=rating, label=rating) for group, values in enumerate(([1, 3, 5], [2, 4, 5], [3, 3, 3]))
                for row, rating in zip(self.rows[group * 15:group * 15 + 3], values, strict=True)]
        x, ratings, users, _ = mvp_training_samples(rows)
        held_out = iter(sorted(set(users)))

        def fake_models(x_train, y_train, groups, x_test, *, weighted):
            user = next(held_out)
            train = (users != user) & (ratings != 3)
            self.assertTrue(weighted)
            np.testing.assert_array_equal(x_train, x[train])
            np.testing.assert_array_equal(y_train, ratings[train] >= 4)
            np.testing.assert_array_equal(groups, users[train])
            np.testing.assert_array_equal(x_test, x[users == user])
            return {name: {'scores': np.array([0.25, 0.5, 0.75]), 'importance': np.ones(122)} for name in MVP_MODELS}

        with patch('evaluate.fit_fold_models', side_effect=fake_models) as fit, patch('evaluate.version', return_value='test'):
            report = evaluate_mvp(rows, 'B', weighted=True, k=2)
        self.assertEqual(fit.call_count, 3)
        self.assertEqual(set(report['models']), set(MVP_MODELS))
        for name in MVP_MODELS:
            self.assertEqual(report['models'][name]['classification_observations'], 5)
            self.assertEqual(report['models'][name]['ranking_observations'], 9)
            metrics = report['per_user'][2]['models'][name]
            self.assertIsNone(metrics['roc_auc'])
            self.assertIsNone(metrics['precision'])
            self.assertEqual(metrics['precision_at_k'], 0.0)
            self.assertIsNotNone(metrics['ndcg_at_k'])

    def test_ranking_ties_and_single_class_training(self):
        tied = ranking_metrics(np.array([1, 5]), np.array([0.5, 0.5]), k=1)
        self.assertAlmostEqual(tied['precision_at_k'], 0.5)
        self.assertAlmostEqual(tied['ndcg_at_k'], 0.5)
        self.assertIsNone(ranking_metrics(np.array([1, 1]), np.array([0.8, 0.2]), k=2)['ndcg_at_k'])
        rows = [self.rows[0], self.rows[15]]
        with patch('evaluate.fit_fold_models') as fit:
            report = evaluate_mvp(rows)
        fit.assert_not_called()
        self.assertTrue(all(fold['status'] == 'undefined_training_class_missing' for fold in report['per_user']))
        self.assertIsNone(report['models']['majority']['roc_auc'])

    def test_primary_report_aligns_oof_predictions_and_excludes_rule_from_classification(self):
        rows = [dict(row, rating=rating, label=rating) for group, values in enumerate(([1, 4], [2, 5], [3, 5]))
                for row, rating in zip(self.rows[group * 15:group * 15 + 2], values, strict=True)]

        def fake_models(x_train, y_train, groups, x_test, *, weighted):
            self.assertFalse(weighted)
            self.assertEqual(len(set(groups)), 2)
            self.assertEqual(len(y_train), 4)
            return {name: {'scores': np.array([0.5, 0.75]), 'importance': np.ones(122),
                           'inner_user': groups[0]} for name in MVP_MODELS}

        with patch('evaluate.fit_fold_models', side_effect=fake_models), patch('evaluate.version', return_value='test'):
            report = evaluate_mvp(rows, preference_match=True)
        self.assertEqual(len(report['out_of_fold']), len(rows))
        for fold in report['per_user']:
            self.assertNotIn(fold['user'], fold['training_users'])
            self.assertIn(fold['models']['mlp']['inner_validation_user'], fold['training_users'])
            predictions = [row for row in report['out_of_fold'] if row['user'] == fold['user']]
            self.assertEqual([row['classes']['logistic'] for row in predictions], [0, 1])
            self.assertTrue(all('preference_match' in row['scores'] and 'preference_match' not in row['classes']
                                for row in predictions))
            self.assertNotIn('accuracy', fold['models']['preference_match'])
        self.assertNotIn('accuracy', report['models']['preference_match'])
        self.assertEqual(report['per_round']['2']['preference_match']['ranking_observations'], len(rows))

    def test_preference_match_formula(self):
        from preference_match import preference_match_score

        profile = {'features': {'like': 2, 'dislike': -1, 'other_kind': 2}, 'interest': {'restaurant': 3}}
        self.assertEqual(preference_match_score(profile, {'like': 'primary', 'dislike': 'primary'},
                                                'restaurant'), 5 / 6)
        self.assertEqual(preference_match_score(profile, {'like': 'primary', 'dislike': 'absent'},
                                                'restaurant'), 7 / 6)
        self.assertEqual(preference_match_score(profile, {'like': 'offered', 'dislike': 'offered'},
                                                'restaurant'), 5 / 6)
        self.assertEqual(preference_match_score(profile, {'like': 'unknown', 'dislike': 'absent'},
                                                'restaurant'), 0.5)
        self.assertEqual(preference_match_score(profile, {'missing': 'primary'}, 'museum'), 0.0)
