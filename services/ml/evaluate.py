"""Offline, user-disjoint comparison of interest classifiers."""

from importlib.metadata import version

import numpy as np
from sklearn.dummy import DummyClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, balanced_accuracy_score, confusion_matrix, f1_score,
    log_loss, ndcg_score, precision_score, recall_score, roc_auc_score,
)
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier
from sklearn.utils.class_weight import compute_sample_weight

from features import BASELINE_INPUT_NAMES, CODES, PLACE_KINDS, samples
from mvp_dataset import binary_labels
from mvp_features import CONTRACT_V2, INPUT_NAMES_V2, mvp_training_samples
from preference_match import PREFERENCE_MATCH, preference_match_score
from validate_mvp_export import validate_export

SEED = 42
MLP_UNITS = 4
MLP_STEPS = 80
MODEL_NAMES = ('majority', 'logistic', 'mlp')
MVP_MODELS = ('majority', 'logistic', 'tree', 'mlp', 'xgboost')
MVP_PARAMETERS = {
    'majority': {'strategy': 'prior'},
    'logistic': {'C': 0.3, 'max_iter': 1000, 'random_state': SEED},
    'tree': {'max_depth': 3, 'min_samples_leaf': 5, 'random_state': SEED},
    'mlp': {'steps': 40, 'units': MLP_UNITS, 'l2': 0.01, 'learning_rate': 0.01},
    'xgboost': {'n_estimators': 30, 'max_depth': 2, 'min_child_weight': 2, 'learning_rate': 0.08,
                'objective': 'binary:logistic', 'eval_metric': 'logloss', 'n_jobs': 1, 'random_state': SEED},
}


def classification_metrics(actual, predicted, scores=None):
    matrix = confusion_matrix(actual, predicted, labels=[0, 1]) if len(actual) else np.zeros((2, 2), dtype=int)
    _, fp, fn, tp = matrix.ravel()
    legacy_zero = scores is None and len(actual)
    both_classes = len(set(actual)) == 2
    result = {
        'accuracy': accuracy_score(actual, predicted) if len(actual) else None,
        'precision': precision_score(actual, predicted, zero_division=0) if legacy_zero or tp + fp else None,
        'recall': recall_score(actual, predicted, zero_division=0) if legacy_zero or tp + fn else None,
        'f1': f1_score(actual, predicted, zero_division=0) if legacy_zero or 2 * tp + fp + fn else None,
        'balanced_accuracy': balanced_accuracy_score(actual, predicted) if both_classes else None,
        'confusion_matrix': matrix.tolist(),
    }
    if scores is not None:
        result.update(roc_auc=roc_auc_score(actual, scores) if both_classes else None,
                      log_loss=log_loss(actual, scores, labels=[0, 1]) if len(actual) else None)
    return result


def fit_mlp(tf, x_train, y_train, *, steps=MLP_STEPS, units=MLP_UNITS, l2=0.01, learning_rate=0.01,
            weights=None, validation=None, seed=SEED):
    tf.keras.backend.clear_session()
    tf.keras.utils.set_random_seed(seed)
    with tf.device('/CPU:0'):
        model = tf.keras.Sequential([
            tf.keras.Input(shape=(x_train.shape[1],)),
            tf.keras.layers.Dense(units, activation='relu', kernel_regularizer=tf.keras.regularizers.l2(l2)),
            tf.keras.layers.Dense(1, activation='sigmoid'),
        ])
        model.compile(optimizer=tf.keras.optimizers.Adam(learning_rate=learning_rate), loss='binary_crossentropy')
        history = {'training': [], 'validation': []}
        for _ in range(steps):
            model.reset_metrics()
            history['training'].append(float(model.train_on_batch(x_train, y_train, sample_weight=weights)))
            if validation is not None:
                model.reset_metrics()
                history['validation'].append(float(model.test_on_batch(*validation)))
        return model, history


def mlp_predictions(tf, x_train, y_train, x_test):
    model, _ = fit_mlp(tf, x_train, y_train)
    return (model(x_test, training=False).numpy().ravel() >= 0.5).astype(int)


def evaluation_samples(rows):
    for row in rows:
        if type(row['label']) is not bool:
            raise ValueError('Expected boolean interest labels from ml:export.')
        if row.get('kind') not in PLACE_KINDS:
            raise ValueError('Missing or unsupported place kind. Re-export with ml:export.')
    rows = sorted(rows, key=lambda row: (row['user_id'], row['place_id']))
    x, y, groups = samples(rows, with_place_context=True)
    return rows, x, y, groups


def evaluate_baseline(rows):
    rows, x, y, groups = evaluation_samples(rows)
    if len(y) < 50 or len(set(groups)) < 5 or min(np.bincount(y, minlength=2)) < 10:
        raise ValueError('Need at least 50 ratings, 5 users, and 10 ratings per class.')
    folds = list(LeaveOneGroupOut().split(x, y, groups))
    if any(len(set(y[train])) < 2 for train, _ in folds):
        raise ValueError('Each training fold needs both classes. Collect ratings from more users.')

    import tensorflow as tf

    tf.config.experimental.enable_op_determinism()
    oof = {name: np.empty_like(y) for name in MODEL_NAMES}
    places = np.asarray([row['place_id'] for row in rows])
    kinds = np.asarray([row['kind'] for row in rows])
    known_place = x[:, 3 * len(CODES):4 * len(CODES)].any(axis=1)
    per_user = []
    coefficients = []
    for number, (train, test) in enumerate(folds, start=1):
        majority = DummyClassifier(strategy='most_frequent').fit(x[train], y[train])
        logistic = LogisticRegression(C=1.0, max_iter=1000, random_state=SEED).fit(x[train], y[train])
        oof['majority'][test] = majority.predict(x[test])
        oof['logistic'][test] = logistic.predict(x[test])
        oof['mlp'][test] = mlp_predictions(tf, x[train], y[train], x[test])
        coefficients.append(logistic.coef_[0])
        per_user.append({
            'user': f'U{number}',
            'train_ratings': len(train),
            'train_positives': int(y[train].sum()),
            'ratings': len(test),
            'positives': int(y[test].sum()),
            'places_also_in_training': len(set(places[test]) & set(places[train])),
            'models': {name: classification_metrics(y[test], pred[test]) for name, pred in oof.items()},
        })

    segments = {
        'restaurant': kinds == 'restaurant', 'museum': kinds == 'museum',
        'with_place_features': known_place, 'without_place_features': ~known_place,
    }
    weights = zip(BASELINE_INPUT_NAMES, np.mean(coefficients, axis=0).tolist())
    return {
        'evaluation': 'leave_one_user_out',
        'seed': SEED,
        'versions': {name: version(name) for name in ('numpy', 'scikit-learn', 'tensorflow', 'keras')},
        'input_features': BASELINE_INPUT_NAMES,
        'ratings': len(y),
        'positives': int(y.sum()),
        'users': len(folds),
        'rated_places': len(set(places)),
        'models': {name: classification_metrics(y, predicted) for name, predicted in oof.items()},
        'per_user': per_user,
        'segments': {
            segment: {
                'ratings': int(mask.sum()),
                'positives': int(y[mask].sum()),
                'models': {name: classification_metrics(y[mask], pred[mask]) for name, pred in oof.items()},
            }
            for segment, mask in segments.items() if mask.any()
        },
        'largest_mean_logistic_coefficients': dict(sorted(weights, key=lambda item: -abs(item[1]))[:8]),
    }


def ranking_metrics(ratings, scores, k):
    if not len(ratings):
        return {'precision_at_k': None, 'ndcg_at_k': None}
    k = min(k, len(ratings))
    boundary = np.sort(scores)[-k]
    above, tied = scores > boundary, scores == boundary
    relevant = ratings >= 4
    precision = (relevant[above].sum() + (k - above.sum()) * relevant[tied].mean()) / k
    gains = 2 ** (ratings - 1) - 1
    ndcg = None
    if gains.any():
        ndcg = float(ndcg_score([gains], [scores], k=k)) if len(gains) > 1 else 1.0
    return {'precision_at_k': float(precision), 'ndcg_at_k': ndcg}


def fit_fold_models(x, y, groups, x_test, *, weighted, diagnostics=True):
    """Fit on outer training rows only. The reserved matrix is supplied for scoring."""
    import tensorflow as tf
    from xgboost import XGBClassifier

    tf.config.experimental.enable_op_determinism()
    weights = compute_sample_weight('balanced' if weighted else None, y)
    scaler = StandardScaler().fit(x)
    scaled = scaler.transform(x)
    test_scaled = scaler.transform(x_test)
    majority = DummyClassifier(**MVP_PARAMETERS['majority']).fit(x, y)
    logistic = LogisticRegression(**MVP_PARAMETERS['logistic']).fit(scaled, y, sample_weight=weights)
    tree = DecisionTreeClassifier(**MVP_PARAMETERS['tree']).fit(x, y, sample_weight=weights)
    xgb = XGBClassifier(**MVP_PARAMETERS['xgboost'])
    xgb.fit(x, y, sample_weight=weights, eval_set=[(x, y)], sample_weight_eval_set=[weights], verbose=False)

    # Keep the fixed training budget. An inner user split supplies diagnostics only.
    inner_history = None
    inner_user = None
    if diagnostics and len(set(groups)) >= 4:
        for inner_train, inner_val in LeaveOneGroupOut().split(x, groups=groups):
            if len(set(y[inner_train])) == 2:
                inner_scaler = StandardScaler().fit(x[inner_train])
                inner_weights = compute_sample_weight('balanced' if weighted else None, y[inner_train])
                _, inner_history = fit_mlp(tf, inner_scaler.transform(x[inner_train]), y[inner_train],
                                          weights=inner_weights,
                                          validation=(inner_scaler.transform(x[inner_val]), y[inner_val]),
                                          **MVP_PARAMETERS['mlp'])
                inner_user = groups[inner_val[0]]
                break
    mlp, outer_history = fit_mlp(tf, scaled, y, weights=weights, **MVP_PARAMETERS['mlp'])
    return {
        'majority': {'scores': majority.predict_proba(x_test)[:, 1]},
        'logistic': {'scores': logistic.predict_proba(test_scaled)[:, 1], 'importance': logistic.coef_[0]},
        'tree': {'scores': tree.predict_proba(x_test)[:, 1], 'importance': tree.feature_importances_},
        'mlp': {'scores': mlp(test_scaled, training=False).numpy().ravel(),
                'inner_user': inner_user,
                'loss': {'outer_training': outer_history['training'], 'inner_user_split': inner_history}},
        'xgboost': {'scores': xgb.predict_proba(x_test)[:, 1], 'importance': xgb.feature_importances_,
                    'loss': {'outer_training': xgb.evals_result()['validation_0']['logloss']}},
    }


def summarize_candidate(scores, binary, folds, name, *, classified):
    observed = np.isfinite(scores)
    pooled = {'ranking_observations': int(observed.sum())}
    if classified:
        eligible = (binary >= 0) & observed
        pooled.update(classification_metrics(binary[eligible], scores[eligible] > 0.5, scores[eligible]),
                      classification_observations=int(eligible.sum()))
    for metric in ('precision_at_k', 'ndcg_at_k'):
        values = [fold['models'][name][metric] for fold in folds if fold['models'][name][metric] is not None]
        pooled[metric] = float(np.mean(values)) if values else None
        pooled[metric + '_users'] = len(values)
    return pooled


def evaluate_mvp(rows, strategy='A', *, weighted=False, k=5, preference_match=False,
                 original_snapshots=False, diagnostics=True):
    if type(k) is not int or k < 1:
        raise ValueError('Ranking K must be a positive integer')
    if not rows or rows[0]['contract_version'] != CONTRACT_V2['version']:
        raise ValueError('ML-02 requires a non-empty ordinal V2 dataset')
    # Stable input order also makes the inner validation user deterministic.
    rows = sorted(rows, key=lambda row: (row['user_id'], row['position']))
    summary = validate_export(rows)
    if not original_snapshots and len({row['catalog_version'] for row in rows}) != 1:
        raise ValueError('Evaluate one feature catalog at a time; select a round or use the harmonized release')
    x, ratings, users, places = mvp_training_samples(rows)
    if len(set(users)) < 2:
        raise ValueError('Leave-One-User-Out requires at least two participants')
    keep, labels = binary_labels(ratings, strategy)
    binary = np.full(len(rows), -1, dtype=int)
    binary[keep] = labels
    candidates = (*MVP_MODELS, 'preference_match') if preference_match else MVP_MODELS
    oof = {name: np.full(len(rows), np.nan) for name in candidates}
    importance = {name: [] for name in ('logistic', 'tree', 'xgboost')}
    per_user = []
    folds = list(LeaveOneGroupOut().split(x, groups=users))
    user_codes = {users[test[0]]: f'U{number:02}' for number, (_, test) in enumerate(folds, 1)}
    for number, (train, test) in enumerate(folds, 1):
        train = train[keep[train]]
        eligible = keep[test]
        fold = {
            'user': f'U{number}', 'pilot_version': rows[test[0]]['pilot_version'],
            'train_ratings': len(train), 'train_positives': int((binary[train] == 1).sum()),
            'test_ratings': int(eligible.sum()), 'test_positives': int((binary[test] == 1).sum()),
            'ranking_ratings': len(test), 'places_also_in_training': len(set(places[test]) & set(places[train])),
            'models': {},
        }
        per_user.append(fold)
        if preference_match:
            fold.update(user=user_codes[users[test[0]]], round=rows[test[0]]['round'],
                        training_users=sorted({user_codes[user] for user in users[train]}))
        if len(set(binary[train])) != 2:
            fold['status'] = 'undefined_training_class_missing'
            predictions = {}
        else:
            fold['status'] = 'scored'
            options = {} if diagnostics else {'diagnostics': False}
            predictions = fit_fold_models(x[train], binary[train], users[train], x[test], weighted=weighted, **options)
        if preference_match:
            predictions['preference_match'] = {'scores': np.array([
                preference_match_score(rows[i]['profile_snapshot'], rows[i]['place_features'], rows[i]['kind'])
                for i in test
            ])}
        for name in candidates:
            result = predictions.get(name, {})
            scores = result.get('scores')
            metrics = ranking_metrics([], [], k) if scores is None else ranking_metrics(ratings[test], scores, k)
            if scores is not None:
                oof[name][test] = scores
            if name in MVP_MODELS:
                current = scores[eligible] if scores is not None else np.empty(0)
                actual = binary[test][eligible] if scores is not None else np.empty(0, dtype=int)
                metrics.update(classification_metrics(actual, current > 0.5, current))
            if 'loss' in result:
                metrics['loss'] = result['loss']
            if preference_match and name == 'mlp':
                metrics['inner_validation_user'] = user_codes.get(result.get('inner_user'))
            if name in importance and result:
                importance[name].append(result['importance'])
            fold['models'][name] = metrics

    models = {}
    for name in candidates:
        pooled = summarize_candidate(oof[name], binary, per_user, name, classified=name in MVP_MODELS)
        if importance.get(name):
            pooled['mean_feature_importance'] = dict(zip(INPUT_NAMES_V2, np.mean(importance[name], axis=0).tolist()))
        models[name] = pooled
    report = {
        'evaluation': 'leave_one_user_out', 'label_strategy': strategy, 'ranking_k': k,
        'class_weighting': 'balanced_within_fold' if weighted else 'none', 'threshold': 0.5,
        'seed': SEED, 'threshold_tie_class': 0,
        'versions': {name: version(name) for name in ('numpy', 'scikit-learn', 'tensorflow', 'keras', 'xgboost')}
        if any(fold['status'] == 'scored' for fold in per_user) else {},
        'parameters': MVP_PARAMETERS, 'input_features': INPUT_NAMES_V2,
        'dataset': summary, 'models': models, 'per_user': per_user,
    }
    if preference_match:
        report['parameters'] = {**MVP_PARAMETERS, 'preference_match': PREFERENCE_MATCH}
        report['per_round'] = {}
        rounds = np.array([row['round'] for row in rows])
        for round_number in sorted(set(rounds)):
            included = rounds == round_number
            round_folds = [fold for fold in per_user if fold['round'] == round_number]
            report['per_round'][str(round_number)] = {
                name: summarize_candidate(oof[name][included], binary[included], round_folds, name,
                                          classified=name in MVP_MODELS)
                for name in candidates
            }
        report['out_of_fold'] = [
            {'user': user_codes[users[i]], 'round': row['round'], 'position': row['position'],
             'place_id': row['place_id'], 'rating': int(ratings[i]), 'label': int(binary[i]) if keep[i] else None,
             'scores': {name: float(values[i]) if np.isfinite(values[i]) else None for name, values in oof.items()},
             'classes': {name: int(oof[name][i] > 0.5) if keep[i] and np.isfinite(oof[name][i]) else None
                         for name in MVP_MODELS}}
            for i, row in enumerate(rows)
        ]
    return report
