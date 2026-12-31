import React from "react"

const SPEC_URL = "https://github.com/century-arcade/xdformat/blob/master/doc/xd-format-v4.md"

export const XDSpec = () => {
  return (
    <div className="xd-format-docs">
      <div className="docs-header">
        <a href={SPEC_URL} target="_blank" rel="noopener noreferrer" className="source-link">
          View on GitHub →
        </a>
      </div>

      <h1>.xd futureproof crossword format 4.0</h1>

      <p>
        .xd is a corpus-oriented format, modeled after the simplicity and intuitiveness of the markdown format. It supports 99.99% of
        published crosswords, and is intended to be convenient for bulk analysis of crosswords by both humans and machines, from the present
        and into the future.
      </p>

      <p>
        This site follows xd v4. Older files are read by the v4 rules, and pre-v4 syntax shows up as warnings: use the <strong>Migrate to v4</strong>{" "}
        button above the editor (or <code>migrateXDToV4(xd)</code> from <code>xd-crossword-tools</code> or <code>xd-crossword-migrator</code>) to rewrite a file into v4 syntax.
        The migration adds section headings, converts legacy xdown links/images/colors to the attribute form, drops the{" "}
        <code>&lt;style&gt;</code> wrapper from designs, moves v3 <code>Special:</code> cells into a Design section, and escapes{" "}
        <code> ~ </code> inside clue bodies. In the <code>Rebus</code> field, repeated keys (<code>1=O 1=A</code>) become options (
        <code>1=O|A</code>) and <code>,</code> separated rules are split up, and Puzzmo's <code>*</code> squares with{" "}
        <code>^alt</code> answers get rebus keys. v3 <code>/</code> rebus values are left untouched.
      </p>

      <h2>Tools</h2>

      <ul>
        <li>
          The{" "}
          <a href="https://github.com/century-arcade/xdformat" target="_blank" rel="noopener noreferrer">
            <code>xdformat</code>
          </a>{" "}
          Python package has the reference parser and serializer, and converters from Across-Lite .puz (<code>puz2xd</code>) and .ipuz (
          <code>ipuz2xd</code>).
        </li>
        <li>
          The full download/convert/analyze pipeline, including the <code>xdlint.py</code> validator, lives at{" "}
          <a href="https://github.com/century-arcade/xd" target="_blank" rel="noopener noreferrer">
            century-arcade/xd
          </a>
          .
        </li>
        <li>
          <code>xd-crossword-tools</code> (this site) parses xd into JSON, and converts between xd and .puz, .jpz, .ipuz, UClick XML and
          Amuse JSON.
        </li>
      </ul>

      <h2>Full Example</h2>

      <p>
        This is the oldest rebus crossword from the New York Times (found by <code>grep -r Rebus crosswords/nytimes | sort</code>),
        available thanks to the huge effort of the{" "}
        <a href="http://www.preshortzianpuzzleproject.com/" target="_blank" rel="noopener noreferrer">
          Pre-Shortzian Puzzle Project
        </a>
        :
      </p>

      <pre className="code-example">
        {`## Metadata

Title: New York Times, Saturday, January 1, 1955
Author: Anthony Morse
Editor: Margaret Farrar
Rebus: 1=HEART 2=DIAMOND 3=SPADE 4=CLUB
Date: 1955-01-01

## Grid

1ACHE#ADAM#2LIL
BLUER#GULL#MATA
EATIN#APEX#ICER
ATAR#TILE#SNEAK
TEN#MANI#ITE###
##DRUB#CANASTAS
FADED#BAGGY#OIL
ONES#KATES#TUNA
ETA#JOKER#JORUM
SILLABUB#SOON##
###ACE#RUIN#ARK
3WORK#JINX#4MAN
BIRD#WADS#SCENE
ISLE#EDGE#PANEL
DEER#BEET#ARTEL

## Clues

A1. Sadness. ~ HEARTACHE
A6. Progenitor. ~ ADAM
A10. Mae West stand-by. ~ DIAMONDLIL
[...]

D1. Vital throb. ~ HEARTBEAT
D2. Having wings. ~ ALATE
D3. Start the card game. ~ CUTANDDEAL
[...]`}
      </pre>

      <h2>Format specification</h2>

      <p>The .xd format is a simple UTF-8 text file, and can often be 7-bit ASCII clean.</p>

      <p>
        A file is divided into sections. A section should start with a <code>## [Section Name]</code> heading, which declares the lines after
        it as that section. Headings are case-insensitive, and a section whose heading is not <code>"metadata"</code>, <code>"grid"</code>,{" "}
        <code>"clues"</code> or <code>"design"</code> is ignored (Puzzmo adds a few more, see below). Order is unimportant.
      </p>

      <h3>Implicit sections</h3>

      <p>
        Headings are not required. In a file with no headings at all, sections are delineated by two or more blank lines (3 consecutive
        newlines) and are read in a fixed order: metadata, grid, clues, and then notes for anything following. A design section has no place
        in that order, so a file using one needs headings. New files should use headings.
      </p>

      <details className="example-details">
        <summary>The full example above, written without headings.</summary>
        <div className="example-block">
          <pre>
            {`Title: New York Times, Saturday, January 1, 1955
Author: Anthony Morse
Editor: Margaret Farrar
Rebus: 1=HEART 2=DIAMOND 3=SPADE 4=CLUB
Date: 1955-01-01


1ACHE#ADAM#2LIL
BLUER#GULL#MATA
[...]


A1. Sadness. ~ HEARTACHE
A6. Progenitor. ~ ADAM
[...]`}
          </pre>
        </div>
      </details>

      <h3>Metadata</h3>

      <p>
        The metadata section is a set of <code>Key: value</code> fields, one per line. Title, Author, Editor, Copyright, and Date are the
        standard fields. Other fields describing the puzzle semantics are given below. Additional fields are allowed but will be ignored.
        Multiple fields with the same key are not allowed.
      </p>

      <p>
        Field keys are case-insensitive: <code>Title:</code>, <code>title:</code> and <code>TITLE:</code> are equivalent. Writers should
        emit them in titlecase (xd-crossword-tools writes them lowercase). Metadata values may contain <a href="#xdown">xdown</a> markup, e.g. <code>{`Title: {/Moby-Dick/} Mini`}</code>
        .
      </p>

      <h3>Grid</h3>

      <p>Optional leading whitespace and trailing whitespace on each line. Never any whitespace between characters in a grid line.</p>

      <p>
        One line per row. One Unicode codepoint per cell. Cell contents of more than one codepoint (including multi-codepoint graphemes like
        emoji with modifiers) are represented as rebuses.
      </p>

      <ul>
        <li>Uppercase A-Z refer to that letter in the solution</li>
        <li>
          Either <code>#</code> or <code>.</code> is a block
        </li>
        <li>
          <code>_</code> means a spacer or non-existing square (usually on the edges), which is not drawn
        </li>
        <li>
          <code>?</code> is an unfilled cell: it takes a letter, but its solution isn't known yet (an unsolved puzzle, or a grid still
          being constructed). Answers write an unfilled cell as <code>?</code> too, e.g. <code>~ C?NE</code>
        </li>
        <li>Any other character is a rebus key, declared in the 'Rebus' field</li>
      </ul>

      <h3>Rebus</h3>

      <p>The 'Rebus' field gives each rebus key the strings its cells accept, with rules separated by whitespace:</p>

      <div className="example-block">
        <pre>Rebus: 1=ONE 2=TWO 3=THREE</pre>
      </div>

      <p>
        A key is one grid character, and can't be one which the grid gives another meaning: <code>A</code>-<code>Z</code>,{" "}
        <code>#</code>, <code>.</code>, <code>_</code> or <code>?</code>. A lowercase letter can be a key. Pre-v4 files could use
        uppercase keys (<code>X=TEN</code>), which the parser warns about, and <code>migrateXDToV4</code> moves to another character.
      </p>

      <p>
        A key can have several options separated by <code>|</code>. The first is the cell's solution, which an app shows when the cell
        is revealed, and the others are also accepted. They might be different answers (a Schrödinger cell), a reading per direction, or
        ways of typing one answer:
      </p>

      <div className="example-block">
        <pre>Rebus: 1=HEART 2=EIGHT|8 3=O|A 4=PH|F</pre>
      </div>

      <p>
        <code>()</code> is a cell which is correct when left empty, it is still a white cell numbered like any other. Every other
        character is literal, including <code>/</code> and <code>=</code>, apart from <code>|</code>, <code>,</code>, <code>(</code>,{" "}
        <code>)</code> and <code>\</code> which are escaped with a <code>\</code>:
      </p>

      <div className="example-block">
        <pre>{`Rebus: 1=() 2=()|H 3=/ 4=\\| 5=\\,`}</pre>
      </div>

      <p>
        Cells which share a one-key rule each choose among its options on their own. A rule with several keys links every cell marked with
        any of them: each option has one segment per key (a character, or text in parentheses), and the cells all take their segments
        from the same option. This accepts CIGAR or PENIS, but never CEGIR:
      </p>

      <div className="example-block">
        <pre>{`Rebus: 12345=CIGAR|PENIS 67=(SC)(EG)|SE|CG`}</pre>
      </div>

      <p>
        A grid is solved when every letter cell holds its letter and every rule is solved. Answers on clue lines are never used to check
        a solve.
      </p>

      <h3>Bars</h3>

      <p>
        A barred grid ends some of its entries with bars rather than blocks. A <code>## Bars</code> section is a grid of the same size
        as the puzzle: <code>.</code> for no bar, <code>|</code> for a bar on the cell's left edge, <code>-</code> for one on its top edge
        and <code>+</code> for both. A block may be written <code>#</code>.
      </p>

      <div className="example-block">
        <pre>
          {`## Grid

AHIS
MENO
ATUP
DOHI

## Bars

..|.
..|.
--+-
..|.`}
        </pre>
      </div>

      <p>
        An entry ends at a bar as it does at a block, and cells are numbered with the bars in place, so the first row holds AH and IS.
        A bar on the edge of the grid, or between a cell and a block, is ignored. A reader always draws bars, so a barred puzzle needs no
        borders for them, and a <code>border-top</code> or <code>border-left</code> color on the same edge colors the bar.
      </p>

      <h3>Clues</h3>

      <p>
        A leading <code>A</code> or <code>D</code> indicates whether the clue is Across or Down. Other references are allowed: a number
        alone is a{" "}
        <a href="https://www.xwordinfo.com/Uniclue" target="_blank" rel="noopener noreferrer">
          uniclue
        </a>
        , one clue for both entries starting at that square, and anything else up to the first <code>.</code> is kept but not placed in
        the grid. A solver may decline either kind. The parser puts them in <code>clues.other</code>, with the reference as written and a
        uniclue's number and square.
      </p>

      <div className="example-block">
        <pre>
          {`1. Reposition an icon, maybe ~ DRAGANDDROP
1-2. A barber's implement ~ RAZOR`}
        </pre>
      </div>

      <p>The clues should be sorted, with a single newline separating clue groups (Across and then Down).</p>

      <h4>Clue lines</h4>

      <div className="example-block">
        <pre>
          {`A1. Big name in bricks? ~ LEGO
^^  ^^^^^^^^^^^^^^^^^^^   ^^^^
|   |                     answer
|   clue body
clue reference`}
        </pre>
      </div>

      <p>
        The reference runs to the first <code>.</code> on the line, and the clue body from there to the first <code> ~ </code> (a tilde with
        spaces on both sides). After each <code> ~ </code> the answer is the first word; anything else in that segment is ignored:
      </p>

      <div className="example-block">
        <pre>A6. Book look-up ~ INDEX (5 letters)</pre>
      </div>

      <p>
        is the clue 'Book look-up' with the single answer <code>INDEX</code>. The full answer should be given with any rebuses expanded;
        rebus keys never appear in answers. [This makes clue/answer lines independently useful.]
      </p>

      <p>
        A clue is followed by one or more answers, all separated by <code> ~ </code>. Most clues have exactly one, but a slot with multiple
        valid fills (a Schrödinger slot) lists each of them:
      </p>

      <div className="example-block">
        <pre>
          {`Rebus: 1=O|A

C1NE

A1. Sugar ___ ~ CONE ~ CANE`}
        </pre>
      </div>

      <p>
        An empty answer is a <code> ~</code> which ends the line (ignoring trailing whitespace). It is removed, the rest of the line is read
        as above, and the empty answer is listed last, even when it is the solution. A line with no <code> ~ </code> and no{" "}
        <code> ~</code> at its end states no answer:
      </p>

      <div className="example-block">
        <pre>
          {`A5. What's uttered by a mime ~
A6. Number that pulled a disappearing act ~ TEN ~
A7. Ten-four`}
        </pre>
      </div>

      <p>
        A clue body which needs a literal <code> ~ </code> writes the tilde as an xdown literal: <code>{`{\\~\\}`}</code>.
      </p>

      <h4>Clue metadata</h4>

      <p>
        To attach metadata to a clue, on a new line after the clue replace the <code>". "</code> with a <code>" ^"</code> - the key for the
        metadata is everything between the hat and the colon:
      </p>

      <div className="example-block">
        <pre>
          {`A1. Gardener's concerns with A2 and D4. ~ BULB
A1 ^Refs: A2 D4`}
        </pre>
      </div>

      <p>
        Clue metadata keys are case-insensitive: <code>^Refs:</code>, <code>^refs:</code> and <code>^REFS:</code> are the same key. Writers
        should emit them in titlecase (xd-crossword-tools writes them lowercase). The community conventions below list the keys which tools
        agree on.
      </p>

      <h3>Design (optional section)</h3>

      <p>
        A <code>## Design</code> section describes per-cell visual attributes: circles, shading, colors, borders, and images. It replaces
        the v3 <code>Special:</code> field which marked lowercase grid cells as "shaded" or "circle". It is presentation only: it changes
        nothing about the solution, the entries, the numbering or the clues.
      </p>

      <p>
        The section starts with one or more CSS-like style rules, each assigning properties to a single (case-sensitive) character, followed
        by a design grid the same size as the puzzle grid. Styled cells use their style character, and unstyled cells use <code>.</code>.
        There is no <code>&lt;style&gt;</code> wrapper: the design grid starts at the first non-blank line after the last rule's closing{" "}
        <code>{`}`}</code>.
      </p>

      <div className="example-block">
        <pre>
          {`## Design

O { decoration: circle }
S { background: shaded }

...O...
..OSO..
...O...`}
        </pre>
      </div>

      <p>Defined properties:</p>

      <ul>
        <li>
          <code>decoration: circle</code> - a circle in the cell
        </li>
        <li>
          <code>background: shaded</code> - the cell is shaded; the renderer chooses the color
        </li>
        <li>
          <code>background: #RRGGBB</code> - the cell has this background color
        </li>
        <li>
          <code>color: #RRGGBB</code> - the cell's letter is drawn in this color
        </li>
        <li>
          <code>background-image: url('...')</code> - an image drawn under the cell's letter, either a data URI (preferred, it keeps the file
          self-contained) or a link. The quotes are required
        </li>
        <li>
          <code>foreground-image: url('...')</code> - an image drawn over the cell's letter
        </li>
        <li>
          <code>ref(key)</code> in place of <code>url('...')</code> - the image is in the Media section
        </li>
        <li>
          <code>background-size: N M</code> - the image spans N cells to the right and M cells downward, defaults to <code>1 1</code>. A
          multi-cell image is only marked at its top-left cell
        </li>
        <li>
          <code>border-top: true | #RRGGBB</code> - a line drawn on the top edge of the cell
        </li>
        <li>
          <code>border-left: true | #RRGGBB</code> - a line drawn on the left edge of the cell
        </li>
      </ul>

      <p>
        A color is a <code>#</code> and six or eight hex digits (red, green, blue and an optional alpha), as published: where the source
        only says a cell is shaded, use <code>background: shaded</code>. A cell may be circled and colored together, and a block may be
        styled like any other cell:
      </p>

      <div className="example-block">
        <pre>{`R { decoration: circle; background: #FF69B4 }
W { background: #000000; color: #FFFFFF }`}</pre>
      </div>

      <p>
        The grid is drawn in layers, each over the one before: every cell's background (or the fill of a block),{" "}
        <code>background-image</code>, the grid's lines and outline, circles, borders, numbers and letters, then{" "}
        <code>foreground-image</code>. A reader ignores a property it doesn't know, a value it doesn't understand, and a definition whose
        selector it doesn't know.
      </p>

      <p>
        Borders are only drawn. The bars which end entries in a barred grid go in the Bars section. Pre-v4 Puzzmo files used{" "}
        <code>background: circle</code> for circles, <code>background-light</code>/<code>background-dark</code> for colors, and{" "}
        <code>bar-top</code>/<code>bar-left</code> (with <code>form: barred</code>) for bars. The parser warns about them, and{" "}
        <code>migrateXDToV4</code> converts them.
      </p>

      <p>The rule parser handles:</p>

      <ul>
        <li>
          Whitespace around selectors, keys and values being trimmed, while whitespace inside a value is kept (
          <code>background-size: 2 2</code>). Rules may span several lines
        </li>
        <li>
          Re-opening a character: <code>{`A { decoration: circle }`}</code> then <code>{`A { border-top: true }`}</code>
        </li>
        <li>
          Many characters at once with a comma: <code>{`A, B { decoration: circle }`}</code>
        </li>
        <li>
          Many properties separated by semicolons, with an optional trailing semicolon: <code>{`A { decoration: circle; border-top: true; }`}</code>
        </li>
        <li>
          Quoted values, inside which <code>{`}`}</code>, <code>:</code>, <code>;</code> and <code>,</code> are not delimiters
        </li>
        <li>
          Commas are never separators inside a rule body: <code>background-size: 2 2</code>, never <code>background-size: 2, 2</code>
        </li>
      </ul>

      <div className="example-block">
        <pre>
          {`## Design

A, B {
  decoration: circle;
  border-top: true;
}
I { background-image: url('https://example.com/petal.png'); background-size: 2 2 }

I....
...A.
.B...`}
        </pre>
      </div>

      <h4>Grid styling</h4>

      <p>
        Some properties belong to the whole grid rather than to a cell. They're set on <code>Grid</code>, a definition which marks no
        cells:
      </p>

      <div className="example-block">
        <pre>
          {`## Design

Grid { line-color: #F5E6A3; outline-color: #1F4E9C }
O { decoration: circle }

...O...
..O.O..
...O...`}
        </pre>
      </div>

      <ul>
        <li>
          <code>line-color: #RRGGBB | none</code> - the lines between cells, and the outline unless <code>outline-color</code> is given
        </li>
        <li>
          <code>outline-color: #RRGGBB</code> - the line around the outside of the grid
        </li>
        <li>
          <code>block-color: #RRGGBB</code> - the fill of every block
        </li>
      </ul>

      <p>
        A cell's <code>border-top</code> or <code>border-left</code> is drawn over the grid line on that edge, and a block's own{" "}
        <code>background</code> is drawn in place of <code>block-color</code>. A variant can change <code>Grid</code> like any other
        definition, and in the JSON it's <code>design.styles.Grid</code>.
      </p>

      <h4>Design variants</h4>

      <p>
        A design can change with the state of the reader. A variant is a section headed <code>## Design:</code> and one or more modes, with
        style rules and no design grid. The modes are <code>dark</code> (a dark theme) and <code>solved</code> (the puzzle has been solved).
      </p>

      <div className="example-block">
        <pre>
          {`## Design

R { background: #FF69B4 }

.....
.RRR.
..C..

## Design: dark

R { background: #C71585 }

## Design: solved

C { decoration: circle }`}
        </pre>
      </div>

      <p>
        A variant applies when all of its modes hold. A reader starts from the Design section and applies <code>dark</code>, then{" "}
        <code>solved</code>, then <code>dark solved</code>, each overriding only the properties it names. <code>none</code> turns a
        property off. A variant can't mark new cells, but the design grid can use a character which only a variant defines, like C above.
        A variant with a mode the reader doesn't know is skipped, and modes are case-insensitive and in any order. In the JSON the variants
        are in <code>design.variants</code>, and <code>designStylesFor(design, {`{ dark, solved }`})</code> gives the styles for a
        reader's modes.
      </p>

      <h3 id="xdown">xdown formatting</h3>

      <p>
        Clue bodies and metadata values may contain inline markup, known as xdown. A span is an opening <code>{`{`}</code>, a type
        character, the content, the same type character again, and a closing <code>{`}`}</code>. Metadata keys, answers and the grid are
        plain text.
      </p>

      <p>Text styles, which nest (a renderer applies every enclosing style):</p>

      <ul>
        <li>
          <code>{`{/italic/}`}</code>
        </li>
        <li>
          <code>{`{*bold*}`}</code>
        </li>
        <li>
          <code>{`{_underscore_}`}</code>
        </li>
        <li>
          <code>{`{-strike-through-}`}</code>
        </li>
        <li>
          <code>{`{~subscript~}`}</code>
        </li>
        <li>
          <code>{`{^superscript^}`}</code>
        </li>
        <li>
          <code>{`{=small caps=}`}</code>
        </li>
      </ul>

      <div className="example-block">
        <pre>
          {`A51. {/Italic/}, {*bold*}, {_underscore_}, or {-strike-thru-} ~ MARKUP
A15. Captain in {/{*Moby-Dick*}/} ~ AHAB`}
        </pre>
      </div>

      <p>
        Links and images take attributes: the content, then a <code>|</code>, then <code>key: value</code> pairs separated by{" "}
        <code>;</code>, written like a Design rule body. A value containing <code>;</code> (like a data URI) must be quoted. The attributes
        start at the first <code>|</code> outside of any nested span, so the content can contain markup. Unknown attributes are ignored.
      </p>

      <ul>
        <li>
          Link: <code>{`{@text | href: https://example.com@}`}</code>
        </li>
        <li>
          Image: <code>{`{!alt text | src: https://example.com/whale.png!}`}</code>, with optional <code>width</code>,{" "}
          <code>height</code> and <code>display</code> (<code>inline</code>, the default, or <code>block</code> for its own line)
        </li>
      </ul>

      <div className="example-block">
        <pre>
          {`A16. See {@{*the notes*} | href: https://example.com@} ~ AHAB
A17. Pictured: {!A sperm whale | src: https://example.com/whale.png; width: 100; height: 50; display: block!} ~ AHAB
A18. Tiny: {!A dot | src: 'data:image/png;base64,iVBORw0KGgo='!} ~ DOT`}
        </pre>
      </div>

      <p>
        Literals turn markup off: nothing inside <code>{`{\\literal\\}`}</code> is interpreted. This is how a clue body writes{" "}
        <code> ~ </code> (keeping the spaces outside the literal), or a <code>{`{`}</code> followed by a type character. An empty literal,{" "}
        <code>{`{\\\\}`}</code>, is a line break. The backslash has no meaning outside a literal.
      </p>

      <div className="example-block">
        <pre>
          {`A1. What {\\~\\} means in π {\\~\\} 3.14 ~ ROUGHLY
A2. Empty set {\\{}\\} ~ NULL
A3. First line{\\\\}second line ~ BREAK`}
        </pre>
      </div>

      <p>
        Every ASCII punctuation character is reserved as a type character: <code>{"! \" # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \\ ] ^ _ ` { | } ~"}</code>.
        Those without a defined meaning are held for future span types. A <code>{`{`}</code> followed by anything else (a letter, digit,
        space...) is literal text, so most clues need no escaping.
      </p>

      <p>
        A reader shows the content of a span whose type it does not define, dropping the braces, the type characters, and anything from the
        first <code>|</code>: <code>{`{$five | currency: usd$}`}</code> shows "five".
      </p>

      <p>
        The older positional forms (<code>{`{@text|url@}`}</code>, <code>{`{![url|alt]!}`}</code>, <code>{`{!![url]!}`}</code>,{" "}
        <code>{`{#text|light|dark#}`}</code>) are read by the v4 rules, so they have no link, image or colors, and report deprecation
        warnings. The migration converts them.
      </p>

      <h3>Media (optional section)</h3>

      <p>
        A <code>## Media</code> section, last in the file, holds a puzzle's images, sounds and videos as <code>key: URI</code> lines. An
        image can use <code>ref</code> instead of <code>src</code> to name one, and so can a clip (<code>{`{%text%}`}</code>), which is a
        sound or a video with the text to show when it can't be played. A clip needs <code>type: audio</code> or <code>type: video</code>.
        In the Design section it's <code>background-image: ref(key)</code>, or <code>foreground-image</code>.
      </p>

      <div className="example-block">
        <pre>
          {`## Clues

A17. Pictured: {!A sperm whale | ref: whale!} ~ AHAB
A18. Name this tune: {%Listen | ref: tune; type: audio%} ~ YESTERDAY

## Media

whale: https://example.com/whale.png
tune: data:audio/mpeg;base64,SUQzBAAAAAAA`}
        </pre>
      </div>

      <h2>Community conventions</h2>

      <p>
        The spec above says how a file is read. This part names the metadata fields, clue metadata keys and sections that tools have agreed
        on, and a writer that records one of these things should use the name given here. A value is free text and may carry xdown, unless
        it says otherwise.
      </p>

      <h3>Metadata fields</h3>

      <ul>
        <li>
          <code>Title</code>, <code>Author</code>, <code>Editor</code> and <code>Copyright</code>, and <code>Date</code>: when the puzzle
          was first published, as <code>YYYY-MM-DD</code> in plain text
        </li>
        <li>
          <code>Byline</code> - the credit exactly as published, when it says more than Author and Editor
        </li>
        <li>
          <code>Meta</code> - the prompt for a meta, and <code>Meta-Answer</code> its answer, which runs to the end of the line
        </li>
        <li>
          <code>Notes</code> - a short note about the puzzle, on one line. A longer one goes in a <code>## Notes</code> section
        </li>
      </ul>

      <h3>Clue metadata keys</h3>

      <ul>
        <li>
          <code>^Refs:</code> - the other clues this one refers to, separated by spaces (<code>A1 ^Refs: A2 D4</code>)
        </li>
        <li>
          <code>^Hint:</code> - an easier clue for the same answer, which a solving app may show when the solver asks for help
        </li>
        <li>
          <code>^Explanation:</code> - how the clue leads to its answer, which a solving app may show after the solve, or when the solver
          asks. Unlike a hint, it may give the answer away (<code>D4 ^Explanation: If you reverse MINED, it is DENIM</code>)
        </li>
        <li>
          <code>^Cite:</code> - sources for the facts in the clue, as URLs separated by spaces
        </li>
      </ul>

      <h3>Sections</h3>

      <ul>
        <li>
          <code>## Notes</code> - notes about the puzzle, which a reader may show before the solve
        </li>
        <li>
          <code>## End Message</code> - text to show once the puzzle is solved
        </li>
        <li>
          <code>## Start</code> - letters printed in the grid for the solver to start from, a grid the same shape as the puzzle with{" "}
          <code>.</code> or <code>#</code> in every other cell
        </li>
      </ul>

      <p>Notes and End Message hold free text with xdown, and a blank line starts a new paragraph.</p>

      <div className="example-block">
        <pre>
          {`## Start

GO..##FOR#IT...
.....#...#.....`}
        </pre>
      </div>

      <h2>Puzzmo extensions</h2>

      <p>
        These are supported by <code>xd-crossword-tools</code> but are not part of the xd spec, so a strictly conforming parser may not
        understand them.
      </p>

      <h3>Extension: Split character</h3>

      <p>
        Declare <code>SplitCharacter: |</code> in the metadata, then add an annotation to the end of the clue line after a{" "}
        <code>//</code>: each word in it is one of the answers written with the split character marking where one word ends and the
        next begins. v4 only reads the first word of an answer, so the annotation doesn't change the answers, and the split positions
        are recorded on each entry of the clue's <code>answers</code>. Without a declared split character, <code>|</code> is used.
      </p>

      <div className="example-block">
        <pre>{`D25. Father of Spider-Man ~ STANLEE // STAN|LEE
D26. Band ~ OKGO ~ OKAY // OK|GO OK|AY`}</pre>
      </div>

      <p>
        Older files put the split character inside the answer (<code>~ STAN|LEE</code>). v4 reads that as part of the answer, with a
        deprecation warning, and <code>migrateXDToV4</code> converts it.
      </p>

      <h3>Extension: Colors</h3>

      <p>Inline text colors in xdown, with a color for light and dark themes (cell colors are in the Design section):</p>

      <div className="example-block">
        <pre>{`A18. The {#red | light: #c00000; dark: #ff6666#} planet ~ MARS`}</pre>
      </div>

      <h3>Extension: Schrödinger squares</h3>

      <p>
        Pre-v4 Puzzmo files marked a Schrödinger square with a <code>*</code> in the grid instead of a rebus key with several options,
        with the alternative answers given in <code>^alt</code> clue metadata (<code>^alt</code>, <code>^alt2</code>, ...). The parser now
        reads the <code>*</code> as a letter and <code>^alt</code> as plain metadata, with warnings, and the migration converts them:
      </p>

      <div className="example-block">
        <pre>
          {`## Grid

TILE
APEX
C*NE
ODDS

## Clues

A6. Sugar ____ ~ CONE
A6 ^alt: CANE

D2. Apple tech ~ IPOD
D2 ^alt: IPAD`}
        </pre>
      </div>

      <h2>CHANGELOG</h2>

      <h3>4.0</h3>

      <ul>
        <li>[BREAKING] Capitals in the grid no longer indicate special blocks (use the Design section)</li>
        <li>
          [BREAKING] <code>.</code> can now be used as a block
        </li>
        <li>
          [BREAKING] <code>?</code> is reserved in the grid for an unfilled cell. It, an uppercase letter, <code>#</code>,{" "}
          <code>.</code> and <code>_</code> can't be rebus keys, so a v3 field such as <code>X=TEN</code> needs migrating
        </li>
        <li>
          The rule for entries and their numbers is written down: an entry is a run of two or more white cells, and a cell is numbered
          when an entry starts at it. The rule itself is unchanged
        </li>
        <li>[BREAKING] The 'Cluegroup' field is dropped</li>
        <li>Section headings are recommended, and required to use a design section; the implicit section order is still valid</li>
        <li>A grid cell holds exactly one Unicode codepoint; larger graphemes are rebuses</li>
        <li>Metadata field keys and clue metadata keys are case-insensitive; writers should emit titlecase</li>
        <li>Metadata fields can be xdown formatted</li>
        <li>
          [BREAKING] A rebus value is a <code>|</code>-separated list of options, the first being the solution, and <code>()</code> is a
          cell which is correct when left empty. <code>/</code> has no meaning in it
        </li>
        <li>
          [BREAKING] Rules in the 'Rebus' field are separated only by whitespace, <code>,</code>, <code>(</code> and <code>)</code> are
          reserved and <code>\</code> escapes
        </li>
        <li>
          Cells which change together are linked by giving their keys to one rule (<code>12345=CIGAR|PENIS</code>)
        </li>
        <li>
          The <code>## Design</code> section (adopted from Puzzmo's extension, without its <code>&lt;style&gt;</code> wrapper) replaces the
          'Special' field and lowercase special cells
        </li>
        <li>
          A <code>## Bars</code> section holds the bars of a barred grid. [BREAKING] The Design properties <code>bar-top</code> and{" "}
          <code>bar-left</code> are renamed <code>border-top</code> and <code>border-left</code>, and are only drawn
        </li>
        <li>
          A design cell may carry a background color and a letter color, as published. A circle is <code>decoration: circle</code>, so that
          a cell can be circled and colored
        </li>
        <li>Images can be drawn in the grid, under or over the letters</li>
        <li>
          <code>## Design: dark</code> and <code>## Design: solved</code> sections override the Design section in a dark theme and once the
          puzzle is solved
        </li>
        <li>
          A <code>Grid</code> definition in the Design section colors the grid's lines, its outline and its blocks
        </li>
        <li>
          A clue line holds a <code> ~ </code>-separated list of answers; an answer is a single word and text following it is ignored
        </li>
        <li>
          A clue line ending in <code> ~</code> has an empty answer, and one with no <code> ~ </code> states no answer
        </li>
        <li>
          A clue reference may be anything up to the first <code>.</code>: a number alone is a uniclue
        </li>
        <li>Markup adds subscript, superscript, and small caps, and formally nests</li>
        <li>A reader shows the content of a span whose type it does not know, so a later version can add span types</li>
        <li>
          A Community conventions part lists the metadata fields, clue metadata keys and sections that tools agree on: Byline, Meta,
          Meta-Answer, Notes, <code>^Hint:</code>, <code>^Explanation:</code>, <code>^Cite:</code>, <code>## Notes</code>,{" "}
          <code>## End Message</code> and <code>## Start</code>
        </li>
        <li>
          Links and images take named attributes (<code>href</code>, <code>src</code>, <code>display</code>) rather than positional parts
        </li>
        <li>
          A <code>{`{%clip%}`}</code> span carries a sound or a video
        </li>
        <li>
          A <code>## Media</code> section, last in the file, holds a puzzle's images, sounds and videos by key, for <code>ref</code> in an
          image, a clip or a Design image
        </li>
        <li>
          A <code>{`{\\literal\\}`}</code> span replaces backslash escapes, and <code>{`{\\\\}`}</code> is a line break
        </li>
      </ul>

      <h3>3.0</h3>

      <p>Includes syntax support for arbitrary clue metadata.</p>

      <h3>2.0</h3>

      <p>
        Adds support for <code>## [Section Name]</code> headings for sections of xd content.
      </p>
    </div>
  )
}
