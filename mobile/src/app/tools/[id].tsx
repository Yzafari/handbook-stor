import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppScreen } from '../../features/common/AppScreen';
import AcsrScreen from '../../features/technical-tools/tools/mechanical/acsr/AcsrScreen';
import ClearancesScreen from '../../features/technical-tools/tools/electrical/clearances/ClearancesScreen';
import PoleMechanicalScreen from '../../features/technical-tools/tools/mechanical/pole-check/PoleMechanicalScreen';
import NetworkWeightsScreen from '../../features/technical-tools/tools/mechanical/weights/NetworkWeightsScreen';
import SagTensionScreen from '../../features/technical-tools/tools/mechanical/sag-tension/SagTensionScreen';
import PitVolumeScreen from '../../features/technical-tools/tools/civil/pit-volume/PitVolumeScreen';
import PoleCodesScreen from '../../features/technical-tools/tools/civil/pole-codes/PoleCodesScreen';
import RowCivilScreen from '../../features/technical-tools/tools/civil/row/RowCivilScreen';
import RowRoadsUtilitiesScreen from '../../features/technical-tools/tools/civil/row-roads-utilities/RowRoadsUtilitiesScreen';
import CapacitorBankScreen from '../../features/technical-tools/tools/electrical/capacitor-bank/CapacitorBankScreen';
import FeederScreen from '../../features/technical-tools/tools/electrical/feeder/FeederScreen';
import CapacitorBillScreen from '../../features/technical-tools/tools/electrical/capacitor-bill/CapacitorBillScreen';
import HarmonicsScreen from '../../features/technical-tools/tools/electrical/harmonics/HarmonicsScreen';
import OhmLawScreen from '../../features/technical-tools/tools/electrical/ohm-law/OhmLawScreen';
import TransformerScreen from '../../features/technical-tools/tools/electrical/transformer/TransformerScreen';
import VoltageDropScreen from '../../features/technical-tools/tools/electrical/voltage-drop/VoltageDropScreen';
import { PhotoReferenceScreen } from '../../features/technical-tools/components/PhotoReferenceScreen';
import FloatingCalculator from '../../features/technical-tools/components/FloatingCalculator';
import FinancialToolScreen from '../../features/technical-tools/tools/financial/FinancialToolScreen';
import { REFERENCE_PHOTOS } from '../../features/technical-tools/data/referencePhotos';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { getUi } from '../../core/theme/gridhandUi';

/**
 * Routes every registered tool id to its screen. The registry keeps a tool
 * `under_development` unless a branch exists here, so a card never opens a
 * blank screen.
 */
const SCREENS: Record<string, React.ComponentType<any>> = {
  'electrical.voltage-drop': VoltageDropScreen,
  'electrical.ohm-law': OhmLawScreen,
  'electrical.capacitor-bank': CapacitorBankScreen,
  'electrical.capacitor-from-bill': CapacitorBillScreen,
  'electrical.harmonics': HarmonicsScreen,
  'electrical.feeder-analyzer': FeederScreen,
  'electrical.transformer': TransformerScreen,
  'electrical.clearances': ClearancesScreen,
  'mechanical.acsr': AcsrScreen,
  'mechanical.pole-check': PoleMechanicalScreen,
  'mechanical.network-weights': NetworkWeightsScreen,
  'mechanical.sag-tension': SagTensionScreen,
  'civil.pit-volume': PitVolumeScreen,
  'civil.pole-codes': PoleCodesScreen,
  'civil.row': RowCivilScreen,
  'civil.row-roads-utilities': RowRoadsUtilitiesScreen,
};

export default function ToolRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { isDark, textAlign } = useDesignTokens();
  const ui = getUi(isDark);
  const Screen = id ? SCREENS[id] : undefined;

  // Photo-only reference tools share one screen; their content is the image.
  const photo = id ? REFERENCE_PHOTOS[id] : undefined;

  if (id?.startsWith('financial.')) {
    return (
      <View style={styles.wrap}>
        <FinancialToolScreen toolId={id} />
        <FloatingCalculator />
      </View>
    );
  }

  if (photo) {
    return (
      <View style={styles.wrap}>
        <PhotoReferenceScreen
          title={photo.title}
          source={photo.source}
          fileName={photo.fileName}
        />
        <FloatingCalculator />
      </View>
    );
  }

  if (!Screen) {
    return (
      <AppScreen title="ابزار فنی">
        <View style={[styles.empty, { backgroundColor: ui.surface, borderColor: ui.border }]}>
          <Text style={{ color: ui.muted, textAlign }}>این ابزار در این نسخه فعال نیست.</Text>
        </View>
      </AppScreen>
    );
  }

  return (
    <View style={styles.wrap}>
      <Screen />
      <FloatingCalculator />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  empty: { borderWidth: 1, borderRadius: 16, padding: 18 },
});
