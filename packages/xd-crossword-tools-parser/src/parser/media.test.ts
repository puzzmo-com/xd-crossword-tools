import { readFileSync } from "fs"
import { join } from "path"
import { describe, it, expect } from "vitest"
import { designImageURI } from "./media"
import { xdToJSON } from "./xdToJSON"
import { parseXDown, serializeXDown, xdownToPlainText } from "./xdown"

const xd = readFileSync(join(__dirname, "../../../xd-crossword-tools/tests/v4/media.xd"), "utf8")
const errors = (changed: string, strict = false) => {
  expect(changed).not.toEqual(xd)
  return xdToJSON(changed, strict).report.errors.map((e) => [changed.split("\n")[e.position.index], e.message])
}

describe("the Media section", () => {
  it("reads each item, with the value running to the end of the line", () => {
    const json = xdToJSON(xd, true)
    expect(json.report.errors).toEqual([])
    expect(json.unknownSections).toEqual({})
    expect(json.media).toEqual({
      bat: "https://example.com/bat.png?size=1;format=png",
      poem: "data:audio/mpeg;base64,SUQzBAAAAAAA",
      wave: "https://example.com/wave.png",
      "petal-2": "data:image/png;base64,iVBORw0KGgo=",
      not_used: "https://example.com/unused.png",
    })
  })

  it("gives images and clips their URI in clues, hints and metadata", () => {
    const json = xdToJSON(xd)
    const [a1, a4, a5] = json.clues.across
    expect(a1.display[1]).toEqual(["img", json.media!.bat, "A small winged mammal", true, "20", "", "bat"])
    expect(a4.display[1]).toEqual([
      "clip",
      "{/Listen/} closely",
      json.media!.poem,
      "audio",
      [
        ["italics", "Listen", [["text", "Listen"]]],
        ["text", " closely"],
      ],
      "poem",
    ])
    expect(a5.display[1]).toEqual(["clip", "", "https://example.com/wedding.mp4", "video", [["text", ""]]])
    expect(json.clues.down[0].metadata!["hint:display"]![1]).toEqual(["img", json.media!.wave, "the sea", false, "", "", "wave"])
    expect(json.metaDisplay.title[1]).toEqual(["img", json.media!.wave, "a wave", false, "", "", "wave"])
    expect([a4.plain, a5.plain]).toEqual(["Name this kind of poem: Listen closely", "What they just did: [video]"])
  })

  it("finds a design's image from a ref or a url", () => {
    const { design, media } = xdToJSON(xd)
    expect(designImageURI(design!.styles.P["background-image"], media)).toBe("data:image/png;base64,iVBORw0KGgo=")
    expect(designImageURI("url('https://example.com/petal.png')", media)).toBe("https://example.com/petal.png")
    expect(designImageURI("ref(constructor)", media)).toBeUndefined()
  })

  it("reads keys in any case", () => {
    const json = xdToJSON(
      xd.replace("bat: https", "BAT: https").replace("ref: wave", "ref: Wave").replace("ref(petal-2)", "ref(Petal-2)"),
      true,
    )
    expect(json.report.errors).toEqual([])
    expect(json.clues.across[0].display[1][1]).toBe(json.media!.bat)
  })

  it("errors on a ref which isn't in the section, where it's used", () => {
    expect(errors(xd.replace(/^(bat|wave|petal-2): .*\n/gm, ""))).toEqual([
      ["title: Media {!a wave | ref: wave!}", "'ref: wave' isn't in the Media section"],
      [expect.stringContaining("A1. Pictured"), "'ref: bat' isn't in the Media section"],
      ["The bat again: {!A small winged mammal | ref: bat!}", "'ref: bat' isn't in the Media section"],
      [
        expect.stringContaining("P { background-image: ref(petal-2)"),
        "The 'P' style's 'background-image: ref(petal-2)' isn't in the Media section",
      ],
      [expect.stringContaining("D1. Ship's front"), "'ref: wave' isn't in the Media section"],
    ])
  })

  it("checks a design's foreground-image ref too", () => {
    const changed = xd.replace("P { background-image: ref(petal-2);", "P { foreground-image: ref(petal-3); background-image: ref(petal-2);")
    expect(errors(changed)).toEqual([
      [
        expect.stringContaining("P { foreground-image: ref(petal-3)"),
        "The 'P' style's 'foreground-image: ref(petal-3)' isn't in the Media section",
      ],
    ])
  })

  it("gets the URI from a url() with an escaped quote", () => {
    expect(designImageURI(String.raw`url('https://example.com/it\'s.png')`)).toBe("https://example.com/it's.png")
    expect(designImageURI(String.raw`url("https://example.com/\"a\\b\".png")`)).toBe(String.raw`https://example.com/"a\b".png`)
  })

  it("errors on lines it can't read, and repeated keys", () => {
    const changed = xd + "no value:\nnothing\nbad key: https://example.com\nBat: https://example.com/other.png\n"
    expect(errors(changed).map(([line]) => line)).toEqual([
      "no value:",
      "nothing",
      "bad key: https://example.com",
      "Bat: https://example.com/other.png",
    ])
    expect(xdToJSON(changed).media).toEqual(xdToJSON(xd).media)
  })

  it("reads a section which isn't last, with a warning in strict mode", () => {
    const changed = xd + "\n## Credits\n\nThanks\n"
    expect(xdToJSON(changed).report).toEqual({ success: true, errors: [], warnings: [] })
    const { success, warnings } = xdToJSON(changed, true).report
    expect(success).toBe(true)
    expect(warnings.map((w) => [w.code, changed.split("\n")[w.position.index], w.message])).toEqual([
      ["media-not-last", "## Media", "The Media section should be the last section in the file"],
    ])
    expect(xdToJSON(changed).media).toEqual(xdToJSON(xd).media)
  })

  it("leaves a section which only starts with 'Media' alone", () => {
    const json = xdToJSON(xd.replace("## Notes", "## Media Credits\n\nPhoto: Orta\n\n## Notes"), true)
    expect(json.report.errors).toEqual([])
    expect(json.unknownSections["media-credits"].content).toBe("Photo: Orta")
  })
})

describe("clips and refs in xdown", () => {
  const media = { tune: "https://example.com/tune.mp3" }
  const parse = (str: string) => {
    const messages: string[] = []
    return { components: parseXDown(str, { media, onError: (m) => messages.push(m) }), messages }
  }

  it.each([
    "{%Listen | ref: tune; type: audio%}",
    "{%{*Watch*} 100{\\%}\\} | src: https://example.com/a.mp4; type: video%}",
    "{!alt | ref: tune!}",
    "{!alt | ref: tune; height: 10; display: block!}",
  ])("writes back %s", (str) => {
    const { components, messages } = parse(str)
    expect(messages).toEqual([])
    expect(serializeXDown(components)).toBe(str)
  })

  it("shows a clip without a type as it was written", () => {
    const { components, messages } = parse("{%Listen | ref: tune%}")
    expect(xdownToPlainText(components)).toBe("{%Listen | ref: tune%}")
    expect(messages).toEqual(["The clip '{%Listen%}' needs to say whether it's a sound or a video, with 'type: audio' or 'type: video'"])
  })

  it("errors on a clip without a source, and uses the src when there's a ref too", () => {
    expect(parse("{%Listen | type: audio%}").messages).toEqual(["The clip '{%Listen%}' needs a 'src' or a 'ref'"])
    const both = parse("{!alt | src: a.png; ref: tune!}")
    expect(both.components).toEqual([["img", "a.png", "alt", false]])
    expect(both.messages).toHaveLength(1)
  })
})
