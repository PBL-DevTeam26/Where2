import React,{createContext,useContext,useEffect,useMemo,useState} from 'react';
import {View,Text,Pressable,StyleSheet,ScrollView,ActivityIndicator,useColorScheme} from 'react-native';
import {router,usePathname} from 'expo-router';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import * as storage from './storage';

const themes={
 light:{bg:'#f1f6fc',card:'#ffffff',text:'#102442',muted:'#59708d',accent:'#2868d8',accentText:'#ffffff',border:'#dbe6f3',soft:'#e6f0ff',selected:'#dceaff',error:'#b6334c',nav:'#ffffff',map:'#d8e7f5'},
 dark:{bg:'#091626',card:'#12243b',text:'#eff6ff',muted:'#a3b7d0',accent:'#7fb6ff',accentText:'#09213f',border:'#29415e',soft:'#193756',selected:'#244a73',error:'#ff9caa',nav:'#0d2035',map:'#172d44'},
};
const ThemeContext=createContext(null);
const STORAGE_KEY='explorexp-theme';

function createStyles(colors){return StyleSheet.create({
 screen:{flex:1,backgroundColor:colors.bg},
 pad:{padding:18,gap:14,paddingBottom:30},
 heading:{color:colors.text,fontSize:30,fontWeight:'800',letterSpacing:-0.7},
 eyebrow:{color:colors.accent,fontSize:12,fontWeight:'800',letterSpacing:1.5,textTransform:'uppercase'},
 subtitle:{color:colors.muted,fontSize:15,lineHeight:23},
 card:{backgroundColor:colors.card,borderRadius:20,padding:18,gap:10,borderWidth:1,borderColor:colors.border},
 hero:{backgroundColor:colors.soft,borderRadius:24,padding:22,gap:10,borderWidth:1,borderColor:colors.border},
 title:{color:colors.text,fontSize:18,fontWeight:'700'},
 text:{color:colors.text,fontSize:15,lineHeight:22},
 button:{minHeight:48,paddingHorizontal:18,paddingVertical:12,borderRadius:14,backgroundColor:colors.accent,alignItems:'center',justifyContent:'center'},
 buttonText:{color:colors.accentText,fontSize:15,fontWeight:'800'},
 choice:{padding:16,borderWidth:1,borderColor:colors.border,borderRadius:14,backgroundColor:colors.card},
 choiceSelected:{borderColor:colors.accent,backgroundColor:colors.selected},
 choiceText:{color:colors.text,fontSize:15},
});}

export function ThemeProvider({children}){
 const system=useColorScheme();
 const [preference,setPreference]=useState('system');
 useEffect(()=>{let mounted=true;storage.getItemAsync(STORAGE_KEY).then(value=>{if(mounted&&['system','light','dark'].includes(value))setPreference(value)}).catch(()=>{});return()=>{mounted=false}},[]);
 const setTheme=choice=>{setPreference(choice);storage.setItemAsync(STORAGE_KEY,choice).catch(()=>{})};
 const mode=preference==='system'?(system==='dark'?'dark':'light'):preference;
 const value=useMemo(()=>({mode,preference,setTheme,colors:themes[mode],s:createStyles(themes[mode])}),[mode,preference]);
 return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export function useTheme(){return useContext(ThemeContext)}

const tabs=[['/','Home','⌂'],['/quiz','Quiz','◇'],['/explore','Udforsk','◎'],['/profile','Profil','◉']];
export function NavBar(){
 const {colors}=useTheme();const path=usePathname();const insets=useSafeAreaInsets();
 return <View style={{backgroundColor:colors.nav,borderTopWidth:1,borderTopColor:colors.border,paddingBottom:Math.max(insets.bottom,8),paddingTop:8,flexDirection:'row'}}>
  {tabs.map(([href,label,icon])=>{const active=href==='/'?path==='/':path===href||path.startsWith(href+'/');return <Pressable key={href} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:active}} onPress={()=>{if(path!==href)router.replace(href)}} style={{flex:1,alignItems:'center',gap:2,paddingVertical:5}}>
   <Text style={{color:active?colors.accent:colors.muted,fontSize:23,fontWeight:'700'}}>{icon}</Text>
   <Text style={{color:active?colors.accent:colors.muted,fontSize:11,fontWeight:active?'800':'600'}}>{label}</Text>
  </Pressable>})}
 </View>;
}
export function Page({children}) {
  const {s} = useTheme();
  return <ScrollView style={s.screen} contentContainerStyle={s.pad}>{children}</ScrollView>;
}
export function Panel({children,hero=false}){const {s}=useTheme();return <View style={hero?s.hero:s.card}>{children}</View>}
export function Action({title,onPress,disabled=false}){const {s}=useTheme();return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,disabled&&{opacity:0.45}]}><Text style={s.buttonText}>{title}</Text></Pressable>}
export function Loading(){const {colors}=useTheme();return <View style={{padding:40}}><ActivityIndicator color={colors.accent}/></View>}
export function ErrorText({message}){const {colors}=useTheme();return message?<Text style={{color:colors.error,lineHeight:22}}>{message}</Text>:null}
