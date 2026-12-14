import json
import os
from pathlib import Path
import joblib
from flask import Flask, jsonify, request
from features import vector
from mvp_features import CONTRACT_V2, CONTRACT_VERSION, ENCODER_VERSION, INPUT_NAMES, mvp_vector
from production_model import configured_bundle, load_bundle, score_batch

app=Flask(__name__)
ROOT=Path(__file__).resolve().parent
model_path=ROOT/'artifacts/model.joblib'
meta_path=ROOT/'artifacts/metadata.json'
MODEL=joblib.load(model_path) if model_path.exists() else None
META=json.loads(meta_path.read_text()) if meta_path.exists() else None
MVP_MODEL = MVP_META = None
try:
    bundle = configured_bundle()
    if (bundle / 'manifest.json').exists():
        MVP_MODEL, MVP_META = load_bundle(bundle)
except Exception as error:
    app.logger.error('MVP serving bundle unavailable: %s', error)

@app.get('/health')
def health():
    return jsonify({'ready': MVP_MODEL is not None or MODEL is not None,
                    'mode': 'mvp_v2' if MVP_MODEL is not None else (META.get('mode') if META else None),
                    'mvp_model_version': MVP_META['model_version'] if MVP_META else None})


def predict_v2(body):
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

@app.post('/predict')
def predict():
    body=request.get_json(silent=True)
    if not isinstance(body,dict):return jsonify({'error':'Invalid prediction request'}),400
    if 'profile' in body or 'catalog_version' in body or body.get('contract_version') == CONTRACT_V2['version']:
        return predict_v2(body)
    if MODEL is None or META is None:return jsonify({'error':'No trained model available'}),503
    if META.get('mode')=='synthetic_demo' and os.environ.get('ALLOW_SYNTHETIC_MODEL')!='1':
        return jsonify({'error':'Synthetic model disabled unless explicitly enabled for local demos'}),503
    requested=(body.get('contract_version'),body.get('encoder_version'))
    loaded=(META.get('contract_version'),META.get('encoder_version'))
    is_mvp=requested==(CONTRACT_VERSION,ENCODER_VERSION)
    if requested!=loaded or (requested!=(None,None) and (not is_mvp or META.get('input_features')!=INPUT_NAMES)):
        return jsonify({'error':'Incompatible model feature contract'}),409
    places=body.get('places');preferences=body.get('preferences')
    if not isinstance(places,list) or not isinstance(preferences,dict) or len(places)>100:
        return jsonify({'error':'Invalid prediction request'}),400
    if not places:return jsonify({'source':'trained_model','scores':[]})
    try:
        X=[mvp_vector(preferences,p['features'],p['kind']) if is_mvp else vector(preferences,p['features']) for p in places]
        pindex=list(MODEL.classes_).index(1)
        probabilities=MODEL.predict_proba(X)[:,pindex]
        return jsonify({'source':'trained_model','scores':[{'id':p['id'],'score':float(score)} for p,score in zip(places,probabilities)]})
    except (KeyError,ValueError,TypeError) as e:return jsonify({'error':str(e)}),400

if __name__=='__main__':app.run(host='127.0.0.1',port=int(os.environ.get('ML_PORT','8101')))
