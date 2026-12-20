import {
  AreaChart,
  Area,
  Line,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { hour } from '../../shared/grounds'
import { type Estimate } from '../../shared/engine'
import { floorHour, H } from '../../shared/time'
import { config } from '../../shared/config'
export default function HourlyChart({ hours, now }: { hours: (Estimate | null)[]; now: number }) {
  const series = hours.map((x, i) => ({
    time: hour(new Date(floorHour(now) + i * H + config.offsetMinutes * 60000).getUTCHours()),
    range: x ? [x.low, x.high] : null,
    estimate: x?.value ?? null,
  }))
  if (!hours.some(Boolean)) return <p>There are no hourly forecasts for this ground.</p>
  return (
    <ResponsiveContainer width="100%" height={235}>
      <AreaChart data={series} margin={{ top: 12, left: -16, right: 18 }}>
        <CartesianGrid vertical={false} stroke="#dbe7e3" strokeDasharray="4 4" />
        <XAxis
          dataKey="time"
          minTickGap={28}
          axisLine={false}
          tickLine={false}
          tick={{ fontSize: 12, fill: '#47645d' }}
        />
        <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#47645d' }} />
        <Tooltip
          formatter={(v) => (Array.isArray(v) ? v.join(' – ') : String(v))}
          contentStyle={{ borderRadius: '8px', fontSize: 13 }}
        />
        <Area
          dataKey="range"
          name="Uncertainty"
          stroke="none"
          fill="#94d7be"
          fillOpacity={0.45}
          isAnimationActive={false}
        />
        <Line
          dataKey="estimate"
          name="Hourly AQI"
          stroke="#086451"
          strokeWidth={2.6}
          dot={false}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}
