"""Versioned feature mapping shared by MVP training samples and inference."""

import json
import math
from datetime import datetime
from pathlib import Path

import numpy as np


CONTRACT = json.loads((Path(__file__).resolve().parents[2] / 'database/seeds/mvp-feature-contract-v1.json')
                      .read_text(encoding='utf-8'))
CONTRACT_VERSION = CONTRACT['version']
ENCODER_VERSION = CONTRACT['encoder']
FEATURES = CONTRACT['features']
CODES = {feature['code'] for feature in FEATURES}
STATES = CONTRACT['states']
KINDS = CONTRACT['kinds']
FIELD_ORDER = CONTRACT['fieldsPerFeature']
INPUT_NAMES = [f"{feature['code']}.{field}" for feature in FEATURES for field in FIELD_ORDER]
INPUT_NAMES += [f'kind.{kind}' for kind in KINDS]


def mvp_vector(preferences, place_features, kind):
    if kind not in KINDS:
        raise ValueError('Unsupported MVP place type')
    if not isinstance(preferences, dict) or set(preferences) - CODES:
        raise ValueError('Invalid MVP profile features')
    if any(type(value) not in (int, float) or not math.isfinite(value) or not -1 <= value <= 1
           for value in preferences.values()):
        raise ValueError('MVP preferences must be numeric values in [-1, 1]')

    applicable = {feature['code'] for feature in FEATURES if feature['kind'] == kind}
    if not isinstance(place_features, dict) or set(place_features) != applicable or any(
            state not in STATES for state in place_features.values()):
        raise ValueError('Expected an explicit MVP state for every applicable place feature')

    vector = []
    for feature in FEATURES:
        code = feature['code']
        if code not in applicable:
            vector.extend([0] * len(FIELD_ORDER))
            continue
        state = place_features[code]
        value = preferences.get(code, 0)
        primary = int(state == 'primary')
        offered = int(state == 'offered')
        fields = {'u': value, 'user_known': int(code in preferences), 'place_known': int(state != 'unknown'),
                  'primary': primary, 'offered': offered, 'primary_match': value * primary,
                  'optional_match': max(value, 0) * offered}
        vector.extend(fields[field] for field in FIELD_ORDER)
    vector.extend(int(kind == candidate) for candidate in KINDS)
    return np.asarray(vector, dtype=float)


def mvp_training_samples(rows):
    """Consume versioned, pre-label MVP snapshots and keep group IDs outside X."""
    if not rows:
        raise ValueError('No MVP training rows')
    for row in rows:
        if row.get('contract_version') != CONTRACT_VERSION or row.get('encoder_version') != ENCODER_VERSION:
            raise ValueError('Training row must use the MVP contract and encoder')
        if type(row.get('label')) is not bool or not row.get('user_id') or not row.get('place_id'):
            raise ValueError('Training row requires a boolean label and grouping IDs')
        profile_time = datetime.fromisoformat(row['profile_as_of'])
        rated_at = datetime.fromisoformat(row['rated_at'])
        if profile_time.tzinfo is None or rated_at.tzinfo is None or profile_time >= rated_at:
            raise ValueError('Training row requires a profile snapshot strictly before the label')
    return (np.stack([mvp_vector(row['preferences'], row['place_features'], row['kind']) for row in rows]),
            np.asarray([row['label'] for row in rows], dtype=int),
            np.asarray([row['user_id'] for row in rows]), np.asarray([row['place_id'] for row in rows]))
