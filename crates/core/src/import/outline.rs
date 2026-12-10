//! Turning free-form text from the old app (a note, or a multi-line task title) into an outline
//! of bullets. The rules were agreed with the user from their real notes:
//!
//! - `[ ] x` / `[x] x` → an open / done task. Everything else becomes a note.
//! - A line that is struck through as a whole (`~~text~~`, `- ~~x~~`, `~~- x~~`) is
//!   irrelevant; `~~` inside a line stays as text.
//! - A blank line ends a block; nesting starts over after it.
//! - A *heading* is a line ending in `:` (marked or not). Items — `- x`, `1. x`, checkboxes,
//!   and plain lines — nest under the most recent heading. The first heading of a block is its
//!   root; if a second heading follows it directly, the root is a container and the headings
//!   after it are its children (`Homework:` › `Page 93:` › `[x] 1a`); otherwise headings are
//!   siblings.
//! - With no heading, items nest under a paragraph written right before them; with neither,
//!   they are top level.
//! - Plain lines that aren't under a heading join into one paragraph bullet — prose, a list of
//!   addresses, a terminal snippet stay together, one bullet per paragraph.
//! - A note stays one thing ([`outline_note`]): its first bullet holds everything after it,
//!   so later paragraphs, headings and lists nest one level under it rather than standing
//!   beside it as unrelated bullets. (A task's extra title lines already nest under the task.)

use crate::model::{Kind, State};

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Node {
    pub depth: u32,
    pub kind: Kind,
    pub state: State,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum Marker {
    /// No marker: plain text.
    Text,
    /// `- x` or `1. x`.
    Item,
    /// `[ ] x` / `[x] x`.
    Check { done: bool },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Line {
    indent: u32,
    marker: Marker,
    struck: bool,
    pub text: String,
}

impl Line {
    fn is_heading(&self) -> bool {
        !matches!(self.marker, Marker::Check { .. }) && self.text.ends_with(':')
    }

    /// The node this line becomes at `depth`.
    fn node(&self, depth: u32) -> Node {
        let kind = match self.marker {
            Marker::Check { .. } => Kind::Task,
            _ => Kind::Note,
        };
        let state = match (&self.marker, self.struck) {
            (_, true) => State::Irrelevant,
            (Marker::Check { done: true }, _) => State::Done,
            _ => State::Open,
        };
        Node {
            depth,
            kind,
            state,
            text: self.text.clone(),
        }
    }
}

/// Classify one line. `None` for a blank line (or a marker with nothing after it).
pub(crate) fn classify(raw: &str) -> Option<Line> {
    let raw = raw.trim_end();
    let mut indent_cols = 0u32;
    for c in raw.chars() {
        match c {
            ' ' => indent_cols += 1,
            '\t' => indent_cols += 2,
            _ => break,
        }
    }
    let mut body = raw.trim_start();
    let mut struck = false;
    // Strike around the whole line, marker included: `~~- x~~`.
    if let Some(inner) = whole_strike(body) {
        struck = true;
        body = inner;
    }
    let (marker, rest) = if let Some(r) = checkbox(body) {
        r
    } else if let Some(r) = body.strip_prefix("- ") {
        (Marker::Item, r)
    } else if let Some(r) = numbered(body) {
        (Marker::Item, r)
    } else {
        (Marker::Text, body)
    };
    let mut text = rest.trim();
    // Strike around the text after the marker: `- ~~x~~`.
    if let Some(inner) = whole_strike(text) {
        struck = true;
        text = inner.trim();
    }
    if text.is_empty() {
        return None;
    }
    Some(Line {
        indent: indent_cols / 2,
        marker,
        struck,
        text: text.to_string(),
    })
}

fn whole_strike(s: &str) -> Option<&str> {
    let inner = s.strip_prefix("~~")?.strip_suffix("~~")?;
    // `~~a~~ and ~~b~~` is two inline strikes, not one around the line.
    (!inner.is_empty() && !inner.contains("~~")).then_some(inner)
}

fn checkbox(s: &str) -> Option<(Marker, &str)> {
    let (done, rest) = if let Some(r) = s.strip_prefix("[ ]") {
        (false, r)
    } else if let Some(r) = s.strip_prefix("[x]").or_else(|| s.strip_prefix("[X]")) {
        (true, r)
    } else {
        return None;
    };
    // `[x]text` with no space is still a checkbox in the old app's data.
    Some((Marker::Check { done }, rest.trim_start()))
}

fn numbered(s: &str) -> Option<&str> {
    let digits = s.chars().take_while(char::is_ascii_digit).count();
    if digits == 0 {
        return None;
    }
    s[digits..].strip_prefix(". ")
}

/// Outline a whole text into nodes in reading order.
pub(crate) fn outline(text: &str) -> Vec<Node> {
    let mut out: Vec<Node> = Vec::new();
    let mut block: Vec<Line> = Vec::new();
    for raw in text.lines() {
        match classify(raw) {
            Some(line) => block.push(line),
            None if raw.trim().is_empty() => {
                outline_block(&block, &mut out);
                block.clear();
            }
            // A marker with no text (`- `): skip it without ending the block.
            None => {}
        }
    }
    outline_block(&block, &mut out);
    out
}

/// Outline a note: as [`outline`], with everything after the first bullet's own subtree
/// nested under that first bullet, so the note comes out as a single top-level bullet.
pub(crate) fn outline_note(text: &str) -> Vec<Node> {
    let mut nodes = outline(text);
    if let Some(second) = nodes.iter().skip(1).position(|n| n.depth == 0) {
        for n in &mut nodes[second + 1..] {
            n.depth += 1;
        }
    }
    nodes
}

fn outline_block(lines: &[Line], out: &mut Vec<Node>) {
    // Depth of the heading items currently nest under.
    let mut heading: Option<u32> = None;
    let mut headings_seen = 0;
    // Set once a second heading follows the first directly: later headings nest under it.
    let mut root_is_container = false;
    // The first heading had items before the next heading.
    let mut root_has_items = false;
    // Index in `out` of the paragraph being built (plain lines not under a heading).
    let mut paragraph: Option<usize> = None;
    let start = out.len();

    for line in lines {
        let prev_depth = out[start..].last().map(|n| n.depth);
        if line.is_heading() {
            headings_seen += 1;
            let depth = if headings_seen == 1 {
                0
            } else {
                if headings_seen == 2 && !root_has_items {
                    root_is_container = true;
                }
                u32::from(root_is_container)
            };
            out.push(line.node(depth));
            heading = Some(depth);
            paragraph = None;
            continue;
        }
        if headings_seen == 1 {
            root_has_items = true;
        }
        match (&line.marker, heading, paragraph) {
            // A plain line not under a heading: start or extend the paragraph.
            (Marker::Text, None, Some(i)) => {
                out[i].text.push('\n');
                out[i].text.push_str(&line.text);
            }
            (Marker::Text, None, None) => {
                out.push(line.node(0));
                paragraph = Some(out.len() - 1);
            }
            // Items (and plain lines under a heading): one level below their anchor, plus
            // their own indentation, never more than one level deeper than the line before.
            _ => {
                let base = match (heading, paragraph) {
                    (Some(h), _) => h + 1,
                    (None, Some(p)) => out[p].depth + 1,
                    (None, None) => 0,
                };
                let mut depth = base + line.indent;
                if let Some(prev) = prev_depth {
                    depth = depth.min(prev + 1);
                }
                out.push(line.node(depth));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// (depth, kind, state, text) for compact assertions.
    fn shape(text: &str) -> Vec<(u32, &'static str, &'static str, String)> {
        outline(text)
            .into_iter()
            .map(|n| (n.depth, n.kind.as_str(), n.state.as_str(), n.text))
            .collect()
    }

    fn row(
        depth: u32,
        kind: &'static str,
        state: &'static str,
        text: &str,
    ) -> (u32, &'static str, &'static str, String) {
        (depth, kind, state, text.to_string())
    }

    #[test]
    fn a_plain_line_is_a_note() {
        assert_eq!(
            shape("water the plants"),
            vec![row(0, "note", "open", "water the plants")]
        );
    }

    #[test]
    fn plain_lines_join_into_one_paragraph() {
        assert_eq!(
            shape("first line of a thought\nsecond line of it\nthird"),
            vec![row(
                0,
                "note",
                "open",
                "first line of a thought\nsecond line of it\nthird"
            )]
        );
    }

    #[test]
    fn blank_lines_separate_paragraphs() {
        assert_eq!(
            shape("$ ls -la\n\n$ sudo !!\noutput line\n\n\nLAST"),
            vec![
                row(0, "note", "open", "$ ls -la"),
                row(0, "note", "open", "$ sudo !!\noutput line"),
                row(0, "note", "open", "LAST"),
            ]
        );
    }

    #[test]
    fn heading_with_a_dash_list() {
        assert_eq!(
            shape("Things to try:\n- climbing\n- ~~pottery~~\n- chess"),
            vec![
                row(0, "note", "open", "Things to try:"),
                row(1, "note", "open", "climbing"),
                row(1, "note", "irrelevant", "pottery"),
                row(1, "note", "open", "chess"),
            ]
        );
    }

    #[test]
    fn numbered_lists_lose_their_numbers_but_keep_order() {
        assert_eq!(
            shape("Plan:\n1. read the docs\n2. build it\n10. ship"),
            vec![
                row(0, "note", "open", "Plan:"),
                row(1, "note", "open", "read the docs"),
                row(1, "note", "open", "build it"),
                row(1, "note", "open", "ship"),
            ]
        );
    }

    #[test]
    fn a_paragraph_right_before_a_list_holds_it() {
        assert_eq!(
            shape("This week I built\n- a shelf\n- a lamp\n\nNice."),
            vec![
                row(0, "note", "open", "This week I built"),
                row(1, "note", "open", "a shelf"),
                row(1, "note", "open", "a lamp"),
                row(0, "note", "open", "Nice."),
            ]
        );
    }

    #[test]
    fn a_list_alone_is_top_level() {
        assert_eq!(
            shape("- one\n~~- two~~\n- three"),
            vec![
                row(0, "note", "open", "one"),
                row(0, "note", "irrelevant", "two"),
                row(0, "note", "open", "three"),
            ]
        );
    }

    #[test]
    fn nested_headings_homework_shape() {
        assert_eq!(
            shape("Homework:\nPage 93:\n[x] Nr. 1\n[ ] Nr. 2a\nPage 94:\n[x] Nr. 3"),
            vec![
                row(0, "note", "open", "Homework:"),
                row(1, "note", "open", "Page 93:"),
                row(2, "task", "done", "Nr. 1"),
                row(2, "task", "open", "Nr. 2a"),
                row(1, "note", "open", "Page 94:"),
                row(2, "task", "done", "Nr. 3"),
            ]
        );
    }

    #[test]
    fn sibling_headings_when_the_first_has_items() {
        assert_eq!(
            shape("Page 93:\n[x] Nr. 1\nPage 94:\n[x] Nr. 3"),
            vec![
                row(0, "note", "open", "Page 93:"),
                row(1, "task", "done", "Nr. 1"),
                row(0, "note", "open", "Page 94:"),
                row(1, "task", "done", "Nr. 3"),
            ]
        );
    }

    #[test]
    fn dash_subheadings_with_checkboxes_ledger_shape() {
        assert_eq!(
            shape(
                "Payments:\n- Sent: \n[x] Q4 report\n- June:\n[x] 300\n- July:\n[ ] 120 (3 months)"
            ),
            vec![
                row(0, "note", "open", "Payments:"),
                row(1, "note", "open", "Sent:"),
                row(2, "task", "done", "Q4 report"),
                row(1, "note", "open", "June:"),
                row(2, "task", "done", "300"),
                row(1, "note", "open", "July:"),
                row(2, "task", "open", "120 (3 months)"),
            ]
        );
    }

    #[test]
    fn plain_lines_under_a_heading_are_items() {
        assert_eq!(
            shape("Exercises:\nP 91 11 a\nP 91 12 b"),
            vec![
                row(0, "note", "open", "Exercises:"),
                row(1, "note", "open", "P 91 11 a"),
                row(1, "note", "open", "P 91 12 b"),
            ]
        );
    }

    #[test]
    fn checkboxes_and_their_spacing() {
        assert_eq!(
            shape("[x] Breakfast\n[x]  Shower \n[ ]Call the bank\n[X] Haircut"),
            vec![
                row(0, "task", "done", "Breakfast"),
                row(0, "task", "done", "Shower"),
                row(0, "task", "open", "Call the bank"),
                row(0, "task", "done", "Haircut"),
            ]
        );
    }

    #[test]
    fn strikes_whole_line_versus_inline() {
        assert_eq!(
            shape("~~gone entirely~~\n\nkeep ~~this word~~ struck inline\n\n~~a~~ and ~~b~~"),
            vec![
                row(0, "note", "irrelevant", "gone entirely"),
                row(0, "note", "open", "keep ~~this word~~ struck inline"),
                row(0, "note", "open", "~~a~~ and ~~b~~"),
            ]
        );
    }

    #[test]
    fn indentation_nests_items_one_level_at_a_time() {
        assert_eq!(
            shape("Trip:\n- pack\n  - socks\n        - way too deep\n- leave"),
            vec![
                row(0, "note", "open", "Trip:"),
                row(1, "note", "open", "pack"),
                row(2, "note", "open", "socks"),
                row(3, "note", "open", "way too deep"),
                row(1, "note", "open", "leave"),
            ]
        );
    }

    fn note_shape(text: &str) -> Vec<(u32, &'static str, &'static str, String)> {
        outline_note(text)
            .into_iter()
            .map(|n| (n.depth, n.kind.as_str(), n.state.as_str(), n.text))
            .collect()
    }

    #[test]
    fn a_note_is_one_bullet_holding_its_later_paragraphs() {
        assert_eq!(
            note_shape("a thought at night\nthat runs on\n\nsee https://example.org\n\nLAST"),
            vec![
                row(0, "note", "open", "a thought at night\nthat runs on"),
                row(1, "note", "open", "see https://example.org"),
                row(1, "note", "open", "LAST"),
            ]
        );
    }

    #[test]
    fn a_notes_later_headings_and_lists_keep_their_shape_one_level_down() {
        assert_eq!(
            note_shape(
                "Garden ideas:\n- tomatoes\n\nTo buy:\n- soil\n  - the good kind\n[ ] seeds"
            ),
            vec![
                row(0, "note", "open", "Garden ideas:"),
                row(1, "note", "open", "tomatoes"),
                row(1, "note", "open", "To buy:"),
                row(2, "note", "open", "soil"),
                row(3, "note", "open", "the good kind"),
                row(2, "task", "open", "seeds"),
            ]
        );
    }

    #[test]
    fn a_checklist_note_hangs_from_its_first_item() {
        assert_eq!(
            note_shape("[x] Breakfast\n[ ] Call the bank"),
            vec![
                row(0, "task", "done", "Breakfast"),
                row(1, "task", "open", "Call the bank"),
            ]
        );
    }

    #[test]
    fn a_single_bullet_note_is_unchanged() {
        assert_eq!(
            note_shape("Things to try:\n- climbing"),
            shape("Things to try:\n- climbing")
        );
    }

    #[test]
    fn numbers_that_are_not_list_markers_stay_text() {
        assert_eq!(
            shape("2025 was a year"),
            vec![row(0, "note", "open", "2025 was a year")]
        );
        assert_eq!(
            shape("3.5 stars"),
            vec![row(0, "note", "open", "3.5 stars")]
        );
        assert_eq!(
            shape("-5 degrees"),
            vec![row(0, "note", "open", "-5 degrees")]
        );
    }
}
