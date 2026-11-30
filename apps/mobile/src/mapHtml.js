export function mapHtml(places,mode='light',origin){
 const userPoint = Number.isFinite(origin?.latitude) && Number.isFinite(origin?.longitude)
   ? [origin.latitude, origin.longitude] : null;
 const safe=JSON.stringify(places.map(p=>({id:p.id,name:p.name,latitude:Number(p.latitude),longitude:Number(p.longitude)})))
   .replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
 return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>html,body,#map{height:100%;margin:0;background:${mode==='dark'?'#172d44':'#d8e7f5'}}${mode==='dark'?'.leaflet-tile-pane{filter:brightness(.72) saturate(.8)}.leaflet-control-attribution{background:#12243b!important;color:#eff6ff!important}':''}</style></head><body><div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>
  const map=L.map('map').setView([55.6761,12.5683],11);
  function notify(message) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
    else if (window.parent !== window) window.parent.postMessage(message, '*');
  }
  const focusMap = () => notify('map:focus');
  const container = map.getContainer();
  map.on('dragstart', focusMap);
  container.addEventListener('click', focusMap, true);
  container.addEventListener('wheel', focusMap, {passive:true});
  container.addEventListener('touchstart', event => {
    if (event.touches.length > 1) focusMap();
  }, {passive:true});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
  const pts=${safe}; const bounds=[];
  pts.forEach(p=>{if(!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude))return;
    bounds.push([p.latitude,p.longitude]);
    const label=document.createElement('span');label.textContent=p.name;
    L.marker([p.latitude,p.longitude]).addTo(map).bindPopup(label).on('click',()=>notify(String(p.id)));});
  const userPoint = ${JSON.stringify(userPoint)};
  if (userPoint) {
    L.circleMarker(userPoint,{radius:8,color:'#fff',weight:3,fillColor:'#2868d8',fillOpacity:1})
      .addTo(map).bindTooltip('Din placering',{permanent:true,direction:'top'});
    bounds.push(userPoint);
  }
  if(bounds.length)map.fitBounds(bounds,{padding:[32,32],maxZoom:userPoint ? 15 : 13});
  </script></body></html>`;
}
