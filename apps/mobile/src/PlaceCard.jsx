import React from 'react';
import {Pressable, Text, View} from 'react-native';
import {Panel, useTheme} from './ui';

export function PlaceCard({title, summary, expanded, onToggle, children}) {
  const {colors, s} = useTheme();
  return (
    <Panel>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${summary}`}
        aria-expanded={expanded}
        onPress={onToggle}
        style={({pressed}) => ({
          flexDirection: 'row', alignItems: 'center', gap: 14,
          minHeight: 48, opacity: pressed ? 0.7 : 1,
        })}
      >
        <View style={{flex: 1}}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.subtitle}>{summary}</Text>
        </View>
        <View style={{
          width: 10, height: 10, marginRight: 4,
          borderBottomWidth: 2, borderRightWidth: 2, borderColor: colors.accent,
          transform: [{rotate: expanded ? '225deg' : '45deg'}],
        }}/>
      </Pressable>
      {expanded && children}
    </Panel>
  );
}
