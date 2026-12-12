# The game's words

Rules for every line a player reads in Leaf: cards, tips, signs, buttons, sheets and what a character says. Patch notes keep their own voice (`apps/town/notes/README.md`) and follow these rules too.

## The test

Before a line ships, ask what the player would do differently for having read it. If the answer is nothing, cut the line.

## Say what it is and stop

- A label names the thing. A value gives the number. Most of a card needs nothing else.
- No sentence after a label. "Your trap. Everyone sees it on the road." is "Your trap".
- No backstory. "You were here before the country opened." tells a founder what they already know. Say what the card is: "Thank you for testing Leaf."
- No reassurance: "everyone sees it", "that's for good", "nothing is lost". Say a thing is safe only at the moment a player would otherwise fear losing it.
- No line that repeats what the title, the picture or the button already says.
- No sentence about who a player is: "A founder: here before the country opened." A status is a title beside a name.

## Rows before sentences

- Three or more facts are rows: a small label, a value, and the thing's picture where it has one. Not a paragraph.
- A sentence stays when it tells the player what to do next and no button does it for them: "Send it by cart from a loading dock."
- Numbers are digits with their unit: "up to 501 Coins".

## Flavour

- A joke, a creature's line or a piece of lore may stay where it is the point: a side order's blurb, a thing's description, what a character says when nothing is being asked.
- It never stands where an instruction or a value belongs. A commission's ask is a row ("Bring" 12 planks); the giver's line is beside it, not wrapped round it.
- Text with no speaker carries no quip: a card, a row, a button, a refusal. A character who is speaking (the tour, Fika's answers) may add an aside after the instruction, as its own sentence: "The News tab says what changed in town. I read it for the gossip." The instruction comes first and is whole without it.
- The test above is for lines that tell or ask. For flavour the test is whether the line is worth reading twice.
- A quip stays when only this speaker or place could say it: "I nap on the stock." A stock tag that could follow any sentence goes: "Mostly.", "Mind the gold.", "It means well.", "checked twice", "Meow.". One aside an answer at most.

## How a line is written

- One idea a sentence, 25 words at most.
- No two clipped fragments in a row. "Bare land. Half price." is one phrase: "Half price for bare land".
- No list of three made for rhythm, no "not X, but Y", no long dash or a hyphen standing in for one.
- One name for each thing, repeated: a plot is a plot on every card.
- Plain words. No hype, no figure of speech where a literal phrase exists.
- A character may have a voice. Its instructions still follow these rules.

## From our own cards

| Before                                                                                                                            | After                                                   |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| You were here before the country opened.                                                                                          | Thank you for testing Leaf.                             |
| Over your gate. Everyone sees it.                                                                                                 | Gate banner                                             |
| Your trap. Everyone sees it on the road.                                                                                          | Your trap                                               |
| For your next plot.                                                                                                               | 1,000 Coins                                             |
| A founder: here before the country opened.                                                                                        | A title beside the name                                 |
| Order 1 wants 1,670 glass, 110 engines and 60 banner poles. So far: 836 of 1,670 glass, 56 of 110 engines, 29 of 60 banner poles. | A row for each good: its picture, its name, 836 / 1,670 |

## What holds these rules

- `words.test.ts` fails on a banned phrase in a line a player reads.
- A pull request that adds or changes a line a player reads lists the lines under "Words" in its body, so each is read before it merges.
