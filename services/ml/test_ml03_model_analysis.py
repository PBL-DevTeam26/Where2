import unittest
from unittest.mock import patch

import numpy as np

from ml03_model_analysis import (
    PERMUTATIONS, bootstrap_differences, diagnostic_training, feature_groups, majority_auc, permutation_matrices,
)
from ml03_sensitivity import assert_same_observations


class ModelAnalysisTests(unittest.TestCase):
    def test_paired_bootstrap_on_user_values(self):
        fixed = bootstrap_differences([0.25, 0.25], resamples=100)
        self.assertEqual((fixed['mean'], fixed['lower_95'], fixed['upper_95']), (0.25, 0.25, 0.25))
        paired = bootstrap_differences([-0.5, 0.5], resamples=1000)
        self.assertEqual((paired['mean'], paired['lower_95'], paired['upper_95']), (0, -0.5, 0.5))
        self.assertEqual((paired['positive'], paired['negative'], paired['ties']), (1, 1, 0))

    def test_majority_fold_prior_can_reduce_pooled_auc(self):
        rows = []
        for user, positives, round_number in (('U01', 1, 2), ('U02', 3, 2), ('U03', 1, 3), ('U04', 3, 3)):
            rows.extend({'user': user, 'label': int(i < positives), 'round': round_number,
                         'scores': {'majority': (8 - positives) / 12}} for i in range(4))
        result = majority_auc(rows)
        self.assertEqual(result['all']['pooled_auc'], 0.25)
        self.assertEqual(result['all']['macro_user_auc'], 0.5)
        self.assertEqual(result['all']['pooled_auc_constant_score'], 0.5)

    def test_grouped_permutations_preserve_linked_columns_and_kind(self):
        data = np.column_stack((np.arange(6), np.arange(6) * 2, np.arange(6) * -1))
        kinds = np.array(['restaurant'] * 3 + ['museum'] * 3)
        batch = permutation_matrices(data, kinds, {'linked': [0, 1]}, np.random.default_rng(42))
        matrices = batch.reshape(-1, *data.shape)
        self.assertEqual(len(matrices), PERMUTATIONS + 1)
        np.testing.assert_array_equal(matrices[0], data)
        for matrix in matrices[1:]:
            np.testing.assert_array_equal(matrix[:, 1], 2 * matrix[:, 0])
            np.testing.assert_array_equal(matrix[:, 2], data[:, 2])
            self.assertEqual(set(matrix[:3, 0]), {0, 1, 2})
            self.assertEqual(set(matrix[3:, 0]), {3, 4, 5})
        columns = list(feature_groups().values())
        self.assertEqual(len(columns), 13)
        self.assertEqual(len(set().union(*map(set, columns))), 117)

    def test_rotating_validation_uses_only_training_users_and_covers_all_users(self):
        groups = [np.arange(i * 2, i * 2 + 2) for i in range(6)]
        folds = [(f'U{i+1:02}', np.concatenate([g for j, g in enumerate(groups) if j != i]), test)
                 for i, test in enumerate(groups)]
        with patch('ml03_model_analysis.fit_mlp', return_value=(
            None, {'training': [1, 0.7], 'validation': [1, 0.9]}
        )) as fit:
            result = diagnostic_training(None, np.ones((12, 2)), np.tile([0, 1], 6), folds)
        self.assertEqual(fit.call_count, 6)
        self.assertEqual(set(result['validation_use'].values()), {3})
        for fold in result['per_user']:
            self.assertNotIn(fold['user'], fold['validation_users'])
            self.assertEqual((fold['training_rows'], fold['validation_rows']), (4, 6))

    def test_comparisons_reject_unaligned_observations(self):
        case = {'user': 'U02', 'round': 2, 'position': 1, 'place_id': 'museum', 'rating': 4}
        assert_same_observations([case], [dict(case, label=0)])
        with self.assertRaises(ValueError):
            assert_same_observations([case], [dict(case, user='U03')])
