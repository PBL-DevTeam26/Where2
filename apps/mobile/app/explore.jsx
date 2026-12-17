import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Animated,Platform,View,Text,ScrollView} from 'react-native';
import {router,useFocusEffect} from 'expo-router';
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
 const [recommendations,setRecommendations]=useState(null),[error,setError]=useState('');
 const [expandedIds, setExpandedIds] = useState(() => new Set());
 const [pinnedId, setPinnedId] = useState(null);
 const items = recommendations?.items ?? [];
 const source = recommendations?.source;
 const profileStatus = recommendations?.profileStatus;
 const rankingLabel = source === 'trained_model' ? 'Personlige anbefalinger · rangering med ML' :
   source === 'preference_match' ? 'Personlige anbefalinger · regelbaseret reserve' :
   source === 'mvp_catalog' ? 'Stedkatalog v2.3' : '';
 useFocusEffect(useCallback(()=>{
  let active=true;
  setError('');
  request('/api/v1/recommendations').then(r=>{
   if(active){
    setRecommendations(r);
    setNearby(previous=>previous
     ? {...previous,places:findNearbyPlaces(r.items,previous.origin)} : previous);
   }
  }).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[]));
 const placeList=useRef(null);

 const [nearby,setNearby]=useState(null);
 const [locating,setLocating]=useState(false);
 const [locationError,setLocationError]=useState('');
 const locationRequest=useRef(null);
 useEffect(()=>()=>{locationRequest.current=null},[]);
 const mapPlaces=nearby?.places ?? items;
 const pinnedPlace = mapPlaces.find(place => place.id === pinnedId);
 const listedPlaces = nearby ? mapPlaces : mapPlaces.slice(0,5);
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
  const list = placeList.current?.getScrollableNode();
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
   placeList.current?.scrollTo({y:0,animated:false});
   return;
  }
  const token = Symbol();
  locationRequest.current = token;
  setLocating(true);
  try {
   const coordinates = await getCurrentCoordinates();
   if (locationRequest.current !== token) return;
   setNearby({origin:coordinates, places:findNearbyPlaces(items,coordinates)});
   setPinnedId(null);
   setExpandedIds(new Set());
   placeList.current?.scrollTo({y:0,animated:false});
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
  setPinnedId(place.id);
  setExpandedIds(previous => new Set(previous).add(place.id));
  placeList.current?.scrollTo({y:0,animated:true});
 }
 function setCardExpanded(id, expanded) {
  setExpandedIds(previous => {
   const next = new Set(previous);
   if (expanded) next.add(id);
   else next.delete(id);
   return next;
  });
 }
 function renderPlaceCard(place) {
  const expanded = expandedIds.has(place.id);
  const summary = nearby
   ? `${formatDistance(place.distanceKm)} fra dig`
   : place.dietaryMatch === 'documented_catalog' ? 'Vegetarisk mulighed dokumenteret i kataloget'
   : place.kind === 'museum' ? 'Museum' : 'Restaurant';
  return (
   <PlaceCard key={place.id} title={place.name} summary={summary}
    expanded={expanded} onToggle={() => setCardExpanded(place.id, !expanded)}>
    <PlaceDetails place={place} onError={setError}/>
   </PlaceCard>
  );
 }
 return <View style={s.screen}>
  <View style={{padding:16,gap:6}}>
   <Text style={s.heading}>{nearby ? 'I nærheden' : 'Udforsk København'}</Text>
   <Text style={s.subtitle}>{nearby ? `Inden for ${NEARBY_RADIUS_KM} km · Afstand i fugleflugt` : rankingLabel}</Text>
   {!nearby && profileStatus === 'incomplete' &&
    <Action title="Svar på quizzen for at få personlige anbefalinger" onPress={()=>router.push('/quiz')}/>}
   {!nearby && profileStatus === 'no_signals' &&
    <Text style={s.subtitle}>Dine svar giver ikke grundlag for personlig rangering.</Text>}
   {recommendations?.vegetarianRequired &&
    <Text style={s.subtitle}>Kun restauranter med vegetarisk mulighed dokumenteret i kataloget vises. Tjek den aktuelle menu før besøget.</Text>}
   <Action title={locating ? 'Finder steder i nærheden…' : nearby ? 'Vis anbefalinger' : 'Brug min placering'} onPress={toggleNearby} disabled={locating || !recommendations}/>
   <ErrorText message={locationError}/>
   <ErrorText message={error}/>
  </View>
  {showMap ? (
   <Animated.View style={{flexBasis:0,flexGrow:mapShare,minHeight:0,overflow:'hidden',backgroundColor:colors.map}}>
    <PlaceMap html={mapDocument} onMessage={handleMapMessage}/>
   </Animated.View>
  ) : <View style={{padding:16}}><Text style={s.subtitle}>Ingen steder at vise.</Text></View>}
  <Animated.View style={{flexBasis:0,flexGrow:showMap ? listShare : 1,minHeight:0}}>
   <ScrollView ref={placeList} onScrollBeginDrag={()=>setFocusedPane('list')} style={s.screen} contentContainerStyle={s.pad}>
   {pinnedPlace && renderPlaceCard(pinnedPlace)}
   {nearby && !mapPlaces.length && <Text style={s.subtitle}>Der er ingen registrerede steder inden for {NEARBY_RADIUS_KM} km af dig.</Text>}
   {listedPlaces.filter(place => place.id !== pinnedId).map(renderPlaceCard)}
   </ScrollView>
  </Animated.View>

 </View>;
}
