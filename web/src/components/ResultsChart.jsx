import { pct } from "../ranking.js";

function heatColor(rate) {
  if (rate == null) return "var(--color-surface-muted)";
  const t = Math.max(0, Math.min(1, rate));
  if (t >= 0.75) return "#96d4bf";
  if (t >= 0.5) return "#eccd85";
  if (t >= 0.25) return "#f3bc72";
  return "#f0b0a9";
}

function toneFill(tone, fallback) {
  return tone || fallback;
}

export function CompatibilityHeatmap({ chart, youLabel, directed }) {
  const people = chart?.people || [];
  if (people.length < 2) return null;
  const lookup = new Map((chart.cells || []).map((cell) => [`${cell.from}\0${cell.to}`, cell]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[16rem] border-separate border-spacing-1 text-center text-xs">
        <thead>
          <tr>
            <th className="w-16" />
            {people.map((person) => (
              <th key={person.id} className="max-w-[4.5rem] truncate px-1 font-bold text-soft" title={person.name}>
                {person.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((row) => (
            <tr key={row.id}>
              <th className="max-w-[4.5rem] truncate pr-1 text-left font-bold text-primary" title={row.name}>
                {row.name}
                {youLabel && row.id === youLabel ? " ·" : ""}
              </th>
              {people.map((col) => {
                const cell = lookup.get(`${row.id}\0${col.id}`);
                const self = row.id === col.id;
                const label = self ? "—" : cell?.rate == null ? "·" : `${pct(cell.rate)}%`;
                return (
                  <td
                    key={col.id}
                    className="rounded-xl px-1 py-2 font-black text-primary"
                    style={{ background: self ? "var(--color-surface-muted)" : heatColor(cell?.rate) }}
                    title={
                      self
                        ? row.name
                        : directed
                          ? `${row.name} → ${col.name}: ${label}`
                          : `${row.name} and ${col.name}: ${label}`
                    }
                  >
                    {label}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RelationshipWeb({ chart, tones }) {
  const people = chart?.people || [];
  if (people.length < 2) return null;
  const size = 320;
  const cx = size / 2;
  const cy = 148;
  const radius = people.length === 2 ? 78 : 96;
  const points = people.map((person, i) => {
    const angle = people.length === 2 ? (i === 0 ? Math.PI : 0) : -Math.PI / 2 + (i * 2 * Math.PI) / people.length;
    return {
      ...person,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * (people.length === 2 ? 0 : radius),
    };
  });
  const byId = Object.fromEntries(points.map((p) => [p.id, p]));
  const edges = (chart.cells || []).filter((cell) => !cell.self && cell.rate != null);

  return (
    <svg viewBox={`0 0 ${size} ${size - 20}`} className="mx-auto block h-auto w-full max-w-[22rem]" role="img">
      {edges.map((edge) => {
        const from = byId[edge.from];
        const to = byId[edge.to];
        if (!from || !to) return null;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const side = edge.from < edge.to ? 1 : -1;
        const ox = -uy * 10 * side;
        const oy = ux * 10 * side;
        const startX = from.x + ux * 24 + ox;
        const startY = from.y + uy * 24 + oy;
        const endX = to.x - ux * 28 + ox;
        const endY = to.y - uy * 28 + oy;
        const lx = startX + (endX - startX) * 0.42;
        const ly = startY + (endY - startY) * 0.42;
        const width = 2 + edge.rate * 4;
        const color = toneFill(tones[edge.from], "#53bfcc");
        return (
          <g key={`${edge.from}-${edge.to}`}>
            <line
              x1={startX}
              y1={startY}
              x2={endX}
              y2={endY}
              style={{ stroke: color }}
              strokeWidth={width}
              strokeLinecap="round"
              opacity={0.45 + edge.rate * 0.55}
            />
            <polygon
              points={`${endX},${endY} ${endX - ux * 9 - uy * 4},${endY - uy * 9 + ux * 4} ${endX - ux * 9 + uy * 4},${endY - uy * 9 - ux * 4}`}
              style={{ fill: color }}
            />
            <text x={lx} y={ly - 4} textAnchor="middle" fill="#2b271b" fontSize="11" fontWeight="800">
              {pct(edge.rate)}%
            </text>
          </g>
        );
      })}
      {points.map((person) => (
        <g key={person.id}>
          <circle
            cx={person.x}
            cy={person.y}
            r="20"
            style={{ fill: toneFill(tones[person.id], "#eccd85") }}
            stroke="#2b271b"
            strokeWidth="1.5"
          />
          <text x={person.x} y={person.y + 36} textAnchor="middle" fontSize="12" fontWeight="800" fill="#2b271b">
            {person.name}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function KnowsRadar({ axes }) {
  const usable = (axes || []).filter((axis) => axis.hasKnowsMe || axis.hasIKnow);
  if (usable.length < 3) return null;
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 88;
  const rings = [0.33, 0.66, 1];

  function point(index, value) {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / usable.length;
    return [cx + Math.cos(angle) * radius * value, cy + Math.sin(angle) * radius * value];
  }

  function polygon(key) {
    return usable.map((axis, i) => point(i, Math.max(0.04, axis[key] || 0)).join(",")).join(" ");
  }

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto block h-auto w-full max-w-[20rem]" role="img">
      {rings.map((ring) => (
        <polygon
          key={ring}
          points={usable.map((_, i) => point(i, ring).join(",")).join(" ")}
          fill="none"
          stroke="var(--color-border)"
        />
      ))}
      {usable.map((axis, i) => {
        const [x, y] = point(i, 1.18);
        const [x2, y2] = point(i, 1);
        return (
          <g key={axis.id}>
            <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="var(--color-border)" />
            <text x={x} y={y} textAnchor="middle" fontSize="11" fontWeight="800" fill="#2b271b">
              {axis.name}
            </text>
          </g>
        );
      })}
      <polygon points={polygon("knowsMe")} fill="rgba(83,191,204,0.35)" stroke="#2a7f8a" strokeWidth="2" />
      <polygon points={polygon("iKnow")} fill="rgba(238,130,161,0.28)" stroke="#a34468" strokeWidth="2" />
    </svg>
  );
}
