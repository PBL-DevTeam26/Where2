"""Fixed, training-free ranking baseline for ML-03B."""

PREFERENCE_MATCH = {
    'version': 'ml-03b-preference-match-v1',
    'threshold': None,
    'formula': 'S = (2 * sum(primary p) + sum(offered max(p, 0))) / (2 * sum(abs(p))) + (interest - 2) / 2',
    'inputs': 'p is the raw preference in [-2, 2] for an applicable feature; missing p is 0',
    'zero_norm': 'feature term is 0 when all applicable preferences are 0',
    'missing_interest': 'category term is 0 when interest is missing',
    'absent_or_unknown_feature': 'zero numerator contribution',
}


def preference_match_score(profile, place_features, kind):
    preferences = profile['features']
    interest = profile['interest'].get(kind)
    centered_interest = 0 if interest is None else interest - 2
    norm = 0
    match = 0
    for code, state in place_features.items():
        value = preferences.get(code, 0)
        norm += abs(value)
        if state == 'primary':
            match += 2 * value
        elif state == 'offered':
            match += max(value, 0)
    # Divide once so equivalent rational scores have identical floating point values.
    return (match + norm * centered_interest) / (2 * norm) if norm else centered_interest / 2
