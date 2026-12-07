"""Versioned feature mapping shared by MVP training samples and inference."""

import json
import math
from datetime import datetime
from pathlib import Path

import numpy as np


SEEDS = Path(__file__).resolve().parents[2] / 'database/seeds'
CONTRACT = json.loads((SEEDS / 'mvp-feature-contract-v1.json').read_text(encoding='utf-8'))
CONTRACT_V2 = json.loads((SEEDS / 'mvp-feature-contract-v2.json').read_text(encoding='utf-8'))
CONTRACT_VERSION = CONTRACT['version']
ENCODER_VERSION = CONTRACT['encoder']
FEATURES = CONTRACT['features']
CODES = {feature['code'] for feature in FEATURES}
STATES = CONTRACT['states']
KINDS = CONTRACT['kinds']
FIELD_ORDER = CONTRACT['fieldsPerFeature']
INPUT_NAMES = [f"{feature['code']}.{field}" for feature in FEATURES for field in FIELD_ORDER]
INPUT_NAMES += [f'kind.{kind}' for kind in KINDS]
INPUT_NAMES_V2 = [f"{feature['code']}.{field}"
                  for feature in CONTRACT_V2['features'] for field in CONTRACT_V2['fieldsPerFeature']]
INPUT_NAMES_V2 += [f'kind.{kind}' for kind in KINDS]
INPUT_NAMES_V2 += CONTRACT_V2['categoryInterestFields']
INPUT_NAMES_V2 += [f"{feature['code']}.{field}"
                   for feature in CONTRACT_V2['features'] for field in CONTRACT_V2['priorityFields']]
INPUT_NAMES_V2 += CONTRACT_V2['dietaryFields']


def mvp_vector(preferences, place_features, kind, definition=CONTRACT):
    if kind not in KINDS:
        raise ValueError('Unsupported MVP place type')
    features = definition['features']
    if not isinstance(preferences, dict) or set(preferences) - {feature['code'] for feature in features}:
        raise ValueError('Invalid MVP profile features')
    if any(type(value) not in (int, float) or not math.isfinite(value) or not -1 <= value <= 1
           for value in preferences.values()):
        raise ValueError('MVP preferences must be numeric values in [-1, 1]')

    applicable = {feature['code'] for feature in features if feature['kind'] == kind}
    if not isinstance(place_features, dict) or set(place_features) != applicable or any(
            state not in STATES for state in place_features.values()):
        raise ValueError('Expected an explicit MVP state for every applicable place feature')

    vector = []
    for feature in features:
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


def mvp_vector_v2(profile, place_features, kind):
    features = profile['features']
    if any(type(value) is not int or not -2 <= value <= 2 for value in features.values()):
        raise ValueError('Expected V2 preferences in [-2, 2]')
    interest = profile['interest'].get(kind)
    if interest is not None and (type(interest) is not int or not 0 <= interest <= 4):
        raise ValueError('Expected V2 category interest in [0, 4]')
    priority = profile['priorities'].get(kind)
    if priority not in (None, 'equal') and (priority not in place_features or features.get(priority, 0) <= 0):
        raise ValueError('Invalid V2 priority')
    requirement = profile['vegetarianRequirement']
    if requirement not in ('required', 'unresolved'):
        raise ValueError('Invalid V2 dietary requirement')

    base = mvp_vector({code: value / 2 for code, value in features.items()}, place_features, kind, CONTRACT_V2)
    priorities = [
        flag
        for feature in CONTRACT_V2['features']
        for flag in (priority == feature['code'], priority is not None and feature['kind'] == kind)
    ]
    required = kind == 'restaurant' and requirement == 'required'
    return np.concatenate((base, [(interest or 0) / 4, interest is not None], priorities, [required]))


def mvp_training_samples(rows):
    """Consume versioned, pre-label MVP snapshots and keep group IDs outside X."""
    if not rows:
        raise ValueError('No MVP training rows')
    expected = (rows[0].get('contract_version'), rows[0].get('encoder_version'))
    v2 = expected == (CONTRACT_V2['version'], CONTRACT_V2['encoder'])
    if not v2 and expected != (CONTRACT_VERSION, ENCODER_VERSION):
        raise ValueError('Training row must use the MVP contract and encoder')
    for row in rows:
        if (row.get('contract_version'), row.get('encoder_version')) != expected:
            raise ValueError('Training row must use the MVP contract and encoder')
        label = row.get('label')
        valid_label = type(label) is int and 1 <= label <= 5 and row.get('rating') == label if v2 else type(label) is bool
        if not valid_label or not row.get('user_id') or not row.get('place_id'):
            raise ValueError('Training row requires a valid label and grouping IDs')
        if v2 and row['profile_snapshot']['features'] != row['preferences']:
            raise ValueError('V2 profile snapshot differs from exported preferences')
        profile_time = datetime.fromisoformat(row['profile_as_of'])
        rated_at = datetime.fromisoformat(row['rated_at'])
        if profile_time.tzinfo is None or rated_at.tzinfo is None or profile_time >= rated_at:
            raise ValueError('Training row requires a profile snapshot strictly before the label')
    return (np.stack([
                mvp_vector_v2(row['profile_snapshot'], row['place_features'], row['kind']) if v2
                else mvp_vector(row['preferences'], row['place_features'], row['kind'])
                for row in rows
            ]),
            np.asarray([row['label'] for row in rows], dtype=int),
            np.asarray([row['user_id'] for row in rows]), np.asarray([row['place_id'] for row in rows]))
