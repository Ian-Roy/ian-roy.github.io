// Diagrams share a lake-sized coordinate system. Positive turns go counterclockwise on the page.
const radius = 76;
const cx = 124, cy = 88;
const ink = '#285e51', clay = '#a85837', plum = '#794f82';
function spot(r: number, a: number) {
  return [cx + radius * r * Math.cos(a), cy - radius * r * Math.sin(a)];
}
function segment(from: number[], to: number[], color: string, dashed = false) {
  return `<path d="M${from} L${to}" fill="none" stroke="${color}" stroke-width="2.5" ${dashed ? 'stroke-dasharray="4 4"' : ''}/>`;
}
function arc(r: number, start: number, turn: number, color: string, width = 4, dash = '') {
  const pixels = radius * r;
  return `<path d="M${spot(r,start)} A${pixels},${pixels} 0 ${Math.abs(turn)>Math.PI?1:0} ${turn>0?0:1} ${spot(r,start+turn)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash || 'none'}"/>`;
}
function mark(p: number[], color: string, size = 4) {
  if(color===clay) return `<rect x="${p[0]-size}" y="${p[1]-size}" width="${2*size}" height="${2*size}" rx="1" fill="${color}" stroke="#fffaf0" stroke-width="1.5"/>`;
  if(color===plum) return `<path d="M${p[0]},${p[1]-size-1} l${size+1},${size+1} l-${size+1},${size+1} l-${size+1},-${size+1} Z" fill="${color}" stroke="#fffaf0" stroke-width="1.5"/>`;
  return `<circle cx="${p[0]}" cy="${p[1]}" r="${size}" fill="${color}" stroke="#fffaf0" stroke-width="1.5"/>`;
}
function key(y: number, color: string, label: string) {
  return `${mark([224,y-4],color,5)}<text x="236" y="${y}">${label}</text>`;
}
function lineKey(y:number, color:string, label:string, dash='') {
  return `<path d="M217,${y-4}h14" stroke="${color}" stroke-width="3" stroke-dasharray="${dash || 'none'}"/><text x="236" y="${y}">${label}</text>`;
}
function lake(alt: string, shapes: string) {
  return `<svg class="math-figure field-figure" viewBox="32 0 310 176" role="img" aria-label="${alt}">
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="#d8eae4" stroke="#8cae9f" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy}" r="2.5" fill="${ink}"/>${shapes}</svg>`;
}

export function cordFigure(turn: number) {
  const straight = segment(spot(0,0),spot(1,0),ink);
  const arms = segment(spot(0,0),spot(1,turn),ink,true);
  let cords = '';
  for (let i = 0; i < turn; i++) {
    cords += arc(1,i,Math.min(turn-i,1),i%2 ? plum : clay,5,i%2?'5 2':'') + mark(spot(1,i),ink,2.8);
  }
  return lake(`A radius points right. ${turn===Math.PI?'Half a turn':turn+' radian'+(turn===1?'':'s')} is marked along the shore in cord lengths. A dashed line points to the end of the measured arc.`,
    straight + arms + cords + mark(spot(1,turn),ink,3) + lineKey(69,ink,'Radius') + lineKey(94,clay,'Bent cord') +
    (turn>1 ? lineKey(119,plum,'Next cord','5 2') : ''));
}

function lapStart([x,y]:number[]) {
  return `<circle cx="${x}" cy="${y}" r="3" stroke="#5c7366" stroke-width="1.5" fill="#fffaf0"/>`;
}

export function loopFigure(r: number) {
  // Freeze both tracks when the 4× runner reaches the top from the right bank.
  const shoreTurn=Math.PI/2, boatTurn=shoreTurn/(4*r);
  const alt=r===.25 ? 'Both travelers reach the top of their own circles together.'
    : 'The boat on the smaller loop has passed the top while Moss has just reached it.';
  return lake(`Both start on the right. ${alt}`,
    `<circle cx="${cx}" cy="${cy}" r="${radius*r}" fill="none" stroke="${ink}" stroke-dasharray="2 2"/>` +
    segment(spot(0,0),spot(1,0),'#8cae9f',true) + segment(spot(0,0),spot(1,shoreTurn),clay,true) +
    arc(1,0,shoreTurn,clay) + arc(r,0,boatTurn,ink) +
    lapStart(spot(r,0)) + lapStart(spot(1,0)) +
    mark(spot(1,shoreTurn),clay) + mark(spot(r,boatTurn),ink) +
    key(65,ink,'Boat') + key(90,clay,'Moss') + lapStart([224,111]) + '<text x="236" y="115">Start</text>' );
}

function compassFigure() {
  return lake('Moss’s bootprints on the left and a star on the right are opposite. The upper and lower routes to the star each measure half a lap.',
    arc(1,0,Math.PI,clay) + arc(1,0,-Math.PI,plum,4,'5 3') + segment(spot(1,0),spot(1,Math.PI),ink,true) +
    mark(spot(1,Math.PI),clay,5) + `<text x="${cx+radius}" y="${cy+5}" text-anchor="middle">★</text>` +
    lineKey(69,clay,'Upper bank') + lineKey(94,plum,'Lower bank','5 3'));
}

function tangentTriangle() {
  const r = .25, turn = Math.acos(r);
  const center = spot(0,0), boat = spot(r,0), landing = spot(1,turn);
  return lake('A right triangle joins the middle, the boat on the quarter-radius ring, and the landing. The boat’s path meets its starting radius at a square corner. The colored shore arc spans the angle at the middle.',
    `<circle cx="${cx}" cy="${cy}" r="${r*radius}" fill="none" stroke="${ink}" stroke-dasharray="2 2"/>` +
    segment(center,spot(1,0),'#8cae9f',true) + segment(center,boat,ink) +
    segment(boat,landing,ink) + segment(center,landing,plum,true) +
    `<path d="M${boat[0]-5} ${cy} v-5 h5" stroke="${ink}" fill="none"/>` +
    arc(1,0,turn,clay) + arc(.13,0,turn,clay,2) +
    lineKey(58,ink,'Boat’s dash') + lineKey(83,plum,'Lake radius','4 4') + lineKey(108,clay,'Extra bank'));
}

// Both sketches start from the same reachable near-opposition, with Moss already chasing the turn.
export const exitRadius = .24;
export const exitGap = 3.08;
export function exitFigure(tangent: boolean) {
  const start = spot(exitRadius,0);
  const angle = tangent ? Math.acos(exitRadius) : 0;
  const end = spot(1,angle);
  const distance = tangent ? Math.sqrt(1-exitRadius**2) : 1-exitRadius;
  const turn = 4*distance;
  return lake(tangent
    ? 'From just inside the quarter-radius ring the boat rows up a line touching its loop. Moss follows the lower bank and is still well short of the landing.'
    : 'From the same start the boat rows right to the nearest bank. Moss follows the lower bank and almost reaches the landing.',
    `<circle cx="${cx}" cy="${cy}" r="${radius*exitRadius}" fill="none" stroke="${ink}" stroke-dasharray="2 2"/>` +
    segment(spot(0,0),start,ink,true) + segment(start,end,ink,true) + mark(start,ink,2) + mark(end,plum,6) +
    `<g class="exit-track">${arc(1,-exitGap,turn,clay)}<g class="traveler" transform="translate(${spot(1,-exitGap+turn)})">${mark([0,0],clay)}</g></g>
     <g class="exit-track">${segment(start,end,ink)}<g class="traveler" transform="translate(${end})">${mark([0,0],ink,3)}</g></g>` +
    key(60,ink,'Boat') + key(85,clay,'Moss') + key(110,plum,'Landing'));
}

const radianReading = 'On your map, cut a cord that just reaches from the middle to the bank. Bend it along the bank and mark its two ends. The curved stretch between the marks is an arc. Now put your finger in the middle. Point to the first mark and turn to point to the second. The turn you just made has a name. It’s one radian.';
const radianDetail = `<details class="field-detail"><summary>What does one ruler mark have to do with a turn?</summary><p>${radianReading}</p>${cordFigure(1)}<p>Each full space between marks on the curved ruler adds one radian to the turn. Try a longer stretch of shore in the journal.</p></details>`;

type Lesson = {intro:string, reading:string, visual?:string, question:string, choices:string[], correct:number, feedback:string};
export const lessons:Record<string,Lesson> = {
  ruler: {
    intro: 'There’s a piece of cord in the bow. Stretch it across the blue part of your map or bend it along the bank. That makes it a fine ruler for two very different trips.',
    reading: 'A line from the middle of a circle to its edge is a radius. Cut a cord that length on your map. Pin one end in the middle and swing the other around. Its tip reaches every landing. Now lay the cord along the bank, starting at Moss. Each tick shows where a whole cord ends. Try moving your landing and see whose trip changes length.',
    visual: radianDetail,
    question: 'You move your landing flag along the bank. From the middle, how many cords does the straight boat trip take?',
    choices:['One cord at every landing','More cords the farther Moss has to run','Half a cord at every landing'], correct:0,
    feedback:'Swing one end of the cord around the lake while holding the other at the middle. Its tip still touches the bank.'
  },
  opposite: {
    intro:'Moss can run left or right. Can you find a landing where both ways are equally long? The Compass puts a star on that patch of sand.',
    reading:'Draw a straight line from Moss through the middle and keep going until it hits the other bank. That line all the way across is a diameter. Moss can turn either way to reach the star. Both trips cost him half a lap. Slide the landing a little off the star and one of those trips gets shorter. He can take that shortcut.',
    visual:compassFigure() + '<p>In a steering round the star moves with Moss. Watch for the moment your boat sits on the line between the middle and the star.</p>',
    question:'Where could you put a flag so Moss has to run just as far whichever way he turns?',
    choices:['Beside one of his boots','At the star across the middle','A quarter of the way around'],correct:1,
    feedback:'Trace both colored paths with a finger. Where do they meet again after leaving Moss’s bootprints?'
  },
  safe: {
    intro:'Pick a landing for a dash and Moss will pick his quickest way there. A colored strip along the bank can help you compare the two arrival times before you push off.',
    reading:'Imagine calling “time!” the instant your boat lands. From the middle, you’ve rowed one radius. Moss runs twice as fast in this race, so he’s had time to run two radii. Trace his path in each picture. Could two lengths of your measuring cord get him all the way to your landing?',
    visual:`<svg class="math-figure safe-lesson-figure" viewBox="0 0 500 210" role="img" aria-label="Both boats start in the middle. Moss runs twice as fast. The boat beats him to the opposite bank, but he beats the boat to a landing a quarter lap away."><text x="125" y="20" text-anchor="middle">Opposite shore</text><text x="375" y="20" text-anchor="middle">A closer shore point</text><circle cx="125" cy="92" r="55" fill="#cce7df" stroke="#9ab8a5" stroke-width="2"/><path d="M70 92 A55 55 0 0 1 180 92" fill="none" stroke="#c98665" stroke-width="5"/><path d="M125 92 H180" stroke="#315e4d" stroke-width="3"/><rect x="64" y="86" width="12" height="12" fill="#a85837"/><path d="M180 85l7 7-7 7-7-7z" fill="#237e58"/><circle cx="125" cy="92" r="4" fill="#315e4d"/><circle cx="375" cy="92" r="55" fill="#cce7df" stroke="#9ab8a5" stroke-width="2"/><path d="M320 92 A55 55 0 0 1 375 37" fill="none" stroke="#c98665" stroke-width="5"/><path d="M375 92 V37" stroke="#315e4d" stroke-width="3"/><rect x="314" y="86" width="12" height="12" fill="#a85837"/><path d="M375 30l7 7-7 7-7-7z" fill="#a85837"/><circle cx="375" cy="92" r="4" fill="#315e4d"/><text x="125" y="166" text-anchor="middle">Boat lands first</text><text x="375" y="166" text-anchor="middle">Moss gets there first</text><text x="250" y="195" text-anchor="middle">Each boat rows one radius from the middle</text></svg><p>On the left Moss needs a little more than three cord lengths. Two won’t reach. On the right his trip is only about one and a half cords. He gets there with time to spare. The solid green band picks out landings where an immediate full-speed dash wins even if Moss guesses where you’re going.</p><details class="field-detail"><summary>Put the two trips on a clock</summary><p>Call one middle-to-bank row one beat. Moss runs two radii per beat. To run halfway round he needs about 3.14 ÷ 2 = 1.57 beats. To run a quarter lap he needs about 1.57 ÷ 2 = 0.79 beats. Your boat takes one beat in both pictures.</p></details>`,
    question:'Why does the solid band include the opposite landing in this race?',
    choices:['Moss slows down on bends','His trip takes longer, even at twice your speed','You row faster on the way back'],correct:1,
    feedback:'Lay two cord lengths along his half of the bank. How much farther does he still have to go?'
  },
  inner: {
    intro:'Imagine drawing a little racetrack on the water inside Moss’s big one. Could you finish a lap before he does?',
    reading:'Put both travelers on the right of the map, then send them around toward the top. Moss runs four times as fast. Give the boat a track one quarter as wide as his. Its whole lap, and each little piece of that lap, is one quarter as long. Find the little circle for your boat and the square for Moss. By the time Moss gets to the top, the boat has reached the top of its own track.',
    visual:loopFigure(.25) + '<p>What if you moved the boat a little closer to the middle? Moss would still have just as far to run. You’d reach the top of your shorter track first. The dashed ring marks where your lap times match. Inside that ring, each lap can give you a lead.</p>',
    question:'Moss keeps the same pace. Which change lets you finish a lap sooner?',
    choices:['Rowing a smaller circle at the same speed','Rowing a larger circle at the same speed','Staying on the same circle'],correct:0,
    feedback:'Imagine unrolling each loop like a length of ribbon. Which one would take you less time to row?'
  }
};

export type FieldPage = {
  title:string, copy:string, note:string, visual?:string, extra?:string,
  activity?:'unwrap'|'cord'|'laps'|'radial'|'tangent'
};
export const cordPage: FieldPage = {
  title:'How much of a turn is one cord?', copy:radianReading, activity:'cord',
  note:'Choose three cords, then a half-turn. See that last little piece of bank? It’s the reason three radians comes close to turning you around, but leaves you pointing a little off to one side.',
  extra:'<details class="field-detail"><summary>How does this fit with degrees?</summary><p>A full spin is 360 degrees. Half a spin is 180 degrees or π radians (about 3.14 radians). All the way around is 2π radians. One radian is a little less than a sixth of a spin, about 57 degrees. The heading control uses degrees to tell your boat which way to point.</p><p>To find a turn in radians, divide the distance along the curved edge by the radius. A 6-step arc on a circle with a 3-step radius makes the same 2-radian turn as a 2-step arc on a circle with a 1-step radius.</p></details>'
};

export const piPages: FieldPage[] = [
  {
    title:'The best landing spot', copy:'Stretch your measuring cord from the middle to the bank on your map. Pin one end at the middle and swing the other end around the lake. Its tip touches every landing. Now trace the bank with your finger the way Moss would run.',
    visual:compassFigure(),
    note:'At the star, Moss has half a lap to run whichever way he turns. Move the landing even a little and you give him a shortcut on one side. So if you want to make his run as long as possible, the star is the place to test.'
  },
  {
    title:'Unwrap half the shore', copy:'Imagine lifting the sandy half of the bank off your map like a piece of ribbon. If you smoothed out every bend, how many boat trips from middle to shore would fit along it?', activity:'unwrap',
    visual:`<svg class="math-figure lesson-figure pi-unwrap" viewBox="65 0 320 174" role="img" aria-label="The half-shore straightens into a ribbon slightly longer than the three radii beneath it."><text x="100" y="20">Half the shore</text><path class="unwrap-curve" fill="none" stroke="#b96f50" stroke-width="6"/><path d="M100 126 H325" stroke="#5d9e94" stroke-width="10"/><path d="M100 118 v16 M175 118 v16 M250 118 v16 M325 118 v16" stroke="#315e4d" stroke-width="2"/><text x="137" y="152" text-anchor="middle">1 radius</text><text x="212" y="152" text-anchor="middle">1 radius</text><text x="287" y="152" text-anchor="middle">1 radius</text></svg><button class="secondary replay" id="replay-unwrap">↻ Unroll again</button>`,
    note:'Three whole radii fit. See the little bit of ribbon sticking out at the end? That bit matters in a close race.'
  },
  {
    title:'Meet π (pi)', copy:'A mapmaker could draw Circle Lake small enough to fit on a stamp. Half the bank would still stretch a little past three map radii. Enlarge the map and both lengths grow together. The number of radii that fit stays exactly the same.',
    visual:'<div class="lesson-callout"><strong>Half a lap measures π radii.</strong><p>π is the Greek letter pi, pronounced “pie.” It stands for a number that begins 3.14159… The digits keep going. For a quick estimate, use 3.14.</p></div>',
    note:'All the way around a circle is its circumference. Straight across through the middle is its diameter (two radii). Lay two half-shore ribbons end to end and you have the circumference. Lay two radii end to end and you have the diameter. Half the bank fits just over three radii. The whole bank fits just over three diameters. The exact count in both cases is π.'
  },
  cordPage,
  {
    title:'Could Moss reach the star?', copy:'Give the boat one beat to row from the middle to the star. In that beat Moss can run 3.25 radii. Hold that distance against the ribbon you unrolled. Which one sticks out farther?',
    visual:`<svg class="math-figure lesson-figure" viewBox="0 0 370 116" role="img" aria-label="Moss can cover 3.25 radii in a beat. He needs only about 3.14 to reach the opposite shore."><text x="10" y="35">Half-shore</text><path d="M90 30 h${Math.PI*65}" stroke="#bf7958" stroke-width="10"/><text x="307" y="35">≈ 3.14</text><text x="10" y="76">One beat</text><path d="M90 71 h${3.25*65}" stroke="#426e5e" stroke-width="10"/><text x="307" y="76">3.25</text><text x="180" y="103" text-anchor="middle">Distances in lake radii</text></svg>`,
    note:'Moss can run past the star in the time your boat takes to get there. At a speed of exactly π times yours, his boot and your bow would touch the same patch of sand together. That still counts as a tag.'
  },
  {
    title:'What the footprints prove', copy:'You can stop hunting for a hidden landing. Moss can beat you to the star, and every other landing gives him a shorter run. That covers every straight trip from the middle of this lake, even the ones you haven’t tried.',
    visual:'<div class="lesson-callout"><strong>Moss points at your oars.</strong><p>“Who said your whole trip has to be straight?”</p></div>',
    note:'Keep the same fast runner. Give the boat a turn before its dash for land. Which part of the footprint argument changes now?'
  }
];

export const routeSketch: FieldPage[] = [
  {
    title:'Put the middle between you', copy:'Moss draws a little lake in the sand and plants a twig for each of his boots. “Next time I’ll run four times as fast. Where do you want me when you make for land?” You put his boots on one side of the drawing and your boat on the other.',
    visual:lake('The boat is on the right of a small dashed ring. Moss is nearly across from it on the left bank. A dotted line runs from Moss through the middle to the opposite bank.',
      segment(spot(1,-exitGap),spot(1,Math.PI-exitGap),'#688778',true) +
      `<circle cx="${cx}" cy="${cy}" r="${radius/4}" fill="none" stroke="${ink}" stroke-dasharray="3 3"/>` +
      arc(exitRadius,-Math.PI/2,Math.PI/2,ink,3) + mark(spot(exitRadius,0),ink) +
      mark(spot(1,-exitGap),clay) + key(69,ink,'Boat') + key(94,clay,'Moss')),
    note:'First, row out to just inside the dashed ring. Next, press a Circle button and keep looping. Follow the gold star with your eyes. It moves as Moss runs. As your boat draws close to the line between the middle and the star, Moss has nearly half a lap to run to your side. That’s the moment to pick your exit.',
    extra:'<details class="field-detail"><summary>How do I hold that circle?</summary><p>Turn on Circles to see the ring and Compass to see the star. In the 4× race the ring lies a quarter of the way to shore. Try a point just inside it, such as (0.24, 0) in Plan route. At the last point the boat waits. Press Circle ↶ or Circle ↷ to start the loop.</p></details>'
  },
  {
    title:'Leave the loop in the direction you’re rowing', copy:'You could turn toward the nearest sand and take a short dash. Try another move. In the sketch, the boat is on the right side of its loop, with its bow pointing up. Keep rowing up. The boat traces a straight line that brushes the loop at the very spot where you left it. That line is called a tangent. To try it on the lake, keep circling until Moss is nearly opposite you, then hold the heading your bow already has.', activity:'tangent',
    note:'Watch his boots in these two sketches of the next race. The tangent costs you a few more strokes. It also sends Moss farther along the bank in the direction he’s already running. Take both exits out on the water. Which gives you more room to jump out?',
    extra:'<details class="field-detail"><summary>Which way do I point?</summary><p>In this picture your boat is to the right of the middle, circling upward. Row straight up for the tangent (0° on the heading control). Row right for the nearest shore (90°). If you circle the other way, your tangent points down. Turn the whole picture in your mind if you leave from a different side of the lake.</p></details>'
  }
];

export const strategyPages: FieldPage[] = [
  {
    title:'How did you get across from Moss?', copy:'Start both travelers on the right. Row around a small loop while Moss runs around the bank. Compare these two snapshots, each taken just as Moss reaches the top. In which one has your boat already passed the top of its own track?',
    activity:'laps',
    note:'On the quarter-size loop you row one quarter as far, and Moss runs four times as fast. You reach the top together. Switch to the fifth-size loop. Now you reach the top early and keep going. That extra bit of turn is how you work your way across from him.',
    extra:'<details class="field-detail"><summary>Try this with the oars</summary><p>Turn on Circles and Compass if you have them. Row out from the middle, stop just inside the dashed ring, then press a Circle button. Watch the star across from Moss. As your boat draws close to that moving star’s line through the middle, you’re nearly opposite him. The closer your loop is to the dashed ring, the longer this can take.</p><p>You can do this by eye, too. Look for the moment when Moss, the middle and the boat lie nearly on one straight line, in that order.</p></details>'
  },
  {
    title:'When should you leave the loop?', copy:'Picture the moment just before you’re directly across from Moss. The middle of the lake lies almost between you. Turn your bow straight away from the middle and pull for the nearest sand. How much water did you save by starting your dash out here?', activity:'radial',
    note:'Measure the boat’s trip in lake radii. You’ve already covered 0.24 of the distance from the middle, so you have 1 − 0.24 = 0.76 left. Moss covers four times that much while you row. That’s 3.04 radii along the bank. Your landing is 3.08 radii from his boots. The little bit left over, 0.04, is your room to jump out!',
    extra:'<details class="field-detail"><summary>What if I leave sooner?</summary><p>Follow the dashed line out from your boat with your finger. That is your landing. If Moss is only 3 radii along the bank from it, he can be there before you finish the same 0.76-radius row. Wait for a wider gap or try a different exit.</p></details>'
  },
  {
    title:'Where does the challenge mark come from?', copy:'Imagine easing your loop closer and closer to the quarter-radius ring and leaving when Moss is opposite. Your last row gets close to three quarters of a radius. His run is half the shore, a distance of π radii. At four times your speed he can cover only about three radii during that dash.',
    visual:'<div class="lesson-callout"><strong>Where would you draw your loop?</strong><p>Start closer to the middle and it’s easier to get opposite Moss. Start farther out and there’s less water left to cross. The edge of the little ring is where those two advantages meet.</p></div>',
    note:'A run of three radii falls just short of half the bank (π radii, about 3.14). A faster Moss changes both trips. He covers more bank per stroke, and you need a smaller loop to get across from him. That leaves more water to row. The record races creep toward the speed where those two trips would tie.',
    extra:`<details class="field-detail"><summary>Work out the rule for any speed</summary>
    <p><b>Give the speed a name.</b> Write <i>k</i> for the number of lake radii Moss can run while you row one. In the race you just sketched, <i>k</i> was 4.</p>
    <p><b>Find the loop.</b> At 4×, the matching loop has radius ¼. At 5× it would need radius ⅕. For speed <i>k</i>, its radius is 1/<i>k</i>. Row just inside that loop to gain on Moss.</p>
    <p><b>Compare the last two trips.</b> Picture leaving from the matching ring exactly opposite Moss. Of the original 1 radius, you still have 1 − 1/<i>k</i> to row. Moss can run <i>k</i> times that distance. That’s <i>k</i> − 1 radii. At 4×, for instance, 4 × ¾ = 3.</p>
    <p>Moss needs π radii to get halfway round. If <i>k</i> − 1 &lt; π, he comes up short. Add 1 to both sides to get <strong><i>k</i> &lt; 1 + π</strong>. With a little room to spare, a launch just inside the ring and nearly opposite also works. At equality even the ideal dash ends in a tag. Chapter 6 uses this straight-dash limit for its record board.</p></details>`
  },
  {
    title:'What if you keep the bow pointing ahead?', copy:'Go back to the same little loop. At the moment of leaving, both exits start at the same spot and Moss is chasing from the same place. Run the nearest-bank sketch first. Watch where Moss stops when you land. Now choose the tangent and watch that same instant. Which finish would give you longer to climb out?', activity:'tangent',
    note:'The nearest bank saves strokes. The tangent sends the landing farther around in the direction Moss is chasing. Look at the last stretch of bank between Moss’s square and the landing diamond. In this race the extra ground he has to cover buys you more time than the extra strokes cost.',
    extra:`<details class="field-detail"><summary>Try both headings on the water</summary><p>In the sketch the boat starts to the right of the middle, circling upward. A heading of 90° takes it to the nearest bank. A heading of 0° sends it along the tangent. If you leave from a different spot, turn those directions along with the map. Look at the bow just before you leave the loop. Pick a fixed heading that keeps it pointing that way.</p></details>
    <details class="field-detail"><summary>Why choose the tangent?</summary><p>Imagine starting right on the equal-turn ring. Compare two straight exits that take you outward. Slide the second landing a little farther around in the direction Moss is running. That adds a piece of bank to his run.</p><p>Trace the second route on a scrap of paper. Turn the paper about the middle until the two landings match. Now the two starting points are a short arc apart on the little ring. You could row that arc and then follow the first route. The straight route to the shared landing is shorter than that detour. So the extra rowing costs less time than rowing the little arc.</p><p>On the ring where your lap times match, rowing that little arc takes exactly as long as Moss needs to run the extra piece of bank. Every slide buys you time. Slide as far as you can while still heading outward from the start and your line just touches the ring. That’s the tangent.</p></details>
    <details class="field-detail"><summary>How far can the idea go?</summary><p>In the classic pencil-and-paper puzzle, a runner can change direction too. The rower watches for a reversal and can switch to a mirror-image exit when they’re opposite again. Always announcing one fixed landing would let the runner take a shortcut.</p><p>Starting from the middle, with perfect continuous steering on both sides, the escape limit is about 4.60334 times rowing speed. At the limit the two arrive together. Circle Lake’s monster follows the boat in tiny time steps, and its record board uses the straight-dash mark.</p><p><a href="https://research.ibm.com/blog/ponder-this-may-2001">Read the full chase in IBM Research’s puzzle</a></p></details>
    <details class="field-detail"><summary>Check the 4.60334 result with a triangle</summary>${tangentTriangle()}<p>Here’s where the larger number comes from. Let <i>k</i> be the number of radii Moss can run while you row one. In the ideal starting picture, the boat and Moss are opposite. The boat is 1/<i>k</i> from the middle. Its tangent makes a square corner with that short radius. Join the middle to the landing and you have a right triangle whose longest side is 1.</p><p>Call the angle at the middle <i>b</i> radians. Moss, continuing around the bank, has half a lap plus the colored arc to run, or π + <i>b</i> lake radii. For a tie, the boat’s dash times <i>k</i> must equal that distance.</p><p>To check the number on a calculator, set it to radians. At angle <i>b</i>, two sides meet. Divide the shorter of those two sides by the longest side of the triangle. The answer is called the cosine of <i>b</i>. Here cos(<i>b</i>) = 1/<i>k</i>. The two short sides’ squares add up to 1, so the dash measures √(1 − 1/<i>k</i>²). Try <i>k</i> = 4.60334. The inverse cosine, arccos(1/<i>k</i>), gives <i>b</i> ≈ 1.352. Both π + <i>b</i> and <i>k</i> times the dash come to about 4.493.</p></details>`
  }
];

export const loopClue: FieldPage = {
  title:'Can the boat gain a little each lap?',
  copy:'Moss puts two acorns on his map, both on the right. One stands for his boots on the bank. The other stands for your boat on a little loop. Give the boat a shorter track and give Moss faster feet. Who will pass the top first?',
  activity:'laps',
  note:'These sketches use the four-bootprint race. Try both loop sizes. Then return to your own race and try circling close to the middle. Watch whether Moss gains on you or you gain on him. You can decide where to leave the loop.'
};

function radialProofFigure() {
  const center=spot(0,0), boat=spot(.25,0), landing=spot(1,0);
  return lake('An ideal start at four times rowing speed. Moss starts opposite the landing and must run a half-lap. The boat has a quarter of the lake radius behind it and three quarters to row.',
    arc(1,Math.PI,-Math.PI,clay) +
    `<circle cx="${cx}" cy="${cy}" r="${radius/4}" fill="none" stroke="${ink}" stroke-dasharray="2 3"/>` +
    segment(center,boat,ink,true) + segment(boat,landing,ink) +
    mark(spot(1,Math.PI),clay,5) + mark(boat,ink,5) + mark(landing,plum,5) +
    key(60,clay,'Half-lap: π') + key(86,ink,'Row: ¾') + key(112,plum,'Landing'));
}

export const limitPages: FieldPage[] = [
  {title:'What does the mark on the bark measure?', copy:'Moss draws a line from the middle through your boat to the nearest bank. For this proof, that is your last dash. First you circle to get across from him. Then you follow the line straight out. We want to know which running speeds this plan can beat.',
   visual:exitFigure(false), note:'The sketch shows a 4× race. The boat is a circle, Moss a square and the landing a diamond. Count distance in lake radii and time in middle-to-bank rows. Your speed is 1. Call his speed k. If k is 4, Moss covers four radii in one rowing beat.'},
  {title:'Where can the last dash begin?', copy:'Shrink a circle to one fourth of its width. Every piece of its rim shrinks to one fourth of its length. At 4×, Moss and the boat therefore take equal time to go around if the boat’s loop has radius ¼.',
   note:'The same reasoning works for any speed k above 1. On a loop of radius 1/k the lap times match. Just inside it, your lap is shorter in time. Keep circling and you can get as close to opposite Moss as you need. For this plan, 1/k is the outer edge of the loops on which you can gain.',
   extra:'<details class="field-detail"><summary>Why can you get opposite him?</summary><p>Imagine a spoke from the middle to each traveler. On the matching ring, the spokes can sweep around at the same rate. On a smaller loop, your spoke turns faster even when Moss runs full speed in your direction. Keep rowing the same way. Each second your spoke gains the same minimum amount of turn. Given enough time it must point halfway around from his. If he turns back, the gap changes even faster.</p></details>'},
  {title:'Give the dash its best possible start', copy:'Suppose you could leave from that outer edge, exactly opposite Moss. You have 1 − 1/k of a radius to row. He has half the bank, π radii, to run. Leaving from farther inside adds water to your trip. Leaving less than halfway across from him gives him less bank to cover.',
   visual:radialProofFigure() + '<div class="lesson-callout"><p>While you row 1 − 1/k, Moss can run k × (1 − 1/k) = k − 1.</p><p>At 4× this reads 4 × ¾ = 3. Half the shore is a little longer than that.</p></div>',
   note:'You need Moss to fall short, since a tie earns him a tag. That requires k − 1 &lt; π. Adding 1 gives k &lt; 1 + π. At or above that mark, even this ideal start leaves enough time for him to tag a straight outward dash.'},
  {title:'Can a real loop use that little bit of room?', copy:'Below the mark, the ideal dash leaves some bank uncovered. Call its length g. In radius units, g = π − (k − 1), a positive number. We can spend a little of this lead to get a starting position the boat can actually reach.',
   note:'Pick a loop just inside the matching ring. Circle until Moss is almost opposite, then dash out. Both changes cost a little of the lead. We can choose both small enough that some lead survives.',
   extra:'<details class="field-detail"><summary>Check both costs</summary><p>Move the launch inward by a positive distance d smaller than both 1/k and g/(3k). Rowing that extra d lets Moss run an extra k × d, less than g/3. Leave when his bank route is within g/3 of a half-lap. Your faster turning on the smaller loop lets you reach such a position.</p><p>Even together those costs use less than two thirds of g. Moss still has more than a third of g to run when you land. This proves a winning loop exists for every speed below the mark in the ideal geometry. The tangent exit changes the last trip and has its own limit.</p></details>'},
  {title:'Why is there always another race?', copy:'Imagine the space between your best speed and the mark as a strip of ribbon. After each win, fold the strip in half. Then fold what’s left in half again. However many folds you count, half of a positive length is still positive.',
   visual:'<div class="lesson-callout"><strong>Gap to the mark</strong><p>Start with g. After one win the gap is g/2, then g/4, then g/8. After n wins you have halved g exactly n times. The remaining gap is g/(2ⁿ).</p></div>',
   note:'Every finite round stays below 1 + π. The ideal sequence can go on forever, with a winning route still possible each time. On the actual record board the computer eventually runs out of digits for a smaller step. You can keep racing at that last speed.'}
];
