import styles from './landing.module.css';

export const destinations = [
  {
    name: 'Amalfi',
    day: 'Monday',
    time: '09:00',
    caption: 'Take the long way down to the harbour. There’s a lemon stand halfway down the steps.',
    country: 'Italy',
    sky: '#ffb87c',
    water: '#3579ac',
    ink: '#113b58',
  },
  {
    name: 'Fuji',
    day: 'Wednesday',
    time: '07:30',
    caption:
      'Get to the lake before the first boat leaves. On a still morning you’ll see the mountain twice.',
    country: 'Japan',
    sky: '#f4e7cd',
    water: '#729fad',
    ink: '#1b3645',
  },
  {
    name: 'Sahara',
    day: 'Friday',
    time: '18:15',
    caption:
      'Stay after the sun slips behind the dunes. Give your eyes a few minutes to find the first stars.',
    country: 'Morocco',
    sky: '#ef7953',
    water: '#eda13e',
    ink: '#55271e',
  },
];

export function Campaign() {
  return (
    <div
      className={styles.posters}
      role="img"
      aria-label="Preview of the RenderFlow studio’s sample travel campaign with posters for Amalfi, Fuji and the Sahara"
    >
      {destinations.map((post) => (
        <Poster key={post.name} {...post} />
      ))}{' '}
    </div>
  );
}
export function Poster({
  name,
  country,
  sky,
  water,
  ink,
  landscape = false,
}: (typeof destinations)[number] & { landscape?: boolean }) {
  return (
    <svg
      viewBox={landscape ? '0 120 360 300' : '0 0 360 420'}
      preserveAspectRatio={landscape ? 'xMidYMid slice' : 'xMidYMid meet'}
      aria-hidden="true"
      fill={ink}
    >
      <rect width="360" height="420" fill={sky} />
      <g textAnchor="middle">
        <text x="180" y="80" fontFamily="Georgia, serif" fontSize="76" letterSpacing="-4">
          {name}
        </text>
        <text x="183" y="111" fontSize="11" fontWeight="600" letterSpacing="6">
          {country.toUpperCase()}
        </text>
      </g>
      <circle
        cx={name === 'Fuji' ? 216 : 128}
        cy="197"
        r="54"
        fill={name === 'Fuji' ? '#ee4930' : '#fff1bd'}
      />
      <path d="M0 259H360V420H0Z" fill={water} />
      {name === 'Amalfi' && (
        <>
          <path fill="#54798a" d="M0 172Q43 189 66 221L123 236L161 260H0Z" />
          <path d="M360 120L330 145L314 193L241 222L216 265L190 278L177 300L360 312Z" />
          {Array.from({ length: 24 }, (_, i) => (
            <g
              key={i}
              transform={`translate(${223 + (i % 6) * 24} ${245 + Math.floor(i / 6) * 14 - (i % 6) * 14})`}
            >
              <rect width="24" height="23" fill={i % 3 ? '#fff0cd' : '#f28c50'} />
              <rect width="25" height="4" fill="#be4c32" />
              <path d="M6 8h4v7H6zm9 0h4v7h-4z" />
            </g>
          ))}
          <path fill="#fff5dc" d="M86 276V337H58ZM90 289L109 337H90Z" />
          <path d="M52 340H115L103 347H62ZM0 303Q52 317 52 371Q108 356 185 420H0ZM360 320Q294 329 280 367L195 420H360Z" />
        </>
      )}
      {name === 'Fuji' && (
        <>
          <path d="M0 266Q107 222 155 167H194Q244 219 360 261V277H0Z" fill="#345771" />
          <path
            fill="#fff9ec"
            d="M155 167H194L240 210L204 192L213 208L188 187L183 206L174 191L144 215L152 193L106 211Z"
          />
          <path d="M0 227L82 263L140 281H0ZM360 212L282 253L203 279H360ZM0 347L114 389L222 420H0ZM360 326L236 380L158 420H360Z" />
          <path
            fill="#c43422"
            d="M149 309h8v67h-8zm54 0h8v67h-8zm-66 12h86v6h-86zm-7-19h100v9H130z"
          />
          <path d="M120 295Q180 304 240 295L231 304H129Z" />
        </>
      )}
      {name === 'Sahara' && (
        <>
          <path fill="#ffcb70" d="M0 270Q90 259 249 184L360 238V326H0Z" />
          <path fill="#b74a2b" d="M249 184Q191 256 45 300L360 319V243Z" />
          <path fill="#f7a049" d="M0 246Q300 361 360 293V420H0Z" />
          <path fill="#943725" d="M0 246Q80 319 322 363L0 420Z" />
          <path d="M360 277Q308 331 0 403V420H360Z" />
          {[260, 286].map((x, i) => (
            <g key={x} transform={`translate(${x} 332) scale(${1 - i * 0.32})`}>
              <path d="M0 0Q7-41 0-80Q12-56 7 0Z" />
              {[0, 55, 110, 170, 225, 300].map((angle) => (
                <path
                  key={angle}
                  transform={`translate(0 -79) rotate(${angle})`}
                  d="M0 0Q25-19 43 10Q22 0 0 4Z"
                />
              ))}
            </g>
          ))}
        </>
      )}
    </svg>
  );
}
