"""Validate a phase D export with the shared encoder, without fitting a model."""
import argparse
import json
from pathlib import Path

import numpy as np

from mvp_features import INPUT_NAMES, mvp_training_samples, mvp_vector


def validate_export(rows):
    if not isinstance(rows, list):
        raise ValueError('Expected a JSON array of MVP feedback')
    if not rows:
        return {'rows': 0, 'input_fields': len(INPUT_NAMES), 'status': 'empty'}

    inputs, labels, users, places = mvp_training_samples(rows)
    if len({(row['pilot_version'], row['round'], row['user_id'], row['place_id']) for row in rows}) != len(rows):
        raise ValueError('Duplicate participant–place label within a round')
    if inputs.shape != (len(rows), len(INPUT_NAMES)):
        raise ValueError('Unexpected MVP input shape')
    if not np.array_equal(inputs, np.stack([
        mvp_vector(row['preferences'], row['place_features'], row['kind']) for row in rows
    ])):
        raise ValueError('Training and inference vectors differ')
    renamed = [dict(row, user_id='user-' + row['user_id'], place_id='place-' + row['place_id'],
                    place_name='renamed place') for row in rows]
    if not np.array_equal(inputs, mvp_training_samples(renamed)[0]):
        raise ValueError('Grouping identifiers leaked into model inputs')
    return {'rows': len(rows), 'input_fields': len(INPUT_NAMES), 'users': len(set(users)),
            'places': len(set(places)), 'positive': int(labels.sum()), 'negative': int(len(labels) - labels.sum()),
            'status': 'valid'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export', type=Path)
    args = parser.parse_args()
    print(json.dumps(validate_export(json.loads(args.export.read_text(encoding='utf-8')))))
