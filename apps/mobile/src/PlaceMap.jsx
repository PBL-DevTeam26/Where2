import React, {useMemo} from 'react';
import {WebView} from 'react-native-webview';

export function PlaceMap({html, onMessage}) {
  const source = useMemo(() => ({html}), [html]);
  return (
    <WebView
      originWhitelist={['*']}
      source={source}
      onMessage={event => onMessage(event.nativeEvent.data)}
    />
  );
}
