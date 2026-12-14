import { xdToJSON } from "./xdToJSON"

describe("errors", () => {
  it("blanks give errors", () => {
    expect(throwsWithError("")).toMatchInlineSnapshot(`
      [
        {
          "code": "empty-file",
          "length": -1,
          "message": "xd is an empty file",
          "position": {
            "col": 0,
            "index": 0,
          },
          "type": "syntax",
        },
      ]
    `)
  })

  it("headers with indentation get a specific error", () => {
    const xd = `
  ## Meta
asda asdasda
  `

    expect(throwsWithError(xd)).toMatchInlineSnapshot(`
      [
        {
          "code": "indented-header",
          "length": -1,
          "message": "This header has spaces before it, this is likely an accidental indentation",
          "position": {
            "col": 0,
            "index": 1,
          },
          "type": "syntax",
        },
        {
          "code": "missing-sections",
          "length": -1,
          "message": "This crossword has missing sections: 'Grid, Clues & Metadata' - saw no section",
          "position": {
            "col": 0,
            "index": 4,
          },
          "type": "syntax",
        },
      ]
    `)
  })

  it("meta needs the colon", () => {
    const xd = `
## Metadata
asda asdasda
  `

    expect(throwsWithError(xd)).toMatchInlineSnapshot(`
      [
        {
          "code": "metadata-missing-colon",
          "length": -1,
          "message": "Could not find a ':' separating the meta item's name from its value",
          "position": {
            "col": 0,
            "index": 2,
          },
          "type": "syntax",
        },
        {
          "code": "missing-sections",
          "length": -1,
          "message": "This crossword has missing sections: 'Grid & Clues' - saw Metadata",
          "position": {
            "col": 0,
            "index": 4,
          },
          "type": "syntax",
        },
      ]
    `)
  })

  it("Throws when you have an unknown subheading", () => {
    const xd = `
## Metadata
## Orta's extension
## Notes
## Grid
## Clues
  `

    expect(throwsWithError(xd, true)).toMatchInlineSnapshot(`
      [
        {
          "code": "empty-grid",
          "length": -1,
          "message": "This crossword does not have a working grid",
          "position": {
            "col": 0,
            "index": 4,
          },
          "type": "syntax",
        },
      ]
    `)
  })

  it("handles bad meta", () => {
    const xd = `
## Metadata

this line needs a colon`

    expect(throwsWithError(xd)).toMatchInlineSnapshot(`
      [
        {
          "code": "metadata-missing-colon",
          "length": -1,
          "message": "Could not find a ':' separating the meta item's name from its value",
          "position": {
            "col": 0,
            "index": 3,
          },
          "type": "syntax",
        },
        {
          "code": "missing-sections",
          "length": -1,
          "message": "This crossword has missing sections: 'Grid & Clues' - saw Metadata",
          "position": {
            "col": 0,
            "index": 4,
          },
          "type": "syntax",
        },
      ]
    `)
  })
})

it("checks that the grid is set up", () => {
  const xd = `
## Metadata
## Grid
## Clues
`

  expect(throwsWithError(xd)).toMatchInlineSnapshot(`
    [
      {
        "code": "empty-grid",
        "length": -1,
        "message": "This crossword does not have a working grid",
        "position": {
          "col": 0,
          "index": 2,
        },
        "type": "syntax",
      },
    ]
  `)
})

it("checks that all the sections are there", () => {
  const xd = `
## Metadata
## Grid
`

  expect(throwsWithError(xd)).toMatchInlineSnapshot(`
    [
      {
        "code": "missing-sections",
        "length": -1,
        "message": "This crossword has missing sections: 'Clues' - saw Metadata & Grid",
        "position": {
          "col": 0,
          "index": 4,
        },
        "type": "syntax",
      },
      {
        "code": "empty-grid",
        "length": -1,
        "message": "This crossword does not have a working grid",
        "position": {
          "col": 0,
          "index": 2,
        },
        "type": "syntax",
      },
    ]
  `)
})

it("checks that all the sections are there", () => {
  const xd = `
## Metadata
## Grid
## Clues

a2. asda
`

  expect(throwsWithError(xd)).toMatchInlineSnapshot(`
    [
      {
        "code": "clue-not-in-grid",
        "length": 2,
        "message": "There's no square numbered 2 in the grid, so the clue 'A2.' has no entry",
        "position": {
          "col": 0,
          "index": 5,
        },
        "type": "syntax",
      },
      {
        "code": "empty-grid",
        "length": -1,
        "message": "This crossword does not have a working grid",
        "position": {
          "col": 0,
          "index": 2,
        },
        "type": "syntax",
      },
    ]
  `)
})

const throwsWithError = (xd: string, strict = true) => xdToJSON(xd, strict).report.errors
