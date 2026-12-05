import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import Svg, { G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import type { PitInput, PitResult } from '../../../services/pit-volume.service';
import { formatNumber } from '../../../utils/numberInput';
import { useTheme } from '../../../../../core/theme/ThemeContext';

type PitSectionProps = {
  pit: PitInput;
  result: PitResult;
};

const VIEW_WIDTH = 720;
const VIEW_HEIGHT = 380;
const GROUND_Y = 95;

/**
 * Cross-section of one pit: pit outline, stone layer, mortar layer and the
 * tapered pole inside. Dimensions follow the entered values; labels stay
 * numeric so no text shaping is needed inside SVG.
 */
export function PitSection({ pit, result }: PitSectionProps) {
  const { isDark } = useTheme();
  const { width } = useWindowDimensions();
  const chartWidth = Math.max(280, Math.min(width - 32, 700));
  const chartHeight = (chartWidth * VIEW_HEIGHT) / VIEW_WIDTH;

  const widthMeters = pit.shape === 'circ' ? pit.width : Math.min(pit.width, pit.length);
  const scale = Math.min(230 / result.depth, 320 / widthMeters);
  const pitWidthPixels = pit.width * scale;
  const left = (VIEW_WIDTH - pitWidthPixels) / 2;
  const centerX = VIEW_WIDTH / 2;
  const heightPixels = result.depth * scale;
  const bottomY = GROUND_Y + heightPixels;
  const poleBottomY = bottomY - pit.bedDepth * scale;

  const stoneTopY = bottomY - result.stoneHeight * scale;

  const bottomRadius = (result.bottomDiameter * scale) / 2;
  const groundRadius = (result.groundDiameter * scale) / 2;
  const aboveGroundHeight = 70;
  const aboveDiameter = Math.max(
    0.05,
    pit.diameter1 -
      result.taper * (result.depth - pit.bedDepth + aboveGroundHeight / scale - pit.height1)
  );
  const aboveRadius = (aboveDiameter * scale) / 2;

  const soilColor = isDark ? '#6B5A3C' : '#A88B63';
  const stoneColor = isDark ? '#6F6F6F' : '#8D8D8D';
  const mortarColor = isDark ? '#A89272' : '#D8C3A0';
  const poleColor = isDark ? '#9CA3AF' : '#B9BCC2';
  const groundLine = isDark ? '#3F6B3F' : '#2F5D2F';
  const labelColor = isDark ? '#E5E7EB' : '#1C2330';

  return (
    <View className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800">
      <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}>
        <Rect x={0} y={0} width={VIEW_WIDTH} height={VIEW_HEIGHT} fill={isDark ? '#1A2A3A' : '#EAF3FB'} />
        <Rect x={0} y={GROUND_Y} width={VIEW_WIDTH} height={VIEW_HEIGHT - GROUND_Y} fill={soilColor} />

        {/* Mortar fills the pit above the stone layer. */}
        <Rect
          x={left}
          y={GROUND_Y}
          width={pitWidthPixels}
          height={Math.max(0, stoneTopY - GROUND_Y)}
          fill={mortarColor}
        />

        {/* Stone layer at the bottom. */}
        <Rect
          x={left}
          y={stoneTopY}
          width={pitWidthPixels}
          height={Math.max(0, bottomY - stoneTopY)}
          fill={stoneColor}
        />
        <Rect
          x={left}
          y={GROUND_Y}
          width={pitWidthPixels}
          height={heightPixels}
          fill="none"
          stroke={isDark ? '#E5E7EB' : '#222222'}
          strokeWidth={1.5}
        />

        <Polygon
          points={[
            `${centerX - bottomRadius},${poleBottomY}`,
            `${centerX + bottomRadius},${poleBottomY}`,
            `${centerX + groundRadius},${GROUND_Y}`,
            `${centerX + aboveRadius},${GROUND_Y - aboveGroundHeight}`,
            `${centerX - aboveRadius},${GROUND_Y - aboveGroundHeight}`,
            `${centerX - groundRadius},${GROUND_Y}`,
          ].join(' ')}
          fill={poleColor}
          stroke="#4B5563"
          strokeWidth={1}
        />

        <Line
          x1={0}
          x2={VIEW_WIDTH}
          y1={GROUND_Y}
          y2={GROUND_Y}
          stroke={groundLine}
          strokeWidth={3}
        />

        <G>
          <SvgText
            x={centerX}
            y={GROUND_Y + heightPixels + 18}
            fontSize={12}
            fill={labelColor}
            textAnchor="middle"
          >
            {`${pit.shape === 'circ' ? 'D' : 'W'} = ${formatNumber(pit.width, 2)} m`}
          </SvgText>
          <SvgText
            x={left - 8}
            y={GROUND_Y + heightPixels / 2}
            fontSize={11}
            fill={labelColor}
            textAnchor="end"
          >
            {`H = ${formatNumber(result.depth, 2)} m`}
          </SvgText>
          <SvgText
            x={left + pitWidthPixels + 8}
            y={stoneTopY + (bottomY - stoneTopY) / 2}
            fontSize={11}
            fill={labelColor}
          >
            {`stone ${formatNumber(result.stoneVolume, 3)} m3`}
          </SvgText>
          <SvgText
            x={left + pitWidthPixels + 8}
            y={GROUND_Y + (stoneTopY - GROUND_Y) / 2}
            fontSize={11}
            fill={labelColor}
          >
            {`mortar ${formatNumber(result.mortarVolume, 3)} m3`}
          </SvgText>
          <SvgText
            x={centerX - bottomRadius - 4}
            y={poleBottomY - 4}
            fontSize={11}
            fill={labelColor}
            textAnchor="end"
          >
            {`x=${formatNumber(result.bottomDiameter, 3)}`}
          </SvgText>
          <SvgText
            x={centerX - groundRadius - 4}
            y={GROUND_Y + 14}
            fontSize={11}
            fill={labelColor}
            textAnchor="end"
          >
            {`y=${formatNumber(result.groundDiameter, 3)}`}
          </SvgText>
          <SvgText
            x={centerX}
            y={Math.max(14, GROUND_Y - aboveGroundHeight - 8)}
            fontSize={11}
            fontWeight="bold"
            fill={labelColor}
            textAnchor="middle"
          >
            {`${pit.poleLength} m / ${pit.poleStrength} daN - pole ${formatNumber(result.poleVolume, 3)} m3`}
          </SvgText>
          <SvgText x={20} y={GROUND_Y - 6} fontSize={11} fill={groundLine}>
            ground
          </SvgText>
        </G>
      </Svg>
    </View>
  );
}