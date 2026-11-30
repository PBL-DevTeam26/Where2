import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Animated,Platform,View,Text,ScrollView} from 'react-native';
import {PlaceMap} from '../src/PlaceMap';
import {request} from '../src/api';
import {mapHtml} from '../src/mapHtml';
import {getCurrentCoordinates} from '../src/currentLocation';
import {findNearbyPlaces,formatDistance,NEARBY_RADIUS_KM} from '../src/nearby';
import {PlaceDetails} from '../src/PlaceDetails';
import {PlaceCard} from '../src/PlaceCard';
import {Action,ErrorText,useTheme} from '../src/ui';
export default function Explore(){
 const {s,colors,mode}=useTheme();
 const [survey,setSurvey]=useState([]),[items,setItems]=useState([]),[source,setSource]=useState(''),[error,setError]=useState(''),[note,setNote]=useState('');
 const [expandedIds, setExpandedIds] = useState(() => new Set());
 const [pinnedId, setPinnedId] = useState(null);
 const [expandedSurveyId, setExpandedSurveyId] = useState(null);
 useEffect(()=>{let active=true;request('/api/v1/survey').then(rows=>{if(active)setSurvey(rows)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 useEffect(()=>{let active=true;request('/api/v1/recommendations').then(r=>{if(active){setItems(r.items);setSource(r.source)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 const feedbackScroll=useRef(null);
<<<<<<< HEAD
 const [nearby,setNearby]=useState(null);
 const [locating,setLocating]=useState(false);
 const [locationError,setLocationError]=useState('');
 const locationRequest=useRef(null);
 useEffect(()=>()=>{locationRequest.current=null},[]);
 const mapPlaces=nearby?.places ?? items;
 const pinnedPlace = mapPlaces.find(place => place.id === pinnedId);
 const listedPlaces = nearby ? mapPlaces : items.slice(0,5);
 const surveyPlace = survey[0];
 const origin=nearby?.origin;
 const showMap=Boolean(origin || items.length);
 const mapDocument=useMemo(()=>mapHtml(mapPlaces,mode,origin),[mapPlaces,mode,origin]);
 const [focusedPane,setFocusedPane]=useState(null);
 const mapShare=useRef(new Animated.Value(0.5)).current;
 const listShare=useMemo(()=>Animated.subtract(1,mapShare),[mapShare]);

 useEffect(()=>{
  if (!focusedPane) return;
  const animation = Animated.timing(mapShare,{
   toValue: focusedPane === 'map' ? 0.7 : 0.3,
   duration: 180,
   useNativeDriver: false,
  });
  animation.start();
  return () => animation.stop();
 },[focusedPane,mapShare]);

 useEffect(()=>{
  if (Platform.OS !== 'web') return;
  const list = feedbackScroll.current?.getScrollableNode();
  if (!list) return;
  const focusList = () => setFocusedPane('list');
  list.addEventListener('wheel',focusList,{passive:true});
  list.addEventListener('touchmove',focusList,{passive:true});
  return () => {
   list.removeEventListener('wheel',focusList);
   list.removeEventListener('touchmove',focusList);
  };
 },[]);

 async function toggleNearby() {
  if (locationRequest.current) return;
  setLocationError('');
  if (nearby) {
   setNearby(null);
   setPinnedId(null);
   setExpandedIds(new Set());
   setNote('');
   feedbackScroll.current?.scrollTo({y:0,animated:false});
   return;
  }
  const token = Symbol();
  locationRequest.current = token;
  setLocating(true);
  try {
   const coordinates = await getCurrentCoordinates();
   if (locationRequest.current !== token) return;
   const places = await request('/api/v1/places');
   if (locationRequest.current !== token) return;
   setNearby({origin:coordinates, places:findNearbyPlaces(places,coordinates)});
   setPinnedId(null);
   setExpandedIds(new Set());
   setNote('');
   feedbackScroll.current?.scrollTo({y:0,animated:false});
  } catch (err) {
   if (locationRequest.current === token) setLocationError(err.message || 'Kunne ikke hente steder i nærheden.');
  } finally {
   if (locationRequest.current === token) {
    locationRequest.current = null;
    setLocating(false);
   }
  }
 }

 function handleMapMessage(message) {
  if (message === 'map:focus') {
   setFocusedPane('map');
   return;
  }
  const place = mapPlaces.find(item => String(item.id) === message);
  if (!place) return;
  setFocusedPane('map');
  setNote('');
  setPinnedId(place.id);
  setExpandedIds(previous => new Set(previous).add(place.id));
  feedbackScroll.current?.scrollTo({y:0,animated:true});
 }
 function setCardExpanded(id, expanded) {
  setExpandedIds(previous => {
   const next = new Set(previous);
   if (expanded) next.add(id);
   else next.delete(id);
   return next;
  });
 }
 function skip(place) {
  setSurvey(previous => previous.filter(item => item.id !== place.id));
  setCardExpanded(place.id, false);
  if (pinnedId === place.id) setPinnedId(null);
  setNote('Sprunget over — intet svar er gemt');
  feedbackScroll.current?.scrollTo({y:0,animated:true});
 }
 const rate=async (place,interested)=>{if(!place)return;try{await request(`/api/v1/places/${place.id}/feedback`,{method:'POST',body:JSON.stringify({interested})});setNote(interested?'Interesse gemt':'Fravalgt og gemt');setSurvey(old=>old.filter(p=>p.id!==place.id))}catch(e){setError(e.message)}};
 function renderPlaceCard(place) {
  const expanded = expandedIds.has(place.id);
  const summary = nearby
   ? `${formatDistance(place.distanceKm)} fra dig`
   : `Matchscore ${Math.round(place.matchScore * 100)} / 100`;
  return (
   <PlaceCard key={place.id} title={place.name} summary={summary}
    expanded={expanded} onToggle={() => setCardExpanded(place.id, !expanded)}>
    <PlaceDetails place={place} onError={setError}/>
    <Action title="Interesseret" onPress={() => rate(place, true)}/>
    <Action title="Ikke interesseret" onPress={() => rate(place, false)}/>
    <Action title="Ved ikke / spring over" onPress={() => skip(place)}/>
   </PlaceCard>
  );
 }
 return <View style={s.screen}>
  <View style={{padding:16,gap:6}}>
   <Text style={s.heading}>{nearby ? 'I nærheden' : 'Udforsk København'}</Text>
   <Text style={s.subtitle}>{nearby ? `Inden for ${NEARBY_RADIUS_KM} km · Afstand i fugleflugt` : `Rangering: ${source==='trained_model'?'Trænet ML-model':'Regelbaseret baseline (ikke trænet)'}`}</Text>
   <Action title={locating ? 'Finder steder i nærheden…' : nearby ? 'Vis anbefalinger' : 'Brug min placering'} onPress={toggleNearby} disabled={locating}/>
   <ErrorText message={locationError}/>
   <ErrorText message={error}/>
  </View>
  {showMap ? (
   <Animated.View style={{flexBasis:0,flexGrow:mapShare,minHeight:0,overflow:'hidden',backgroundColor:colors.map}}>
    <PlaceMap html={mapDocument} onMessage={handleMapMessage}/>
   </Animated.View>
  ) : <View style={{padding:16}}><Text style={s.subtitle}>Ingen steder endnu. Importér OSM-data fra API-projektet.</Text></View>}
  <Animated.View style={{flexBasis:0,flexGrow:showMap ? listShare : 1,minHeight:0}}>
   <ScrollView ref={feedbackScroll} onScrollBeginDrag={()=>setFocusedPane('list')} style={s.screen} contentContainerStyle={s.pad}>
   {note?<Text accessibilityLiveRegion="polite" style={{color:colors.accent}}>{note}</Text>:null}
   {pinnedPlace && renderPlaceCard(pinnedPlace)}
   {!nearby && (surveyPlace ? (
    <PlaceCard title={surveyPlace.name} summary={`Stedundersøgelse · ${survey.length} tilbage`}
     expanded={expandedSurveyId === surveyPlace.id}
     onToggle={() => setExpandedSurveyId(previous => previous === surveyPlace.id ? null : surveyPlace.id)}>
     <Text style={s.subtitle}>Vurdér stedet uafhængigt af anbefalingernes rækkefølge.</Text>
     <PlaceDetails place={surveyPlace} onError={setError}/>
     <Action title="Det interesserer mig" onPress={() => rate(surveyPlace, true)}/>
     <Action title="Ikke interessant for mig" onPress={() => rate(surveyPlace, false)}/>
     <Action title="Ved ikke / spring over" onPress={() => skip(surveyPlace)}/>
    </PlaceCard>
   ) : <Text style={s.subtitle}>Ingen flere steder i denne runde. Åbn kortet igen for at hente en ny runde. Steder, du sprang over, kan dukke op igen.</Text>)}

   {nearby && !mapPlaces.length && <Text style={s.subtitle}>Der er ingen registrerede steder inden for {NEARBY_RADIUS_KM} km af dig.</Text>}
   {listedPlaces.filter(place => place.id !== pinnedId).map(renderPlaceCard)}
   </ScrollView>
  </Animated.View>
=======
 const catalogPreview=source==='mvp_catalog';
 const mapSource=useMemo(()=>({html:mapHtml(items)}),[items]);
 const skip=place=>{setSurvey(old=>old.filter(p=>p.id!==place.id));setSelected(null);setNote('Sprunget over — intet svar er gemt');feedbackScroll.current?.scrollTo({y:0,animated:true})};
 const rate=async (place,interested)=>{if(!place)return;try{await request(`/api/v1/places/${place.id}/feedback`,{method:'POST',body:JSON.stringify({interested})});setNote(interested?'Interesse gemt':'Fravalgt og gemt');setSurvey(old=>old.filter(p=>p.id!==place.id))}catch(e){setError(e.message)}};
 return <View style={s.screen}>
  <View style={{padding:16,gap:6}}><Text style={s.heading}>Udforsk København</Text><Text style={s.subtitle}>{catalogPreview?'Stedkatalog':source==='trained_model'?'Rangering: Trænet ML-model':'Rangering: Regelbaseret baseline (ikke trænet)'}</Text><ErrorText message={error}/></View>
  {items.length>0?<WebView key={items.length} style={{flex:1,minHeight:220}} originWhitelist={['*']} source={mapSource} javaScriptEnabled onMessage={ev=>{setNote('');setSelected(items.find(x=>x.id===ev.nativeEvent.data)||null);feedbackScroll.current?.scrollTo({y:0,animated:true})}}/>:<View style={{padding:16}}><Text style={s.subtitle}>Ingen steder endnu. Importér OSM-data fra API-projektet.</Text></View>}
  <View style={{flex:1,minHeight:220}}><ScrollView ref={feedbackScroll} style={s.screen} contentContainerStyle={s.pad}>
   {note?<Text accessibilityLiveRegion="polite" style={{color:colors.accent}}>{note}</Text>:null}
   {selected?<Panel><Text style={s.title}>{selected.name}</Text>{!catalogPreview&&<Text style={s.subtitle}>Matchscore {Math.round(selected.matchScore*100)} / 100</Text>}
    <PlaceDetails place={selected} onError={setError}/>
    {catalogPreview?<Action title="Tilbage til kataloget" onPress={()=>setSelected(null)}/>:<>
    <Action title="Ved ikke / spring over" onPress={()=>skip(selected)}/><Action title="Tilbage til stedundersøgelsen" onPress={()=>setSelected(null)}/><Action title="Interesseret" onPress={()=>rate(selected,true)}/><Action title="Ikke interesseret" onPress={()=>rate(selected,false)}/></>}</Panel>:
    null}
   {!catalogPreview&&(survey.length>0?<Panel><Text style={s.title}>Hjælp modellen med at lære</Text><Text style={s.subtitle}>Vurdér et sted, uafhængigt af anbefalingernes rækkefølge ({survey.length} tilbage i denne runde).</Text>
    <Text style={s.title}>{survey[0].name}</Text><PlaceDetails place={survey[0]} onError={setError}/>
    <Action title="Det interesserer mig" onPress={()=>rate(survey[0],true)}/>
    <Action title="Ikke interessant for mig" onPress={()=>rate(survey[0],false)}/>
    <Action title="Ved ikke / spring over" onPress={()=>skip(survey[0])}/></Panel>:<Text style={s.subtitle}>Ingen flere steder i denne runde. Åbn kortet igen for at hente en ny runde. Steder, du sprang over, kan dukke op igen.</Text>)}

   {!selected && items.slice(0,5).map((p,i)=><Pressable key={p.id} onPress={()=>setSelected(p)}><Panel><Text style={s.title}>{catalogPreview?p.name:`${i+1}. ${p.name}`}</Text>{!catalogPreview&&<Text style={s.subtitle}>{Math.round(p.matchScore*100)} / 100 · Tryk for at vurdere</Text>}</Panel></Pressable>)}
  </ScrollView></View>
<<<<<<< HEAD
>>>>>>> codex/explorexp-pilot-2-readiness
=======
>>>>>>> origin/codex/explorexp-pilot-2-readiness
>>>>>>> 38607754522772d30686d63240feca89e64d3785
 </View>;
}
