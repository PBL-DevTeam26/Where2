import os

from flask import Flask, jsonify, request
from mvp_features import CONTRACT_V2
from production_model import configured_bundle, load_bundle, score_batch

app = Flask(__name__)
MVP_MODEL = MVP_META = None
try:
    bundle = configured_bundle()
    if (bundle / 'manifest.json').exists():
        MVP_MODEL, MVP_META = load_bundle(bundle)
except Exception as error:
    app.logger.error('MVP serving bundle unavailable: %s', error)


@app.get('/health')
def health():
    return jsonify({'ready': MVP_MODEL is not None,
                    'mode': 'mvp_v2' if MVP_MODEL is not None else None,
                    'mvp_model_version': MVP_META['model_version'] if MVP_META else None})


@app.post('/predict')
def predict_v2():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({'error': 'Invalid prediction request'}), 400
    if (body.get('contract_version'), body.get('encoder_version')) != (CONTRACT_V2['version'], CONTRACT_V2['encoder']):
        return jsonify({'error': 'Incompatible V2 encoder contract'}), 409
    if MVP_MODEL is None:
        return jsonify({'error': 'No compatible MVP V2 model available'}), 503
    if body.get('catalog_version') != MVP_META['catalog_version']:
        return jsonify({'error': 'Incompatible model catalog version'}), 409
    places = body.get('places')
    if not isinstance(places, list) or not 1 <= len(places) <= 100:
        return jsonify({'error': 'Provide between 1 and 100 places'}), 400
    try:
        ids = [place['id'] for place in places]
        if any(not isinstance(place_id, str) or not place_id for place_id in ids) or len(set(ids)) != len(ids):
            raise ValueError('Place IDs must be unique non-empty strings')
        scores = score_batch(MVP_MODEL, body.get('profile'), places)
    except (KeyError, ValueError, TypeError) as error:
        return jsonify({'error': str(error)}), 400
    return jsonify({'source': 'trained_model', 'model_version': MVP_META['model_version'],
                    'catalog_version': MVP_META['catalog_version'], 'contract_version': MVP_META['contract_version'],
                    'encoder_version': MVP_META['encoder_version'],
                    'scores': [{'id': place_id, 'score': float(score)} for place_id, score in zip(ids, scores)]})


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=int(os.environ.get('ML_PORT', '8101')))
