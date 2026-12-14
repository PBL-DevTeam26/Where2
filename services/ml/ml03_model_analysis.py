"""Diagnostics for the two leading ML-03B ranking candidates."""

import argparse
from collections import Counter

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.preprocessing import StandardScaler

from evaluate import MVP_PARAMETERS, SEED, classification_metrics, fit_mlp, ranking_metrics
from ml03 import HARMONIZED, ROOT
from ml03_sensitivity import OUTPUT, RANKING, assert_same_observations, locked_rows, primary_results, write_report
from mvp_dataset import sha256
from mvp_features import CONTRACT_V2, INPUT_NAMES_V2, mvp_training_samples

MODELS = ('logistic', 'mlp')
SEEDS = (SEED, 123, 2026)
BOOTSTRAP_SEED = 303
DESIGN_SEED = 701
SIZES = (6, 14, 29)
VALIDATION_USERS = 3
PERMUTATIONS = 8
TASKS = ('descriptive', 'seeds', 'inner', 'learning', 'importance')


def mean_metrics(per_user):
    return {key: float(np.mean([row[key] for row in per_user])) for key in RANKING}


def score_metrics(ratings, scores):
    return ranking_metrics(ratings, scores, k=5)


def bootstrap_differences(values, *, resamples=20_000, seed=BOOTSTRAP_SEED):
    values = np.asarray(values, dtype=float)
    if values.ndim != 1 or not values.size or not np.isfinite(values).all():
        raise ValueError('Expected finite paired user differences')
    sample = np.random.default_rng(seed).choice(values, size=(resamples, len(values)), replace=True)
    interval = np.percentile(sample.mean(axis=1), (2.5, 97.5))
    return {'mean': float(values.mean()), 'lower_95': float(interval[0]), 'upper_95': float(interval[1]),
            'positive': int((values > 1e-12).sum()), 'negative': int((values < -1e-12).sum()),
            'ties': int((np.abs(values) <= 1e-12).sum())}


def loss_summary(histories):
    loss = np.asarray(histories)
    return {'median_curve': np.median(loss, axis=0).tolist(),
            'q25_curve': np.percentile(loss, 25, axis=0).tolist(),
            'q75_curve': np.percentile(loss, 75, axis=0).tolist(),
            'final_above_start': int((loss[:, -1] > loss[:, 0]).sum()),
            'minimum_before_final': int((loss[:, :-1].min(axis=1) < loss[:, -1]).sum())}


def majority_auc(oof):
    report = {}
    for name, rounds in {'all': (2, 3), 'round_2': (2,), 'round_3': (3,)}.items():
        subset = [row for row in oof if row['round'] in rounds]
        labels = np.array([row['label'] for row in subset])
        scores = np.array([row['scores']['majority'] for row in subset])
        per_user = {}
        for user in sorted({row['user'] for row in subset}):
            mask = np.array([row['user'] == user for row in subset])
            assert np.unique(scores[mask]).size == 1
            per_user[user] = {'prior': float(scores[mask][0]), 'test_positives': int(labels[mask].sum()),
                              'auc': float(roc_auc_score(labels[mask], scores[mask]))}
        report[name] = {'pooled_auc': float(roc_auc_score(labels, scores)),
                        'macro_user_auc': float(np.mean([item['auc'] for item in per_user.values()])),
                        'pooled_auc_constant_score': float(roc_auc_score(labels, np.full(len(labels), 0.5))),
                        'per_user': per_user}
    return report


def descriptive(rows, report, oof):
    users = report['per_user']
    pairs = [{'user': fold['user'], 'round': fold['round'],
              **{metric: fold['models']['mlp'][metric] - fold['models']['logistic'][metric] for metric in RANKING}}
             for fold in users]
    loss = [fold['models']['mlp']['loss']['inner_user_split'] for fold in users]
    selected = set()
    for name in MODELS:
        ranked = sorted(users, key=lambda fold: (fold['models'][name]['ndcg_at_k'], fold['user']))
        selected.update(fold['user'] for fold in ranked[:5])
    examples = []
    for fold in users:
        user = fold['user']
        if user not in selected:
            continue
        observations = [dict(record, place_name=row['place_name'], kind=row['kind'])
                        for row, record in zip(rows, oof, strict=True) if record['user'] == user]
        entry = {'user': user, 'round': fold['round'], 'ratings': observations, 'models': {}}
        for name in MODELS:
            ordered = sorted(observations, key=lambda row: -row['scores'][name])
            scores = np.array([row['scores'][name] for row in ordered])
            boundary = scores[4]
            fraction = (5 - (scores > boundary).sum()) / (scores == boundary).sum()
            entry['models'][name] = {
                **{metric: fold['models'][name][metric] for metric in RANKING},
                'false_positives': [row['position'] for row in ordered
                                    if row['label'] == 0 and row['classes'][name] == 1],
                'false_negatives': [row['position'] for row in reversed(ordered)
                                    if row['label'] == 1 and row['classes'][name] == 0],
                'top_five_membership': {str(row['position']): 1.0 if score > boundary else float(fraction)
                                        for row, score in zip(ordered, scores, strict=True) if score >= boundary},
            }
        examples.append(entry)
    return {
        'paired_ranking_mlp_minus_logistic': {
            'per_user': pairs, 'bootstrap_resamples': 20_000, 'bootstrap_seed': BOOTSTRAP_SEED,
            'bootstrap_unit': 'paired held-out users',
            'overall': {metric: bootstrap_differences([row[metric] for row in pairs]) for metric in RANKING},
        },
        'majority_auc': majority_auc(oof),
        'original_loss': {
            'validation_users': dict(Counter(fold['models']['mlp']['inner_validation_user'] for fold in users)),
            'outer_training': loss_summary([fold['models']['mlp']['loss']['outer_training'] for fold in users]),
            **{part: loss_summary([fold[part] for fold in loss]) for part in ('training', 'validation')},
        },
        'error_examples': examples,
    }


def fit_scaled(x, y, train):
    scaler = StandardScaler().fit(x[train])
    return scaler, scaler.transform(x[train]), y[train]


def seed_stability(tf, x, y, ratings, folds, oof):
    trials = {}
    for seed in SEEDS:
        users = []
        all_scores = np.empty(len(y))
        for code, train, test in folds:
            if seed == SEED:
                scores = np.array([oof[i]['scores']['mlp'] for i in test])
                history = None
            else:
                scaler, scaled, labels = fit_scaled(x, y, train)
                mlp, history = fit_mlp(tf, scaled, labels, seed=seed, **MVP_PARAMETERS['mlp'])
                scores = mlp(scaler.transform(x[test]), training=False).numpy().ravel()
            all_scores[test] = scores
            users.append({'user': code, **score_metrics(ratings[test], scores),
                          'positions': [oof[i]['position'] for i in test], 'scores': scores.tolist(),
                          'training_loss': history['training'] if history else None})
        trials[str(seed)] = {'ranking': mean_metrics(users), 'per_user': users,
                             'classification': classification_metrics(y, all_scores > 0.5, all_scores)}
    return {'seeds': trials, 'seed42_source': 'saved ML-03B scores',
            'user_sd_across_seeds': {
                metric: {row['user']: float(np.std([trial['per_user'][i][metric] for trial in trials.values()]))
                         for i, row in enumerate(trials[str(SEED)]['per_user'])}
                for metric in RANKING
            }}


def diagnostic_training(tf, x, y, folds):
    diagnostics = []
    for i, (user, train, _) in enumerate(folds):
        chosen = [folds[(i + offset) % len(folds)] for offset in range(1, VALIDATION_USERS + 1)]
        validation = np.concatenate([test for _, _, test in chosen])
        inner_train = np.setdiff1d(train, validation)
        if len(train) != len(validation) + len(inner_train):
            raise ValueError('Inner validation split contains an outer test row')
        scaler, scaled, labels = fit_scaled(x, y, inner_train)
        _, history = fit_mlp(tf, scaled, labels, validation=(scaler.transform(x[validation]), y[validation]),
                             **MVP_PARAMETERS['mlp'])
        diagnostics.append({'user': user, 'validation_users': [code for code, _, _ in chosen],
                            'training_rows': len(inner_train), 'validation_rows': len(validation), **history})
    return {
        'per_user': diagnostics,
        'validation_use': dict(Counter(user for row in diagnostics for user in row['validation_users'])),
        **{part: loss_summary([row[part] for row in diagnostics]) for part in ('training', 'validation')},
    }


def predict_pair(tf, x, y, train, test):
    scaler, scaled, labels = fit_scaled(x, y, train)
    logistic = LogisticRegression(**MVP_PARAMETERS['logistic']).fit(scaled, labels)
    mlp, _ = fit_mlp(tf, scaled, labels, **MVP_PARAMETERS['mlp'])
    heldout = scaler.transform(test)
    return {'logistic': logistic.predict_proba(heldout)[:, 1],
            'mlp': mlp(heldout, training=False).numpy().ravel()}, logistic.coef_[0]


def learning_curves(tf, x, y, ratings, folds, oof):
    rng = np.random.default_rng(DESIGN_SEED)
    chosen = sorted(int(i) for cohort, size in ((2, 4), (3, 8)) for i in rng.choice(
        [i for i, (_, _, test) in enumerate(folds) if oof[test[0]]['round'] == cohort], size, replace=False
    ))
    result = {size: [] for size in SIZES}
    for i in chosen:
        user, _, test = folds[i]
        order = np.random.default_rng(DESIGN_SEED + i + 1).permutation(
            [j for j in range(len(folds)) if i != j]
        )
        for size in SIZES:
            selected = sorted(order[:size])
            train = np.sort(np.concatenate([folds[j][2] for j in selected]))
            if size == SIZES[-1]:
                scores = {name: np.array([oof[j]['scores'][name] for j in test]) for name in MODELS}
            else:
                scores, _ = predict_pair(tf, x, y, train, x[test])
            result[size].append({
                'user': user, 'round': oof[test[0]]['round'], 'training_users': [folds[j][0] for j in selected],
                'models': {name: {**score_metrics(ratings[test], scores[name]), 'scores': scores[name].tolist()}
                           for name in MODELS},
            })
    return {str(size): {'per_user': users,
                        'models': {name: mean_metrics([row['models'][name] for row in users]) for name in MODELS}}
            for size, users in result.items()}


def feature_groups():
    return {feature['code']: [i for i, name in enumerate(INPUT_NAMES_V2) if name.startswith(feature['code'] + '.')]
            for feature in CONTRACT_V2['features']}


def permutation_matrices(x_test, kind, groups, rng):
    matrices = []
    for columns in groups.values():
        for _ in range(PERMUTATIONS):
            permuted = x_test.copy()
            for category in sorted(set(kind)):
                members = np.flatnonzero(kind == category)
                permuted[np.ix_(members, columns)] = x_test[np.ix_(rng.permutation(members), columns)]
            matrices.append(permuted)
    return np.concatenate([x_test, *matrices], axis=0)


def importance(tf, rows, x, y, ratings, folds, oof):
    groups = feature_groups()
    coefficients = []
    changes = {name: {group: [] for group in groups} for name in MODELS}
    score_drift = {name: 0.0 for name in MODELS}
    for i, (user, train, test) in enumerate(folds):
        kind = np.array([rows[j]['kind'] for j in test])
        matrices = permutation_matrices(x[test], kind, groups, np.random.default_rng(DESIGN_SEED + i))
        scores, coefs = predict_pair(tf, x, y, train, matrices)
        coefficients.append(coefs)
        for name in MODELS:
            baseline, *permuted = scores[name].reshape(-1, len(test))
            stored = np.array([oof[j]['scores'][name] for j in test])
            score_drift[name] = max(score_drift[name], float(np.max(np.abs(baseline - stored))))
            reference = score_metrics(ratings[test], baseline)
            for group, block in zip(groups, np.array(permuted).reshape(len(groups), PERMUTATIONS, -1), strict=True):
                diagnostics = [score_metrics(ratings[test], shuffled) for shuffled in block]
                changes[name][group].append({'user': user, **{
                    metric: [reference[metric] - repeat[metric] for repeat in diagnostics] for metric in RANKING
                }})
    coefs = np.stack(coefficients)
    return {
        'feature_groups': {group: [INPUT_NAMES_V2[i] for i in columns] for group, columns in groups.items()},
        'logistic_standardized_coefficients': {
            name: {'mean': float(coefs[:, i].mean()), 'sd': float(coefs[:, i].std())}
            for i, name in enumerate(INPUT_NAMES_V2)
        },
        'logistic_mean_group_coefficient_norm': {
            group: float(np.linalg.norm(coefs[:, indices], axis=1).mean()) for group, indices in groups.items()
        },
        'permutation': {name: {group: {'per_user': users, 'mean_drop': {
            metric: float(np.mean([user[metric] for user in users])) for metric in RANKING
        }} for group, users in by_group.items()} for name, by_group in changes.items()},
        'max_unperturbed_refit_score_delta_vs_ml03b': score_drift,
    }


def run_analysis(task):
    rows, entry = locked_rows(HARMONIZED)
    primary_config, report, oof = primary_results()
    x, ratings, groups, _ = mvp_training_samples(rows)
    y = (ratings >= 4).astype(int)
    folds = [(f'U{i:02}', train, test)
             for i, (train, test) in enumerate(LeaveOneGroupOut().split(x, groups=groups), 1)]
    codes = {groups[test[0]]: code for code, _, test in folds}
    assert_same_observations(oof, [dict(row, user=codes[row['user_id']]) for row in rows])
    config = {
        'stage': 'ML-03D', 'task': task, 'primary_config_sha256': report['config_sha256'],
        'dataset_sha256': entry['sha256'], 'parameters': {name: primary_config['parameters'][name] for name in MODELS},
        'versions': primary_config['versions'], 'seeds': SEEDS, 'design_seed': DESIGN_SEED,
        'outer_folds': 30, 'bootstrapping': {'seed': BOOTSTRAP_SEED, 'resamples': 20_000},
        'inner_validation_users_per_fold': VALIDATION_USERS, 'learning_sizes': SIZES,
        'learning_heldout_users_by_round': {'2': 4, '3': 8},
        'permutation_repeats': PERMUTATIONS, 'permutation_block': 'held-out user and place kind',
        'source_sha256_lf': {
            name: sha256((ROOT / name).read_bytes().replace(b'\r\n', b'\n'))
            for name in ('ml03_model_analysis.py', 'ml03_sensitivity.py', 'evaluate.py', 'mvp_features.py',
                         'mvp_dataset.py', 'validate_mvp_export.py')
        },
    }
    destination = OUTPUT / 'model-analysis'
    write_report(destination, f'{task}-config.json', config)
    if task == 'descriptive':
        result = descriptive(rows, report, oof)
    else:
        import tensorflow as tf

        tf.config.experimental.enable_op_determinism()
        if task == 'seeds':
            result = seed_stability(tf, x, y, ratings, folds, oof)
        elif task == 'inner':
            result = diagnostic_training(tf, x, y, folds)
        elif task == 'learning':
            result = learning_curves(tf, x, y, ratings, folds, oof)
        else:
            result = importance(tf, rows, x, y, ratings, folds, oof)
    write_report(destination, f'{task}.json', result)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('task', choices=TASKS)
    run_analysis(parser.parse_args().task)
