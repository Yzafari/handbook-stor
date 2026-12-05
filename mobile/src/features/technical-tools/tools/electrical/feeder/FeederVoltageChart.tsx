import React from 'react';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

type Point = { distanceKm: number; voltageKV: number };

type VoltageProfileProps = {
  points: Point[];
  min: number;
  max: number;
  color: string;
  labelColor: string;
  gridColor: string;
};

const WIDTH = 320;
const HEIGHT = 180;
const PAD = { left: 34, right: 12, top: 14, bottom: 28 };

/** Line chart of the node voltages against distance from the source. */
export function FeederVoltageChart({ points, min, max, color, labelColor, gridColor }: VoltageProfileProps) {
  const span = max - min || 1;
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const xMax = points.length > 1 ? points[points.length - 1].distanceKm : 1;

  const x = (distance: number) => PAD.left + (distance / xMax) * plotWidth;
  const y = (voltage: number) => PAD.top + ((max - voltage) / span) * plotHeight;

  const polyline = points
    .filter((point) => Number.isFinite(point.voltageKV))
    .map((point) => `${x(point.distanceKm).toFixed(2)},${y(point.voltageKV).toFixed(2)}`)
    .join(' ');

  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <Svg width="100%" height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      {gridLines.map((ratio) => {
        const lineY = PAD.top + ratio * plotHeight;
        const value = max - ratio * span;
        return (
          <React.Fragment key={ratio}>
            <Line
              x1={PAD.left}
              y1={lineY}
              x2={WIDTH - PAD.right}
              y2={lineY}
              stroke={gridColor}
              strokeWidth={0.6}
            />
            <SvgText x={PAD.left - 4} y={lineY + 3} fontSize={7} fill={labelColor} textAnchor="end">
              {value.toFixed(2)}
            </SvgText>
          </React.Fragment>
        );
      })}

      <Line
        x1={PAD.left}
        y1={PAD.top}
        x2={PAD.left}
        y2={HEIGHT - PAD.bottom}
        stroke={gridColor}
        strokeWidth={0.8}
      />
      <Line
        x1={PAD.left}
        y1={HEIGHT - PAD.bottom}
        x2={WIDTH - PAD.right}
        y2={HEIGHT - PAD.bottom}
        stroke={gridColor}
        strokeWidth={0.8}
      />

      <Polyline points={polyline} fill="none" stroke={color} strokeWidth={2} />

      {points.map((point) => (
        <Circle
          key={`${point.distanceKm}-${point.voltageKV}`}
          cx={x(point.distanceKm)}
          cy={y(point.voltageKV)}
          r={2.6}
          fill={color}
        />
      ))}

      <SvgText x={PAD.left} y={HEIGHT - 8} fontSize={7} fill={labelColor} textAnchor="start">
        0 km
      </SvgText>
      <SvgText x={WIDTH - PAD.right} y={HEIGHT - 8} fontSize={7} fill={labelColor} textAnchor="end">
        {xMax.toFixed(1)} km
      </SvgText>
    </Svg>
  );
}
