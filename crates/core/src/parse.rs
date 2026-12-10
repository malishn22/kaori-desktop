//! Rapid logging: turning a typed line into a bullet.
//!
//! A line is `[indent][signifiers][bullet key]text`:
//! - indent: leading spaces/tabs, 2 spaces or 1 tab per level → nesting depth
//! - signifiers, in any order: `* ` priority, `! ` inspiration
//! - bullet key: `- ` note, `o ` experience (event), `= ` mood, `x ` done action (task); no
//!   key means an open action, since actions are what gets logged most
//!
//! The keys need a following space so ordinary words aren't eaten: `ok then` is a task
//! reading "ok then", `o meeting` is an event.

use crate::model::{Kind, State};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedLine {
    pub depth: u32,
    pub kind: Kind,
    pub state: State,
    pub priority: bool,
    pub inspiration: bool,
    pub text: String,
}

/// Parse one rapid-log line. Returns `None` for a line with no text.
pub fn parse_line(line: &str) -> Option<ParsedLine> {
    let depth = indent_depth(line);
    // Trailing whitespace is kept until the key is stripped, so a bare "- " still reads as a
    // note key with no text (→ None) instead of a task called "-".
    let mut rest = line.trim_start_matches([' ', '\t']);

    let mut priority = false;
    let mut inspiration = false;
    loop {
        if let Some(r) = rest.strip_prefix("* ") {
            priority = true;
            rest = r.trim_start();
        } else if let Some(r) = rest.strip_prefix("! ") {
            inspiration = true;
            rest = r.trim_start();
        } else {
            break;
        }
    }

    let (kind, state, text) = if let Some(r) = rest.strip_prefix("- ") {
        (Kind::Note, State::Open, r)
    } else if let Some(r) = rest.strip_prefix("o ") {
        (Kind::Event, State::Open, r)
    } else if let Some(r) = rest.strip_prefix("= ") {
        (Kind::Mood, State::Open, r)
    } else if let Some(r) = rest.strip_prefix("x ") {
        (Kind::Task, State::Done, r)
    } else {
        (Kind::Task, State::Open, rest)
    };

    let text = text.trim();
    if text.is_empty() {
        return None;
    }

    Some(ParsedLine {
        depth,
        kind,
        state,
        priority,
        inspiration,
        text: text.to_string(),
    })
}

fn indent_depth(line: &str) -> u32 {
    let mut spaces = 0u32;
    for c in line.chars() {
        match c {
            ' ' => spaces += 1,
            '\t' => spaces += 2,
            _ => break,
        }
    }
    spaces / 2
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(line: &str) -> ParsedLine {
        parse_line(line).expect("line should parse")
    }

    #[test]
    fn plain_text_is_an_open_task() {
        let l = p("call the bank");
        assert_eq!(
            (l.kind, l.state, l.text.as_str()),
            (Kind::Task, State::Open, "call the bank")
        );
        assert_eq!(l.depth, 0);
    }

    #[test]
    fn bullet_keys() {
        assert_eq!(p("- the sky was pink").kind, Kind::Note);
        assert_eq!(p("o dentist 14:00").kind, Kind::Event);
        let mood = p("= calm after the walk");
        assert_eq!(
            (mood.kind, mood.text.as_str()),
            (Kind::Mood, "calm after the walk")
        );
        let done = p("x file taxes");
        assert_eq!((done.kind, done.state), (Kind::Task, State::Done));
        assert_eq!(done.text, "file taxes");
    }

    #[test]
    fn keys_need_a_space() {
        assert_eq!(p("ok then").text, "ok then");
        assert_eq!(p("ok then").kind, Kind::Task);
        assert_eq!(p("-5 degrees").kind, Kind::Task);
        assert_eq!(p("=5 points").kind, Kind::Task);
        assert_eq!(p("xylophone").text, "xylophone");
    }

    #[test]
    fn signifiers_in_any_order() {
        let a = p("* ! - big idea");
        let b = p("! * - big idea");
        for l in [a, b] {
            assert!(l.priority && l.inspiration);
            assert_eq!((l.kind, l.text.as_str()), (Kind::Note, "big idea"));
        }
        assert!(p("* pay rent").priority);
    }

    #[test]
    fn indentation_sets_depth() {
        assert_eq!(p("  - child").depth, 1);
        assert_eq!(p("    - grandchild").depth, 2);
        assert_eq!(p("\t- tabbed").depth, 1);
        assert_eq!(p(" - one space rounds down").depth, 0);
    }

    #[test]
    fn empty_lines_are_none() {
        assert_eq!(parse_line(""), None);
        assert_eq!(parse_line("   "), None);
        assert_eq!(parse_line("- "), None);
        assert_eq!(parse_line("* "), None);
    }
}
