import type { CSSProperties } from 'react';

const themes = [
  ['#e1dbff', '#ac99fa', '#7453de', '#4c457e'],
  ['#cbf3e4', '#76d5bb', '#29af96', '#255958'],
  ['#ffdfca', '#ffae79', '#ff8050', '#7c4c40'],
  ['#d3e8ff', '#88bcff', '#4f91f6', '#32527b'],
  ['#ffdcea', '#ff9fc6', '#ed6aa4', '#73405e'],
  ['#fff0bd', '#ffcf59', '#ed9e28', '#715a31'],
];
export const covers = ['Код', 'База данных', 'Дерево', 'Интернет', 'Сеть', 'Математика'];
export function Cover({ index }: { index: number }) {
  const [paper, mid, deep, night] = themes[index];
  const ink = '#28243f';
  const drawings = [
    <g transform="rotate(-8)">
      <rect x="-49" y="-35" width="108" height="79" rx="10" fill={deep} />
      <rect x="-56" y="-42" width="108" height="79" rx="10" fill="white" />
      <path d="M-56 -23v-9q0-10 10-10h88q10 0 10 10v9z" fill={mid} />
      {[-45, -37, -29].map((x) => (
        <circle key={x} cx={x} cy="-32" r="2" fill={ink} stroke="none" />
      ))}
      <path d="m-20 -4 -13 11 13 10m35-21 13 11-13 10M4-9l-12 30" fill="none" strokeWidth="5" />
    </g>,
    <g transform="rotate(8)">
      {[14, -11, -36].map((y, i) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <path d="M-44 0v24a44 14 0 0 0 88 0V0Z" fill={i === 1 ? 'white' : mid} />
          <path d="M24 13v22q17-4 18.5-11V2z" stroke="none" fill={deep} />
          <ellipse rx="44" ry="14" fill={i === 2 ? 'white' : deep} />
          <circle cx="-29" cy="21" r="2.2" fill={ink} />
          <path d="M-20 24l8 1.5" />
        </g>
      ))}
    </g>,
    <g transform="rotate(-6)">
      <path
        d="M0-27v14h-36V9m36-22h36V9M-36 8v17h-19v12m19-12h20v12M36 8v17H19v12m17-12h18v12"
        fill="none"
        strokeWidth="3.5"
      />
      {[
        [0, -32],
        [-36, 4],
        [36, 4],
        [-55, 38],
        [-16, 38],
        [19, 38],
        [54, 38],
      ].map(([x, y], i) => (
        <g key={i}>
          <circle cx={x + 3} cy={y + 3} r={i ? 12 : 15} fill={ink} />
          <circle cx={x} cy={y} r={i ? 12 : 15} fill={['white', mid, deep][(i + 2) % 3]} />
        </g>
      ))}
    </g>,
    <g transform="rotate(-14)">
      <circle r="46" fill={mid} />
      <ellipse rx="22" ry="46" fill="white" />
      <path d="M-46 0h92M0-46v92M-39-24q39 16 78 0M-39 24q39-16 78 0" fill="none" />
      <path d="M13 8l11 42 9-12 11 15 10-8-12-14 15-6z" fill="white" />
    </g>,
    <g transform="rotate(7)">
      <path d="M0 0L-49-25M0 0l44-32M0 0l51 24M0 0l-38 36" strokeWidth="4" />
      {[
        [-49, -25],
        [44, -32],
        [51, 24],
        [-38, 36],
        [0, 0],
      ].map(([x, y], i) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <rect x="-13" y="-12" width="31" height="27" rx="6" fill={deep} />
          <rect x="-16" y="-15" width="31" height="27" rx="6" fill={i === 4 ? mid : 'white'} />
          <path d="M-7 18H7M0 12v6" />
          {i === 4 && <path d="M-7 -5H6M-7 2H1" />}
        </g>
      ))}
    </g>,
    <g transform="rotate(-10)">
      <rect x="-33" y="-43" width="77" height="95" rx="11" fill={deep} />
      <rect x="-39" y="-49" width="77" height="95" rx="11" fill={mid} />
      <rect x="-29" y="-38" width="57" height="22" rx="4" fill="white" />
      <path d="M5-25h13" />
      {[-20, 0, 20].map((x) =>
        [-1, 16, 33].map((y) => (
          <rect
            key={x + ',' + y}
            x={x - 7}
            y={y - 6}
            width="13"
            height="11"
            fill={x === 20 ? deep : 'white'}
            rx="3"
          />
        )),
      )}
    </g>,
  ];
  return (
    <div className="cover" style={{ '--paper': paper, '--night': night } as CSSProperties}>
      <svg
        width="100%"
        height="100%"
        viewBox="-180 -76 360 152"
        aria-hidden="true"
        fill="none"
        stroke={ink}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform="translate(0 6)">
          <path
            d="M-184 33q64 25 86-5c23-35-23-33-14-10s56 13 83-6M68 7Q114 25 134-9t60-9"
            stroke={deep}
            strokeWidth="1.6"
            strokeDasharray="5 6"
            opacity=".8"
          />
          <path
            d="m-80 -25-9 -5m13-3-3-9M75 26l9 6m-15 2 3 9"
            stroke="var(--cover-glint, currentColor)"
            strokeWidth="2.4"
          />
          <path
            d="M97-40q0 12 11 13-11 0-11 13-1-12-12-13 11 0 12-13zM-68 31q0 9 9 10-9 0-9 10-1-10-10-10 10-1 10-10z"
            fill="white"
            strokeWidth="2"
          />
          <circle cx="-129" cy="48" r="4" fill={deep} strokeWidth="1.7" />
          <circle cx="125" cy="20" r="3" fill="white" strokeWidth="1.7" />
          {drawings[index]}
        </g>
      </svg>
    </div>
  );
}
