import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import Svg, { G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import type { PoleMechanicalResult } from '../../../services/pole-mechanical.service';
import { useTheme } from '../../../../../core/theme/ThemeContext';

type PoleSchematicProps = {
  result: PoleMechanicalResult;
  span: number;
  isAnglePole: boolean;
};

const VIEW_WIDTH = 720;
const VIEW_HEIGHT = 390;
const GROUND_Y = 315;
const PIXELS_PER_METRE = 22;
const POLE_X = [130, 590];

/**
 * Schematic of one span: two poles, the sagging conductor, the clearance line,
 * the wind and — when the tip load passes twice the nominal strength — the
 * broken-pole state. Labels stay numeric so no shaping is required inside SVG.
 */
export function PoleSchematic({ result, span, isAnglePole }: PoleSchematicProps) {
  const { isDark } = useTheme();
  const { width } = useWindowDimensions();
  const chartWidth = Math.max(280, Math.min(width - 32, 700));
  const chartHeight = (chartWidth * VIEW_HEIGHT) / VIEW_WIDTH;

  const broken = result.utilization >= 2;
  const overLoaded = result.utilization > 1;

  const statusColor = broken ? '#7F1D1D' : overLoaded ? '#DC2626' : result.utilization >= 0.7 ? '#F59E0B' : '#16A34A';
  const groundColor = isDark ? '#5A4C33' : '#CBB994';
  const groundLineColor = isDark ? '#8B7D63' : '#6B5A38';
  const wireColor = broken ? '#7F1D1D' : isDark ? '#E5E7EB' : '#111827';
  const skyColor = isDark ? '#1A2A3A' : '#EAF3FB';
  const labelColor = isDark ? '#E5E7EB' : '#1C2330';
  const mutedColor = isDark ? '#9AA4B5' : '#667085';

  const poleHeight = result.freeHeight * PIXELS_PER_METRE;
  const embedded = (result.pole.length - result.freeHeight) * PIXELS_PER_METRE;
  const tilt = overLoaded && !broken ? Math.min(result.utilization - 1, 1) * 7 : 0;
  const stubHeight = 0.28 * poleHeight;
  const fallAngle = 65;
  const clearanceY = GROUND_Y - result.minClearance * PIXELS_PER_METRE;

  const wireEnds: { x: number; y: number }[] = POLE_X.map((x, index) => {
    const topY = GROUND_Y - result.loadHeight * PIXELS_PER_METRE;

    if (!broken) {
      const radians = (tilt * Math.PI) / 180;
      const deltaY = topY - GROUND_Y;
      // Rotation of the top point around the ground point.
      return {
        x: x + Math.sin(radians) * -deltaY,
        y: GROUND_Y + Math.cos(radians) * deltaY,
      };
    }

    if (result.loadHeight * PIXELS_PER_METRE <= stubHeight) {
      return { x, y: topY };
    }

    // The upper part pivots around the stub and falls sideways.
    const angle = ((index === 1 ? -fallAngle : fallAngle) * Math.PI) / 180;
    const fallLength = poleHeight - stubHeight;

    return {
      x: x + Math.sin(angle) * fallLength,
      y: GROUND_Y - stubHeight - Math.cos(angle) * fallLength,
    };
  });

  const midX = (wireEnds[0].x + wireEnds[1].x) / 2;
  const midY = (wireEnds[0].y + wireEnds[1].y) / 2;
  const sagDrop = broken ? (GROUND_Y + 30 - midY) / 2 : result.sag * PIXELS_PER_METRE;
  const wireCount = result.conductor.circuits === 3 ? 3 : 1;

  return (
    <View className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800">
      <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}>
        <Rect x={0} y={0} width={VIEW_WIDTH} height={VIEW_HEIGHT} fill={skyColor} />

        {POLE_X.map((x, index) => (
          <G key={`pole-${x}`}>
            <Rect
              x={x - 8}
              y={GROUND_Y}
              width={16}
              height={Math.max(0, embedded)}
              fill={groundColor}
              opacity={0.7}
            />
            {broken ? (
              <G>
                <Polygon
                  points={`${x - 9},${GROUND_Y} ${x + 9},${GROUND_Y} ${x + 7},${GROUND_Y - stubHeight} ${x - 7},${GROUND_Y - stubHeight}`}
                  fill={statusColor}
                  stroke="#1F2937"
                  strokeWidth={1}
                />
                <G
                  transform={`rotate(${index === 1 ? -fallAngle : fallAngle} ${x} ${GROUND_Y - stubHeight})`}
                >
                  <Polygon
                    points={`${x - 7},${GROUND_Y - stubHeight} ${x + 7},${GROUND_Y - stubHeight} ${x + 5},${GROUND_Y - poleHeight} ${x - 5},${GROUND_Y - poleHeight}`}
                    fill={statusColor}
                    stroke="#1F2937"
                    strokeWidth={1}
                  />
                </G>
              </G>
            ) : (
              <G transform={`rotate(${tilt} ${x} ${GROUND_Y})`}>
                <Polygon
                  points={`${x - 9},${GROUND_Y} ${x + 9},${GROUND_Y} ${x + 5},${GROUND_Y - poleHeight} ${x - 5},${GROUND_Y - poleHeight}`}
                  fill={statusColor}
                  stroke="#1F2937"
                  strokeWidth={1}
                />
                {result.conductor.network === 'MV' ? (
                  <Rect
                    x={x - 28}
                    y={GROUND_Y - poleHeight + 8}
                    width={56}
                    height={4}
                    fill="#6B7280"
                  />
                ) : null}
              </G>
            )}
          </G>
        ))}

        <Line
          x1={0}
          x2={VIEW_WIDTH}
          y1={GROUND_Y}
          y2={GROUND_Y}
          stroke={groundLineColor}
          strokeWidth={3}
        />
        <Line
          x1={0}
          x2={VIEW_WIDTH}
          y1={clearanceY}
          y2={clearanceY}
          stroke="#A855F7"
          strokeDasharray="6 4"
          strokeWidth={1.5}
        />
        <SvgText x={VIEW_WIDTH - 6} y={clearanceY - 6} fontSize={11} fill="#A855F7" textAnchor="end">
          {`min ${result.minClearance} m`}
        </SvgText>

        {Array.from({ length: wireCount }).map((_, index) => {
          const offset = index * 4;
          return (
            <Path
              key={`wire-${index}`}
              d={`M${wireEnds[0].x} ${wireEnds[0].y + offset} Q${midX} ${midY + 2 * sagDrop + offset} ${wireEnds[1].x} ${wireEnds[1].y + offset}`}
              stroke={wireColor}
              strokeWidth={result.conductor.network === 'LV' ? 3 : 1.6}
              fill="none"
              strokeDasharray={broken ? '5 4' : undefined}
            />
          );
        })}

        {!broken ? (
          <G>
            <Line
              x1={midX}
              x2={midX}
              y1={midY}
              y2={midY + sagDrop}
              stroke="#A855F7"
              strokeDasharray="3 3"
              strokeWidth={1.5}
            />
            <SvgText x={midX + 6} y={midY + sagDrop / 2 + 4} fontSize={10} fill="#A855F7">
              {`sag ${result.sag.toFixed(2)} m`}
            </SvgText>
          </G>
        ) : null}

        <Line
          x1={POLE_X[0]}
          x2={POLE_X[1]}
          y1={368}
          y2={368}
          stroke={labelColor}
          strokeWidth={1.5}
        />
        <Polygon
          points={`${POLE_X[0]},368 ${POLE_X[0] + 9},364 ${POLE_X[0] + 9},372`}
          fill={labelColor}
        />
        <Polygon
          points={`${POLE_X[1]},368 ${POLE_X[1] - 9},364 ${POLE_X[1] - 9},372`}
          fill={labelColor}
        />
        <SvgText
          x={(POLE_X[0] + POLE_X[1]) / 2}
          y={386}
          fontSize={12}
          fill={labelColor}
          textAnchor="middle"
        >
          {`L = ${span} m`}
        </SvgText>

        <SvgText
          x={POLE_X[0]}
          y={Math.max(16, GROUND_Y - poleHeight - 14)}
          fontSize={11}
          fontWeight="bold"
          fill={labelColor}
          textAnchor="middle"
        >
          {isAnglePole ? 'angle pole' : result.pole.name}
        </SvgText>
        <SvgText
          x={POLE_X[0]}
          y={Math.max(30, GROUND_Y - poleHeight + 2)}
          fontSize={10}
          fill={mutedColor}
          textAnchor="middle"
        >
          {`${Math.round(result.equivalentTipLoad)} / ${result.pole.strength} daN`}
        </SvgText>
        <SvgText
          x={POLE_X[1]}
          y={Math.max(16, GROUND_Y - poleHeight - 14)}
          fontSize={11}
          fill={statusColor}
          textAnchor="middle"
        >
          {`${Math.round(result.utilization * 100)}%`}
        </SvgText>

        <SvgText x={midX} y={Math.max(14, GROUND_Y - poleHeight - 26)} fontSize={10} fill="#3B82F6" textAnchor="middle">
          {`φ = ${result.swingAngle.toFixed(1)}° · y = ${result.lateralDisplacement.toFixed(2)} m`}
        </SvgText>
      </Svg>
    </View>
  );
}