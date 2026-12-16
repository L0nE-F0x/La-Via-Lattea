// Streets of western Sestriere. © OpenStreetMap contributors, ODbL 1.0.
// Extract of 15 December 2026 in the metres used by scripts/atlas.py. Ends
// marked "fitted" move a mouth away from the marker posts beside the SP23.
export const streets = [
  {
    name: 'Via Portici',
    way: 232561016,
    half: 2.9,
    p: [
      [-157.4, 388.8],
      [-164.2, 392],
      [-201.9, 410.8],
      [-223.5, 433.8],
      [-221, 450.8],
      [-215.7, 465.9],
    ],
  },
  {
    name: 'Via Vincenzo Possetto',
    way: 155527577,
    half: 2.9,
    p: [
      [-140.3, 401.5],
      [-169.5, 446.1],
      [-188, 466.5],
      [-197.4, 471.6],
      [-207.8, 471.5],
      [-215.7, 465.9],
    ],
  },
  {
    // Unnamed in the survey. The last two points are fitted.
    name: 'Via Portici · link to the SP23',
    way: 232561018,
    half: 2.9,
    p: [
      [-223.5, 433.8],
      [-234.4, 404],
      [-239.2, 393.7],
      [-245.5, 385.2],
      [-253.1, 378.8],
      [-263.4, 373],
      [-276.1, 367.4],
      [-287.3, 364.3],
      [-302.7, 362.3],
      [-315.4, 362.6],
      [-325, 362.2],
      [-333, 359.6],
      [-341.2, 354.5],
    ],
  },
  {
    // Parking aisle beside the square. The last two points are fitted.
    name: 'Parcheggio Piazza',
    way: 359734973,
    half: 2.9,
    lot: true,
    p: [
      [-111.5, 405.2],
      [-110.7, 409],
      [-108.9, 413.2],
      [-105.7, 417.1],
      [-91.3, 427],
      [-84.7, 429.4],
      [-78.5, 428.9],
      [-74.4, 426],
      [-47.8, 406.7],
      [-14.9, 382.7],
      [-11, 373],
      [-8.6, 357.2],
    ],
  },
  {
    name: 'Parcheggio Piazza',
    way: 359734974,
    half: 2.7,
    lot: true,
    p: [
      [-62.3, 386.1],
      [-59.5, 391.9],
      [-47.8, 406.7],
    ],
  },
  {
    // A game aisle across the mapped car park, way 1058656607.
    name: 'Parcheggio Possetto',
    half: 3,
    lot: true,
    p: [
      [-186, 402.9],
      [-184, 412],
      [-181, 443],
      [-178, 455.5],
    ],
  },
]

// Via Fraiteve, Sestriere. © OpenStreetMap contributors, ODbL 1.0.
// Extract of 15 December 2026 in the metres used by scripts/atlas.py.
// Nodes run from the SP23 up to the north end of the mapped street.
export const viaFraiteve = {
  way: 37716138,
  name: 'Via Fraiteve',
  nodes: [
    [268079486, -157.4, 388.8],
    [9900498864, -155.8, 381.5],
    [9900498821, -152.9, 368.8],
    [271633691, -148.4, 357.6],
    [271633689, -139.9, 340.1],
    [9900498866, -121.3, 303.3],
    [9727730566, -109.6, 275.9],
    [2269251526, -108.1, 267.1],
    [2269251636, -107.9, 258.9],
    [9900498865, -109.0, 251.1],
    [271633688, -112.0, 240.7],
    [3724049963, -134.2, 206.0],
    [271633687, -136.8, 201.9],
    [4084900645, -144.8, 187.8],
    [4084900646, -147.2, 181.6],
    [3724049983, -152.5, 162.6],
    [1667782406, -154.9, 151.6],
  ],
}
