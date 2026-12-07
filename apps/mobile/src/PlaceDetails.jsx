import React from 'react';
import {Text,Linking} from 'react-native';
import {Action,useTheme} from './ui';
import {placeDetails} from './placeDetails';
export function PlaceDetails({place,onError}){
 const {s}=useTheme();
 const info=placeDetails(place);
 const open=async url=>{try{await Linking.openURL(url)}catch{onError('Kunne ikke åbne linket. Prøv igen.')}};
 return <>
  <Text style={s.subtitle}>{info.category}</Text>
  {info.cuisine?<Text style={s.text}>Køkken: {info.cuisine}</Text>:null}
  {info.museum?<Text style={s.text}>Museumstype: {info.museum}</Text>:null}
  {info.address?<Text style={s.text}>Adresse: {info.address}</Text>:null}
  {info.diet.length?<Text style={s.text}>{info.diet.join(' · ')}</Text>:null}
  {info.description?<Text style={s.text}>{info.description}</Text>:null}
  {place.visitDetails?.history?<Text style={s.text}>Historie: {place.visitDetails.history}</Text>:null}
  {place.visitDetails?.meal?<Text style={s.text}>Måltidsformat: {place.visitDetails.meal}</Text>:null}
  {place.visitDetails?.diet?<Text style={s.text}>Kost og vilkår: {place.visitDetails.diet}</Text>:null}
  {place.visitDetails?.activity?<Text style={s.text}>Aktivitet og adgang: {place.visitDetails.activity}</Text>:null}
  {place.dietaryMatch==='unconfirmed'?
    <Text style={s.subtitle}>Dit kostkrav er ubekræftet for besøget. Tjek den aktuelle menu og eventuelle vilkår med stedet.</Text>:null}
  {info.sparse?<Text style={s.subtitle}>Vi har kun få oplysninger om stedet. Spring gerne over, hvis du ikke kan vurdere det.</Text>:null}
  {info.mapUrl?<Action title="Vis placering i OpenStreetMap" onPress={()=>open(info.mapUrl)}/>:null}
  {info.website?<Action title="Besøg stedets hjemmeside" onPress={()=>open(info.website)}/>:null}
  <Text style={s.subtitle}>{place.contractVersion?'Verificeret katalogoplysning':'Kilde: OpenStreetMap. Oplysninger kan være ufuldstændige eller forældede.'}</Text>
 </>;
}
