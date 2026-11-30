import React, {useEffect, useRef} from 'react';

export function PlaceMap({html, onMessage}) {
  const frame = useRef(null);
  useEffect(() => {
    function receive(event) {
      if (event.source === frame.current?.contentWindow && typeof event.data === 'string') {
        onMessage(event.data);
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onMessage]);

  return <iframe ref={frame} title="Kort over steder" sandbox="allow-scripts" srcDoc={html} style={{width:'100%',height:'100%',border:0}}/>;
}
