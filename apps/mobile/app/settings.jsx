import React from 'react';
import {Text,Pressable,View} from 'react-native';
import {Page,Panel,useTheme} from '../src/ui';

const choices=[
 ['system','Følg telefonen','Skifter automatisk med telefonens udseende'],
 ['light','Lyst','Luftigt blåhvidt tema'],
 ['dark','Mørkt','Dybe blå toner til aftenen'],
];
export default function Settings(){
 const {preference,setTheme,colors,s}=useTheme();
 return <Page>
  <Text style={s.eyebrow}>DIN APP</Text>
  <Text style={s.heading}>Indstillinger</Text>
  <Text style={s.subtitle}>Vælg det udseende, der passer til dig. Valget gemmes på denne telefon.</Text>
  <Panel>
   <Text style={s.title}>Udseende</Text>
   {choices.map(([value,label,description])=><Pressable key={value} accessibilityRole="radio" accessibilityState={{selected:preference===value}} onPress={()=>setTheme(value)} style={[s.choice,preference===value&&s.choiceSelected,{flexDirection:'row',alignItems:'center',gap:12}]}>
    <View style={{width:20,height:20,borderRadius:10,borderWidth:2,borderColor:preference===value?colors.accent:colors.muted,alignItems:'center',justifyContent:'center'}}>{preference===value?<View style={{width:10,height:10,borderRadius:5,backgroundColor:colors.accent}}/>:null}</View>
    <View style={{flex:1}}><Text style={s.title}>{label}</Text><Text style={s.subtitle}>{description}</Text></View>
   </Pressable>)}
  </Panel>
 </Page>;
}
