import { xdToJSON } from "./xdToJSON"

it("Smallest, legal but totally illogical example", () => {
  const xd = `
## Metadata
## Notes
## Grid
## Clues
`

  xdToJSON(xd, false)
})

describe("meta", () => {
  it("grabs the details from the meta", () => {
    const xd = `
## Metadata
Rebus: 1=M&F 2=L&T 3=M|F
Title: Alpha-Bits
Author: Drew Hodson
Copyright: © 2021
Description: N/A
Design: O={ background: circle }
SomethingWithColon: here's an example: of something

## Notes
## Grid
## Clues
`

    const { meta } = xdToJSON(xd, false)
    expect(meta).toMatchInlineSnapshot(`
{
  "author": "Drew Hodson",
  "copyright": "© 2021",
  "date": "Not set",
  "description": "N/A",
  "design": "O={ background: circle }",
  "editor": "Not set",
  "rebus": "1=M&F 2=L&T 3=M|F",
  "somethingwithcolon": "here's an example: of something",
  "title": "Alpha-Bits",
}
`)
  })
})

describe("meta", () => {
  it("grabs the details from the meta", () => {
    const xd = `
## Metadata
Rebus: 1=M&F 2=L&T 3=M|F
Title: Alpha-Bits
Author: Drew Hodson
Copyright: © 2021
Description: N/A
Design: O={ background: circle }
SomethingWithColon: here's an example: of something

## Notes
## Grid
## Clues
`

    const { meta } = xdToJSON(xd, false)
    expect(meta).toMatchInlineSnapshot(`
{
  "author": "Drew Hodson",
  "copyright": "© 2021",
  "date": "Not set",
  "description": "N/A",
  "design": "O={ background: circle }",
  "editor": "Not set",
  "rebus": "1=M&F 2=L&T 3=M|F",
  "somethingwithcolon": "here's an example: of something",
  "title": "Alpha-Bits",
}
`)
  })
})

describe("metapuzzle", () => {
  it("is a section the parser doesn't know, a meta goes in the metadata", () => {
    const xd = `
## Metadata

Meta: How are the words sorted?
Meta-Answer: In reverse, alphabetically

## Notes
## Grid
## Clues
## Metapuzzle

Hello world, multiline
sure thing. This is legal in markdown,

> The answer
  `

    const json = xdToJSON(xd, false)
    expect(json).not.toHaveProperty("metapuzzle")
    expect(json.meta).toMatchObject({ meta: "How are the words sorted?", "meta-answer": "In reverse, alphabetically" })
    expect(json.unknownSections).toEqual({
      metapuzzle: { title: "Metapuzzle", content: "Hello world, multiline\nsure thing. This is legal in markdown,\n\n> The answer" },
    })
  })
})

describe("start", () => {
  it("can handle the start", () => {
    const xd = `
## Metadata
## Notes
## Grid
## Clues
## Start

GO..##FOR#IT...
 ....#...#.....
WIN..#...#.....
####....#...###
H...#.....#....
I......#...#...
......#........
##...#...#...##
........#......
...#...#.......
....#.....#....
###...#....####
.....#...#.....
.....#...#.....
.....#...##....

  `

    const { start } = xdToJSON(xd, false)
    expect(start).toMatchInlineSnapshot(`
[
  [
    "G",
    "O",
    ,
    ,
    ,
    ,
    "F",
    "O",
    "R",
    ,
    "I",
    "T",
  ],
  [],
  [
    "W",
    "I",
    "N",
  ],
  [],
  [
    "H",
  ],
  [
    "I",
  ],
  [],
  [],
  [],
  [],
  [],
  [],
  [],
  [],
  [],
]
`)
  })
})

describe("clues", () => {
  it("Sets clues up", () => {
    const xd = `
Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16


BULB
OK#O
L##O
DESK


A1. Gardener's concern. ~ BULB
A4. A reasonable statement. ~ OK
A5. The office centerpiece. ~ DESK

D1. To _ly go. ~ BOLD
D2. Bigger than britain. ~ UK
D3. A conscious tree. ~ BOOK
`

    const { clues } = xdToJSON(xd)
    expect(clues).toMatchInlineSnapshot(`
      {
        "across": [
          {
            "answer": "BULB",
            "answers": [
              {
                "answer": "BULB",
              },
            ],
            "body": "Gardener's concern.",
            "direction": "across",
            "display": [
              [
                "text",
                "Gardener's concern.",
              ],
            ],
            "metadata": undefined,
            "number": 1,
            "plain": "Gardener's concern.",
            "position": {
              "col": 0,
              "index": 0,
            },
            "tiles": [
              {
                "letter": "B",
                "type": "letter",
              },
              {
                "letter": "U",
                "type": "letter",
              },
              {
                "letter": "L",
                "type": "letter",
              },
              {
                "letter": "B",
                "type": "letter",
              },
            ],
          },
          {
            "answer": "OK",
            "answers": [
              {
                "answer": "OK",
              },
            ],
            "body": "A reasonable statement.",
            "direction": "across",
            "display": [
              [
                "text",
                "A reasonable statement.",
              ],
            ],
            "metadata": undefined,
            "number": 4,
            "plain": "A reasonable statement.",
            "position": {
              "col": 0,
              "index": 1,
            },
            "tiles": [
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "K",
                "type": "letter",
              },
            ],
          },
          {
            "answer": "DESK",
            "answers": [
              {
                "answer": "DESK",
              },
            ],
            "body": "The office centerpiece.",
            "direction": "across",
            "display": [
              [
                "text",
                "The office centerpiece.",
              ],
            ],
            "metadata": undefined,
            "number": 5,
            "plain": "The office centerpiece.",
            "position": {
              "col": 0,
              "index": 3,
            },
            "tiles": [
              {
                "letter": "D",
                "type": "letter",
              },
              {
                "letter": "E",
                "type": "letter",
              },
              {
                "letter": "S",
                "type": "letter",
              },
              {
                "letter": "K",
                "type": "letter",
              },
            ],
          },
        ],
        "down": [
          {
            "answer": "BOLD",
            "answers": [
              {
                "answer": "BOLD",
              },
            ],
            "body": "To _ly go.",
            "direction": "down",
            "display": [
              [
                "text",
                "To _ly go.",
              ],
            ],
            "metadata": undefined,
            "number": 1,
            "plain": "To _ly go.",
            "position": {
              "col": 0,
              "index": 0,
            },
            "tiles": [
              {
                "letter": "B",
                "type": "letter",
              },
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "L",
                "type": "letter",
              },
              {
                "letter": "D",
                "type": "letter",
              },
            ],
          },
          {
            "answer": "UK",
            "answers": [
              {
                "answer": "UK",
              },
            ],
            "body": "Bigger than britain.",
            "direction": "down",
            "display": [
              [
                "text",
                "Bigger than britain.",
              ],
            ],
            "metadata": undefined,
            "number": 2,
            "plain": "Bigger than britain.",
            "position": {
              "col": 1,
              "index": 0,
            },
            "tiles": [
              {
                "letter": "U",
                "type": "letter",
              },
              {
                "letter": "K",
                "type": "letter",
              },
            ],
          },
          {
            "answer": "BOOK",
            "answers": [
              {
                "answer": "BOOK",
              },
            ],
            "body": "A conscious tree.",
            "direction": "down",
            "display": [
              [
                "text",
                "A conscious tree.",
              ],
            ],
            "metadata": undefined,
            "number": 3,
            "plain": "A conscious tree.",
            "position": {
              "col": 3,
              "index": 0,
            },
            "tiles": [
              {
                "letter": "B",
                "type": "letter",
              },
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "K",
                "type": "letter",
              },
            ],
          },
        ],
      }
    `)
  })

  it("handles whitespace lines in the clues ", () => {
    const xd = `## Meta

Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16


## Grid

BULB
OK#O
L##O
DESK


## Clues

A1. Gardener's concern. ~ BULB
A1 ^Hint: Turned on with a flick.

A4. A reasonable statement. ~ OK
A4 ^Hint: All __.

A5. The office centerpiece. ~ DESK
A5 ^Hint: Fried.

D1. To _ly go. ~ BOLD
D1 ^Hint: When you want to make some text stronger.

D2. Bigger than britain. ~ UK
D2 ^Hint: A union which left europe.

D3. A conscious tree. ~ BOOK
D3 ^Hint: Registering with a restaurant.
`

    const { clues } = xdToJSON(xd)
    const allClues = [...clues.across, ...clues.down]

    expect(allClues.map((c) => ({ clue: c.body, hint: c.metadata?.hint }))).toMatchInlineSnapshot(`
[
  {
    "clue": "Gardener's concern.",
    "hint": "Turned on with a flick.",
  },
  {
    "clue": "A reasonable statement.",
    "hint": "All __.",
  },
  {
    "clue": "The office centerpiece.",
    "hint": "Fried.",
  },
  {
    "clue": "To _ly go.",
    "hint": "When you want to make some text stronger.",
  },
  {
    "clue": "Bigger than britain.",
    "hint": "A union which left europe.",
  },
  {
    "clue": "A conscious tree.",
    "hint": "Registering with a restaurant.",
  },
]
`)
  })

  it("reads more than one clue for a slot as separate clues, which is how xd v4 lists a clue per fill", () => {
    const xd = `## Metadata

Title: Two clues

## Grid

SAT
...

## Clues

A1. Took a chair ~ SAT
A1 ^Hint: Not standing
A1. Had dinner ~ EAT
A1 ^Hint: Not hungry
`

    for (const strict of [false, true]) {
      const { clues, report } = xdToJSON(xd, strict)
      expect(report.errors).toEqual([])
      expect(report.warnings).toEqual([])

      // Each clue keeps its own metadata, which belongs to the closest clue above it with that reference
      expect(clues.across.map((c) => [c.number, c.body, c.answer, c.metadata?.hint])).toEqual([
        [1, "Took a chair", "SAT", "Not standing"],
        [1, "Had dinner", "EAT", "Not hungry"],
      ])
      expect(clues.across[1].tiles).toEqual(clues.across[0].tiles)
      expect(clues.across[1].position).toEqual(clues.across[0].position)
    }
  })

  it("parses splitCharacter correctly", () => {
    const xd = `
Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16
SplitCharacter: |

## Grid

OKGO
H##B
O##J
H##E
O##C
H##T

## Clues

A1. Band with two words. ~ OK|GO

D1. Reverse santa. ~ OH|OH|OH
D2. A thing. ~ OBJECT
`

    const { clues } = xdToJSON(xd, false, true)
    expect(clues).toMatchInlineSnapshot(`
      {
        "across": [
          {
            "answer": "OK|GO",
            "answers": [
              {
                "answer": "OK|GO",
              },
            ],
            "body": "Band with two words.",
            "direction": "across",
            "display": [
              [
                "text",
                "Band with two words.",
              ],
            ],
            "metadata": {
              "answer:unprocessed": "OK|GO",
              "answers:unprocessed": "OK|GO",
              "body:line": "18",
            },
            "number": 1,
            "plain": "Band with two words.",
            "position": {
              "col": 0,
              "index": 0,
            },
            "tiles": [
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "K",
                "type": "letter",
              },
              {
                "letter": "G",
                "type": "letter",
              },
              {
                "letter": "O",
                "type": "letter",
              },
            ],
          },
        ],
        "down": [
          {
            "answer": "OH|OH|OH",
            "answers": [
              {
                "answer": "OH|OH|OH",
              },
            ],
            "body": "Reverse santa.",
            "direction": "down",
            "display": [
              [
                "text",
                "Reverse santa.",
              ],
            ],
            "metadata": {
              "answer:unprocessed": "OH|OH|OH",
              "answers:unprocessed": "OH|OH|OH",
              "body:line": "20",
            },
            "number": 1,
            "plain": "Reverse santa.",
            "position": {
              "col": 0,
              "index": 0,
            },
            "tiles": [
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "H",
                "type": "letter",
              },
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "H",
                "type": "letter",
              },
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "H",
                "type": "letter",
              },
            ],
          },
          {
            "answer": "OBJECT",
            "answers": [
              {
                "answer": "OBJECT",
              },
            ],
            "body": "A thing.",
            "direction": "down",
            "display": [
              [
                "text",
                "A thing.",
              ],
            ],
            "metadata": {
              "answer:unprocessed": "OBJECT",
              "answers:unprocessed": "OBJECT",
              "body:line": "21",
            },
            "number": 2,
            "plain": "A thing.",
            "position": {
              "col": 3,
              "index": 0,
            },
            "tiles": [
              {
                "letter": "O",
                "type": "letter",
              },
              {
                "letter": "B",
                "type": "letter",
              },
              {
                "letter": "J",
                "type": "letter",
              },
              {
                "letter": "E",
                "type": "letter",
              },
              {
                "letter": "C",
                "type": "letter",
              },
              {
                "letter": "T",
                "type": "letter",
              },
            ],
          },
        ],
      }
    `)
  })
})

describe("comments", () => {
  it("are not supported, a comment line is read like any other line", () => {
    const original = `Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16


BULB
OK#O
L##O
DESK


A1. Gardener's concern. ~ BULB
A4. A reasonable statement. ~ OK
A5. The office centerpiece. ~ DESK

D1. To _ly go. ~ BOLD
D2. Bigger than britain. ~ UK
D3. A conscious tree. ~ BOOK`

    const comments = `Title: Square
Author: Orta
Editor: Orta Therox
Date: 2021-03-16


<!-- A comment -->
BULB
OK#O
L##O
DESK


A1. Gardener's concern. ~ BULB
A4. A reasonable statement. ~ OK
A5. The office centerpiece. ~ DESK

<!-- A multiline comment
A1. Gardener's concern. ~ BULB
A4. A reasonable statement. ~ OK
A5. The office centerpiece. ~ DESK
-->
D1. To _ly go. ~ BOLD
D2. Bigger than britain. ~ UK
D3. A conscious tree. ~ BOOK
`

    // A comment line is just a line, so in the clues it is an error
    expect(xdToJSON(comments).report.errors.map((e) => e.message)).toContain(
      "This line isn't a clue, which is '[reference]. [clue] ~ [answer]' like 'A1. Big name in bricks? ~ LEGO', or a clue's metadata, '[reference] ^[key]: [value]'",
    )

  })
})

it("notes are a NOOP", () => {
  const xd = `
## Metadata
## Notes
Asdasdfasfdsgdsg
df
gfdgdfgdfg

67568756yd
fgdfgd
f
## Grid
## Clues`

  expect(xdToJSON(xd, false).notes).toContain("67568756yd")
})

it("handles splits and substitutions correctly in rebuses", () => {
  const xd = `## Metadata

title: Rebus split test
author: Penelope Rudow
date: Not set
editor: Not set
copyright: © 2021
description: N/A
rebus: 0=AB
splitcharacter: |

## Grid

0CD.ABC

## Clues

A1. Example ~ ABCD // A|B|CD
A2. Alphabet ~ ABC // A|B|C
`

  const json = xdToJSON(xd)
  expect(json.clues.across[0].splits).toEqual([0])
  expect(json.clues.across[1].splits).toEqual([0, 1])
})

describe("unknownSections", () => {
  it("captures unknown sections and their content", () => {
    const xd = `## Metadata
Title: Test Puzzle
Author: Test Author

## Custom Section
This is some custom content
with multiple lines.

## Another Section!
More content here.
Even more content.

## Grid
## Clues
`

    const json = xdToJSON(xd)
    expect(json.unknownSections).toMatchInlineSnapshot(`
{
  "another-section": {
    "content": "More content here.
Even more content.",
    "title": "Another Section!",
  },
  "custom-section": {
    "content": "This is some custom content
with multiple lines.",
    "title": "Custom Section",
  },
}
`)
  })

  it("handles empty unknown sections", () => {
    const xd = `## Metadata
Title: Test Puzzle

## Empty Section

## Grid
## Clues
`

    const json = xdToJSON(xd)
    expect(json.unknownSections).toMatchInlineSnapshot(`
{
  "empty-section": {
    "content": "",
    "title": "Empty Section",
  },
}
`)
  })

  it("does not include leading newlines in unknown section content", () => {
    const xd = `## Metadata
Title: Test Puzzle

## Grid

## Clues

## Custom Section

Line one
Line two
`

    const json = xdToJSON(xd)
    expect(json.unknownSections["custom-section"].content).toBe("Line one\nLine two")
  })
})
