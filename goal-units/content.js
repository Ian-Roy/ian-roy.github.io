// The manuscript is deliberately separate from the pictures and controls.
// Before "points", every score is measured only in Goal Units.
export const SCORES = Object.freeze({
  touchdown: Object.freeze({
    label: "Touchdown",
    words: "one whole",
    fraction: "1",
    pieces: 6,
    icon: "touchdown",
  }),
  fieldGoal: Object.freeze({
    label: "Field goal",
    words: "one half",
    fraction: "½",
    pieces: 3,
    icon: "fieldGoal",
  }),
  safety: Object.freeze({
    label: "Safety",
    words: "one third",
    fraction: "⅓",
    pieces: 2,
    icon: "safety",
  }),
  extraKick: Object.freeze({
    label: "Extra kick",
    words: "one sixth",
    fraction: "⅙",
    pieces: 1,
    icon: "extraKick",
  }),
});

export const PAGES = [
  {
    id: "cover",
    chapter: "Come to the game",
    title: "Goal Units!",
    paragraphs: [
      "A little football. A whole lot of fractions.",
      "Come meet the Pups and Cats—or roll straight into a new Goal Unit challenge.",
    ],
    hint: "Choose the football to read. Choose the dice for a fresh puzzle.",
    description:
      "A floppy-eared puppy and a striped cat welcome the reader to Patchwork Park. A football opens the story, while a die opens the replayable Goal Unit challenge.",
  },
  {
    id: "teams",
    chapter: "Come to the game",
    title: "Paws up!",
    paragraphs: [
      "Here come the Barkside Pups! Here come the Rooftop Cats!",
      "The Pups bring floppy ears. The Cats bring stripy tails. Everybody brings a cheer.",
      "Pick a side—or cheer for both. There’s room for you in these stands.",
    ],
    hint: "Who has the biggest cheer? Try the mascots and the fans.",
    description:
      "The blue Barkside Pups and golden Rooftop Cats greet fans with a foam paw, a fish hat, and a long scarf. Their colors, ears, tails, and team markings distinguish the two teams.",
  },
  {
    id: "touchdown",
    chapter: "Meet the whole",
    title: "Up, up… caught!",
    paragraphs: [
      "A Pup throws. A Pup runs. The football tumbles through the sky…",
      "Caught in the end zone! Touchdown, Pups!",
      "Keep a football score piece for that touchdown. We’ll use it to tell our score story.",
    ],
    hint: "Touch the football to throw. That Cat helmet looks curious, too…",
    description:
      "A Pup throws a laced football toward a teammate in the end zone. Touching the Cat defender reveals an alternate catch: an interception, with no touchdown awarded.",
  },
  {
    id: "whole",
    chapter: "Meet the whole",
    title: "This is our whole.",
    paragraphs: [
      "One touchdown fills this whole strip. We call that much one Goal Unit.",
      "All of it, from this end to that end. One whole.",
      "Keep this whole in mind. It will stay the same size as we find its pieces.",
    ],
    hint: "Touch the football piece to match it to one whole.",
    description:
      "One touchdown score piece matches one complete, undivided strip. The entire strip is one Goal Unit. Touching the piece fills its whole without dividing it.",
  },
  {
    id: "fieldGoal",
    chapter: "Meet a half",
    title: "Between the posts!",
    paragraphs: [
      "The Cats kick. Up goes the ball, over the bar and between the posts. Field goal!",
      "First, split our whole into two equal pieces. The goalpost piece fills one: one half.",
      "Now draw six equal boxes on that same whole. The half covers three of them. One half is the same amount as three sixths.",
    ],
    hint: "Touch the football. Watch one half become three of six equal boxes.",
    description:
      "A Cat kicks the football through the uprights. The whole first divides into two equal halves. The filled half is then shown on a six-box ruler as three sixths of the same Goal Unit.",
  },
  {
    id: "halves",
    chapter: "Meet a half",
    title: "A half. Another half. A whole!",
    paragraphs: [
      "Let’s collect two field-goal pieces. Bring them together.",
      "They fit! No gaps. No leftovers.",
      "Each half covers three of our six boxes. Three sixths and three sixths fill all six sixths—the whole.",
    ],
    hint: "Touch each goalpost piece to bring its half into the strip.",
    description:
      "Two field-goal pieces each supply one half. A six-box strip groups the boxes three and three, pairing one half plus one half with three sixths plus three sixths.",
  },
  {
    id: "fans",
    chapter: "A peek into the stands",
    title: "Who wore THAT to the game?",
    paragraphs: [
      "A giant foam paw! A scarf that keeps going! A Cat with a mountain of popcorn!",
      "The Pups wiggle. The Cats swish. Even their snacks have surprises.",
      "Look closely. These fans have a few surprises tucked into their costumes.",
    ],
    hint: "Explore the foam paw, the popcorn, and the scarf. What will you find?",
    description:
      "A Pup waves a foam paw, a Cat holds popcorn, and another Pup wears a scarf. Their costumes and snacks contain optional surprises, separate from the fraction lesson.",
  },
  {
    id: "safety",
    chapter: "Meet a third",
    title: "A small score. A big cheer!",
    paragraphs: [
      "The Cats carry the ball back into their own end zone. The Pups stop the runner there. Safety for the Pups!",
      "First, split our whole into three equal pieces. The shield fills one piece: one third.",
      "On our six-box ruler, that same third covers two boxes. One third is the same amount as two sixths.",
    ],
    hint: "Touch the Cat with the ball. Then see where the shield fits.",
    description:
      "The Cat ball carrier retreats into the Cats’ own end zone and is stopped by a Pup. The same whole first divides into three equal thirds, then into six boxes; the filled third covers two sixths.",
  },
  {
    id: "thirds",
    chapter: "Meet a third",
    title: "Three pieces. Same whole.",
    paragraphs: [
      "Let’s try three safety pieces. Each brings the same-sized part.",
      "One piece, two pieces, three pieces. The whole is full!",
      "Each third covers two of our six boxes. Two sixths, two sixths, two sixths: all six boxes are full.",
    ],
    hint: "Touch the shields, one at a time. Watch three equal pieces join up.",
    description:
      "Three shield pieces each fill a two-box group on the six-box ruler. The three equal thirds occupy exactly the same whole as two halves or one touchdown.",
  },
  {
    id: "extraKick",
    chapter: "Meet a sixth",
    title: "One little extra.",
    paragraphs: [
      "After another touchdown, the Pups try an extra kick. Through the posts!",
      "You know our six-box ruler. This kick’s little star fills just one box: one sixth of a Goal Unit.",
      "Their touchdown stays whole. This little bit is extra.",
    ],
    hint: "Touch the football to try the extra kick.",
    description:
      "A complete, undivided touchdown strip stays full. A second strip of exactly the same size divides into six equal boxes, introducing sixths. The successful extra kick fills one box in that second whole. The two strips are stacked so each whole keeps its full size.",
  },
  {
    id: "sixths",
    chapter: "Meet a sixth",
    title: "Little pieces add up.",
    paragraphs: [
      "Each star piece brings one little box.",
      "Can six stars fill the whole? Count them in and see.",
      "Six equal pieces make a whole. Each piece is one sixth. Little does not mean unimportant!",
    ],
    hint: "Touch the stars to fill the six equal spaces.",
    description:
      "Six extra-kick pieces each fill one equal box. These are collected scoring amounts, not six consecutive extra kicks during a game.",
  },
  {
    id: "compare",
    chapter: "Play with the pieces",
    title: "Which piece is bigger?",
    paragraphs: [
      "Here is our same whole, split in different ways.",
      "A half is bigger than a third. A third is bigger than a sixth.",
      "Our six-box ruler lets us see why: a half covers three boxes, a third covers two, and a sixth covers one.",
    ],
    hint: "Touch a score piece to see how many sixths it covers.",
    description:
      "Three identical six-box strips align a half, a third, and a sixth at a common starting edge. Larger outlines group three boxes as a half and two boxes as a third without changing the common sixth-sized ruler.",
  },
  {
    id: "compose",
    chapter: "Play with the pieces",
    title: "Make your own whole.",
    paragraphs: [
      "The Pups and Cats have a puzzle for you. Can you fill one whole with score pieces?",
      "Try a half. Add a third. What little piece is missing?",
      "Then try your own mix. There is more than one way to make a whole.",
    ],
    hint: "Can you make the same whole a different way?",
    description:
      "An open-ended piece puzzle fills one six-box whole using field-goal, safety, and extra-kick amounts. A half plus a third leaves exactly one sixth. Placed pieces can be removed individually. An oversized choice previews the excess, then leaves the current arrangement intact.",
  },
  {
    id: "beyond",
    chapter: "Play with the pieces",
    title: "A whole… and a little more.",
    paragraphs: [
      "Remember that touchdown and its extra kick? One strip was full. The next had one little box.",
      "That is one whole Goal Unit and one sixth more.",
      "A fraction can come after a whole, too. There is always room for another strip.",
    ],
    hint: "Touch the touchdown and star pieces. Keep the first whole full.",
    description:
      "One touchdown piece and one extra-kick piece fill one complete strip and one of six equal boxes in a second, same-sized strip, showing one and one sixth Goal Units.",
  },
  {
    id: "puzzle-thirds",
    chapter: "Your turn",
    title: "A whole and a third.",
    paragraphs: [
      "Let’s make one whole Goal Unit and one third more.",
      "Pick scores and watch their pieces fill the target.",
      "Too much? Touch a piece you placed to take it away. There are different ways to fit!",
    ],
    hint: "Watch for more than one exact fit.",
    description:
      "A piece puzzle targets one and one third Goal Units: one complete six-part strip and two sixths of another same-sized strip. Touchdown, field-goal, safety, and extra-kick pieces may be mixed freely. Placed pieces are individually removable. An oversized choice previews the excess without changing the accepted arrangement.",
  },
  {
    id: "puzzle-mix",
    chapter: "Your turn",
    title: "A whole and two thirds.",
    paragraphs: [
      "This time, fill one whole and two thirds.",
      "A touchdown fits the first whole. What could fill the rest?",
      "Try another way, too. In this practice puzzle, you may use the little star pieces wherever they fit.",
    ],
    hint: "Can you make this target without a touchdown?",
    description:
      "A freely mixed piece puzzle targets one and two thirds Goal Units. One full strip and four sixths of a second same-sized strip mark the target. Each score piece adds its familiar amount. A patterned excess preview shows an overshoot, while the accepted arrangement remains available for editing.",
  },
  {
    id: "extra-rule",
    chapter: "A new puzzle rule",
    title: "A star needs a partner.",
    paragraphs: [
      "Our pieces could mix freely. Now try a football rule.",
      "An extra kick comes right after a touchdown. Each touchdown can have one star.",
      "Add a touchdown, then its star: one whole and one sixth.",
    ],
    hint: "Try the touchdown, then its star. Their little link keeps them together.",
    description:
      "A practice puzzle offers only touchdown and extra-kick pieces to make one and one sixth Goal Units. A star can be added immediately after a touchdown, at most once for that touchdown. The linked pair remains visible. Removing a touchdown also removes its attached star; removing the star alone leaves its touchdown.",
  },
  {
    id: "score-hunt",
    chapter: "The big score hunt",
    title: "Seven ways. Two wholes.",
    paragraphs: [
      "Can you find all seven ways to make two whole Goal Units?",
      "Keep the touchdown-and-star rule. A new mix earns a place in your collection.",
      "The same pieces in a different order are still the same way.",
    ],
    hint: "Make two wholes. A new mix jumps into the next space all by itself.",
    description:
      "The final optional puzzle collects seven distinct combinations worth two whole Goal Units. Extra-kick stars must follow and belong to individual touchdowns. An exact new solution automatically fills the next collection space and celebrates. Reordered copies identify and highlight their existing card rather than counting twice. Saved cards survive edits, retries, and page revisits during this browser session.",
  },
  {
    id: "points",
    chapter: "A peek at regular scoring",
    title: "Same scores. A new name.",
    paragraphs: [
      "Real football scoreboards count points. Now we can peek at those!",
      "Each little box counts as one point. Our whole Goal Unit has six boxes, so a touchdown is six points.",
      "The scores haven’t changed. We’re counting them a different way.",
    ],
    hint: "Touch each score piece to see its Goal Units and its points.",
    description:
      "A final conversion table pairs the same score icons and six-box models with regular points: touchdown, one Goal Unit, six points; field goal, one half, three points; safety, one third, two points; extra kick, one sixth, one point.",
  },
  {
    id: "ending",
    chapter: "One last cheer",
    title: "You found the whole story.",
    paragraphs: [
      "Two halves. Three thirds. Six sixths. Different pieces, all making the same whole.",
      "The Pups wag. The Cats purr. Give yourself a cheer!",
      "Want another look? Those fans might still be hiding something…",
    ],
    hint: "Explore the score pieces, revisit the fans, or open the book again.",
    description:
      "The Pups and Cats celebrate together. The four score pieces recap a whole, half, third, and sixth, with links to explore the fans and read again.",
  },
  {
    id: "challenge",
    chapter: "A new game every time",
    title: "Roll a Goal!",
    paragraphs: [
      "The dice picked a brand-new target. Can your score pieces fill it exactly?",
      "Every target is measured in sixths. Find each different recipe, and it will hop into your collection.",
      "Roll again whenever you want a new target. The dice choose from nine sixths up to eighteen sixths—big enough to be surprising, small enough to finish.",
    ],
    hint: "Touch the dice at any time for a different target.",
    description:
      "A replayable Goal Unit piece hunt chooses a random target from nine to eighteen sixths. Its six-box strips scale to the target and show the exact number of different legal scoring combinations. A die rerolls and clears the current collection.",
  },
];
