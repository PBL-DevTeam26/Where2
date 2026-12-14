"""Freeze the pilot V2 export and derive its V2.3 catalog comparison."""

import hashlib
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

from mvp_features import CONTRACT_V2, SEEDS, mvp_training_samples

MANIFEST_PATH = Path(__file__).with_name('ml-01-manifest.json')
OUTPUT_DIR = Path(__file__).resolve().parent / 'data/ml-01'
EXPANDED_DIR = OUTPUT_DIR.parent / 'pilot-v2-releases'
ORIGINAL = 'explorexp-pilot-v2-2026-12-09-v1'
DERIVED = 'explorexp-pilot-v2-2026-12-09-catalog-v2.3-v1'
PILOT_ROUNDS = {
    'explorexp-pilot-2026-12-07-v2': (2, 'mvp-catalog-v2'),
    'explorexp-pilot-v2.3-round-3': (3, 'mvp-catalog-v2.3-exam-2026-12-09'),
}


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False) + '\n').encode('utf-8')


def binary_labels(ratings, strategy):
    """Return a row mask and its binary targets; keep the ordinal source intact."""
    ratings = np.asarray(ratings)
    if ratings.ndim != 1 or ratings.dtype.kind not in 'iu' or np.any((ratings < 1) | (ratings > 5)):
        raise ValueError('Expected integer ratings from 1 to 5')
    if strategy not in ('A', 'B'):
        raise ValueError('Expected label strategy A or B')
    keep = np.ones(ratings.shape, dtype=bool) if strategy == 'A' else ratings != 3
    return keep, (ratings[keep] >= 4).astype(int)


def binary_training_samples(rows, strategy='A'):
    """Return X, binary y, user groups and place groups using the shared encoder."""
    inputs, ratings, users, places = mvp_training_samples(rows)
    if rows[0]['contract_version'] != CONTRACT_V2['version']:
        raise ValueError('Binary label strategies require a V2 dataset')
    keep, labels = binary_labels(ratings, strategy)
    return inputs[keep], labels, users[keep], places[keep]


def catalog_index(catalog):
    places = catalog['places']
    by_id = {place['placeId']: place for place in places}
    if len(places) != 50 or len(by_id) != 50:
        raise ValueError('Expected exactly 50 unique place IDs in the catalog')
    return by_id


def check_catalog_links(rows, catalog, *, require_full=True):
    by_id = catalog_index(catalog)
    ids = {row['place_id'] for row in rows}
    if not ids <= by_id.keys() or (require_full and ids != by_id.keys()):
        raise ValueError('Dataset has unexpected or missing place IDs for the catalog')
    for row in rows:
        place = by_id[row['place_id']]
        features = {key: value for key, value in place['features'].items() if key != 'cuisine_asian'}
        if (row['catalog_version'], row['place_name'], row['kind'], row['place_features']) != (
            catalog['version'], place['name'], place['kind'], features
        ):
            raise ValueError(f'Catalog snapshot mismatch for place {row["place_id"]}')
    return by_id


def derive_catalog_rows(rows, pilot_catalog, exam_catalog, *, require_full=True):
    pilot = check_catalog_links(rows, pilot_catalog, require_full=require_full)
    exam = catalog_index(exam_catalog)
    if pilot.keys() != exam.keys():
        raise ValueError('Pilot and V2.3 catalogs must cover the same 50 place IDs')
    for place_id, place in exam.items():
        original = pilot[place_id]
        if (place['name'], place['kind']) != (original['name'], original['kind']):
            raise ValueError(f'Catalog identity mismatch for place {place_id}')
    return [dict(row, catalog_version=exam_catalog['version'], place_features=exam[row['place_id']]['features'])
            for row in rows]


def read_reference(entry):
    data = (SEEDS / entry['file']).read_bytes().replace(b'\r\n', b'\n')
    if sha256(data) != entry['sha256']:
        raise ValueError(f'Reference checksum mismatch for {entry["file"]}')
    return json.loads(data)


def load_catalog(manifest, version):
    catalog = read_reference(manifest['catalogs'][version])
    if (catalog['version'], catalog['contractVersion'], catalog.get('encoderVersion', CONTRACT_V2['encoder'])) != (
        version, manifest['contract_version'], manifest['encoder_version']
    ):
        raise ValueError(f'Unexpected catalog or encoder version for {version}')
    return catalog


def check_dataset_checksum(data, manifest, version):
    if sha256(data) != manifest['datasets'][version]['sha256']:
        raise ValueError(f'Dataset checksum mismatch for {version}')


def publish_once(path, data):
    """Publish a complete file exclusively, accepting an identical prior copy."""
    with TemporaryDirectory(dir=path.parent) as temp:
        staged = Path(temp) / path.name
        staged.write_bytes(data)
        try:
            if os.name == 'nt':
                staged.rename(path)  # Windows rename fails if the destination exists.
            else:
                os.link(staged, path)
        except FileExistsError:
            if path.read_bytes() != data:
                raise ValueError(f'Refusing to overwrite {path}') from None
